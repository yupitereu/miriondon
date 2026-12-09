import type { PeriodMonthValue } from '@repo/ui-composition';

import { apiClient } from '@/shared/api';
import type {
  MonthlySettlementResponseDto,
  SettlementAccountPaymentDto,
  SettlementCardBillDto,
  SettlementCardItemDto,
  SettlementCategoryBudgetDto,
  SettlementDailyPointDto,
  SettlementIncomeEntryDto,
  SettlementMemberDto
} from '@/shared/types';

export type MonthlySettlementData = MonthlySettlementResponseDto;
export type SettlementMember = SettlementMemberDto;
export type SettlementCategoryItem = SettlementCategoryBudgetDto;
export type SettlementIncomeEntry = SettlementIncomeEntryDto;
export type SettlementAccountPayment = SettlementAccountPaymentDto;
export type SettlementCardItem = SettlementCardItemDto;
export type SettlementCardBill = SettlementCardBillDto;
export type SettlementDailyPoint = SettlementDailyPointDto;

export type CategoryBudgetItem = SettlementCategoryItem & {
  filteredSpent: number;
};

export const monthlySettlementQueryKey = (ledgerId: string, year: number, month: number) => ['settlement', 'monthly', ledgerId, year, month] as const;

export const fetchMonthlySettlement = async (ledgerId: string, year: number, month: number) =>
  (await apiClient.get<MonthlySettlementData>(`/ledgers/${ledgerId}/settlement/monthly`, { params: { year, month } })).data;

export const getSeoulCurrentPeriod = (): PeriodMonthValue => {
  const formatted = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit' }).format(new Date());
  const [y, m] = formatted.split('-').map((part) => Number.parseInt(part, 10));
  return { year: y || 2026, month: m || 1 };
};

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
  const date = new Date(period.year, month - 1, day);
  if (month < 1 || month > 12 || day < 1 || date.getMonth() !== month - 1 || month !== period.month) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  date.setHours(0, 0, 0, 0);
  return date.getTime() < today.getTime();
};
