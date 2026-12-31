import { getExpenseApprovedAmount, getExpenseInstallmentPrincipal, resolvePaymentMethodFromDraft } from './calculations';
import type { AccountBalanceDelta, ExpenseFormDraft, ExpenseRecoveryItem, ResolvedPaymentMethod } from './types';

export type ExpenseBodyBalancePlan = {
  detail: string;
  amount: number;
  signedAmount?: boolean;
  defaultUnchecked?: boolean;
  deltas: AccountBalanceDelta[];
  adjustmentDeltas?: Array<{ assetId: string; amount: number }>;
  editableTargetAccountId?: string;
  editableAccountLabel?: string;
  excludePaymentAccountId?: string | null;
  syncFundingAssetOnSave?: boolean;
};

const resolveExpenseBalanceMeta = (draft: ExpenseFormDraft, methods: readonly ResolvedPaymentMethod[]) => {
  const method = resolvePaymentMethodFromDraft(draft, methods);
  const isCard = method.kind === 'card';
  const isCash = method.kind === 'cash';
  const approved = getExpenseApprovedAmount(draft);
  const discount = isCard ? Math.max(0, Math.trunc(draft.cardDiscount ?? 0)) : 0;
  const actualPaid = Math.max(0, approved - discount);
  const payable =
    draft.paymentPlan === 'installment'
      ? getExpenseInstallmentPrincipal(draft) + (draft.installmentType === 'interest' ? Math.max(0, Math.trunc(draft.installmentFee ?? 0)) : 0)
      : actualPaid;
  const paymentAssetId = method.paymentAssetId;
  const fundingAssetId = draft.fundingAssetId || method.defaultFundingAssetId || null;
  const requiresTransfer = Boolean(paymentAssetId && fundingAssetId && (isCash || fundingAssetId !== paymentAssetId));
  return { isCard, status: draft.paymentStatus, payable, paymentAssetId, fundingAssetId, requiresTransfer };
};

export const computeExpenseBodyBalanceDeltas = (
  prevDraft: ExpenseFormDraft | undefined,
  nextDraft: ExpenseFormDraft,
  methods: readonly ResolvedPaymentMethod[],
  options?: { fallbackFundingAssetId?: string | null }
): ExpenseBodyBalancePlan | null => {
  const prevMeta = prevDraft ? resolveExpenseBalanceMeta(prevDraft, methods) : null;
  const nextMeta = resolveExpenseBalanceMeta(nextDraft, methods);
  const prevStatus = prevMeta?.status ?? '납부 준비';
  const nextStatus = nextMeta.status;

  const deltaByAccount = new Map<string, number>();
  const addDelta = (accountId: string | null | undefined, amount: number) => {
    if (!accountId || amount === 0) return;
    deltaByAccount.set(accountId, (deltaByAccount.get(accountId) ?? 0) + amount);
  };

  let detail = '';
  let displayAmount = -nextMeta.payable;
  let signedAmount: boolean | undefined;
  let defaultUnchecked = false;
  let adjustmentDeltas: Array<{ assetId: string; amount: number }> | undefined;
  let editableTargetAccountId: string | undefined;
  let editableAccountLabel: string | undefined;
  let excludePaymentAccountId: string | null | undefined;
  let syncFundingAssetOnSave = false;

  if (prevStatus !== '납부 완료' && nextStatus === '납부 완료') {
    addDelta(nextMeta.paymentAssetId, -nextMeta.payable);
    detail = prevDraft ? '납부 완료로 변경' : '납부 완료 지출 등록';
    displayAmount = -nextMeta.payable;
    editableTargetAccountId = nextMeta.paymentAssetId ?? undefined;
    editableAccountLabel = '출금 계좌';
  } else if (prevStatus === '납부 완료' && nextStatus !== '납부 완료' && prevMeta) {
    const revertTargetId = nextStatus === '납부 준비' ? nextMeta.fundingAssetId || prevMeta.fundingAssetId || prevMeta.paymentAssetId : prevMeta.paymentAssetId;
    addDelta(revertTargetId, prevMeta.payable);
    detail = '납부 완료 되돌림';
    displayAmount = prevMeta.payable;
    editableTargetAccountId = revertTargetId ?? undefined;
    editableAccountLabel = '반환 계좌';
    syncFundingAssetOnSave = nextStatus === '납부 준비';
  } else if (prevStatus === '납부 준비' && nextStatus === '납부 대기') {
    const rawFundingAssetId = !nextMeta.isCard && !nextDraft.fundingAssetId && prevMeta?.fundingAssetId ? prevMeta.fundingAssetId : nextMeta.fundingAssetId;
    const isSameSourceAndPayment = Boolean(nextMeta.paymentAssetId && rawFundingAssetId === nextMeta.paymentAssetId);
    const effectiveFundingAssetId = rawFundingAssetId && !isSameSourceAndPayment ? rawFundingAssetId : options?.fallbackFundingAssetId || null;
    const shouldTransfer = Boolean(nextMeta.paymentAssetId && effectiveFundingAssetId && effectiveFundingAssetId !== nextMeta.paymentAssetId);
    if (shouldTransfer) {
      addDelta(effectiveFundingAssetId, -nextMeta.payable);
      addDelta(nextMeta.paymentAssetId, nextMeta.payable);
      detail = prevDraft ? '납부 대기로 변경 (자금 이동)' : '납부 대기 지출 등록 (자금 이동)';
      displayAmount = nextMeta.payable;
      editableTargetAccountId = effectiveFundingAssetId ?? undefined;
      editableAccountLabel = '송금 계좌';
      excludePaymentAccountId = nextMeta.paymentAssetId;
      syncFundingAssetOnSave = true;
      defaultUnchecked = isSameSourceAndPayment;
    }
  } else if (prevStatus === '납부 대기' && nextStatus === '납부 준비' && prevMeta) {
    const rawRestoreFundingAssetId = !nextMeta.isCard && nextMeta.fundingAssetId ? nextMeta.fundingAssetId : prevMeta.fundingAssetId;
    const isSameSourceAndPayment = Boolean(nextMeta.paymentAssetId && rawRestoreFundingAssetId === nextMeta.paymentAssetId);
    const restoreFundingAssetId = rawRestoreFundingAssetId && !isSameSourceAndPayment ? rawRestoreFundingAssetId : options?.fallbackFundingAssetId || null;
    const shouldRestoreTransfer = Boolean(prevMeta.paymentAssetId && restoreFundingAssetId && (prevMeta.requiresTransfer || restoreFundingAssetId !== prevMeta.paymentAssetId));
    if (shouldRestoreTransfer) {
      addDelta(restoreFundingAssetId, prevMeta.payable);
      addDelta(prevMeta.paymentAssetId, -prevMeta.payable);
      if (prevMeta.paymentAssetId) {
        adjustmentDeltas = [{ assetId: prevMeta.paymentAssetId, amount: -prevMeta.payable }];
      }
      detail = '납부 준비로 되돌림';
      displayAmount = prevMeta.payable;
      editableTargetAccountId = restoreFundingAssetId ?? undefined;
      editableAccountLabel = '반환 계좌';
      excludePaymentAccountId = prevMeta.paymentAssetId;
      syncFundingAssetOnSave = true;
      defaultUnchecked = isSameSourceAndPayment;
    }
  } else if (prevStatus === '납부 대기' && nextStatus === '납부 대기' && prevMeta && (prevMeta.requiresTransfer || nextMeta.requiresTransfer)) {
    if (prevMeta.requiresTransfer) {
      addDelta(prevMeta.fundingAssetId, prevMeta.payable);
      addDelta(prevMeta.paymentAssetId, -prevMeta.payable);
    }
    if (nextMeta.requiresTransfer) {
      addDelta(nextMeta.fundingAssetId, -nextMeta.payable);
      addDelta(nextMeta.paymentAssetId, nextMeta.payable);
    }
    if (nextMeta.paymentAssetId && nextMeta.payable !== prevMeta.payable) {
      adjustmentDeltas = [{ assetId: nextMeta.paymentAssetId, amount: nextMeta.payable - prevMeta.payable }];
    }
    detail = '납부 대기 내역 변경 (자금 이동)';
    const sameTransferRoute = prevMeta.requiresTransfer && nextMeta.requiresTransfer && prevMeta.fundingAssetId === nextMeta.fundingAssetId && prevMeta.paymentAssetId === nextMeta.paymentAssetId;
    if (sameTransferRoute) {
      displayAmount = nextMeta.payable - prevMeta.payable;
      signedAmount = true;
    } else {
      displayAmount = nextMeta.payable;
    }
    if (nextMeta.requiresTransfer && nextMeta.fundingAssetId) {
      editableTargetAccountId = nextMeta.fundingAssetId;
      editableAccountLabel = '송금 계좌';
      excludePaymentAccountId = nextMeta.paymentAssetId;
      syncFundingAssetOnSave = true;
    }
  }

  const deltas = Array.from(deltaByAccount.entries())
    .filter(([, amount]) => amount !== 0)
    .map(([accountId, amount]) => ({ accountId, amount }));
  if (deltas.length === 0) return null;
  return {
    detail,
    amount: displayAmount,
    ...(signedAmount !== undefined ? { signedAmount } : {}),
    ...(defaultUnchecked ? { defaultUnchecked } : {}),
    deltas,
    ...(adjustmentDeltas ? { adjustmentDeltas } : {}),
    ...(editableTargetAccountId ? { editableTargetAccountId } : {}),
    ...(editableAccountLabel ? { editableAccountLabel } : {}),
    ...(excludePaymentAccountId !== undefined ? { excludePaymentAccountId } : {}),
    ...(syncFundingAssetOnSave ? { syncFundingAssetOnSave } : {})
  };
};

export const computeRecoveryBalanceDeltas = (prevRecoveries: readonly ExpenseRecoveryItem[], nextRecoveries: readonly ExpenseRecoveryItem[]): AccountBalanceDelta[] => {
  const balanceByAccount = new Map<string, number>();
  const accumulate = (list: readonly ExpenseRecoveryItem[], sign: 1 | -1) => {
    for (const rec of list) {
      if (!rec.depositAccountId) continue;
      const received = Math.max(0, Math.trunc(rec.receivedAmount ?? 0));
      if (received !== 0) balanceByAccount.set(rec.depositAccountId, (balanceByAccount.get(rec.depositAccountId) ?? 0) + sign * received);
    }
  };
  accumulate(prevRecoveries, -1);
  accumulate(nextRecoveries, 1);
  return Array.from(balanceByAccount.entries())
    .filter(([, amount]) => amount !== 0)
    .map(([accountId, amount]) => ({ accountId, amount }));
};
