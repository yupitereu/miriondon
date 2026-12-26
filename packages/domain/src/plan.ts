export const PLAN_CODE_VALUES = ['free', 'basic', 'plus', 'family'] as const;

export type PlanCode = (typeof PLAN_CODE_VALUES)[number];

export const PLAN_SEAT_LIMITS: Record<PlanCode, number> = {
  free: 1,
  basic: 1,
  plus: 2,
  family: 5
};

export const getPlanSeatLimit = (plan?: string | null): number => (plan && plan in PLAN_SEAT_LIMITS ? PLAN_SEAT_LIMITS[plan as PlanCode] : PLAN_SEAT_LIMITS.free);

export const MAX_OWNED_LEDGERS = 10;

export const CREDIT_PACK_CODE_VALUES = ['500', '1500'] as const;

export type CreditPackCode = (typeof CREDIT_PACK_CODE_VALUES)[number];
