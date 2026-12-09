export const PLAN_CODE_VALUES = ['free', 'basic', 'plus'] as const;

export type PlanCode = (typeof PLAN_CODE_VALUES)[number];

export const CREDIT_PACK_CODE_VALUES = ['500', '1500'] as const;

export type CreditPackCode = (typeof CREDIT_PACK_CODE_VALUES)[number];
