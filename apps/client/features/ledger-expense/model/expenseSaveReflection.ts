import { computeExpenseBodyBalanceDeltas, computeRecoveryBalanceDeltas } from './calculations';
import type { ExpenseFormDraft, ResolvedPaymentMethod } from './types';

import { getAssetBalance, type AssetStates } from '@/entities/asset';
import { formatSignedWon, mergeAccountBalanceDeltas } from '@/shared/lib';
import type { ExpenseAccountOptionDto } from '@/shared/types';
import type { BalanceReflectionItem } from '@/shared/ui';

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
  loadAdjustments
}: {
  prevDraft: ExpenseFormDraft | undefined;
  savedDraft: ExpenseFormDraft;
  methods: readonly ResolvedPaymentMethod[];
  accounts: readonly ExpenseAccountOptionDto[];
  assetStates: AssetStates;
  isEdit: boolean;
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
  const prevStatus = prevDraft?.paymentStatus ?? '납부 준비 필요';
  const isPrepareToPending = Boolean(bodyBalancePlan && prevStatus === '납부 준비 필요' && savedDraft.paymentStatus === '납부 대기' && bodyBalancePlan.deltas.length === 2);
  const paymentAssetId = selectedMethod?.paymentAssetId ?? null;
  const adjustmentsBySourceId: Record<string, number> = {};

  if (paymentAssetId && (isPrepareToPending || Boolean(bodyBalancePlan?.adjustmentDeltas?.length)) && loadAdjustments) {
    const adjustments = await loadAdjustments().catch(() => []);
    for (const adj of adjustments) {
      if (adj.assetId !== paymentAssetId || !adj.sourceAssetId) continue;
      adjustmentsBySourceId[adj.sourceAssetId] = (adjustmentsBySourceId[adj.sourceAssetId] ?? 0) + (Number(adj.amount) || 0);
    }
  }

  if (bodyBalancePlan) {
    const allReflectable = bodyBalancePlan.deltas.every((delta) => canReflectAccount(delta.accountId));
    const isTransfer = bodyBalancePlan.deltas.length > 1;
    const targetAccountId = bodyBalancePlan.editableTargetAccountId;
    const eligibleAccounts = targetAccountId
      ? accounts
          .filter((account) => account.status === 'active' && canReflectAccount(account.id) && account.id !== bodyBalancePlan.excludePaymentAccountId)
          .map((account) => ({
            accountId: account.id,
            accountName: account.name,
            before: getAssetBalance(assetStates[account.id]) ?? 0
          }))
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

  for (const delta of recoveryDeltas) {
    const account = accounts.find((a) => a.id === delta.accountId);
    const state = assetStates[delta.accountId];
    const canReflect = canReflectAccount(delta.accountId);
    const before = getAssetBalance(state) ?? 0;
    items.push({
      id: `recovery:${delta.accountId}`,
      kind: 'recovery',
      title: account?.name ?? '계좌',
      detail: isEdit ? '회수한 금액 변경' : '1/N 정산 회수 금액',
      defaultChecked: canReflect,
      amount: delta.amount,
      signedAmount: true,
      amountTone: 'auto',
      unavailableReason: canReflect ? undefined : '이 계좌에는 잔액을 자동 반영할 수 없어요.',
      previews: [{ accountId: delta.accountId, accountName: account?.name ?? '계좌', before, delta: delta.amount }]
    });
  }

  const nextStatus = savedDraft.paymentStatus;
  const description = !bodyBalancePlan
    ? undefined
    : prevStatus !== '납부 완료' && nextStatus === '납부 완료'
      ? '실제 출금이나 납부가 끝났는지 확인한 후 계좌 잔액에 반영해 주세요.'
      : prevStatus === '납부 완료' && nextStatus !== '납부 완료'
        ? '출금을 취소하거나 실제 계좌로 환불받았다면 계좌 잔액에 반영해 주세요.'
        : prevStatus === '납부 준비 필요' && nextStatus === '납부 대기'
          ? '실제 계좌의 금액을 옮긴 후 계좌 잔액에 반영해 주세요.'
          : prevStatus === '납부 대기' && nextStatus === '납부 준비 필요'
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

    for (const delta of recoveryDeltas) {
      if (!selected.balanceIds.includes(`recovery:${delta.accountId}`)) continue;
      const state = assetStates[delta.accountId];
      if (!state) continue;
      balanceReflections.push({ accountId: delta.accountId, delta: delta.amount, accountVersion: state.version });
    }

    return {
      effectiveDraft,
      balanceReflections: mergeAccountBalanceDeltas(balanceReflections),
      adjustmentReflections
    };
  };

  return { items, description, resolveSelection };
};
