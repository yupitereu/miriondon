/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface IncomeMemberBusinessDto {
  id: string;
  name: string;
  active: boolean;
}

export interface IncomeMemberTaxProfileDto {
  isWorker: boolean;
  isBusiness: boolean;
  isFreelancer?: boolean;
  businesses: IncomeMemberBusinessDto[];
}

export interface IncomeMemberDto {
  id: string;
  taxProfile: IncomeMemberTaxProfileDto | null;
}

export interface IncomeDepositAccountDto {
  id: string;
  name: string;
  ownerMemberId: string;
  kind?: string;
  subtype: string;
  status: string;
}

export interface IncomeRelatedAssetDto {
  id: string;
  name: string;
  ownerMemberId: string;
  kind: string;
  subtype: string;
  status: string;
}

export interface IncomeItemDto {
  id: string;
  itemType: "payment" | "deduction";
  label: string;
  amount: string | null;
  taxClass: "taxable" | "non_taxable" | null;
  templateCode: string | null;
}

export interface IncomeDetailsDto {
  businessId?: string;
  relatedAssetId?: string | null;
  employment?: "상용근로" | "일용근로";
  vatStatus?: "포함" | "별도" | "해당 없음";
  vatAmount?: string;
  financialSource?: "국내" | "국외";
  domesticWithholding?: "원천징수함" | "원천징수 없음";
  financialProduct?: string;
  pensionWithdrawal?: "연금수령" | "연금외수령";
  paymentReason?: string;
  necessaryExpenses?: string;
  serviceStart?: string;
  serviceEnd?: string;
  retirementAccountTransfer?: "이체함" | "이체하지 않음";
  taxDeferral?: "과세이연 적용" | "과세이연 미적용";
  disposedAsset?: string;
  disposalDate?: string;
  acquisitionCost?: string;
  disposalExpenses?: string;
}

export interface IncomeRecordDto {
  id: string;
  ownerMemberId: string;
  assetId: string;
  incomeType: "employment" | "business" | "interest" | "dividend" | "pension" | "other_income" | "retirement" | "asset_disposal" | "other_receipt";
  title: string;
  payer: string | null;
  paymentDate: string | null;
  budgetMonth: string;
  attributionMonth: string;
  status: "pending" | "received";
  recurring: boolean;
  sourceRuleId?: string | null;
  version: string;
  payments: IncomeItemDto[];
  deductions: IncomeItemDto[];
  details: IncomeDetailsDto | null;
}

export interface IncomesMonthlyResponseDto {
  ledgerId: string;
  year: number;
  month: number;
  role: "owner" | "admin" | "member" | null;
  myMemberId: string;
  taxRecordingEnabled: boolean;
  members: IncomeMemberDto[];
  depositAccounts: IncomeDepositAccountDto[];
  relatedAssets: IncomeRelatedAssetDto[];
  incomes: IncomeRecordDto[];
  monthlyBudgetTotal?: number;
}

export interface AffectedMonthIncomeSummaryDto {
  month: string;
  netTotal: number;
}

export interface IncomeAdjustedAccountDto {
  id: string;
  balance: string;
  version: string;
}

export interface IncomeMutationResponseDto {
  ok: boolean;
  id: string;
  version: string;
  affectedMonths: AffectedMonthIncomeSummaryDto[];
  adjustedAccount?: IncomeAdjustedAccountDto;
}

export interface IncomeDeleteResponseDto {
  ok: boolean;
  affectedMonths: AffectedMonthIncomeSummaryDto[];
  adjustedAccount?: IncomeAdjustedAccountDto;
}

/** GET /ledgers/{ledgerId}/incomes — path params */
export interface GetMonthlyIncomesParams {
  ledgerId: string;
}

/** GET /ledgers/{ledgerId}/incomes — query params */
export interface GetMonthlyIncomesQuery {
  month?: number;
  year?: number;
}

/** POST /ledgers/{ledgerId}/incomes — path params */
export interface CreateIncomeParams {
  ledgerId: string;
}

/** POST /ledgers/{ledgerId}/incomes — request body */
export interface CreateIncomeRequest {
  ownerMemberId: string;
  assetId: string;
  incomeType: string;
  title: string;
  payer?: string | null;
  paymentDate: string;
  budgetMonth: string;
  attributionMonth: string;
  status: "pending" | "received";
  sourceRuleId?: string;
  reflectAccountBalance?: boolean;
  balanceAccountVersion?: string;
  items: Record<string, unknown>[];
  details?: Record<string, unknown>;
}

/** PATCH /ledgers/{ledgerId}/incomes/{incomeId} — path params */
export interface UpdateIncomeParams {
  ledgerId: string;
  incomeId: string;
}

/** PATCH /ledgers/{ledgerId}/incomes/{incomeId} — request body */
export interface UpdateIncomeRequest {
  ownerMemberId: string;
  assetId: string;
  incomeType: string;
  title: string;
  payer?: string | null;
  paymentDate: string;
  budgetMonth: string;
  attributionMonth: string;
  status: "pending" | "received";
  items: Record<string, unknown>[];
  details?: Record<string, unknown>;
  reflectAccountBalance?: boolean;
  balanceAccountVersion?: string;
  previousBalanceAccountVersion?: string;
  version: string;
}

/** DELETE /ledgers/{ledgerId}/incomes/{incomeId} — path params */
export interface DeleteIncomeParams {
  ledgerId: string;
  incomeId: string;
}

/** DELETE /ledgers/{ledgerId}/incomes/{incomeId} — query params */
export interface DeleteIncomeQuery {
  balanceAccountVersion?: string;
  reflectAccountBalance?: boolean;
  version?: string;
}
