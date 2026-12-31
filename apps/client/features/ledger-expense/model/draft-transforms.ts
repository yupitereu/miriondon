import { CARD_DISCOUNT_PERFORMANCE_RULES, EXPENSE_PAYMENT_STATUS_LABELS, getKstDateParts } from '@repo/domain';
import type { PeriodMonthValue } from '@repo/ui-composition';

import {
  buildPaymentMethodOptions,
  computeAutoBudgetMonth,
  getDefaultFundingAssetForMethod,
  getDefaultPaymentStatusForMethod,
  getExpenseApprovedAmount,
  getExpenseInstallmentPrincipal,
  resolvePaymentMethodFromDraft,
  syncExpenseSplitsDraft
} from './calculations';
import {
  formatIsoDate,
  formatMonthKey,
  fromTaxFactsDto,
  parseIsoDate,
  toInstallmentKindCode,
  toInstallmentType,
  toPaymentStatusCode,
  toTaxFactsPayload,
  type ExpenseFormContext,
  type ExpenseFormDraft,
  type ResolvedPaymentMethod
} from './types';

import type { CreateExpenseRequest, ExpenseOccurrenceRecordDto, UpdateExpenseRequest } from '@/shared/types';

export const createEmptyExpenseDraft = (viewedMonth: PeriodMonthValue, context: ExpenseFormContext, myMemberId: string): ExpenseFormDraft => {
  const methods = buildPaymentMethodOptions(context.cards, context.accounts, context.memberNamesById);
  const firstMethod = methods.find((method) => method.ownerMemberId === myMemberId) ?? methods[0];
  const defaultDay = Math.min(getKstDateParts().day, new Date(viewedMonth.year, viewedMonth.month, 0).getDate());
  const defaultDate = new Date(viewedMonth.year, viewedMonth.month - 1, defaultDay);
  const defaultStatus = firstMethod ? getDefaultPaymentStatusForMethod(firstMethod, defaultDate) : '납부 준비';
  const defaultCategoryId = context.categories.find((c) => c.status === 'active')?.id ?? context.categories[0]?.id ?? '';
  const defaultFundingId = firstMethod ? getDefaultFundingAssetForMethod(firstMethod, context.accounts) : '';

  return {
    mode: 'create',
    sourceKind: 'manual',
    sourceRuleId: null,
    viewedMonth,
    paymentAmount: null,
    cardDiscount: 0,
    discountPerformanceRule: null,
    cardPoints: 0,
    splits: [{ id: 'split-1', categoryId: defaultCategoryId, amount: null, discount: 0, installmentFee: 0 }],
    merchant: '',
    memo: '',
    paymentMethodKey: firstMethod?.key ?? '',
    transactionDate: defaultDate,
    paymentPlan: 'lump-sum',
    installmentType: 'interest-free',
    installmentMonths: 3,
    installmentRound: 1,
    installmentPrincipal: null,
    installmentFee: 0,
    userMemberId: myMemberId || firstMethod?.ownerMemberId || '',
    paymentStatus: defaultStatus,
    fundingAssetId: defaultFundingId,
    includeInCardPerformance: true,
    recoveries: []
  };
};

export const toExpenseFormDraft = (record: ExpenseOccurrenceRecordDto, viewedMonth: PeriodMonthValue): ExpenseFormDraft => {
  const statusLabel = EXPENSE_PAYMENT_STATUS_LABELS[record.status];
  const isInstallment = record.installmentNo !== null;
  const isInstallmentPayoff = typeof record.installmentTotalCount === 'number' && record.installmentTotalCount >= 2 && record.installmentNo === null;
  const splitGrossTotal = record.splits.reduce((sum, split) => sum + (Number(split.grossAmount) || 0), 0);
  const splitFeeTotal = record.splits.reduce((sum, split) => sum + (Number(split.feeAmount) || 0), 0);
  const splitDiscountTotal = record.splits.reduce((sum, split) => sum + (Number(split.discountAmount) || 0), 0);
  const firstTax = record.splits.map((s) => fromTaxFactsDto(s.taxFacts)).find(Boolean);
  return {
    id: record.id,
    expenseId: record.expenseId,
    version: record.version,
    mode: 'edit',
    initialPaymentStatus: statusLabel,
    initialPaymentStatusCode: record.status,
    isFixedExpenseGenerated: record.sourceKind === 'recurring',
    sourceKind: record.sourceKind,
    sourceRuleId: record.sourceRuleId,
    viewedMonth,
    paymentAmount: isInstallmentPayoff && record.splits.length > 0 ? splitGrossTotal + splitFeeTotal : Number(record.approvedAmount),
    cardDiscount: record.splits.length > 0 ? splitDiscountTotal : isInstallment && record.installmentNo !== 1 ? 0 : Number(record.cardDiscount),
    discountPerformanceRule: record.discountPerformanceRule,
    ...toPrepaidDraft(record),
    cardPoints: record.cardPoints !== null ? Number(record.cardPoints) : null,
    splits: record.splits.map((split) => ({
      id: split.id,
      categoryId: split.categoryId,
      amount: Number(split.grossAmount) + (isInstallmentPayoff ? Number(split.feeAmount) || 0 : 0),
      discount: Number(split.discountAmount),
      installmentFee: isInstallmentPayoff ? 0 : Number(split.feeAmount),
      taxFacts: fromTaxFactsDto(split.taxFacts)
    })),
    merchant: record.merchant,
    memo: record.memo ?? '',
    paymentMethodKey: record.cardId ? `card:${record.cardId}` : `asset:${record.assetId ?? ''}`,
    transactionDate: parseIsoDate(record.transactionDate),
    paymentPlan: isInstallment ? 'installment' : 'lump-sum',
    installmentType: toInstallmentType(record.installmentKind),
    installmentMonths: record.installmentTotalCount ?? 3,
    installmentRound: record.installmentNo ?? 1,
    installmentPrincipal: isInstallment ? Number(record.installmentPrincipal) : null,
    installmentFee: Number(record.installmentFee),
    initialInstallmentRound: record.installmentNo ?? undefined,
    initialTransactionDate: record.transactionDate,
    initialBudgetMonth: record.budgetMonth,
    installmentStartNo: record.installmentInitialNo ?? undefined,
    hasLockedSiblingRounds: record.hasLockedSiblingRounds,
    installmentFixedPrincipalSum: Number(record.installmentFixedPrincipalSum),
    installmentRemainingEditableCount: record.installmentRemainingEditableCount,
    userMemberId: record.userMemberId,
    paymentStatus: statusLabel,
    fundingAssetId: record.fundingAssetId ?? '',
    includeInCardPerformance: record.performanceState !== 'excluded',
    recoveries: record.recoveries.map((rec) => ({
      id: rec.id,
      existingId: rec.id,
      counterpartyMemberId: rec.counterpartyMemberId,
      counterpartyName: rec.counterpartyName ?? '',
      isCustomPerson: !rec.counterpartyMemberId,
      targetAmount: Number(rec.targetAmount),
      receivedAmount: Number(rec.receivedAmount),
      depositAccountId: rec.depositAccountId ?? ''
    })),
    taxInfo: firstTax
  };
};

type PrepaidKeys = 'prepaidAmount' | 'prepaidReceiptType' | 'prepaidReceiptAmount';

export const toPrepaidDraft = (record: Pick<CreateExpenseRequest, PrepaidKeys>) => ({
  prepaidAmount: record.prepaidAmount == null ? null : Number(record.prepaidAmount),
  prepaidReceiptType: record.prepaidReceiptType ?? null,
  prepaidReceiptAmount: record.prepaidReceiptAmount == null ? null : Number(record.prepaidReceiptAmount)
});

export const toPrepaidPayload = (draft: Pick<ExpenseFormDraft, PrepaidKeys>) => ({
  prepaidAmount: draft.prepaidAmount ? String(draft.prepaidAmount) : null,
  prepaidReceiptType: draft.prepaidAmount ? (draft.prepaidReceiptType ?? null) : null,
  prepaidReceiptAmount: draft.prepaidAmount && draft.prepaidReceiptType !== '미발급' && draft.prepaidReceiptAmount ? String(draft.prepaidReceiptAmount) : null
});

export const toExpenseMutationPayload = (
  draft: ExpenseFormDraft,
  methods: readonly ResolvedPaymentMethod[],
  balanceReflections: readonly { accountId: string; delta: number; accountVersion: string }[],
  adjustmentReflections: readonly { assetId: string; sourceAssetId?: string | null; delta: number }[] = []
): CreateExpenseRequest | UpdateExpenseRequest => {
  const method = resolvePaymentMethodFromDraft(draft, methods);
  const isCard = method.kind === 'card';
  const isInstallment = draft.paymentPlan === 'installment';
  const transactionDate = formatIsoDate(draft.transactionDate);
  const budgetMonth = formatMonthKey(computeAutoBudgetMonth(draft).period);
  const statusCode = toPaymentStatusCode(draft.paymentStatus);
  const taxFacts = toTaxFactsPayload(draft.taxInfo);

  const syncedDraft = syncExpenseSplitsDraft(draft, methods);
  const installmentPrincipal = isInstallment ? getExpenseInstallmentPrincipal(syncedDraft) : 0;

  const base: CreateExpenseRequest = {
    cardId: method.cardId,
    assetId: method.assetId,
    userMemberId: draft.userMemberId,
    transactionDate,
    budgetMonth,
    merchant: draft.merchant.trim(),
    memo: draft.memo.trim() ? draft.memo.trim() : null,
    approvedAmount: String(getExpenseApprovedAmount(syncedDraft)),
    cardDiscount: String(isCard ? Math.max(0, Math.trunc(draft.cardDiscount ?? 0)) : 0),
    discountPerformanceRule: isCard && (draft.cardDiscount ?? 0) > 0 ? (draft.includeInCardPerformance ? draft.discountPerformanceRule : CARD_DISCOUNT_PERFORMANCE_RULES.EXCLUDED) : null,
    ...toPrepaidPayload(draft),
    cardPoints: isCard && draft.cardPoints != null ? String(Math.max(0, Math.trunc(draft.cardPoints))) : null,
    paymentPlan: isInstallment ? 'installment' : 'lump_sum',
    ...(isInstallment
      ? {
          installmentKind: toInstallmentKindCode(draft.installmentType),
          installmentMonths: Math.max(2, Math.min(120, Math.trunc(draft.installmentMonths ?? 3))),
          installmentRound: Math.max(1, Math.trunc(draft.installmentRound ?? 1)),
          installmentPrincipal: String(installmentPrincipal),
          installmentFee: String(draft.installmentType === 'interest' ? Math.max(0, Math.trunc(draft.installmentFee ?? 0)) : 0)
        }
      : {}),
    status: statusCode,
    fundingAssetId: draft.fundingAssetId || method.defaultFundingAssetId || null,
    includeInCardPerformance: isCard ? draft.includeInCardPerformance : false,
    sourceKind: draft.sourceKind,
    sourceRuleId: draft.sourceRuleId,
    splits: syncedDraft.splits.map((split, index) => ({
      categoryId: split.categoryId,
      grossAmount: String(Math.max(0, Math.trunc(split.amount ?? 0))),
      discountAmount: String(isCard ? Math.max(0, Math.trunc(split.discount ?? 0)) : 0),
      feeAmount: String(isCard && isInstallment && draft.installmentType === 'interest' ? Math.max(0, Math.trunc(split.installmentFee ?? 0)) : 0),
      ...(index === 0 && taxFacts ? { taxFacts } : {})
    })),
    recoveries: draft.recoveries.map((rec) => ({
      ...(rec.existingId ? { id: rec.existingId } : {}),
      counterpartyMemberId: rec.counterpartyMemberId,
      counterpartyName: rec.counterpartyMemberId ? null : rec.counterpartyName.trim(),
      targetAmount: String(Math.max(0, Math.trunc(rec.targetAmount ?? 0))),
      receivedAmount: String(Math.max(0, Math.trunc(rec.receivedAmount ?? 0))),
      depositAccountId: rec.depositAccountId || null
    })),
    ...(balanceReflections.length > 0
      ? {
          balanceReflections: balanceReflections.map((item) => ({
            accountId: item.accountId,
            delta: String(Math.trunc(item.delta)),
            accountVersion: item.accountVersion
          }))
        }
      : {}),
    ...(adjustmentReflections.length > 0
      ? {
          adjustmentReflections: adjustmentReflections.map((item) => ({
            assetId: item.assetId,
            ...(item.sourceAssetId !== undefined ? { sourceAssetId: item.sourceAssetId } : {}),
            delta: String(Math.trunc(item.delta))
          }))
        }
      : {})
  };

  if (draft.mode === 'edit' && draft.version) {
    return { ...base, version: draft.version } satisfies UpdateExpenseRequest;
  }
  return base;
};

/** AI 지출 수정 제안(단일 필드 델타)을 기존 지출 초안에 안전하게 병합할 부분 패치를 생성한다. */
export const applyExpenseAssistantPatch = (original: ExpenseFormDraft, patch: { field?: string | null; value?: string | null; mode?: string | null }): Partial<ExpenseFormDraft> | undefined => {
  const { field, value, mode } = patch;
  if (!value) return undefined;
  return {
    ...(field === 'cardPoints' && original.paymentMethodKey.startsWith('card:') && (!mode || mode === 'set') && /^\d{1,15}$/.test(value) ? { cardPoints: Number(value) } : {}),
    ...(field === 'name' ? { merchant: value } : {}),
    ...(field === 'memo' ? { memo: value } : {}),
    ...(field === 'cardId' || field === 'assetId' ? { paymentMethodKey: (field === 'cardId' ? 'card:' : 'asset:') + value } : {}),
    ...(field === 'categoryId' && original.splits.length === 1 ? { splits: original.splits.map((split) => ({ ...split, categoryId: value })) } : {}),
    ...(field === 'amount' && mode === 'set' && original.paymentPlan !== 'installment' && original.splits.length === 1 && /^\d{1,15}$/.test(value)
      ? { paymentAmount: Number(value), splits: original.splits.map((split) => ({ ...split, amount: Number(value) })) }
      : {})
  };
};
