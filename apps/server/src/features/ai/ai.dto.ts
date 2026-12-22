import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EXPENSE_CASH_RECEIPT_OPTIONS, INCOME_TYPE_CODES, type IncomeTypeCode } from '@repo/domain';
import { z } from 'zod';

import { actionSchema, AiActionReviewDto, MAX_AI_ACTIONS } from './ai-actions.dto';

export const ALLOWED_AI_ROUTES = [
  '/settlement/monthly',
  '/settlement/annual',
  '/expenses',
  '/income',
  '/funds',
  '/installments',
  '/receivables',
  '/assets',
  '/settings/ledger',
  '/settings/assets',
  '/settings/budget',
  '/settings/fixed'
] as const;

export type AllowedAiRoute = (typeof ALLOWED_AI_ROUTES)[number];

export const AI_ENTRY_SOURCES = ['expense', 'income', 'fixed-expense', 'fixed-income', 'asset'] as const;

export const AI_RULE_MAX_LENGTH = 1000;
const ruleText = z
  .string()
  .trim()
  .max(AI_RULE_MAX_LENGTH)
  .refine((value) => !value.includes('\u0000'));
export const updateAiRulesSchema = z.object({ shared: ruleText.optional(), personal: ruleText, revision: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
export type UpdateAiRulesInput = z.infer<typeof updateAiRulesSchema>;

export class AiRulesDto {
  @ApiProperty() shared!: string;
  @ApiProperty() personal!: string;
  @ApiProperty() revision!: string;
  @ApiProperty() maxLength!: number;
}

export const aiChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(2000)
});

export const aiChatRequestSchema = z
  .object({
    messages: z.array(aiChatMessageSchema).min(1).max(20),
    entrySource: z.enum(AI_ENTRY_SOURCES).optional(),
    currentPath: z.string().trim().max(200).optional()
  })
  .strict();

export type AiChatRequestInput = z.infer<typeof aiChatRequestSchema>;

export const aiNavigationSchema = z.object({
  path: z.enum(ALLOWED_AI_ROUTES),
  label: z.string().trim().min(1).max(40)
});

const rawDraftSchema = z.object({
  sourceIncomeId: z.string().uuid().nullish(),
  incomeTotals: z.object({ gross: z.number().int().nullable(), deduction: z.number().int().nullable(), net: z.number().int().nullable(), incomplete: z.boolean() }).nullish(),
  sourceExpenseId: z.string().uuid().nullish(),
  kind: z.enum(['expense', 'income']),
  recurring: z
    .object({
      day: z.number().int().min(1).max(31).nullable(),
      startMonth: z
        .string()
        .regex(/^(?:20\d{2}|2100)-(?:0[1-9]|1[0-2])$/)
        .nullable(),
      monthOffset: z.union([z.literal(0), z.literal(1)])
    })
    .nullish(),
  incomeItems: z
    .array(
      z
        .object({
          itemType: z.enum(['payment', 'deduction']),
          label: z.string().trim().min(1).max(30),
          amount: z.number().int().min(-999_999_999_999).max(999_999_999_999),
          taxClass: z.enum(['taxable', 'non_taxable']).nullable()
        })
        .refine((line) => line.itemType === 'payment' || line.amount >= 0)
    )
    .max(40)
    .nullish(),
  date: z.string().trim().max(20).nullable(),
  title: z.string().trim().min(1).max(80),
  amount: z.number().int().nonnegative().max(999_999_999_999).nullable(),
  prepaidAmount: z.number().int().nonnegative().max(999_999_999_999).nullable().optional(),
  prepaidReceiptType: z.enum(EXPENSE_CASH_RECEIPT_OPTIONS).nullable().optional(),
  prepaidReceiptAmount: z.number().int().nonnegative().max(999_999_999_999).nullable().optional(),
  cardPoints: z.number().int().nonnegative().max(999_999_999_999).nullable().optional(),
  cardDiscount: z.number().int().nonnegative().max(999_999_999_999).nullable().optional(),
  performanceReason: z.string().trim().max(120).nullable().optional(),
  includeInCardPerformance: z.boolean().nullable().optional(),
  categoryName: z.string().trim().max(40).nullable(),
  splits: z
    .array(
      z.object({
        categoryName: z.string().trim().max(40).nullable(),
        amount: z.number().int().positive().max(999_999_999_999),
        discount: z.number().int().nonnegative().max(999_999_999_999)
      })
    )
    .max(30)
    .nullable()
    .optional(),
  approvalTime: z.string().trim().max(10).nullable().optional(),
  cardLastFour: z
    .string()
    .regex(/^[0-9*]{4}$/)
    .nullable()
    .optional(),
  cardIssuer: z.string().trim().max(60).nullable().optional(),
  paymentMethodName: z.string().trim().max(60).nullable(),
  memberName: z.string().trim().max(40).nullable(),
  memo: z.string().trim().max(200).nullable(),
  status: z.enum(['needs_preparation', 'pending', 'paid', 'received']).nullable(),
  incomeType: z.enum(INCOME_TYPE_CODES).nullable(),
  payer: z.string().trim().max(50).nullable(),
  paymentPlanText: z.string().trim().max(60).nullable().optional(),
  suspectedDuplicateIds: z.array(z.string().trim().min(1).max(60)).max(5).nullable()
});

export type AiModelDraftItem = Omit<z.infer<typeof rawDraftSchema>, 'paymentPlanText'> & { installmentMonths: number | null; reviewNote?: string };

export const aiModelDraftItemSchema = rawDraftSchema.transform(({ paymentPlanText, ...draft }): AiModelDraftItem => {
  // 영수증의 숫자를 할부 기간으로 오인하지 않도록 명시된 납부 방식에서만 개월 수를 읽는다.
  const plan = paymentPlanText?.replace(/\s+/g, '');
  if (draft.kind !== 'expense' || !plan || plan.includes('일시불')) return { ...draft, installmentMonths: null };
  const text = plan.replace(/[():：]/g, '').replace(/부분무이자|무이자|유이자/g, '');
  const match = /^할부(\d{1,3})(?:개월)?$/.exec(text) ?? /^(\d{1,3})개월(?:할부)?$/.exec(text);
  const months = Number(match?.[1]);
  if (months >= 2 && months <= 120) return { ...draft, installmentMonths: months };
  return { ...draft, installmentMonths: null, reviewNote: '일시불 여부와 할부 개월 수를 확인해 주세요.' };
});

export const aiModelOutputSchema = z.object({
  needsInput: z.boolean().optional(),
  actions: z.array(actionSchema).max(MAX_AI_ACTIONS).nullish(),
  reply: z.string().trim().min(1).max(4000),
  navigation: aiNavigationSchema.nullable(),
  createMonth: z
    .string()
    .regex(/^(?:20\d{2}|2100)-(?:0[1-9]|1[0-2])$/)
    .nullish(),
  drafts: z.array(aiModelDraftItemSchema).max(100).nullable().optional()
});

export class AiNavigationActionDto {
  @ApiProperty({ enum: ALLOWED_AI_ROUTES })
  path!: AllowedAiRoute;

  @ApiProperty()
  label!: string;
}

export class AiDuplicateCandidateDto {
  @ApiPropertyOptional()
  budgetMonth?: string;

  @ApiPropertyOptional()
  cardDiscount?: number;

  @ApiProperty()
  id!: string;

  @ApiProperty({ description: 'YYYY-MM-DD' })
  date!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  amount!: number;

  @ApiProperty({ type: String, nullable: true })
  paymentMethodName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  categoryName!: string | null;
}

export class AiExpenseSplitDto {
  @ApiProperty({ type: String, nullable: true })
  categoryId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  categoryName!: string | null;

  @ApiProperty()
  amount!: number;

  @ApiProperty()
  discount!: number;
}

export class AiRecurringDraftDto {
  @ApiProperty({ type: Number, nullable: true }) day!: number | null;
  @ApiProperty({ type: String, nullable: true }) startMonth!: string | null;
  @ApiProperty() monthOffset!: number;
}

export class AiIncomeLineDto {
  @ApiPropertyOptional({ type: String, nullable: true }) templateCode?: string | null;
  @ApiProperty({ enum: ['payment', 'deduction'] }) itemType!: 'payment' | 'deduction';
  @ApiProperty() label!: string;
  @ApiProperty() amount!: number;
  @ApiProperty({ enum: ['taxable', 'non_taxable'], nullable: true }) taxClass!: 'taxable' | 'non_taxable' | null;
}

export class AiDraftItemDto {
  @ApiPropertyOptional({ type: String, nullable: true }) approvalTime?: string | null;

  @ApiPropertyOptional({ type: Object }) incomeDetails?: Record<string, unknown>;
  @ApiPropertyOptional({ type: AiRecurringDraftDto }) recurring?: AiRecurringDraftDto;
  @ApiPropertyOptional({ type: [AiIncomeLineDto] }) incomeItems?: AiIncomeLineDto[];

  @ApiPropertyOptional({ type: [String] })
  recommendedCardIds?: string[];

  @ApiPropertyOptional({ type: [AiExpenseSplitDto] })
  splits?: AiExpenseSplitDto[];

  @ApiPropertyOptional()
  reviewNote?: string;

  @ApiPropertyOptional()
  autoExcluded?: boolean;

  @ApiPropertyOptional({ type: Number, nullable: true })
  cardDiscount?: number | null;

  @ApiPropertyOptional({ type: Boolean, nullable: true, description: '카드 실적 포함 제안. null은 사용자 확인 필요' })
  includeInCardPerformance?: boolean | null;

  @ApiPropertyOptional()
  performanceReason?: string;

  @ApiPropertyOptional()
  hasPerformanceCondition?: boolean;

  @ApiPropertyOptional({ type: Number, nullable: true })
  cardPoints?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  prepaidAmount?: number | null;

  @ApiPropertyOptional({ enum: [...EXPENSE_CASH_RECEIPT_OPTIONS], nullable: true })
  prepaidReceiptType?: (typeof EXPENSE_CASH_RECEIPT_OPTIONS)[number] | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  prepaidReceiptAmount?: number | null;

  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ['expense', 'income'] })
  kind!: 'expense' | 'income';

  @ApiProperty({ description: 'YYYY-MM-DD' })
  date!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ type: Number, nullable: true })
  amount!: number | null;

  @ApiProperty({ type: String, nullable: true })
  categoryId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  categoryName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  cardId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  assetId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  paymentMethodName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  memberId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  memberName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  memo!: string | null;

  @ApiProperty({ enum: ['needs_preparation', 'pending', 'paid', 'received'] })
  status!: 'needs_preparation' | 'pending' | 'paid' | 'received';

  @ApiProperty({ enum: INCOME_TYPE_CODES, nullable: true })
  incomeType!: IncomeTypeCode | null;

  @ApiProperty({ type: String, nullable: true })
  payer!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  installmentMonths!: number | null;

  @ApiProperty({ type: [String] })
  missingFields!: string[];

  @ApiPropertyOptional({ type: [AiDuplicateCandidateDto] })
  duplicateCandidates?: AiDuplicateCandidateDto[];
}

export class AiImportProgressDto {
  @ApiProperty() id!: string;
  @ApiProperty() completed!: number;
  @ApiProperty() total!: number;
  @ApiProperty({ enum: ['running', 'paused', 'failed', 'review'] }) status!: 'running' | 'paused' | 'failed' | 'review';
}

export class AiChatResponseDto {
  @ApiPropertyOptional({ type: AiImportProgressDto }) importJob?: AiImportProgressDto;

  @ApiPropertyOptional({ description: '이전 요청을 이어서 처리하려면 추가 답변이 필요한지 여부' }) needsInput?: boolean;

  @ApiPropertyOptional({ type: [AiActionReviewDto] }) actions?: AiActionReviewDto[];

  @ApiProperty()
  reply!: string;

  @ApiProperty({ type: AiNavigationActionDto, nullable: true })
  navigation!: AiNavigationActionDto | null;

  @ApiPropertyOptional({ type: String, description: '사용자 확인이 필요한 장부 생성 대상 월 (YYYY-MM)' })
  createMonth?: string;

  @ApiPropertyOptional({ type: [AiDraftItemDto], nullable: true })
  drafts?: AiDraftItemDto[] | null;

  @ApiProperty()
  creditsUsed!: number;

  @ApiProperty()
  remainingCredits!: number;
}
