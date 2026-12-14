/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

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
  sameAsLivingBudget: boolean;
  balance: string;
  version: string;
  adjustment: string;
  adjustmentMemo?: string;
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

export interface FundAdjustmentResponseDto {
  ok: boolean;
  assetId: string;
  sourceAssetId?: string | null;
  adjustment: string;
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

/** GET /ledgers/{ledgerId}/funds — query params */
export interface GetMonthlyFundsQuery {
  month?: number;
  year?: number;
}

/** PUT /ledgers/{ledgerId}/funds/adjustments — request body */
export interface SaveFundAdjustmentRequest {
  assetId: string;
  sourceAssetId?: string | null;
  amount: string;
  memo?: string;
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
