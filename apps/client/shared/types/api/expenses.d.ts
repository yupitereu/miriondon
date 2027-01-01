import type { ExpenseYearEndTaxType } from "@repo/domain";

/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface ExpenseCategoryOptionDto {
  id: string;
  name: string;
  iconKey: string;
  color: number;
  status: string;
  isSavings: boolean;
}

export interface ExpenseMemberBusinessDto {
  id: string;
  name: string;
  active: boolean;
}

export interface ExpenseMemberTaxProfileDto {
  isWorker: boolean;
  isBusiness: boolean;
  isFreelancer?: boolean;
  businesses: ExpenseMemberBusinessDto[];
}

export interface ExpenseMemberOptionDto {
  id: string;
  taxProfile: ExpenseMemberTaxProfileDto | null;
}

export interface ExpenseCardOptionDto {
  id: string;
  displayName: string;
  lastFour: string;
  issuer?: string;
  plateColor?: string | null;
  plateOrientation?: 'vertical' | 'horizontal';
  cardType: "credit" | "debit";
  ownerMemberId: string;
  paymentAssetId: string;
  fundingAssetId: string;
  status: string;
  installmentRule: string | null;
  performanceRuleConfirmed: boolean;
  hasPerformanceCondition: boolean;
  exclusionText: string | null;
}

export interface ExpenseAccountOptionDto {
  id: string;
  name: string;
  ownerMemberId: string;
  kind: string;
  subtype: string;
  valuationMode: string;
  status: string;
  isPrivate?: boolean;
}

export interface ExpenseTaxFactsDto {
  taxScope?: "worker" | "freelancer" | "business";
  yearEndTaxType?: ExpenseYearEndTaxType;
  cashReceiptType?: "소득공제용" | "지출증빙용" | "미발급";
  isBusinessExpense?: boolean;
  businessId?: string;
  proofType?: "세금계산서" | "계산서" | "신용·체크카드" | "현금영수증(지출증빙)" | "간이영수증·기타";
  inputVatAmount?: string | null;
}

export interface ExpenseSplitDto {
  id: string;
  categoryId: string;
  grossAmount: string;
  discountAmount: string;
  feeAmount: string;
  receivableShare: string;
  taxFacts: ExpenseTaxFactsDto | null;
}

export interface ExpenseRecoveryDto {
  id: string;
  counterpartyMemberId: string | null;
  counterpartyName: string | null;
  targetAmount: string;
  receivedAmount: string;
  depositAccountId: string | null;
  version: string;
}

export interface ExpenseOccurrenceRecordDto {
  id: string;
  expenseId: string;
  version: string;
  expenseVersion: string;
  transactionDate: string;
  budgetMonth: string;
  scheduledOn: string | null;
  merchant: string;
  memo: string | null;
  approvedAmount: string;
  cardDiscount: string;
  discountPerformanceRule: "approved_amount" | "actual_paid" | "excluded" | null;
  cardPoints: string | null;
  prepaidAmount?: string | null;
  prepaidReceiptType?: "소득공제용" | "지출증빙용" | "미발급" | null;
  prepaidReceiptAmount?: string | null;
  cardId: string | null;
  assetId: string | null;
  ownerMemberId: string;
  userMemberId: string;
  paymentAssetId: string;
  fundingAssetId: string | null;
  status: "needs_preparation" | "pending" | "paid";
  sourceKind: "manual" | "payment_assist" | "card_file" | "standard_file" | "recurring";
  sourceRuleId: string | null;
  installmentNo: number | null;
  installmentTotalCount: number | null;
  installmentKind: "interest_free" | "interest_bearing" | null;
  installmentInitialNo: number | null;
  installmentPrincipal: string;
  installmentFee: string;
  payableAmount: string;
  installmentFixedPrincipalSum: string;
  installmentRemainingEditableCount: number;
  hasLockedSiblingRounds: boolean;
  performanceState: string | null;
  splits: ExpenseSplitDto[];
  recoveries: ExpenseRecoveryDto[];
}

export interface ExpensesMonthlyResponseDto {
  ledgerId: string;
  year: number;
  month: number;
  role: "owner" | "admin" | "member" | null;
  myMemberId: string;
  taxRecordingEnabled: boolean;
  activeInstallmentCount: number;
  categories: ExpenseCategoryOptionDto[];
  members: ExpenseMemberOptionDto[];
  cards: ExpenseCardOptionDto[];
  accounts: ExpenseAccountOptionDto[];
  expenses: ExpenseOccurrenceRecordDto[];
}

export interface ExpenseAdjustedAccountDto {
  id: string;
  balance: string;
  version: string;
}

export interface ExpenseMutationResponseDto {
  ok: boolean;
  occurrenceId: string;
  expenseId: string;
  version: string;
  adjustedAccounts: ExpenseAdjustedAccountDto[];
}

export interface ExpenseDeleteResponseDto {
  ok: boolean;
  deletedOccurrenceIds: string[];
}

/** GET /ledgers/{ledgerId}/expenses — path params */
export interface GetMonthlyExpensesParams {
  ledgerId: string;
}

/** GET /ledgers/{ledgerId}/expenses — query params */
export interface GetMonthlyExpensesQuery {
  month?: number;
  year?: number;
}

/** POST /ledgers/{ledgerId}/expenses — path params */
export interface CreateExpenseParams {
  ledgerId: string;
}

/** POST /ledgers/{ledgerId}/expenses — request body */
export interface CreateExpenseRequest {
  cardId?: string | null;
  assetId?: string | null;
  userMemberId: string;
  transactionDate: string;
  budgetMonth: string;
  merchant: string;
  memo?: string | null;
  approvedAmount: string;
  cardDiscount: string;
  discountPerformanceRule?: "approved_amount" | "actual_paid" | "excluded" | null;
  prepaidAmount?: string | null;
  prepaidReceiptType?: "소득공제용" | "지출증빙용" | "미발급" | null;
  prepaidReceiptAmount?: string | null;
  cardPoints?: string | null;
  paymentPlan: "lump_sum" | "installment";
  installmentKind?: "interest_free" | "interest_bearing";
  installmentMonths?: number;
  installmentRound?: number;
  installmentPrincipal?: string | null;
  installmentFee?: string;
  status: "needs_preparation" | "pending" | "paid";
  fundingAssetId?: string | null;
  includeInCardPerformance: boolean;
  sourceKind?: string;
  sourceRuleId?: string | null;
  splits: Record<string, unknown>[];
  recoveries: Record<string, unknown>[];
  balanceReflections?: Record<string, unknown>[];
}

/** POST /ledgers/{ledgerId}/expenses/import — path params */
export interface ImportExpensesParams {
  ledgerId: string;
}

/** POST /ledgers/{ledgerId}/expenses/import — request body */
export interface ImportExpensesRequest {
  items: ({
    id: string;
    input: {
      cardId?: string | null;
      assetId?: string | null;
      userMemberId: string;
      transactionDate: string;
      budgetMonth: string;
      merchant: string;
      memo?: string | null;
      approvedAmount: string;
      cardDiscount: string;
      discountPerformanceRule?: "approved_amount" | "actual_paid" | "excluded" | null;
      prepaidAmount?: string | null;
      prepaidReceiptType?: "소득공제용" | "지출증빙용" | "미발급" | null;
      prepaidReceiptAmount?: string | null;
      cardPoints?: string | null;
      paymentPlan: "lump_sum" | "installment";
      installmentKind?: "interest_free" | "interest_bearing";
      installmentMonths?: number;
      installmentRound?: number;
      installmentPrincipal?: string | null;
      installmentFee?: string;
      status: "needs_preparation" | "pending" | "paid";
      fundingAssetId?: string | null;
      includeInCardPerformance: boolean;
      sourceKind?: string;
      sourceRuleId?: string | null;
      splits: Record<string, unknown>[];
      recoveries: Record<string, unknown>[];
      balanceReflections?: Record<string, unknown>[];
    };
  })[];
}

/** PATCH /ledgers/{ledgerId}/expenses/{occurrenceId} — path params */
export interface UpdateExpenseParams {
  ledgerId: string;
  occurrenceId: string;
}

/** PATCH /ledgers/{ledgerId}/expenses/{occurrenceId} — request body */
export interface UpdateExpenseRequest {
  cardId?: string | null;
  assetId?: string | null;
  userMemberId: string;
  transactionDate: string;
  budgetMonth: string;
  merchant: string;
  memo?: string | null;
  approvedAmount: string;
  cardDiscount: string;
  discountPerformanceRule?: "approved_amount" | "actual_paid" | "excluded" | null;
  prepaidAmount?: string | null;
  prepaidReceiptType?: "소득공제용" | "지출증빙용" | "미발급" | null;
  prepaidReceiptAmount?: string | null;
  cardPoints?: string | null;
  paymentPlan: "lump_sum" | "installment";
  installmentKind?: "interest_free" | "interest_bearing";
  installmentMonths?: number;
  installmentRound?: number;
  installmentPrincipal?: string | null;
  installmentFee?: string;
  status: "needs_preparation" | "pending" | "paid";
  fundingAssetId?: string | null;
  includeInCardPerformance: boolean;
  splits: Record<string, unknown>[];
  recoveries: Record<string, unknown>[];
  balanceReflections?: Record<string, unknown>[];
  version: string;
}

/** DELETE /ledgers/{ledgerId}/expenses/{occurrenceId} — path params */
export interface DeleteExpenseParams {
  ledgerId: string;
  occurrenceId: string;
}

/** DELETE /ledgers/{ledgerId}/expenses/{occurrenceId} — query params */
export interface DeleteExpenseQuery {
  version?: string;
}
