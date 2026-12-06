/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface BusinessDto {
  id: string;
  name: string;
  businessNumber?: string;
  vatType?: "간이과세자" | "일반과세자" | "면세사업자";
  active: boolean;
}

export interface TaxProfileDto {
  taxStatus?: "해당 없음" | "근로자" | "근로자의 부양가족";
  businesses: BusinessDto[];
}

export interface OnboardingTaxProfileResponseDto {
  profile: TaxProfileDto | null;
}

export interface OnboardingResponseDto {
  ledgerId: string;
}

/** POST /onboarding — request body */
export interface CreateOnboardingRequest {
  ledgerId: string;
  name: string;
  icon: "home" | "book" | "user" | "users" | "heart" | "baby" | "wallet" | "piggy-bank" | "briefcase" | "plane" | "graduation" | "sparkles";
  taxEnabled: boolean;
  ownerTaxProfile?: TaxProfileDto;
  invitees?: ({
    id: string;
    name: string;
    email: string;
    role: "admin" | "member";
    taxProfile?: TaxProfileDto;
  })[];
  outsiders: {
    id: string;
    name: string;
    taxProfile?: TaxProfileDto;
  }[];
  assets: ({
    kind: "bank_account" | "cash";
    ownerId?: string;
    name: string;
    institution?: string;
    memo?: string;
    balance: number;
  })[];
}
