import type { ExpenseYearEndTaxType } from "@repo/domain";

/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface ReceivableEntryDto {
  id: string;
  version: string;
  counterpartyMemberId?: string | null;
  counterpartyName?: string | null;
  isMember: boolean;
  isNonMember: boolean;
  targetAmount: string;
  receivedAmount: string;
  depositAccountId?: string | null;
  depositAccountName: string;
  sourceAccountId?: string | null;
  sourceAccountName?: string | null;
}

export interface ReceivableRoundTaxFactsDto {
  taxScope?: "worker" | "business";
  yearEndTaxType?: ExpenseYearEndTaxType;
  cashReceiptType?: "소득공제용" | "지출증빙용" | "미발급";
  isBusinessExpense?: boolean;
  businessId?: string;
  proofType?: "세금계산서" | "계산서" | "신용·체크카드" | "현금영수증(지출증빙)" | "간이영수증·기타";
  inputVatAmount?: string | null;
}

export interface ReceivableRoundSplitDto {
  id: string;
  categoryId: string;
  grossAmount: string;
  discountAmount: string;
  feeAmount: string;
  receivableShare: string;
  taxFacts?: ReceivableRoundTaxFactsDto | null;
}

export interface ReceivableRoundRecoveryDto {
  id: string;
  counterpartyMemberId?: string | null;
  counterpartyName?: string | null;
  targetAmount: string;
  receivedAmount: string;
  depositAccountId?: string | null;
  version: string;
}

export interface ReceivableOccurrenceRecordDto {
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
  splits: ReceivableRoundSplitDto[];
  recoveries: ReceivableRoundRecoveryDto[];
}

export interface ReceivableRecordDto {
  id: string;
  expenseId: string;
  version: string;
  yearMonth: string;
  dateLabel: string;
  transactionDate: string;
  merchant: string;
  memo: string;
  categoryLabel: string;
  paymentMethod: string;
  paymentStatus: "needs_preparation" | "pending" | "paid";
  actualAmount: string;
  entries: ReceivableEntryDto[];
  occurrenceRecord: ReceivableOccurrenceRecordDto;
}

export interface ReceivableAccountOptionDto {
  id: string;
  name: string;
  ownerMemberId: string;
  isCash: boolean;
  kind?: string;
  subtype: string;
  balance: string;
  version: string;
}

export interface ReceivablesResponseDto {
  records: ReceivableRecordDto[];
  accounts: ReceivableAccountOptionDto[];
}

export interface ReceivableAdjustedAccountDto {
  id: string;
  balance: string;
  version: string;
}

export interface BulkReceiveResponseDto {
  ok: boolean;
  updatedReceivableIds: string[];
  adjustedAccounts: ReceivableAdjustedAccountDto[];
}

/** GET /ledgers/{ledgerId}/receivables — path params */
export interface GetReceivablesParams {
  ledgerId: string;
}

/** POST /ledgers/{ledgerId}/receivables/bulk-receive — path params */
export interface BulkReceiveReceivablesParams {
  ledgerId: string;
}

/** POST /ledgers/{ledgerId}/receivables/bulk-receive — request body */
export interface BulkReceiveReceivablesRequest {
  items: ({
    receivableId: string;
    version: string;
    depositAccountId: string;
    sourceAccountId?: string | null;
  })[];
  applyToBalance: boolean;
  balanceReflections?: {
    accountId: string;
    accountVersion: string;
    delta: string;
  }[];
}
