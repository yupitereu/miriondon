import type { PeriodMonthValue } from '@repo/ui-composition';

import type { ExpenseOccurrenceRecordDto, LedgerMemberProfileDto, ReceivableEntryDto, ReceivableOccurrenceRecordDto, ReceivableRecordDto } from '@/shared/types';

export type ReceivableTabKey = 'waiting' | 'completed';

export const UNREGISTERED_SOURCE_ACCOUNT_ID = '__unregistered__' as const;
export const UNREGISTERED_SOURCE_ACCOUNT_LABEL = '가계부에 등록되지 않은 계좌' as const;

export type ReceivableTotals = {
  targetTotal: number;
  receivedTotal: number;
  uncollectedTotal: number;
  isCompleted: boolean;
  isPartiallyReceived: boolean;
};

export const getEntryPersonKey = (entry: Pick<ReceivableEntryDto, 'counterpartyMemberId' | 'counterpartyName'>): string =>
  entry.counterpartyMemberId ? `member:${entry.counterpartyMemberId}` : `ext:${entry.counterpartyName?.trim() || '미지정'}`;

export const getEntryDisplayName = (entry: Pick<ReceivableEntryDto, 'counterpartyMemberId' | 'counterpartyName'>, memberProfilesById: ReadonlyMap<string, LedgerMemberProfileDto>): string => {
  if (entry.counterpartyMemberId) {
    return memberProfilesById.get(entry.counterpartyMemberId)?.name ?? entry.counterpartyName?.trim() ?? '구성원';
  }
  return entry.counterpartyName?.trim() || '미지정';
};

export const getReceivableTotals = (record: Pick<ReceivableRecordDto, 'entries'>): ReceivableTotals => {
  let targetTotal = 0;
  let receivedTotal = 0;
  for (const entry of record.entries) {
    const target = Math.max(0, Number(entry.targetAmount) || 0);
    const received = Math.max(0, Math.min(target, Number(entry.receivedAmount) || 0));
    targetTotal += target;
    receivedTotal += received;
  }
  const uncollectedTotal = Math.max(0, targetTotal - receivedTotal);
  return {
    targetTotal,
    receivedTotal,
    uncollectedTotal,
    isCompleted: targetTotal > 0 && uncollectedTotal === 0,
    isPartiallyReceived: receivedTotal > 0 && uncollectedTotal > 0
  };
};

export const formatCompactYearMonthDate = (yearMonth: string, dateLabel: string): string => `${yearMonth.slice(2, 4)}.${dateLabel}`;

export const getRecordDepositAccounts = (entries: readonly ReceivableEntryDto[]): string[] => {
  const accounts = Array.from(new Set(entries.map((entry) => entry.depositAccountName.trim() || '미지정')));
  return accounts.length > 0 ? accounts : ['미지정'];
};

export const formatDepositAccountsSummary = (entries: readonly ReceivableEntryDto[]): string => {
  const accounts = getRecordDepositAccounts(entries);
  const first = accounts[0] ?? '미지정';
  if (accounts.length === 1) return first;
  return `${first} 외 ${accounts.length - 1}`;
};

export const toLocalDayStart = (date: Date): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const parseIsoLocalDate = (dateStr: string): Date => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
};

export const getRecentCompletedDateRange = (referencePeriod: PeriodMonthValue, monthsWindow = 3): { start: Date; end: Date } => {
  const zeroBased = referencePeriod.year * 12 + (referencePeriod.month - 1) - (monthsWindow - 1);
  const startYear = Math.floor(zeroBased / 12);
  const startMonth = (((zeroBased % 12) + 12) % 12) + 1;
  return {
    start: new Date(startYear, startMonth - 1, 1),
    end: new Date(referencePeriod.year, referencePeriod.month, 0)
  };
};

export const isDateWithinRecentRange = (dateStr: string, referencePeriod: PeriodMonthValue, monthsWindow = 3): boolean => {
  const range = getRecentCompletedDateRange(referencePeriod, monthsWindow);
  const ts = parseIsoLocalDate(dateStr).getTime();
  return ts >= toLocalDayStart(range.start).getTime() && ts <= toLocalDayStart(range.end).getTime();
};

export const toReceivableOccurrenceRecord = (record: ReceivableOccurrenceRecordDto): ExpenseOccurrenceRecordDto => ({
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
