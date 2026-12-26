/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface AssetMarketQuoteDto {
  assetKind: "fx" | "gold" | "silver";
  unitLabel: string;
  quantity: number;
  ratePerUnit: number | null;
  rateSource: string | null;
  rateUpdatedAt: string | null;
}

export interface AssetExpectedFlowDto {
  id: string;
  direction: "inflow" | "outflow";
  kind: "planned-income" | "receivable" | "fund-reserve";
  label: string;
  subLabel: string;
  transferAccountId?: string;
  cardId?: string;
  cardName?: string;
  dueDate?: string;
  counterpartyMemberId?: string;
  amount: number;
}

export interface AssetOverviewItemDto {
  id: string;
  name: string;
  institution: string | null;
  kind: "cash_account" | "savings_deposit" | "investment" | "real_estate" | "other_asset" | "receivable_deposit" | "liability";
  subtype: "cash" | "bank_account" | "savings" | "digital_asset" | "stock_bond_fund" | "pension" | "insurance" | "foreign_currency_account" | "foreign_cash" | "gold_account" | "physical_gold" | "silver_account" | "physical_silver" | "real_estate" | "luxury_goods" | "vehicle" | "collectible" | "membership" | "gift_card" | "other_asset" | "loan_receivable" | "rental_deposit_asset" | "loan_payable" | "borrowed_money" | "rental_deposit_liability" | "other_liability";
  currency: string | null;
  ownerMemberId: string;
  isPrivate?: boolean;
  canEdit: boolean;
  currentValuation: number | null;
  principal: number | null;
  memo: string | null;
  counterparty: string | null;
  counterpartyMemberId: string | null;
  marketQuote: AssetMarketQuoteDto | null;
  expectedFlows: AssetExpectedFlowDto[];
  sortOrder: number;
  version: string;
  updatedAt: string;
}

export interface AssetReceivablePersonSummaryDto {
  key: string;
  personName: string | null;
  personMemberId: string | null;
  amount: number;
  count: number;
}

export interface GoldReferenceRateDto {
  gramPrice: string;
  ratePerGram: number;
  ratePerDon: number;
  provider: string;
  quotedAt: string;
}

export interface AssetsOverviewResponseDto {
  ledgerId: string;
  ledgerName: string;
  role: "owner" | "admin" | "member";
  myMemberId: string;
  assets: AssetOverviewItemDto[];
  livingBudgetBaseline: number;
  receivablesByPerson: AssetReceivablePersonSummaryDto[];
  totalUncollected: number;
  silverReferenceRate: GoldReferenceRateDto | null;
  goldReferenceRate: GoldReferenceRateDto | null;
}

export interface AssetStateDto {
  id: string;
  balance: string | null;
  principal: string | null;
  quantity: string | null;
  quantityUnit: string | null;
  version: string;
}

export interface UpdateAssetBalanceResponseDto {
  id: string;
  balance: string | null;
  principal: string | null;
  quantity: string | null;
  quantityUnit: string | null;
  version: string;
  ok: boolean;
  updatedAt: string;
}

/** GET /ledgers/{ledgerId}/assets — path params */
export interface GetAssetsOverviewParams {
  ledgerId: string;
}

/** GET /ledgers/{ledgerId}/assets/state — path params */
export interface GetAssetStatesParams {
  ledgerId: string;
}

/** PATCH /ledgers/{ledgerId}/assets/{assetId}/balance — path params */
export interface UpdateAssetBalanceParams {
  ledgerId: string;
  assetId: string;
}

/** PATCH /ledgers/{ledgerId}/assets/{assetId}/balance — request body */
export interface UpdateAssetBalanceRequest {
  balance?: string;
  quantity?: string;
  quantityUnit?: "g" | "돈" | "kg";
  version: string;
}
