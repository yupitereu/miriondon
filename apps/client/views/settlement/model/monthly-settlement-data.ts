import { getKstDateParts, getKstYearMonth } from '@repo/domain';
import type { PeriodMonthValue } from '@repo/ui-composition';

import { getIncomeKindLabel } from '@/features/ledger-income';
import { apiClient } from '@/shared/api';
import type {
  IncomeRecordDto,
  MonthlySettlementResponseDto,
  SettlementAccountPaymentDto,
  SettlementCardBillDto,
  SettlementCardItemDto,
  SettlementCategoryBudgetDto,
  SettlementDailyPointDto
} from '@/shared/types';

export type MonthlySettlementData = MonthlySettlementResponseDto;
export type SettlementCategoryItem = SettlementCategoryBudgetDto;
export type SettlementIncomeEntry = {
  id: string;
  ownerMemberId: string;
  kind: string;
  title: string;
  payer: string | null;
  paymentDate: string | null;
  status: IncomeRecordDto['status'];
  isFixed: boolean;
  payments: Array<{ name: string; amount: number }>;
  deductions: Array<{ name: string; amount: number }>;
};
export type SettlementAccountPayment = SettlementAccountPaymentDto;
export type SettlementCardItem = SettlementCardItemDto;
export type SettlementCardBill = SettlementCardBillDto;
export type SettlementDailyPoint = SettlementDailyPointDto;

export type CategoryBudgetItem = SettlementCategoryItem & {
  filteredSpent: number;
};

/** 선택한 구성원의 같은 날짜 누적액끼리 더한다. 거래가 없는 구성원은 합계에 영향을 주지 않는다. */
export const sumMemberDailyPoints = (series: Record<string, SettlementDailyPoint[]>, memberIds: ReadonlySet<string>) => {
  const points: SettlementDailyPoint[] = [];
  for (const id of memberIds) {
    for (const point of series[id] ?? []) {
      const total = (points[point.day - 1] ??= { day: point.day, amount: 0, consumptionAmount: 0, savingAmount: 0 });
      total.amount += point.amount;
      total.consumptionAmount += point.consumptionAmount;
      total.savingAmount += point.savingAmount;
    }
  }
  return points;
};

export const monthlySettlementQueryKey = (ledgerId: string, year: number, month: number) => ['ledgers', ledgerId, 'settlement', 'monthly', year, month] as const;

export const fetchMonthlySettlement = async (ledgerId: string, year: number, month: number) =>
  (await apiClient.get<MonthlySettlementData>(`/ledgers/${ledgerId}/settlement/monthly`, { params: { year, month } })).data;

const mapIncomeItems = (items: IncomeRecordDto['payments']) =>
  items.map(({ label, amount }) => {
    const value = amount === null ? 0 : Number(amount);
    return { name: label, amount: Number.isSafeInteger(value) ? value : 0 };
  });

export const toSettlementIncomeEntry = (income: IncomeRecordDto): SettlementIncomeEntry => ({
  id: income.id,
  ownerMemberId: income.ownerMemberId,
  kind: getIncomeKindLabel(income.incomeType),
  title: income.title,
  payer: income.payer,
  paymentDate: income.paymentDate,
  status: income.status,
  isFixed: Boolean(income.sourceRuleId),
  payments: mapIncomeItems(income.payments),
  deductions: mapIncomeItems(income.deductions)
});

export const getSeoulCurrentPeriod = getKstYearMonth;

export const addMonthsToPeriod = (period: PeriodMonthValue, delta: number): PeriodMonthValue => {
  const date = new Date(period.year, period.month - 1 + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
};

export const formatYearMonth = (period: PeriodMonthValue): string => `${period.year}.${String(period.month).padStart(2, '0')}`;

export const settlementIncomeNet = (income: SettlementIncomeEntry) =>
  income.payments.reduce((sum, payment) => sum + payment.amount, 0) - income.deductions.reduce((sum, deduction) => sum + deduction.amount, 0);

export const isBillDueDatePassed = (period: PeriodMonthValue, bill?: SettlementCardBill): boolean => {
  if (!bill) return false;
  const match = /^(\d{1,2})\.(\d{1,2})$/.exec(bill.date.trim());
  if (!match) return false;
  const month = Number(match[1]);
  const day = Number(match[2]);
  // 월말 휴일로 출금이 다음 달로 밀리면 12월 청구분의 결제 연도도 함께 넘어간다.
  const duePeriod = month === period.month ? period : addMonthsToPeriod(period, 1);
  const date = new Date(duePeriod.year, month - 1, day);
  if (month < 1 || month > 12 || day < 1 || date.getMonth() !== month - 1 || month !== duePeriod.month) return false;
  const kst = getKstDateParts();
  const today = new Date(kst.year, kst.month - 1, kst.day);
  return date.getTime() < today.getTime();
};
