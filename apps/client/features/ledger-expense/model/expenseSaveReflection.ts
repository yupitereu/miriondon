import { computeExpenseBodyBalanceDeltas, computeRecoveryBalanceDeltas } from './calculations';
import type { ExpenseFormDraft, ExpenseRecoveryItem, ResolvedPaymentMethod } from './types';

import { getAssetBalance, type AssetStates } from '@/entities/asset';
import { formatSignedWon, mergeAccountBalanceDeltas } from '@/shared/lib';
import type { ExpenseAccountOptionDto } from '@/shared/types';
import { UNREGISTERED_REFLECTION_ACCOUNT_ID, type BalanceReflectionAccountOption, type BalanceReflectionItem } from '@/shared/ui';

/** 잔액 반영 다이얼로그에서 사용자가 선택한 결과. */
export type PendingBalanceSelection = {
  balanceIds: string[];
  adjustmentIds: string[];
  accountOverrides: Record<string, string>;
};

export type ExpenseSaveAdjustmentItem = {
  assetId: string;
  sourceAssetId?: string | null;
  amount: string;
};

export type ExpenseSaveReflectionPlan = {
  items: BalanceReflectionItem[];
  description?: string;
  resolveSelection: (selected: PendingBalanceSelection) => {
    effectiveDraft: ExpenseFormDraft;
    balanceReflections: Array<{ accountId: string; delta: number; accountVersion: string }>;
    adjustmentReflections: Array<{ assetId: string; sourceAssetId?: string | null; delta: number }>;
  };
};

/** 지출(일시불·할부) 저장 시 잔액·조정 금액 반영 다이얼로그 항목과 선택 결과 해석기를 생성한다. */
export const prepareExpenseSaveReflectionPlan = async ({
  prevDraft,
  savedDraft,
  methods,
  accounts,
  assetStates,
  isEdit,
  memberNamesById,
  loadAdjustments
}: {
  prevDraft: ExpenseFormDraft | undefined;
  savedDraft: ExpenseFormDraft;
  methods: readonly ResolvedPaymentMethod[];
  accounts: readonly ExpenseAccountOptionDto[];
  assetStates: AssetStates;
  isEdit: boolean;
  memberNamesById?: ReadonlyMap<string, string>;
  loadAdjustments?: () => Promise<readonly ExpenseSaveAdjustmentItem[]>;
}): Promise<ExpenseSaveReflectionPlan | null> => {
  const canReflectAccount = (accountId: string) => {
    const account = accounts.find((a) => a.id === accountId);
    const state = assetStates[accountId];
    return Boolean(account && state && account.valuationMode === 'manual');
  };

  const selectedMethod = methods.find((m) => m.key === savedDraft.paymentMethodKey);
  const fallbackFundingAssetId =
    accounts.find((account) => account.status === 'active' && canReflectAccount(account.id) && account.id !== selectedMethod?.paymentAssetId)?.id ?? null;

  const bodyBalancePlan = computeExpenseBodyBalanceDeltas(prevDraft, savedDraft, methods, { fallbackFundingAssetId });
  const recoveryDeltas = computeRecoveryBalanceDeltas(prevDraft?.recoveries ?? [], savedDraft.recoveries);

  if (!bodyBalancePlan && recoveryDeltas.length === 0) return null;

  const items: BalanceReflectionItem[] = [];
  const prevStatus = prevDraft?.paymentStatus ?? '납부 준비';
  const isPrepareToPending = Boolean(bodyBalancePlan && prevStatus === '납부 준비' && savedDraft.paymentStatus === '납부 대기' && bodyBalancePlan.deltas.length === 2);
  const paymentAssetId = selectedMethod?.paymentAssetId ?? null;
  const adjustmentsBySourceId: Record<string, number> = {};

  if (paymentAssetId && (isPrepareToPending || Boolean(bodyBalancePlan?.adjustmentDeltas?.length)) && loadAdjustments) {
    const adjustments = await loadAdjustments().catch(() => []);
    for (const adj of adjustments) {
      if (adj.assetId !== paymentAssetId || !adj.sourceAssetId) continue;
      adjustmentsBySourceId[adj.sourceAssetId] = (adjustmentsBySourceId[adj.sourceAssetId] ?? 0) + (Number(adj.amount) || 0);
    }
  }

  const toAccountOption = (account: ExpenseAccountOptionDto): BalanceReflectionAccountOption => ({
    accountId: account.id,
    accountName: account.name,
    isCash: account.subtype === 'cash',
    assetKind: account.kind,
    before: getAssetBalance(assetStates[account.id]) ?? 0
  });

  const activeReflectableAccounts = accounts.filter((account) => account.status === 'active' && canReflectAccount(account.id));
  const memberSourceAccountOptions = (memberId: string | null): BalanceReflectionAccountOption[] => {
    if (!memberId) return [];
    return activeReflectableAccounts.filter((account) => account.ownerMemberId === memberId).map(toAccountOption);
  };

  type RecoveryPlanEntry = {
    itemId: string;
    depositAccountId: string;
    delta: number;
    recoveryKey?: string;
    defaultSourceAccountId?: string;
    hasDualSelector: boolean;
  };
  const recoveryPlanEntries: RecoveryPlanEntry[] = [];
  const usedRecoveryItemIds = new Set<string>();
  const allocRecoveryItemId = (depositAccountId: string, suffix?: string) => {
    const base = `recovery:${depositAccountId}`;
    if (!usedRecoveryItemIds.has(base)) {
      usedRecoveryItemIds.add(base);
      return base;
    }
    const candidate = suffix ? `${base}:${suffix}` : `${base}:${usedRecoveryItemIds.size}`;
    usedRecoveryItemIds.add(candidate);
    return candidate;
  };

  const prevByKey = new Map<string, ExpenseRecoveryItem>();
  for (const rec of prevDraft?.recoveries ?? []) {
    prevByKey.set(rec.existingId ?? rec.id, rec);
  }
  const memberRecoveryDeltas: Array<{ rec: ExpenseRecoveryItem; delta: number; memberSources: BalanceReflectionAccountOption[] }> = [];
  let hasMemberRecoveryDelta = false;

  for (const rec of savedDraft.recoveries) {
    const key = rec.existingId ?? rec.id;
    const prevRec = prevByKey.get(key);
    const nextReceived = rec.depositAccountId ? Math.max(0, Math.trunc(rec.receivedAmount ?? 0)) : 0;
    const prevReceived = prevRec && prevRec.depositAccountId ? Math.max(0, Math.trunc(prevRec.receivedAmount ?? 0)) : 0;
    const sameDeposit = !prevRec || prevRec.depositAccountId === rec.depositAccountId;
    const delta = sameDeposit ? nextReceived - prevReceived : nextReceived;
    if (delta === 0 || !rec.depositAccountId) continue;
    const memberSources = memberSourceAccountOptions(rec.counterpartyMemberId);
    if (memberSources.length > 0) {
      hasMemberRecoveryDelta = true;
      memberRecoveryDeltas.push({ rec, delta, memberSources });
    }
  }

  if (bodyBalancePlan) {
    const allReflectable = bodyBalancePlan.deltas.every((delta) => canReflectAccount(delta.accountId));
    const isTransfer = bodyBalancePlan.deltas.length > 1;
    const targetAccountId = bodyBalancePlan.editableTargetAccountId;
    const eligibleAccounts = targetAccountId
      ? activeReflectableAccounts.filter((account) => account.id !== bodyBalancePlan.excludePaymentAccountId).map(toAccountOption)
      : [];

    items.push({
      id: 'expense-body',
      title: savedDraft.merchant.trim() || '지출',
      defaultChecked: allReflectable && !bodyBalancePlan.defaultUnchecked,
      unselectedNotice: bodyBalancePlan.defaultUnchecked
        ? '송금 계좌와 결제 계좌가 같아 납부 상태만 변경하며, 자산 현황의 현재 계좌 잔액은 바뀌지 않아요.'
        : prevDraft && prevDraft.paymentStatus !== savedDraft.paymentStatus
          ? '납부 상태만 변경하며, 자산 현황의 현재 계좌 잔액과 조정 금액은 바뀌지 않아요.'
          : '내역만 저장하며, 자산 현황의 현재 계좌 잔액은 바뀌지 않아요.',
      amount: bodyBalancePlan.amount,
      signedAmount: bodyBalancePlan.signedAmount ?? !isTransfer,
      amountTone: isTransfer && !bodyBalancePlan.signedAmount ? 'primary' : 'auto',
      unavailableReason: allReflectable ? undefined : '이 계좌에는 잔액을 자동 반영할 수 없어요.',
      previews: bodyBalancePlan.deltas.map((delta) => {
        const account = accounts.find((a) => a.id === delta.accountId);
        const state = assetStates[delta.accountId];
        return {
          accountId: delta.accountId,
          accountName: account?.name ?? '계좌',
          isCash: account?.subtype === 'cash',
          assetKind: account?.kind,
          ...(isTransfer ? { badge: formatSignedWon(delta.amount) } : {}),
          before: getAssetBalance(state) ?? 0,
          delta: delta.amount
        };
      }),
      ...(targetAccountId && eligibleAccounts.length > 1 && eligibleAccounts.some((acc) => acc.accountId === targetAccountId)
        ? {
            accountSelector: {
              label: bodyBalancePlan.editableAccountLabel ?? '반영 계좌',
              targetAccountId,
              options: eligibleAccounts,
              selectedAccountId: targetAccountId
            }
          }
        : {}),
      ...(isPrepareToPending && paymentAssetId
        ? {
            transferAdjustment: {
              paymentAssetId,
              baseAmount: bodyBalancePlan.amount,
              adjustmentsBySourceId
            }
          }
        : {}),
      ...(bodyBalancePlan.adjustmentDeltas?.length
        ? {
            adjustmentOption: {
              previews: bodyBalancePlan.adjustmentDeltas.map((adj) => ({
                assetId: adj.assetId,
                accountName: accounts.find((a) => a.id === adj.assetId)?.name ?? '계좌',
                sourceAccountName: targetAccountId ? accounts.find((a) => a.id === targetAccountId)?.name : undefined,
                adjustmentsBySourceId,
                delta: adj.amount
              }))
            }
          }
        : {})
    });
  }

  if (hasMemberRecoveryDelta) {
    const allDepositOptions = activeReflectableAccounts.map(toAccountOption);
    for (const { rec, delta, memberSources } of memberRecoveryDeltas) {
      const account = accounts.find((a) => a.id === rec.depositAccountId);
      const state = assetStates[rec.depositAccountId];
      const canReflect = canReflectAccount(rec.depositAccountId);
      const before = getAssetBalance(state) ?? 0;
      const itemId = allocRecoveryItemId(rec.depositAccountId, rec.existingId ?? rec.id);
      const sourceOptions: BalanceReflectionAccountOption[] = [
        ...memberSources,
        {
          accountId: UNREGISTERED_REFLECTION_ACCOUNT_ID,
          accountName: '가계부에 등록되지 않은 계좌',
          isUnregistered: true,
          before: 0
        }
      ];
      const defaultSourceId = UNREGISTERED_REFLECTION_ACCOUNT_ID;
      recoveryPlanEntries.push({
        itemId,
        depositAccountId: rec.depositAccountId,
        delta,
        recoveryKey: rec.existingId ?? rec.id,
        defaultSourceAccountId: defaultSourceId,
        hasDualSelector: true
      });
      const counterpartyLabel = (rec.counterpartyMemberId ? memberNamesById?.get(rec.counterpartyMemberId) : undefined) || rec.counterpartyName || undefined;
      const fallbackTitle = isEdit ? '받은 금액 변경' : '1/N 정산 받은 금액';
      items.push({
        id: itemId,
        kind: 'recovery',
        title: counterpartyLabel ? `${counterpartyLabel} 회수금` : fallbackTitle,
        detail: counterpartyLabel ? fallbackTitle : undefined,
        defaultChecked: canReflect,
        amount: delta,
        signedAmount: true,
        amountTone: 'auto',
        unavailableReason: canReflect ? undefined : '이 계좌에는 잔액을 자동 반영할 수 없어요.',
        sourceAccountSelector: {
          label: '송금 계좌',
          options: sourceOptions,
          selectedAccountId: defaultSourceId
        },
        accountSelector: {
          label: '입금 계좌',
          targetAccountId: rec.depositAccountId,
          options: allDepositOptions.length > 0 ? allDepositOptions : account ? [toAccountOption(account)] : [],
          selectedAccountId: rec.depositAccountId
        },
        previews: [
          {
            accountId: rec.depositAccountId,
            accountName: account?.name ?? '계좌',
            isCash: account?.subtype === 'cash',
            assetKind: account?.kind,
            before,
            delta
          }
        ]
      });
    }
    const handledAmountByAccount = new Map<string, number>();
    for (const entry of memberRecoveryDeltas) {
      handledAmountByAccount.set(entry.rec.depositAccountId, (handledAmountByAccount.get(entry.rec.depositAccountId) ?? 0) + entry.delta);
    }
    for (const delta of recoveryDeltas) {
      const remaining = delta.amount - (handledAmountByAccount.get(delta.accountId) ?? 0);
      if (remaining === 0) continue;
      const account = accounts.find((a) => a.id === delta.accountId);
      const state = assetStates[delta.accountId];
      const canReflect = canReflectAccount(delta.accountId);
      const before = getAssetBalance(state) ?? 0;
      const itemId = allocRecoveryItemId(delta.accountId);
      recoveryPlanEntries.push({ itemId, depositAccountId: delta.accountId, delta: remaining, hasDualSelector: false });
      items.push({
        id: itemId,
        kind: 'recovery',
        title: account?.name ?? '계좌',
        detail: isEdit ? '받은 금액 변경' : '1/N 정산 받은 금액',
        defaultChecked: canReflect,
        amount: remaining,
        signedAmount: true,
        amountTone: 'auto',
        unavailableReason: canReflect ? undefined : '이 계좌에는 잔액을 자동 반영할 수 없어요.',
        previews: [{ accountId: delta.accountId, accountName: account?.name ?? '계좌', isCash: account?.subtype === 'cash', assetKind: account?.kind, before, delta: remaining }]
      });
    }
  } else {
    for (const delta of recoveryDeltas) {
      const account = accounts.find((a) => a.id === delta.accountId);
      const state = assetStates[delta.accountId];
      const canReflect = canReflectAccount(delta.accountId);
      const before = getAssetBalance(state) ?? 0;
      const itemId = allocRecoveryItemId(delta.accountId);
      recoveryPlanEntries.push({ itemId, depositAccountId: delta.accountId, delta: delta.amount, hasDualSelector: false });
      items.push({
        id: itemId,
        kind: 'recovery',
        title: account?.name ?? '계좌',
        detail: isEdit ? '받은 금액 변경' : '1/N 정산 받은 금액',
        defaultChecked: canReflect,
        amount: delta.amount,
        signedAmount: true,
        amountTone: 'auto',
        unavailableReason: canReflect ? undefined : '이 계좌에는 잔액을 자동 반영할 수 없어요.',
        previews: [{ accountId: delta.accountId, accountName: account?.name ?? '계좌', isCash: account?.subtype === 'cash', assetKind: account?.kind, before, delta: delta.amount }]
      });
    }
  }

  const nextStatus = savedDraft.paymentStatus;
  const description = !bodyBalancePlan
    ? undefined
    : prevStatus !== '납부 완료' && nextStatus === '납부 완료'
      ? '실제 출금이나 납부가 끝났는지 확인한 후 계좌 잔액에 반영해 주세요.'
      : prevStatus === '납부 완료' && nextStatus !== '납부 완료'
        ? '출금을 취소하거나 실제 계좌로 환불받았다면 계좌 잔액에 반영해 주세요.'
        : prevStatus === '납부 준비' && nextStatus === '납부 대기'
          ? '실제 계좌의 금액을 옮긴 후 계좌 잔액에 반영해 주세요.'
          : prevStatus === '납부 대기' && nextStatus === '납부 준비'
            ? '실제 금액을 반환 계좌로 옮겼다면 계좌 잔액에 반영하고, 추후 옮길 금액을 조정하고 싶다면 조정 금액에 반영해 주세요.'
            : '변경된 금액이나 결제 수단에 맞춰 계좌 잔액 또는 조정 금액에 반영해 주세요.';

  const resolveSelection = (selected: PendingBalanceSelection) => {
    const balanceReflections: Array<{ accountId: string; delta: number; accountVersion: string }> = [];
    const adjustmentReflections: Array<{ assetId: string; sourceAssetId?: string | null; delta: number }> = [];
    let effectiveDraft = savedDraft;

    const overrideAccountId = selected.accountOverrides['expense-body'];
    if (bodyBalancePlan && selected.balanceIds.includes('expense-body')) {
      const targetAccountId = bodyBalancePlan.editableTargetAccountId;
      const resolvedSourceId = overrideAccountId ?? targetAccountId ?? '';
      const rawAdj = isPrepareToPending && resolvedSourceId ? (adjustmentsBySourceId[resolvedSourceId] ?? 0) : 0;
      // 음수 조정(선송금 잔여분)은 거래 금액 한도까지만 상계하고, 양수 조정(부족분)은 전액 이번 송금액에 합산한다.
      const adjustmentDelta = rawAdj < 0 ? Math.min(bodyBalancePlan.amount, -rawAdj) : rawAdj > 0 ? -rawAdj : 0;
      const transferAmount = isPrepareToPending ? bodyBalancePlan.amount - adjustmentDelta : bodyBalancePlan.amount;

      if (isPrepareToPending && paymentAssetId) {
        if (transferAmount > 0 && resolvedSourceId) {
          const sourceState = assetStates[resolvedSourceId];
          const paymentState = assetStates[paymentAssetId];
          if (resolvedSourceId !== paymentAssetId) {
            if (sourceState) balanceReflections.push({ accountId: resolvedSourceId, delta: -transferAmount, accountVersion: sourceState.version });
            if (paymentState) balanceReflections.push({ accountId: paymentAssetId, delta: transferAmount, accountVersion: paymentState.version });
          }
        }
        if (adjustmentDelta !== 0 && resolvedSourceId) {
          adjustmentReflections.push({ assetId: paymentAssetId, sourceAssetId: resolvedSourceId, delta: adjustmentDelta });
        }
      } else {
        const mergedByAccount = new Map<string, number>();
        for (const delta of bodyBalancePlan.deltas) {
          const resolvedId = overrideAccountId && targetAccountId && delta.accountId === targetAccountId ? overrideAccountId : delta.accountId;
          mergedByAccount.set(resolvedId, (mergedByAccount.get(resolvedId) ?? 0) + delta.amount);
        }
        for (const [accountId, amount] of mergedByAccount.entries()) {
          if (amount === 0) continue;
          const state = assetStates[accountId];
          if (!state) continue;
          balanceReflections.push({ accountId, delta: amount, accountVersion: state.version });
        }
      }
    }

    if (bodyBalancePlan?.adjustmentDeltas && selected.adjustmentIds.includes('expense-body')) {
      const sourceAssetId = overrideAccountId ?? bodyBalancePlan.editableTargetAccountId ?? null;
      for (const adj of bodyBalancePlan.adjustmentDeltas) {
        // 송금/반환 계좌와 결제 계좌가 같으면 계좌 간 이동이 없으므로 조정 금액을 남기지 않는다.
        if (sourceAssetId === adj.assetId) continue;
        adjustmentReflections.push({ assetId: adj.assetId, sourceAssetId, delta: adj.amount });
      }
    }

    if (
      bodyBalancePlan?.syncFundingAssetOnSave &&
      overrideAccountId &&
      (selected.balanceIds.includes('expense-body') || selected.adjustmentIds.includes('expense-body'))
    ) {
      effectiveDraft = { ...savedDraft, fundingAssetId: overrideAccountId };
    }

    for (const entry of recoveryPlanEntries) {
      if (!selected.balanceIds.includes(entry.itemId)) continue;
      const selectedDepositId = entry.hasDualSelector ? (selected.accountOverrides[entry.itemId] ?? entry.depositAccountId) : entry.depositAccountId;
      const selectedSourceId = entry.hasDualSelector ? (selected.accountOverrides[`${entry.itemId}:source`] ?? entry.defaultSourceAccountId) : undefined;
      const isSameRealAccount = Boolean(selectedSourceId && selectedSourceId !== UNREGISTERED_REFLECTION_ACCOUNT_ID && selectedSourceId === selectedDepositId);
      if (!isSameRealAccount) {
        const depositState = assetStates[selectedDepositId];
        if (depositState) {
          balanceReflections.push({ accountId: selectedDepositId, delta: entry.delta, accountVersion: depositState.version });
        }
        if (entry.hasDualSelector && selectedSourceId && selectedSourceId !== UNREGISTERED_REFLECTION_ACCOUNT_ID) {
          const sourceState = assetStates[selectedSourceId];
          if (sourceState) {
            balanceReflections.push({ accountId: selectedSourceId, delta: -entry.delta, accountVersion: sourceState.version });
          }
        }
      }
      if (entry.hasDualSelector && entry.recoveryKey && selectedDepositId !== entry.depositAccountId) {
        effectiveDraft = {
          ...effectiveDraft,
          recoveries: effectiveDraft.recoveries.map((rec) => ((rec.existingId ?? rec.id) === entry.recoveryKey ? { ...rec, depositAccountId: selectedDepositId } : rec))
        };
      }
    }

    return {
      effectiveDraft,
      balanceReflections: mergeAccountBalanceDeltas(balanceReflections),
      adjustmentReflections
    };
  };

  return { items, description, resolveSelection };
};
