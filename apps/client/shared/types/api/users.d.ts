/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface ProfileLedgerDto {
  id: string;
  name: string;
  icon: string;
  role?: 'owner' | 'admin' | 'member';
}

export interface ProfilePassDto {
  id: string;
  name: string;
  benefitKind: "signup_trial" | "percent_discount" | "fixed_discount";
  targetPlan: "basic" | "plus" | "family";
  durationMonths: number;
  status: "available" | "used" | "expired";
  expiresAt: string | null;
}

export interface ProfileSettingsDto {
  avatarColor: string;
  avatarSrc: string | null;
  defaultLedgerId: string | null;
  canCreateLedger: boolean;
  ledgers: ProfileLedgerDto[];
  passes: ProfilePassDto[];
}

export interface ProfileUpdateDto {
  name: string;
  email: string;
  avatarColor: string;
  avatarMode: "color" | "image";
  avatar?: string;
}

export interface ProfileUpdatedDto {
  ok: boolean;
  avatarSrc: string | null;
}

export interface DefaultLedgerDto {
  defaultLedgerId: string | null;
}

export interface SavedDto {
  ok: boolean;
}

export interface BusinessDto {
  id: string;
  name: string;
  businessNumber?: string;
  vatType?: "간이과세자" | "일반과세자" | "면세사업자";
  active: boolean;
}

export interface TaxProfileDto {
  taxStatus?: "해당 없음" | "근로자" | "근로자의 부양가족";
  isFreelancer?: boolean;
  businesses: BusinessDto[];
}

export interface OnboardingTaxProfileResponseDto {
  profile: TaxProfileDto | null;
}

/** PATCH /profile/tax — request body */
export interface UpdateProfileTaxRequest {
  taxStatus?: "해당 없음" | "근로자" | "근로자의 부양가족";
  isFreelancer?: boolean;
  businesses: ({
    id: string;
    name: string;
    businessNumber?: string;
    vatType?: "간이과세자" | "일반과세자" | "면세사업자";
    active: boolean;
  })[];
}
