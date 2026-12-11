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
  status: IncomeRecordDto['status'];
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
  status: income.status,
  payments: mapIncomeItems(income.payments),
  deductions: mapIncomeItems(income.deductions)
});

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
