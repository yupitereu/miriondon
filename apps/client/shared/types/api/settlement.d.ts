/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface LedgerMonthKeysDto {
  createdMonthKeys: string[];
}

export interface SettlementMonthPreviewDto {
  previous: boolean;
  incomeCount: number;
  expenseCount: number;
  installmentCount: number;
  previewToken: string;
}

export interface SettlementMonthSaveDto {
  ok: boolean;
  firstMonthChanged: boolean;
}

export interface SettlementMonthDeletePreviewDto {
  manualExpenseCount: number;
  manualIncomeCount: number;
  recurringExpenseCount: number;
  recurringIncomeCount: number;
  installmentCount: number;
}

export interface SettlementMonthDeleteDto {
  ok: boolean;
}

export interface SettlementIncomeAmountsDto {
  payments: number;
  deductions: number;
  net: number;
  paymentCount: number;
  deductionCount: number;
}

export interface SettlementExpenseStructureAmountsDto {
  fixedSpent: number;
  variableSpent: number;
  installmentSpent: number;
}

export interface SettlementExpenseStructureDto {
  fixedSpent: number;
  variableSpent: number;
  installmentSpent: number;
  byMemberId: Record<string, SettlementExpenseStructureAmountsDto>;
}

export interface SettlementInitialCarryoverCategoryDto {
  id: string;
  name: string;
  amount: number | null;
}

export interface SettlementInitialCarryoverDto {
  monthId: string;
  categories: SettlementInitialCarryoverCategoryDto[];
}

export interface SettlementCategoryBudgetDto {
  id: string;
  name: string;
  nature: "consumption" | "saving";
  color?: number;
  iconKey?: string;
  budget: number;
  defaultBudget: number;
  carryOver: number;
  spent: number;
  spentByMemberId: Record<string, number>;
}

export interface SettlementDailyPointDto {
  day: number;
  amount: number;
  consumptionAmount: number;
  savingAmount: number;
}

export interface SettlementAccountPaymentItemDto {
  id: string;
  name: string;
  amount: number;
  date: string;
  kind: "card" | "transfer";
}

export interface SettlementAccountPaymentDto {
  accountId: string;
  accountName: string;
  ownerMemberId: string;
  totalDue: number;
  previousMonthUnpaid: number;
  previousMonthEntries: SettlementAccountPaymentItemDto[];
  entries: SettlementAccountPaymentItemDto[];
}

export interface SettlementCardBillDto {
  monthKey: string;
  amount: number;
  date: string;
  usagePeriod: string;
}

export interface SettlementCardMerchantBenefitDto {
  merchant: string;
  discount: number;
  points: number;
}

export interface SettlementCardPerformanceItemDto {
  planned?: boolean;
  occurrenceId: string;
  transactionDate: string;
  merchant: string;
  payableAmount: number;
  performanceAmount: number;
}

export interface SettlementCardAppliedRuleDto {
  title: string;
  basisLabel: string;
  amount: number | null;
}

export interface SettlementCardBenefitDto {
  name: string;
  limit: string;
}

export interface SettlementCardTierDto {
  step: number;
  threshold: number;
  benefits: SettlementCardBenefitDto[];
}

export interface SettlementCardRuleDto {
  id: string;
  title: string;
  periodCaption?: string;
  isNoCondition?: boolean;
  applied?: SettlementCardAppliedRuleDto;
  amountThroughToday?: number | null;
  currentAmount: number | null;
  tiers: SettlementCardTierDto[];
}

export interface SettlementCardItemDto {
  id: string;
  name: string;
  issuer: string;
  lastFour: string;
  plateColor?: string | null;
  plateOrientation?: "vertical" | "horizontal";
  plateLabel?: string | null;
  cardType: "credit" | "debit";
  ownerMemberId: string;
  needsReview: boolean;
  officialUrl?: string;
  benefitDescription?: string | null;
  currentPerformance: number | null;
  previousPerformance: number | null;
  bills: SettlementCardBillDto[];
  merchantBenefits: SettlementCardMerchantBenefitDto[];
  performanceItems: SettlementCardPerformanceItemDto[];
  rules: SettlementCardRuleDto[];
  tiers: SettlementCardTierDto[];
}

export interface SettlementOnboardingStateDto {
  checkedSteps: string[];
  dismissedAt: string | null;
}

export interface MonthlySettlementResponseDto {
  year: number;
  month: number;
  hasMonthBudgets: boolean;
  activeCategoryCount: number;
  createdMonths: number[];
  initialCarryover: SettlementInitialCarryoverDto | null;
  categories: SettlementCategoryBudgetDto[];
  incomeByMemberId: Record<string, SettlementIncomeAmountsDto>;
  previousMonthIncomeByMemberId: Record<string, number>;
  previousMonthExpenseByCategoryAndMember: Record<string, Record<string, number>>;
  dailyCumulativeCurrent: SettlementDailyPointDto[];
  dailyCumulativePrevious: SettlementDailyPointDto[];
  dailyCumulativeCurrentByMemberId: Record<string, SettlementDailyPointDto[]>;
  dailyCumulativePreviousByMemberId: Record<string, SettlementDailyPointDto[]>;
  plannedSpent: number;
  expenseCount?: number;
  expenseCountByMemberId?: Record<string, number>;
  expenseStructure: SettlementExpenseStructureDto;
  referenceDay: number;
  accountPayments: SettlementAccountPaymentDto[];
  cards: SettlementCardItemDto[];
  onboarding: SettlementOnboardingStateDto;
}

export interface SettlementMonthlyIncomeTotalsDto {
  month: number;
  byMemberId: Record<string, SettlementIncomeAmountsDto>;
}

export interface AnnualSettlementCategoryDto {
  id: string;
  name: string;
  nature: "consumption" | "saving";
  color?: number;
  iconKey?: string;
}

export interface AnnualSettlementBudgetItemDto {
  month: number;
  categoryId: string;
  amount: number;
  initialCarry: number;
}

export interface AnnualSettlementCategoryTotalDto {
  categoryId: string;
  budget: number;
  expense: number;
  expenseByMemberId: Record<string, number>;
}

export interface AnnualSettlementExpenseItemDto {
  month: number;
  categoryId: string;
  ownerMemberId: string;
  amount: number;
}

export interface SettlementIncomeLineDto {
  name: string;
  amount: number;
}

export interface AnnualSettlementIncomeItemDto {
  id: string;
  month: number;
  ownerMemberId: string;
  kind: string;
  payer?: string | null;
  status: "received" | "pending";
  isFixed: boolean;
  payments: SettlementIncomeLineDto[];
  deductions: SettlementIncomeLineDto[];
}

export interface AnnualSettlementPreviousIncomeTotalDto {
  month: number;
  ownerMemberId: string;
  kind: string;
  net: number;
}

export interface AnnualSettlementResponseDto {
  year: number;
  availableYears: number[];
  remainingAsOfMonth: number | null;
  createdMonths: number[];
  categories: AnnualSettlementCategoryDto[];
  budgets: AnnualSettlementBudgetItemDto[];
  annualTotals: AnnualSettlementCategoryTotalDto[];
  expenses: AnnualSettlementExpenseItemDto[];
  expenseStructure: SettlementExpenseStructureDto;
  incomes: AnnualSettlementIncomeItemDto[];
  monthlyIncomeTotals: SettlementMonthlyIncomeTotalsDto[];
  previousYearExpenses: AnnualSettlementExpenseItemDto[];
  previousYearIncomes: AnnualSettlementPreviousIncomeTotalDto[];
  previousYearMonthlyIncomeTotals: SettlementMonthlyIncomeTotalsDto[];
  hasCards: boolean;
  hasMonthBudgets: boolean;
  onboarding: SettlementOnboardingStateDto;
}

export interface SettlementFixedExpenseRuleDto {
  id: string;
  title: string;
  day: number;
  amount: number;
  discountAmount: number;
  monthlyAmount: number;
}

export interface SettlementFixedExpensesResponseDto {
  rules: SettlementFixedExpenseRuleDto[];
}

export interface SettlementInitialCarryoverChangeDto {
  categoryId: string;
  amount: number;
  previousAmount: number | null;
}

export interface UpdateInitialCarryoversRequestDto {
  monthId: string;
  carryovers: SettlementInitialCarryoverChangeDto[];
}

export interface SettlementOkDto {
  ok: boolean;
}

/** GET /ledgers/{ledgerId}/settlement/months — path params */
export interface GetLedgerMonthKeysParams {
  ledgerId: string;
}

/** POST /ledgers/{ledgerId}/settlement/months — path params */
export interface CreateSettlementMonthParams {
  ledgerId: string;
}

/** POST /ledgers/{ledgerId}/settlement/months — request body */
export interface CreateSettlementMonthRequest {
  year: number;
  month: number;
  previewToken?: string;
}

/** DELETE /ledgers/{ledgerId}/settlement/months — path params */
export interface DeleteSettlementMonthParams {
  ledgerId: string;
}

/** DELETE /ledgers/{ledgerId}/settlement/months — query params */
export interface DeleteSettlementMonthQuery {
  month: number;
  year: number;
}

/** GET /ledgers/{ledgerId}/settlement/months/preview — path params */
export interface PreviewSettlementMonthParams {
  ledgerId: string;
}

/** GET /ledgers/{ledgerId}/settlement/months/preview — query params */
export interface PreviewSettlementMonthQuery {
  month: number;
  year: number;
}

/** GET /ledgers/{ledgerId}/settlement/months/delete-preview — path params */
export interface PreviewDeleteSettlementMonthParams {
  ledgerId: string;
}

/** GET /ledgers/{ledgerId}/settlement/months/delete-preview — query params */
export interface PreviewDeleteSettlementMonthQuery {
  month: number;
  year: number;
}

/** GET /ledgers/{ledgerId}/settlement/monthly — path params */
export interface GetMonthlySettlementParams {
  ledgerId: string;
}

/** GET /ledgers/{ledgerId}/settlement/monthly — query params */
export interface GetMonthlySettlementQuery {
  month?: number;
  year?: number;
}

/** GET /ledgers/{ledgerId}/settlement/annual — path params */
export interface GetAnnualSettlementParams {
  ledgerId: string;
}

/** GET /ledgers/{ledgerId}/settlement/annual — query params */
export interface GetAnnualSettlementQuery {
  year?: number;
}

/** GET /ledgers/{ledgerId}/settlement/annual/fixed-expenses — path params */
export interface GetAnnualSettlementFixedExpensesParams {
  ledgerId: string;
}

/** PATCH /ledgers/{ledgerId}/settlement/monthly/budgets — path params */
export interface UpdateMonthlyBudgetsParams {
  ledgerId: string;
}

/** PATCH /ledgers/{ledgerId}/settlement/monthly/budgets — request body */
export interface UpdateMonthlyBudgetsRequest {
  year: number;
  month: number;
  budgets: {
    categoryId: string;
    amount: number;
  }[];
}

/** PATCH /ledgers/{ledgerId}/settlement/monthly/initial-carryovers — path params */
export interface UpdateInitialCarryoversParams {
  ledgerId: string;
}

/** PATCH /ledgers/{ledgerId}/settlement/onboarding — path params */
export interface UpdateSettlementOnboardingGuideParams {
  ledgerId: string;
}

/** PATCH /ledgers/{ledgerId}/settlement/onboarding — request body */
export interface UpdateSettlementOnboardingGuideRequest {
  checkedSteps?: ("members" | "cards" | "fixed" | "budget")[];
  dismissed?: boolean;
}
