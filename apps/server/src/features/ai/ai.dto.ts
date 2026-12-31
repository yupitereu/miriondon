import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CARD_DISCOUNT_PERFORMANCE_RULE_VALUES,
  EXPENSE_CASH_RECEIPT_OPTIONS,
  EXPENSE_PROOF_OPTIONS,
  EXPENSE_YEAR_END_TAX_OPTIONS,
  INCOME_TYPE_CODES,
  type CardDiscountPerformanceRule,
  type ExpenseCashReceiptType,
  type ExpenseProofType,
  type ExpenseYearEndTaxType,
  type IncomeTypeCode
} from '@repo/domain';
import { z } from 'zod';

import { actionSchema, AiActionReviewDto, MAX_AI_ACTIONS } from './ai-actions.dto';

export const ALLOWED_AI_ROUTES = [
  '/settlement/monthly',
  '/settlement/annual',
  '/expenses',
  '/expenses/fixed',
  '/income',
  '/income/budget',
  '/income/fixed',
  '/funds',
  '/installments',
  '/receivables',
  '/assets',
  '/settings/ledger',
  '/settings/members',
  '/settings/plan',
  '/settings/cards',
  '/settings/budget'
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
    currentPath: z.string().trim().max(200).optional(),
    clientRequestId: z.string().uuid().optional()
  })
  .strict();

export type AiChatRequestInput = z.infer<typeof aiChatRequestSchema>;

export const aiNavigationSchema = z.object({
  path: z.enum(ALLOWED_AI_ROUTES),
  label: z.string().trim().min(1).max(40).describe('이동 버튼에 표시할 짧은 화면 이름(예: 지출 내역, 월별 결산)')
});

const rawDraftSchema = z.object({
  userExcluded: z.boolean().nullish().describe('사용자가 명시적으로 제외한 행만 true'),
  sourceRowId: z.string().max(80).nullish().describe('표의 원본 행 ID. 후속 답변에서도 유지'),
  paymentOwnerName: z.string().trim().max(60).nullish().describe('결제수단 소유자. 주주의 현금이면 주주. 실사용자와 별개로 명시된 경우만'),
  installmentRound: z.number().int().min(1).max(120).nullish().describe('현재 회차. 기간은 paymentPlanText에 할부 N개월로 기록'),
  installmentPrincipal: z.number().int().positive().max(999999999999).nullish().describe('이번 회차 원금. 진행 중 할부의 amount는 최초 승인 총액만, 미상은 null. 절대 곱해서 추정하지 않는다.'),
  installmentFee: z.number().int().nonnegative().max(999999999999).nullish(),
  installmentKind: z.enum(['interest_free', 'interest']).nullish(),
  recoveries: z
    .array(
      z.object({
        memberName: z.string().trim().max(60),
        amount: z.number().int().positive().max(999999999999),
        receivedAmount: z.number().int().nonnegative().max(999999999999),
        depositAccountName: z.string().max(60).nullish()
      })
    )
    .max(30)
    .nullish()
    .describe('사용자가 명시한 1/N 정산. 거래별 상대, 대상액, 회수액(미회수 0), 입금계좌. 관련 음수 회수행은 원거래에 연결하고 별도 지출로 만들지 않는다.'),
  sourceIncomeId: z.string().uuid().nullish().describe('기존 수입을 고정 수입으로 등록할 때 이번 요청에서 get_incomes로 확인한 id. 그 외 null'),
  incomeTotals: z
    .object({ gross: z.number().int().nullable(), deduction: z.number().int().nullable(), net: z.number().int().nullable(), incomplete: z.boolean() })
    .nullish()
    .describe('급여명세서에 인쇄된 지급·공제·실수령 합계. 판독 불가 값은 null, 누락 항목이 있으면 incomplete=true. 명세서가 아니면 객체 대신 null.'),
  sourceExpenseId: z.string().uuid().nullish().describe('기존 일반 지출을 고정 지출로 등록할 때 이번 요청의 get_expenses 결과에서 선택한 id. 그 외 null'),
  kind: z.enum(['expense', 'income']),
  recurring: z
    .object({
      day: z.number().int().min(1).max(31).nullable().describe('매월 예정일, 말일은 31, 미확인은 null'),
      monthOffset: z.union([z.literal(0), z.literal(1)]).describe('수입을 입금 다음 달 예산에 반영하면 1, 나머지 0'),
      holidayAdjustment: z
        .enum(['none', 'previous_business_day', 'next_business_day'])
        .optional()
        .describe('주말·공휴일 조정: 기본 none, 급여 등 선지급은 previous_business_day, 대출·보험 등 다음 영업일 출금은 next_business_day')
    })
    .nullish(),
  incomeItems: z
    .array(
      z
        .object({
          itemType: z.enum(['payment', 'deduction']),
          label: z.string().trim().min(1).max(30),
          amount: z.number().int().min(-999_999_999_999).max(999_999_999_999).describe('지급은 원본 부호 유지, 공제는 양수'),
          taxClass: z.enum(['taxable', 'non_taxable']).nullable()
        })
        .refine((line) => line.itemType === 'payment' || line.amount >= 0)
    )
    .max(40)
    .nullish(),
  date: z.string().trim().max(20).nullable().describe('YYYY-MM-DD (<ledger_context>.today 기준)'),
  title: z.string().trim().min(1).max(80).describe('지출 사용처 또는 수입 제목'),
  amount: z.number().int().nonnegative().max(999_999_999_999).nullable().describe('금액(원). 고정 지출의 변동 금액 0원 포함, 미확인은 null'),
  prepaidAmount: z.number().int().nonnegative().max(999_999_999_999).nullable().optional().describe('승인 전 선불금·포인트 사용액(원)'),
  prepaidReceiptType: z.enum(EXPENSE_CASH_RECEIPT_OPTIONS).nullable().optional(),
  prepaidReceiptAmount: z.number().int().nonnegative().max(999_999_999_999).nullable().optional(),
  taxInfo: z
    .object({
      taxScope: z.enum(['worker', 'freelancer', 'business']).nullable().optional(),
      yearEndTaxType: z.enum(EXPENSE_YEAR_END_TAX_OPTIONS).nullable().optional(),
      cashReceiptType: z.enum(EXPENSE_CASH_RECEIPT_OPTIONS).nullable().optional(),
      isBusinessExpense: z.boolean().nullable().optional(),
      businessName: z.string().trim().max(60).nullable().optional(),
      proofType: z.enum(EXPENSE_PROOF_OPTIONS).nullable().optional(),
      inputVatAmount: z.number().int().nonnegative().max(999_999_999_999).nullable().optional()
    })
    .nullable()
    .optional(),
  cardPoints: z.number().int().nonnegative().max(999_999_999_999).nullable().optional().describe('명시된 적립 예정 포인트 수. 할인액에 더하지 않으며 근거가 없으면 null'),
  cardDiscount: z.number().int().nonnegative().max(999_999_999_999).nullable().optional().describe('승인 후 포인트 사용을 포함한 카드 할인액. 할인 정보가 없으면 null. amount는 할인 전 승인금액'),
  performanceReason: z.string().trim().max(120).nullable().optional(),
  includeInCardPerformance: z.boolean().nullable().optional(),
  discountPerformanceRule: z
    .enum(CARD_DISCOUNT_PERFORMANCE_RULE_VALUES)
    .nullable()
    .optional()
    .describe('할인 지출건(cardDiscount > 0, 실적 포함)의 실적 반영 규칙. approved_amount(승인액 전체), actual_paid(할인 후 결제액), excluded(실적 제외). 근거 불분명하면 null'),
  categoryName: z.string().trim().max(40).nullable().describe('지출 분류명 (<ledger_context>.categories 중 일치 항목, 불명확하면 null)'),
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
  approvalTime: z.string().trim().max(10).nullable().optional().describe('원본 거래 목록의 time을 그대로 복사, 없으면 null'),
  cardLastFour: z
    .string()
    .regex(/^[0-9*]{4}$/)
    .nullable()
    .optional(),
  cardIssuer: z.string().trim().max(60).nullable().optional(),
  paymentMethodName: z.string().trim().max(60).nullable().describe('결제 카드/계좌명 또는 입금 계좌명 (<ledger_context>.cards/assets 중 일치 항목, 불명확하면 null)'),
  memberName: z.string().trim().max(40).nullable().describe('원본 사용자 열의 실사용자 이름 그대로. 결제수단 소유자로 대체 금지. 언급 없으면 null'),
  memo: z.string().trim().max(200).nullable().describe('영수증은 짧은 품목 1~2개 또는 품목군 요약만 기록합니다. 3개 이상 상품명 나열 금지.'),
  status: z.enum(['needs_preparation', 'pending', 'paid', 'received']).nullable(),
  incomeType: z.enum(INCOME_TYPE_CODES).nullable(),
  payer: z.string().trim().max(50).nullable(),
  paymentPlanText: z.string().trim().max(60).nullable().optional().describe('원문에 적힌 납부 방식만 그대로 복사(일시불, 무이자 3개월, 할부 06 등). 명시되지 않으면 null. 숫자만 반환하지 마세요.'),
  suspectedDuplicateIds: z
    .array(z.string().trim().min(1).max(60))
    .max(5)
    .nullable()
    .describe('get_expenses 또는 get_incomes 조회 결과 중 가맹점명 변형·할인 차액 등으로 동일 거래가 의심되는 기존 레코드의 id 목록')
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
  needsInput: z.boolean().optional().describe('변경 요청 중 하나라도 사용자에게 필수 정보나 대상 확인이 더 필요할 때만 true'),
  actions: z.array(actionSchema).max(MAX_AI_ACTIONS).nullish(),
  reply: z.string().trim().min(1).max(4000).describe('저장된 말투와 길이를 처음부터 끝까지 일관되게 적용한 한국어 답변'),
  navigation: aiNavigationSchema.nullable(),
  createMonth: z
    .string()
    .regex(/^(?:20\d{2}|2100)-(?:0[1-9]|1[0-2])$/)
    .nullish()
    .describe('월별 장부 생성을 요청한 단일 연월 YYYY-MM. 그 외에는 null'),
  drafts: z.array(aiModelDraftItemSchema).max(100).nullable().optional().describe('사용자가 지출 또는 수입 등록을 요청했을 때 추출한 초안 목록. 등록 요청이 아니면 반드시 null.')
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
  @ApiProperty() monthOffset!: number;
  @ApiPropertyOptional({ enum: ['none', 'previous_business_day', 'next_business_day'] }) holidayAdjustment?: 'none' | 'previous_business_day' | 'next_business_day';
}

export class AiIncomeLineDto {
  @ApiPropertyOptional({ type: String, nullable: true }) templateCode?: string | null;
  @ApiProperty({ enum: ['payment', 'deduction'] }) itemType!: 'payment' | 'deduction';
  @ApiProperty() label!: string;
  @ApiProperty() amount!: number;
  @ApiProperty({ enum: ['taxable', 'non_taxable'], nullable: true }) taxClass!: 'taxable' | 'non_taxable' | null;
}

export class AiRecoveryDto {
  @ApiProperty() memberName!: string;
  @ApiProperty() amount!: number;
  @ApiProperty() receivedAmount!: number;
  @ApiProperty({ type: String, nullable: true }) counterpartyMemberId!: string | null;
  @ApiProperty({ type: String, nullable: true }) depositAccountId!: string | null;
}
export class AiExpenseTaxInfoDto {
  @ApiPropertyOptional({ enum: ['worker', 'freelancer', 'business'], nullable: true }) taxScope?: 'worker' | 'freelancer' | 'business' | null;
  @ApiPropertyOptional({ enum: [...EXPENSE_YEAR_END_TAX_OPTIONS], nullable: true }) yearEndTaxType?: ExpenseYearEndTaxType | null;
  @ApiPropertyOptional({ enum: [...EXPENSE_CASH_RECEIPT_OPTIONS], nullable: true }) cashReceiptType?: ExpenseCashReceiptType | null;
  @ApiPropertyOptional({ type: Boolean, nullable: true }) isBusinessExpense?: boolean | null;
  @ApiPropertyOptional({ type: String, nullable: true }) businessId?: string | null;
  @ApiPropertyOptional({ enum: [...EXPENSE_PROOF_OPTIONS], nullable: true }) proofType?: ExpenseProofType | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) inputVatAmount?: number | null;
}

export class AiDraftItemDto {
  @ApiPropertyOptional({ type: Boolean }) userExcluded?: boolean;
  @ApiPropertyOptional({ type: String, nullable: true }) sourceRowId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) paymentOwnerName?: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) installmentRound?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) installmentPrincipal?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) installmentFee?: number | null;
  @ApiPropertyOptional({ enum: ['interest_free', 'interest'], nullable: true }) installmentKind?: 'interest_free' | 'interest' | null;
  @ApiPropertyOptional({ type: [AiRecoveryDto] }) recoveries?: AiRecoveryDto[];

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

  @ApiPropertyOptional({ type: String, enum: CARD_DISCOUNT_PERFORMANCE_RULE_VALUES, nullable: true, description: '할인 지출건 실적 반영 규칙 제안' })
  discountPerformanceRule?: CardDiscountPerformanceRule | null;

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

  @ApiPropertyOptional({ type: AiExpenseTaxInfoDto, nullable: true })
  taxInfo?: AiExpenseTaxInfoDto | null;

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

export class AiTranscribeResponseDto {
  @ApiProperty({ description: '음성에서 변환된 텍스트' })
  text!: string;
}
