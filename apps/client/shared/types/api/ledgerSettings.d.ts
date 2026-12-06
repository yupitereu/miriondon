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
}

export interface LedgerSettingsMemberDto {
  id: string;
  name: string;
  email: string;
  role: "소유자" | "관리자" | "구성원";
  pending: boolean;
  invitationExpired?: boolean;
  linkedPersonId?: string;
  linkedPersonName?: string;
  taxProfile?: Record<string, unknown>;
}

export interface LedgerSettingsOutsiderDto {
  id: string;
  name: string;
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
  balance: string | null;
  memo: string;
  version: string;
  updatedAt: string;
}

export interface LedgerSettingsCardDto {
  id: string;
  name: string;
  issuer: string;
  lastFour: string;
  ownerMemberId: string;
  paymentAssetId: string;
  fundingAssetId: string;
  paymentDay: number | null;
  cardType: string;
  conditionId: string;
  status: string;
  version: string;
}

export interface LedgerSettingsCategoryDto {
  id: string;
  name: string;
  type: string;
  order: number;
  status: string;
  defaultBudget: string | null;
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
  status: string;
  version: string;
}

export interface LedgerSettingsResponseDto {
  ledger: LedgerSettingsLedgerDto;
  members: LedgerSettingsMemberDto[];
  outsiders: LedgerSettingsOutsiderDto[];
  assets: LedgerSettingsAssetDto[];
  cards: LedgerSettingsCardDto[];
  categories: LedgerSettingsCategoryDto[];
  recurringRules: LedgerSettingsRecurringRuleDto[];
}

export interface LedgerSettingsSavedDto {
  ok: boolean;
}

/** PATCH /ledgers/{ledgerId}/settings/basic — request body */
export interface UpdateLedgerBasicSettingsRequest {
  name: string;
  icon: "home" | "book" | "user" | "users" | "heart" | "baby" | "wallet" | "piggy-bank" | "briefcase" | "plane" | "graduation" | "sparkles";
  taxEnabled: boolean;
}

/** PATCH /ledgers/{ledgerId}/settings/assets/{assetId} — request body */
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

/** POST /ledgers/{ledgerId}/settings/assets — request body */
export type CreateLedgerSettingsAssetRequest = Record<string, unknown>;

/** PATCH /ledgers/{ledgerId}/settings/cards/{cardId} — request body */
export type UpdateLedgerSettingsCardRequest = Record<string, unknown>;

/** PATCH /ledgers/{ledgerId}/settings/categories/{categoryId} — request body */
export type UpdateLedgerSettingsCategoryRequest = Record<string, unknown>;

/** POST /ledgers/{ledgerId}/settings/categories — request body */
export interface CreateLedgerSettingsCategoryRequest {
  name: string;
  type: "consumption" | "saving_investment";
  defaultBudget?: string;
}

/** PATCH /ledgers/{ledgerId}/settings/recurring-rules/{ruleId} — request body */
export type UpdateLedgerSettingsRecurringRuleRequest = Record<string, unknown>;

/** POST /ledgers/{ledgerId}/settings/recurring-rules — request body */
export type CreateLedgerSettingsRecurringRuleRequest = Record<string, unknown>;

/** POST /ledgers/{ledgerId}/settings/members — request body */
export interface InviteLedgerSettingsMemberRequest {
  name: string;
  email: string;
  role: "admin" | "member";
  personId?: string;
}

/** POST /ledgers/{ledgerId}/settings/outsiders — request body */
export interface AddLedgerSettingsOutsiderRequest {
  name: string;
}

/** PATCH /ledgers/{ledgerId}/settings/outsiders/{personId} — request body */
export interface UpdateLedgerSettingsOutsiderRequest {
  name: string;
}

/** PATCH /ledgers/{ledgerId}/settings/outsiders/{personId}/tax-profile — request body */
export interface UpdateLedgerSettingsOutsiderTaxProfileRequest {
  taxStatus?: "해당 없음" | "근로자" | "근로자의 부양가족";
  businesses: Record<string, unknown>[];
}

/** PATCH /ledgers/{ledgerId}/settings/members/{memberId} — request body */
export interface UpdateLedgerSettingsMemberRoleRequest {
  role: "owner" | "admin" | "member";
}

/** PATCH /ledgers/{ledgerId}/settings/members/{memberId}/tax-profile — request body */
export interface UpdateLedgerSettingsMemberTaxProfileRequest {
  taxStatus?: "해당 없음" | "근로자" | "근로자의 부양가족";
  businesses: Record<string, unknown>[];
}
