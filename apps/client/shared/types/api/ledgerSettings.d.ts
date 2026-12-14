/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface LedgerSettingsLedgerDto {
  id: string;
  memberId: string;
  name: string;
  icon: string;
  taxEnabled: boolean;
  role: "owner" | "admin" | "member";
  version: string;
  createdAt: string;
  firstMonth: string | null;
}

export interface LedgerSettingsMemberDto {
  id: string;
  role: "소유자" | "관리자" | "구성원";
  pending: boolean;
  invitationExpired?: boolean;
  linkedPersonId?: string;
  linkedPersonName?: string;
  taxProfile?: Record<string, unknown>;
}

export interface LedgerSettingsOutsiderDto {
  id: string;
  taxProfile?: Record<string, unknown>;
}

export interface LedgerSettingsAssetDto {
  id: string;
  name: string;
  institution: string;
  kind: string;
  subtype: string;
  ownerMemberId: string;
  inactive: boolean;
  sortOrder: number;
  balance: string | null;
  quantity: string | null;
  quantityUnit: string | null;
  currency: string | null;
  memo: string;
  version: string;
  updatedAt: string;
}

export interface LedgerSettingsCardTierDto {
  rank: number;
  threshold: string | null;
  benefitText: string | null;
}

export interface LedgerSettingsCardRuleDto {
  id: string;
  name: string;
  periodType: string;
  periodUnit: string;
  periodLength: number;
  anchorType: string;
  anchorMonth: number | null;
  periodOffset: number;
  aggregationType: string;
  tiers: LedgerSettingsCardTierDto[];
}

export interface LedgerSettingsCardDto {
  id: string;
  name: string;
  productName: string | null;
  issuer: string;
  lastFour: string;
  ownerMemberId: string;
  paymentAssetId: string;
  fundingAssetId: string;
  paymentDay: number | null;
  cardType: string;
  conditionId: string;
  installmentRule: "first_month_total" | "monthly_payment";
  exclusionText: string | null;
  performanceDescription: string | null;
  performanceRules: LedgerSettingsCardRuleDto[];
  benefitDescription: string | null;
  conditionSourceUrl: string | null;
  status: string;
  sortOrder: number;
  version: string;
}

export interface LedgerSettingsCategoryDto {
  id: string;
  name: string;
  type: string;
  order: number;
  status: string;
  sortOrder: number;
  color: number;
  iconKey: string;
  defaultBudget: string | null;
  hasTransactions: boolean;
  hasInitialCarryover: boolean;
  hasFutureTransactions: boolean;
  hasActiveInstallments: boolean;
  lastYearMonthlyAverageSpend: number | null;
  yearlyMonthlyAverageSpend: number | null;
  currentMonthBudget: number;
  currentMonthSpent: number;
  currentMonthRemaining: number;
}

export interface LedgerSettingsRecurringIncomeItemDto {
  id: string;
  itemType: "payment" | "deduction";
  label: string;
  amount: string | null;
  taxClass: string | null;
  templateCode: string | null;
  sortOrder: number;
}

export interface LedgerSettingsRecurringRuleDto {
  id: string;
  kind: string;
  title: string;
  payer: string | null;
  amount: string | null;
  ownerMemberId: string;
  personId: string | null;
  cardId: string | null;
  assetId: string | null;
  categoryId: string | null;
  startMonth: string;
  day: number;
  monthOffset: number;
  incomeType: string | null;
  incomeDetails?: Record<string, unknown> | null;
  discountAmount?: string | null;
  cardPoints?: string | null;
  performanceIncluded?: boolean | null;
  expenseDetails?: Record<string, unknown> | null;
  status: string;
  sortOrder: number;
  version: string;
  items: LedgerSettingsRecurringIncomeItemDto[];
}

export interface LedgerSettingsResponseDto {
  ledger: LedgerSettingsLedgerDto;
  members: LedgerSettingsMemberDto[];
  outsiders: LedgerSettingsOutsiderDto[];
  assets: LedgerSettingsAssetDto[];
  cards: LedgerSettingsCardDto[];
  categories: LedgerSettingsCategoryDto[];
  recurringRules: LedgerSettingsRecurringRuleDto[];
  cardPaymentDaysByIssuer?: Record<string, number[]>;
  cardDefaultPaymentDayByIssuer?: Record<string, number>;
  cardBillingPeriodsByIssuer?: Record<string, Record<string, string>>;
}

export interface LedgerAdjustedAccountDto {
  id: string;
  balance: string;
  version: string;
}

export interface LedgerOkDto {
  ok: boolean;
  adjustedAccount?: LedgerAdjustedAccountDto;
}

export interface ExchangeRateDto {
  baseUnit: string;
  price: string;
  provider: string;
  priceType: string;
  quotedAt: string;
  fetchedAt: string;
  currency: string;
}

export interface MarketPriceDto {
  baseUnit: string;
  price: string;
  provider: string;
  priceType: string;
  quotedAt: string;
  fetchedAt: string;
}

export interface LedgerAssetUpdatedDto {
  ok: boolean;
  version: string;
}

export interface CardProductDto {
  id: string;
  name: string;
  issuer: string;
  partner: string | null;
  edition: string | null;
  cardType: "credit" | "debit";
  sourceUrl: string | null;
}

export interface CardProductsDto {
  products: CardProductDto[];
  institutionOnly: boolean;
  hasMore?: boolean;
  searchLogId?: string;
}

export interface ManualCardAnalysisTierDto {
  threshold: number;
  benefit: string;
}

export interface ManualCardAnalysisRuleDto {
  period: string;
  anchorMonth: number | null;
  tiers: ManualCardAnalysisTierDto[];
}

export interface ManualCardAnalysisDto {
  name: string;
  issuer: string | null;
  cardType: "credit" | "debit";
  installmentRule: "first_month_total" | "monthly_payment";
  performanceRules: ManualCardAnalysisRuleDto[];
  exclusionText: string | null;
  benefitDescription: string | null;
}

export interface CreatedCardDto {
  ok: boolean;
  id: string;
}

export interface LedgerMemberProfileDto {
  id: string;
  name: string;
  email: string;
  avatarColor: string | null;
  avatarSrc: string | null;
  isNonMember: boolean;
}

export interface LedgerMemberProfilesResponseDto {
  profiles: LedgerMemberProfileDto[];
}

export interface LedgerPlanScheduledChangeDto {
  targetPlan: "free" | "basic" | "plus";
  effectiveDate: string;
  retainMemberId: string | null;
}

export interface LedgerPlanEventGrantDto {
  id: string;
  title: string;
  issued: number;
  remaining: number;
  expiresAt: string | null;
  active: boolean;
}

export interface LedgerPlanCreditsDto {
  totalAvailable: number;
  eventRemaining: number;
  eventGranted: number;
  monthlyRemaining: number;
  monthlyProvided: number;
  chargedRemaining: number;
  totalCharged: number;
  eventGrants: LedgerPlanEventGrantDto[];
}

export interface LedgerPlanResponseDto {
  plan: "free" | "basic" | "plus" | "family";
  status: "free" | "trial" | "paid";
  monthlyPrice: number;
  seatLimit: number;
  monthlyCreditQuota: number;
  nextBillingDate: string | null;
  trialEligible: boolean;
  scheduledChange?: LedgerPlanScheduledChangeDto | null;
  credits: LedgerPlanCreditsDto;
}

/** PATCH /ledgers/{ledgerId}/basic — request body */
export interface UpdateLedgerBasicSettingsRequest {
  name: string;
  icon: "home" | "book" | "user" | "users" | "heart" | "baby" | "wallet" | "piggy-bank" | "briefcase" | "plane" | "graduation" | "sparkles";
  taxEnabled: boolean;
}

/** PATCH /ledgers/{ledgerId}/assets/{assetId} — request body */
export interface UpdateLedgerSettingsAssetRequest {
  name: string;
  institution: string;
  ownerMemberId: string;
  kind: "cash_account" | "savings_investment" | "receivable_deposit" | "liability";
  subtype: string;
  inactive: boolean;
  memo: string;
  version: string;
}

/** POST /ledgers/{ledgerId}/assets — request body */
export interface CreateLedgerSettingsAssetRequest {
  name: string;
  institution: string;
  ownerMemberId: string;
  kind: "cash_account" | "savings_investment" | "receivable_deposit" | "liability";
  subtype: string;
  balance?: string | null;
  memo: string;
  currency: string;
  quantity?: string;
  quantityUnit?: "g" | "돈";
}

/** PATCH /ledgers/{ledgerId}/cards/{cardId} — request body */
export interface UpdateLedgerSettingsCardRequest {
  name: string;
  ownerMemberId?: string;
  lastFour: string;
  paymentAssetId: string;
  fundingAssetId: string;
  paymentDay: number | null;
  inactive?: boolean;
  version: string;
}

/** PATCH /ledgers/{ledgerId}/categories/{categoryId} — request body */
export interface UpdateLedgerSettingsCategoryRequest {
  name: string;
  type: "consumption" | "saving_investment";
  order: number;
  status: "active" | "inactive";
  color?: number;
  iconKey?: string;
  defaultBudget: string;
}

/** POST /ledgers/{ledgerId}/recurring-rules — request body */
export interface CreateLedgerSettingsRecurringRuleRequest {
  kind: "income" | "expense";
  title: string;
  payer: string | null;
  amount: string | null;
  ownerMemberId: string;
  personId: string | null;
  cardId: string | null;
  assetId: string | null;
  categoryId: string | null;
  startMonth: string;
  day: number;
  monthOffset: number;
  incomeType: string | null;
  incomeDetails?: Record<string, unknown> | null;
  discountAmount?: string | null;
  cardPoints?: string | null;
  performanceIncluded?: boolean | null;
  expenseDetails?: Record<string, unknown> | null;
  items?: Record<string, unknown>[];
  applyToExistingMonths?: boolean;
  reflectAccountBalance?: boolean;
  balanceAccountVersion?: string;
}

/** GET /ledgers/{ledgerId}/card-products — query params */
export interface SearchLedgerCardProductsQuery {
  offset?: number;
  query: string;
}

/** POST /ledgers/{ledgerId}/card-products/discover — request body */
export interface DiscoverLedgerCardProductsRequest {
  query: string;
  searchLogId?: string;
}

/** POST /ledgers/{ledgerId}/cards — request body */
export interface CreateLedgerCardRequest {
  productId: string;
  ownerMemberId?: string;
  name: string;
  lastFour: string;
  paymentAssetId: string;
  fundingAssetId: string;
  paymentDay: number | null;
  requestId: string;
}

/** POST /ledgers/{ledgerId}/members — request body */
export interface InviteLedgerSettingsMemberRequest {
  name: string;
  email: string;
  role: "admin" | "member";
  personId?: string;
}

/** POST /ledgers/{ledgerId}/outsiders — request body */
export interface AddLedgerSettingsOutsiderRequest {
  name: string;
}

/** PATCH /ledgers/{ledgerId}/outsiders/{personId} — request body */
export interface UpdateLedgerSettingsOutsiderRequest {
  name: string;
  avatarColor?: string;
}

/** PATCH /ledgers/{ledgerId}/outsiders/{personId}/tax-profile — request body */
export interface UpdateLedgerSettingsOutsiderTaxProfileRequest {
  taxStatus?: "해당 없음" | "근로자" | "근로자의 부양가족";
  businesses: Record<string, unknown>[];
}

/** PATCH /ledgers/{ledgerId}/members/{memberId} — request body */
export interface UpdateLedgerSettingsMemberRoleRequest {
  role: "owner" | "admin" | "member";
}

/** PATCH /ledgers/{ledgerId}/members/{memberId}/tax-profile — request body */
export interface UpdateLedgerSettingsMemberTaxProfileRequest {
  taxStatus?: "해당 없음" | "근로자" | "근로자의 부양가족";
  businesses: Record<string, unknown>[];
}

/** POST /ledgers/{ledgerId}/plan/change — request body */
export interface ChangeLedgerPlanRequest {
  targetPlan: "free" | "basic" | "plus" | "family";
  retainMemberId?: string | null;
}

/** PATCH /ledgers/{ledgerId}/plan/scheduled — request body */
export interface UpdateScheduledPlanKeepMemberRequest {
  retainMemberId: string;
}

/** POST /ledgers/{ledgerId}/plan/credits/charge — request body */
export interface ChargeLedgerCreditsRequest {
  pack: "500" | "1500";
}
