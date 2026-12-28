import type { ExpenseYearEndTaxType } from "@repo/domain";

/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface InstallmentRoundTaxFactsDto {
  taxScope?: "worker" | "business";
  yearEndTaxType?: ExpenseYearEndTaxType;
  cashReceiptType?: "소득공제용" | "지출증빙용" | "미발급";
  isBusinessExpense?: boolean;
  businessId?: string;
  proofType?: "세금계산서" | "계산서" | "신용·체크카드" | "현금영수증(지출증빙)" | "간이영수증·기타";
  inputVatAmount?: string | null;
}

export interface InstallmentRoundSplitDto {
  id: string;
  categoryId: string;
  grossAmount: string;
  discountAmount: string;
  feeAmount: string;
  receivableShare: string;
  taxFacts?: InstallmentRoundTaxFactsDto | null;
}

export interface InstallmentRoundRecoveryDto {
  id: string;
  counterpartyMemberId?: string | null;
  counterpartyName?: string | null;
  targetAmount: string;
  receivedAmount: string;
  depositAccountId?: string | null;
  version: string;
}

export interface InstallmentRoundRecordDto {
  id: string;
  expenseId: string;
  version: string;
  expenseVersion: string;
  transactionDate: string;
  budgetMonth: string;
  scheduledOn?: string | null;
  merchant: string;
  memo?: string | null;
  approvedAmount: string;
  cardDiscount: string;
  discountPerformanceRule?: "approved_amount" | "actual_paid" | "excluded" | null;
  cardPoints?: string | null;
  prepaidAmount?: string | null;
  prepaidReceiptType?: "소득공제용" | "지출증빙용" | "미발급" | null;
  prepaidReceiptAmount?: string | null;
  cardId?: string | null;
  assetId?: string | null;
  ownerMemberId: string;
  userMemberId: string;
  paymentAssetId: string;
  fundingAssetId?: string | null;
  status: "needs_preparation" | "pending" | "paid";
  sourceKind: "manual" | "payment_assist" | "card_file" | "standard_file" | "recurring";
  sourceRuleId?: string | null;
  installmentNo?: number | null;
  installmentTotalCount?: number | null;
  installmentKind?: "interest_free" | "interest_bearing" | null;
  installmentInitialNo?: number | null;
  installmentPrincipal: string;
  installmentFee: string;
  payableAmount: string;
  installmentFixedPrincipalSum: string;
  installmentRemainingEditableCount: number;
  hasLockedSiblingRounds: boolean;
  performanceState?: string | null;
  splits: InstallmentRoundSplitDto[];
  recoveries: InstallmentRoundRecoveryDto[];
}

export interface InstallmentRoundDto {
  id: string;
  version: string;
  roundNumber: number;
  totalMonths: number;
  roundLabel?: string;
  isPayoffRound: boolean;
  yearMonth: string;
  dateLabel: string;
  dueDate: string;
  basePrincipal: string;
  amount: string;
  status: "needs_preparation" | "pending" | "paid";
  hasRecovery: boolean;
  recoveryAmount: string;
  occurrenceRecord: InstallmentRoundRecordDto;
}

export interface InstallmentPlanDto {
  id: string;
  expenseId: string;
  merchant: string;
  memo: string;
  categoryName: string;
  paymentMethod: string;
  defaultPrepayMethod?: "equal" | "current_then_last" | "shorten" | "current_then_equal";
  prepayCredit?: string;
  cardId?: string | null;
  userMemberId: string;
  approvalDate: string;
  approvedAmount: string;
  cardDiscount: string;
  installmentKind: "interest_free" | "interest_bearing";
  totalMonths: number;
  includeInCardPerformance: boolean;
  status: "active" | "completed";
  isEarlyPaid: boolean;
  settledNote?: string;
  completedDate?: string;
  rounds: InstallmentRoundDto[];
}

export interface InstallmentsResponseDto {
  plans: InstallmentPlanDto[];
  cardOptions: string[];
}

export interface PrepayAdjustedAccountDto {
  id: string;
  balance: string;
  version: string;
}

export interface PrepayInstallmentResponseDto {
  ok: boolean;
  installmentId: string;
  payoffOccurrenceId: string;
  isFullySettled: boolean;
  closedOccurrenceIds: string[];
  adjustedAccounts?: PrepayAdjustedAccountDto[];
}

export interface DeleteInstallmentResponseDto {
  ok: boolean;
  installmentId: string;
  deletedOccurrenceIds: string[];
}

/** GET /ledgers/{ledgerId}/installments — path params */
export interface GetInstallmentsParams {
  ledgerId: string;
}

/** POST /ledgers/{ledgerId}/installments/{installmentId}/prepay — path params */
export interface PrepayInstallmentParams {
  ledgerId: string;
  installmentId: string;
}

/** POST /ledgers/{ledgerId}/installments/{installmentId}/prepay — request body */
export interface PrepayInstallmentRequest {
  rounds: {
    id: string;
    version: string;
  }[];
  method: "equal" | "current_then_last" | "shorten" | "current_then_equal";
  payoffFee: string;
  payoffAmount: string;
  budgetMonth: string;
  payoffDate: string;
  status: "needs_preparation" | "pending" | "paid";
  balanceReflections?: {
    accountId: string;
    delta: string;
    accountVersion: string;
  }[];
}

/** DELETE /ledgers/{ledgerId}/installments/{installmentId} — path params */
export interface DeleteInstallmentParams {
  ledgerId: string;
  installmentId: string;
}
