import type { CreditPackCode, PlanCode } from '@repo/domain';

export type { CreditPackCode, PlanCode };

export type LedgerPlanDto = {
  plan: PlanCode;
  status: 'free' | 'trial' | 'paid';
  monthlyPrice: number;
  seatLimit: number;
  monthlyCreditQuota: number;
  nextBillingDate: string | null;
  trialEligible: boolean;
  trialPassStatus: 'available' | 'used' | 'expired' | 'revoked' | null;
  trialMonths: number | null;
  trialPassExpiresAt: string | null;
  trialEndsOn: string | null;
  scheduledChange: {
    targetPlan: 'free' | 'basic' | 'plus';
    effectiveDate: string;
    retainMemberId: string | null;
  } | null;
  credits: {
    totalAvailable: number;
    eventRemaining: number;
    eventGranted: number;
    monthlyRemaining: number;
    monthlyProvided: number;
    chargedRemaining: number;
    totalCharged: number;
    eventGrants: Array<{
      id: string;
      title: string;
      issued: number;
      remaining: number;
      expiresAt: string | null;
      active: boolean;
    }>;
  };
};

export const PLAN_OPTION_MAP: Record<PlanCode, { code: PlanCode; name: string; price: string; credits: number; seats: number; summary: string }> = {
  free: { code: 'free', name: '무료', price: '0원', credits: 0, seats: 1, summary: '혼자 쓰는 기본 가계부 · 크레딧 미제공' },
  basic: { code: 'basic', name: '베이직', price: '2,900원', credits: 500, seats: 1, summary: '1인 전용 · 월 500C · 크레딧 충전 가능' },
  plus: { code: 'plus', name: '플러스', price: '5,900원', credits: 1500, seats: 2, summary: '2인 함께 쓰기 · 월 1,500C' },
  family: { code: 'family', name: '패밀리', price: '9,900원', credits: 3500, seats: 5, summary: '최대 5인 · 월 3,500C' }
};

export const PLAN_OPTIONS = Object.values(PLAN_OPTION_MAP);

export const BETA_FREE_MODE = true;
export const BETA_DISABLED_PLANS: ReadonlySet<PlanCode> = new Set(BETA_FREE_MODE ? ['basic', 'family'] : []);
export const isPlanDisabled = (code: PlanCode) => BETA_DISABLED_PLANS.has(code);

export const PLAN_RANK: Record<PlanCode, number> = { free: 0, basic: 1, plus: 2, family: 3 };

export const CREDIT_PACK_OPTIONS: ReadonlyArray<{ code: CreditPackCode; credits: number; priceLabel: string }> = [
  { code: '500', credits: 500, priceLabel: '2,500원' },
  { code: '1500', credits: 1500, priceLabel: '6,900원' }
];

export const formatDateDots = (iso: string) => iso.replaceAll('-', '.');
