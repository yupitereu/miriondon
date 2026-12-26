import { z } from 'zod';

export type AdminCardTier = {
  id?: string;
  rank: number;
  threshold: number | null;
  benefitText: string;
};

export type AdminCardPerformanceRule = {
  id?: string;
  sortOrder: number;
  name: string;
  periodType: 'fixed' | 'rolling' | 'none';
  periodUnit: 'month' | 'quarter' | 'year' | 'none';
  periodLength: number;
  anchorType: 'calendar_month' | 'calendar_quarter' | 'calendar_year' | 'annual_fee_month' | 'card_issued_month' | 'anchor_month' | 'none';
  anchorMonth: number | null;
  periodOffset: number;
  aggregationType: 'sum' | 'average' | 'none';
  tiers: AdminCardTier[];
};

export type AdminCardProduct = {
  id: string;
  issuer: string;
  productName: string;
  partner: string | null;
  edition: string | null;
  cardType: 'credit' | 'debit';
  submittedLedgerId: string | null;
  createdAt: string;
  updatedAt: string;
  conditionId: string | null;
  version: number;
  performancePeriod: string;
  installmentRule: 'first_month_total' | 'monthly_payment';
  sourceUrl: string;
  reviewStatus: string;
  effectiveOn: string | null;
  exclusionText: string | null;
  performanceDescription: string | null;
  benefitDescription: string | null;
  linkedCardCount: number;
  rules: AdminCardPerformanceRule[];
};

const tierInputSchema = z.object({
  threshold: z.number().int().min(0).nullable(),
  benefitText: z.string().trim().max(2000).default('')
});

const ruleInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  periodType: z.enum(['fixed', 'rolling', 'none']).default('fixed'),
  periodUnit: z.enum(['month', 'quarter', 'year', 'none']).default('month'),
  periodLength: z.number().int().min(0).max(24).default(1),
  anchorType: z.enum(['calendar_month', 'calendar_quarter', 'calendar_year', 'annual_fee_month', 'card_issued_month', 'anchor_month', 'none']).default('calendar_month'),
  anchorMonth: z.number().int().min(1).max(12).nullable().default(null),
  periodOffset: z.number().int().min(-12).max(0).default(-1),
  aggregationType: z.enum(['sum', 'average', 'none']).default('sum'),
  tiers: z.array(tierInputSchema).default([])
});

export const cardProductUpsertSchema = z.object({
  issuer: z.string().trim().min(1, '카드사를 입력해 주세요.').max(60),
  productName: z.string().trim().min(1, '상품명을 입력해 주세요.').max(120),
  partner: z.string().trim().max(80).nullable().optional(),
  edition: z.string().trim().max(80).nullable().optional(),
  cardType: z.enum(['credit', 'debit']),
  installmentRule: z.enum(['first_month_total', 'monthly_payment']).default('first_month_total'),
  reviewStatus: z.enum(['pending', 'approved', 'rejected']).default('approved'),
  sourceUrl: z.string().trim().max(1000).default(''),
  effectiveOn: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  exclusionText: z.string().trim().max(4000).nullable().optional(),
  performanceDescription: z.string().trim().max(4000).nullable().optional(),
  benefitDescription: z.string().trim().max(6000).nullable().optional(),
  rules: z.array(ruleInputSchema).default([])
});

export type CardProductUpsertInput = z.infer<typeof cardProductUpsertSchema>;

export const resolvePerformancePeriod = (rules: CardProductUpsertInput['rules'], performanceDescription: string | null | undefined): string => {
  const hasMonth = rules.some((rule) => rule.periodUnit === 'month');
  const hasQuarter = rules.some((rule) => rule.periodUnit === 'quarter');
  const hasYear = rules.some((rule) => rule.periodUnit === 'year');
  if (hasMonth && (hasQuarter || hasYear)) return 'mixed';
  if (hasMonth) return 'month';
  if (hasQuarter) return 'quarter';
  if (hasYear) return 'year';
  if (performanceDescription && /(?:실적|이용\s*금액)\s*조건\s*없음/.test(performanceDescription)) return 'none';
  return rules.length === 0 ? 'none' : 'unknown';
};
