import type { PeriodMonthValue } from '@repo/ui-composition';

import type { ExpenseOccurrenceRecordDto, InstallmentPlanDto, InstallmentRoundDto, InstallmentRoundRecordDto } from '@/shared/types';

export type InstallmentTabKey = 'active' | 'completed';

export type InstallmentPlanSummary = {
  rounds: InstallmentRoundDto[];
  remainingRounds: InstallmentRoundDto[];
  remainingRegularRounds: InstallmentRoundDto[];
  prepayableRounds: InstallmentRoundDto[];
  remainingAmount: number;
  remainingPrincipal: number;
  paidRounds: InstallmentRoundDto[];
  paidAmount: number;
  hasWaitingRound: boolean;
  hasBeforeRound: boolean;
  hasRecoveryOnUnpaid: boolean;
};

export type DateRangeValue = {
  start: Date | null;
  end: Date | null;
};

export const addMonthsToPeriod = (ym: PeriodMonthValue, delta: number): PeriodMonthValue => {
  const zeroBased = ym.year * 12 + (ym.month - 1) + delta;
  return {
    year: Math.floor(zeroBased / 12),
    month: (((zeroBased % 12) + 12) % 12) + 1
  };
};

export const toLocalDayStart = (date: Date): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const parseIsoLocalDate = (dateStr: string): Date => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
};

export const shiftDateByMonths = (date: Date, months: number): Date => {
  const totalMonths = date.getFullYear() * 12 + date.getMonth() + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  return new Date(targetYear, targetMonth, Math.min(date.getDate(), lastDayOfTargetMonth));
};

export const getRecentMonthsDateRange = (referencePeriod: PeriodMonthValue, monthsWindow = 3): DateRangeValue => {
  const startMonth = addMonthsToPeriod(referencePeriod, -(monthsWindow - 1));
  return {
    start: new Date(startMonth.year, startMonth.month - 1, 1),
    end: new Date(referencePeriod.year, referencePeriod.month, 0)
  };
};

export const isDateWithinRange = (date: Date, range: DateRangeValue): boolean => {
  const startTs = range.start ? toLocalDayStart(range.start).getTime() : null;
  const endTs = range.end ? toLocalDayStart(range.end).getTime() : null;
  if (startTs === null && endTs === null) return true;
  const targetTs = toLocalDayStart(date).getTime();
  if (startTs !== null && targetTs < startTs) return false;
  if (endTs !== null && targetTs > endTs) return false;
  return true;
};

export const isSameDateRange = (a: DateRangeValue, b: DateRangeValue): boolean => {
  const aStart = a.start ? toLocalDayStart(a.start).getTime() : null;
  const bStart = b.start ? toLocalDayStart(b.start).getTime() : null;
  const aEnd = a.end ? toLocalDayStart(a.end).getTime() : null;
  const bEnd = b.end ? toLocalDayStart(b.end).getTime() : null;
  return aStart === bStart && aEnd === bEnd;
};

const formatYmdDot = (date: Date): string => `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;

export const formatDateRangeLabel = (range: DateRangeValue): string => {
  if (range.start && range.end) return `${formatYmdDot(range.start)} ~ ${formatYmdDot(range.end)}`;
  if (range.start) return `${formatYmdDot(range.start)} 이후`;
  if (range.end) return `${formatYmdDot(range.end)} 이전`;
  return '전체 기간';
};

export const computeInstallmentPlanSummary = (plan: InstallmentPlanDto): InstallmentPlanSummary => {
  const rounds = [...plan.rounds].sort((a, b) => a.roundNumber - b.roundNumber || a.dueDate.localeCompare(b.dueDate));
  const remainingRounds = rounds.filter((r) => r.status !== 'paid');
  const remainingRegularRounds = remainingRounds.filter((r) => !r.isPayoffRound);
  const prepayableRounds = remainingRegularRounds.filter((r) => r.status === 'needs_preparation' && !r.hasRecovery && (Number(r.recoveryAmount) || 0) === 0);
  const paidRounds = rounds.filter((r) => r.status === 'paid');

  return {
    rounds,
    remainingRounds,
    remainingRegularRounds,
    prepayableRounds,
    remainingAmount: remainingRounds.reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    remainingPrincipal: remainingRounds.reduce((sum, r) => sum + (Number(r.basePrincipal) || 0), 0),
    paidRounds,
    paidAmount: paidRounds.reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
    hasWaitingRound: remainingRounds.some((r) => r.status === 'pending'),
    hasBeforeRound: remainingRounds.some((r) => r.status === 'needs_preparation'),
    hasRecoveryOnUnpaid: remainingRounds.some((r) => r.hasRecovery || (Number(r.recoveryAmount) || 0) > 0)
  };
};

export const getInstallmentCompletedDate = (plan: InstallmentPlanDto): Date => {
  if (plan.completedDate) {
    return parseIsoLocalDate(plan.completedDate);
  }
  const latestRound = [...plan.rounds].sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0];
  return parseIsoLocalDate(latestRound?.dueDate ?? plan.approvalDate);
};

export const toExpenseOccurrenceRecord = (record: InstallmentRoundRecordDto): ExpenseOccurrenceRecordDto => ({
  id: record.id,
  expenseId: record.expenseId,
  version: record.version,
  expenseVersion: record.expenseVersion,
  transactionDate: record.transactionDate,
  budgetMonth: record.budgetMonth,
  scheduledOn: record.scheduledOn ?? null,
  merchant: record.merchant,
  memo: record.memo ?? null,
  approvedAmount: record.approvedAmount,
  cardDiscount: record.cardDiscount,
  discountPerformanceRule: record.discountPerformanceRule ?? null,
  prepaidAmount: record.prepaidAmount,
  prepaidReceiptType: record.prepaidReceiptType,
  prepaidReceiptAmount: record.prepaidReceiptAmount,
  cardPoints: record.cardPoints ?? null,
  cardId: record.cardId ?? null,
  assetId: record.assetId ?? null,
  ownerMemberId: record.ownerMemberId,
  userMemberId: record.userMemberId,
  paymentAssetId: record.paymentAssetId,
  fundingAssetId: record.fundingAssetId ?? null,
  status: record.status,
  sourceKind: record.sourceKind,
  sourceRuleId: record.sourceRuleId ?? null,
  installmentNo: record.installmentNo ?? null,
  installmentTotalCount: record.installmentTotalCount ?? null,
  installmentKind: record.installmentKind ?? null,
  installmentInitialNo: record.installmentInitialNo ?? null,
  installmentPrincipal: record.installmentPrincipal,
  installmentFee: record.installmentFee,
  payableAmount: record.payableAmount,
  installmentFixedPrincipalSum: record.installmentFixedPrincipalSum,
  installmentRemainingEditableCount: record.installmentRemainingEditableCount,
  hasLockedSiblingRounds: record.hasLockedSiblingRounds,
  performanceState: record.performanceState ?? null,
  splits: record.splits.map((s) => ({
    id: s.id,
    categoryId: s.categoryId,
    grossAmount: s.grossAmount,
    discountAmount: s.discountAmount,
    feeAmount: s.feeAmount,
    receivableShare: s.receivableShare,
    taxFacts: s.taxFacts ?? null
  })),
  recoveries: record.recoveries.map((r) => ({
    id: r.id,
    counterpartyMemberId: r.counterpartyMemberId ?? null,
    counterpartyName: r.counterpartyName ?? null,
    targetAmount: r.targetAmount,
    receivedAmount: r.receivedAmount,
    depositAccountId: r.depositAccountId ?? null,
    version: r.version
  }))
});
