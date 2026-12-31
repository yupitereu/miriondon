/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface FundConfirmationDetailDto {
  id: string;
  title: string;
  date: string;
  amount: string;
  status: "needs_preparation" | "pending";
  installmentNo?: number | null;
  memo?: string | null;
  userMemberId?: string | null;
}

export interface FundConfirmationDto {
  preparationCount: number;
  pendingCount: number;
  token: string;
  kind: "income" | "expense";
  date: string;
  title: string;
  amount: string;
  accountId: string;
  ownerMemberId?: string | null;
  details?: FundConfirmationDetailDto[];
}

export interface FundSourceAccountDto {
  id: string;
  name: string;
  kind: string;
  subtype: string;
  isCash: boolean;
  balance: string;
  version: string;
}

export interface FundConfirmationsDto {
  items: FundConfirmationDto[];
  accounts: FundSourceAccountDto[];
}

export interface FundAdjustedAccountDto {
  id: string;
  balance: string;
  version: string;
}

export interface FundTransitionResponseDto {
  ok: boolean;
  updatedIds: string[];
  adjustedAccounts: FundAdjustedAccountDto[];
}

export interface FundTransactionItemDto {
  id: string;
  expenseId: string;
  version: string;
  yearMonth: string;
  dateLabel: string;
  transactionDate: string;
  merchant: string;
  installmentLabel?: string;
  memo: string;
  paymentMethod: string;
  cardId?: string | null;
  paymentAssetId: string;
  fundingAssetId?: string | null;
  amount: string;
  status: "needs_preparation" | "pending" | "paid";
}

export interface FundAccountMetaDto {
  id: string;
  name: string;
  isCash: boolean;
  balance: string;
  version: string;
  adjustment: string;
  adjustmentMemo?: string;
}

export interface FundAdjustmentSummaryDto {
  assetId: string;
  sourceAssetId?: string | null;
  amount: string;
  memo?: string;
}

export interface FundsMonthlyResponseDto {
  year: number;
  month: number;
  items: FundTransactionItemDto[];
  accounts: FundAccountMetaDto[];
  sourceAccounts: FundSourceAccountDto[];
  adjustments: FundAdjustmentSummaryDto[];
  paymentMethodOptions: string[];
}

export interface FundCardBillItemDto {
  id: string;
  merchant: string;
  transactionDate: string;
  amount: number;
  status: "needs_preparation" | "pending" | "paid";
  installmentNo?: number | null;
  userMemberId: string;
}

export interface FundCardBillDto {
  cardId: string;
  cardName: string;
  ownerMemberId: string;
  withdrawalDate: string;
  usagePeriod: string;
  totalAmount: number;
  paidCount: number;
  pendingCount: number;
  items: FundCardBillItemDto[];
}

export interface FundsCardBillsResponseDto {
  year: number;
  month: number;
  bills: FundCardBillDto[];
}

export interface FundAdjustmentResponseDto {
  ok: boolean;
  assetId: string;
  sourceAssetId?: string | null;
  adjustment: string;
}

/** GET /ledgers/{ledgerId}/funds/confirmations — path params */
export interface GetFundConfirmationsParams {
  ledgerId: string;
}

/** PUT /ledgers/{ledgerId}/funds/confirmations — path params */
export interface ConfirmTransactionsParams {
  ledgerId: string;
}

/** PUT /ledgers/{ledgerId}/funds/confirmations — request body */
export interface ConfirmTransactionsRequest {
  tokens: string[];
  accounts: {
    id: string;
    version: string;
  }[];
}

/** GET /ledgers/{ledgerId}/funds — path params */
export interface GetMonthlyFundsParams {
  ledgerId: string;
}

/** GET /ledgers/{ledgerId}/funds — query params */
export interface GetMonthlyFundsQuery {
  month?: number;
  year?: number;
}

/** PUT /ledgers/{ledgerId}/funds/adjustments — path params */
export interface SaveFundAdjustmentParams {
  ledgerId: string;
}

/** PUT /ledgers/{ledgerId}/funds/adjustments — request body */
export interface SaveFundAdjustmentRequest {
  assetId: string;
  sourceAssetId?: string | null;
  amount: string;
  memo?: string;
}

/** POST /ledgers/{ledgerId}/funds/transition — path params */
export interface TransitionFundStatusParams {
  ledgerId: string;
}

/** POST /ledgers/{ledgerId}/funds/transition — request body */
export interface TransitionFundStatusRequest {
  targetStatus: "needs_preparation" | "pending" | "paid";
  items: {
    occurrenceId: string;
    version: string;
  }[];
  balanceReflections?: {
    accountId: string;
    accountVersion: string;
    delta: string;
  }[];
  adjustmentReflections?: {
    assetId: string;
    sourceAssetId?: string;
    delta: string;
  }[];
}
