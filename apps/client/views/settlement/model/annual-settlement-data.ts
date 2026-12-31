import { apiClient } from '@/shared/api';
import type {
  AnnualSettlementBudgetItemDto,
  AnnualSettlementCategoryDto,
  AnnualSettlementExpenseItemDto,
  AnnualSettlementIncomeItemDto,
  AnnualSettlementResponseDto,
  SettlementFixedExpensesResponseDto
} from '@/shared/types';

export type AnnualSettlementData = AnnualSettlementResponseDto;
export type AnnualSettlementCategory = AnnualSettlementCategoryDto;
export type AnnualSettlementBudgetItem = AnnualSettlementBudgetItemDto;
export type AnnualSettlementExpenseItem = AnnualSettlementExpenseItemDto;
export type AnnualSettlementIncomeItem = AnnualSettlementIncomeItemDto;

/** 연간 결산 React Query 키를 생성한다. */
export const annualSettlementQueryKey = (ledgerId: string, year: number) => ['ledgers', ledgerId, 'settlement', 'annual', year] as const;

/** 지정 연도의 가계부 연간 결산(예산·지출·수입·전년 비교) 데이터를 조회한다. */
export const fetchAnnualSettlement = async (ledgerId: string, year: number) => (await apiClient.get<AnnualSettlementData>(`/ledgers/${ledgerId}/settlement/annual`, { params: { year } })).data;

/** 연간 고정 지출 시뮬레이션용 활성 규칙만 조회한다. */
export const fetchAnnualFixedExpenses = async (ledgerId: string) => (await apiClient.get<SettlementFixedExpensesResponseDto>(`/ledgers/${ledgerId}/settlement/annual/fixed-expenses`)).data;

export const annualIncomePaymentsTotal = (income: AnnualSettlementIncomeItem) => income.payments.reduce((sum, line) => sum + line.amount, 0);

export const annualIncomeDeductionsTotal = (income: AnnualSettlementIncomeItem) => income.deductions.reduce((sum, line) => sum + line.amount, 0);

/** 지급액 합계에서 공제액 합계를 뺀 연간 수입 실수령액을 계산한다. */
export const annualIncomeNet = (income: AnnualSettlementIncomeItem) => annualIncomePaymentsTotal(income) - annualIncomeDeductionsTotal(income);
