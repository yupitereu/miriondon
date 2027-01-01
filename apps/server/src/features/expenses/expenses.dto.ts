import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  EXPENSE_CASH_RECEIPT_OPTIONS,
  EXPENSE_PAYMENT_STATUS_CODES,
  EXPENSE_PROOF_OPTIONS,
  EXPENSE_SOURCE_KINDS,
  EXPENSE_YEAR_END_TAX_OPTIONS,
  CARD_DISCOUNT_PERFORMANCE_RULE_VALUES,
  INSTALLMENT_KIND_CODES,
  type ExpensePaymentStatusCode,
  type ExpenseSourceKind,
  type CardDiscountPerformanceRule,
  type InstallmentKindCode
} from '@repo/domain';
import { z } from 'zod';

import { prepaidFields, validPrepaidReceipt } from './expense-prepaid';

const yearMonthRegex = /^\d{4}-(0[1-9]|1[0-2])$/;
const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const amountRegex = /^\d{1,15}$/;
const signedDeltaRegex = /^-?\d{1,15}$/;

export const expensesQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional()
});

export type ExpensesQueryInput = z.infer<typeof expensesQuerySchema>;

export const expenseTaxFactsSchema = z
  .object({
    taxScope: z.enum(['worker', 'freelancer', 'business']).optional(),
    yearEndTaxType: z.enum(EXPENSE_YEAR_END_TAX_OPTIONS).optional(),
    cashReceiptType: z.enum(EXPENSE_CASH_RECEIPT_OPTIONS).optional(),
    isBusinessExpense: z.boolean().optional(),
    businessId: z.string().trim().max(80).optional(),
    proofType: z.enum(EXPENSE_PROOF_OPTIONS).optional(),
    inputVatAmount: z.string().regex(amountRegex).nullable().optional()
  })
  .strict();

export type ExpenseTaxFactsInput = z.infer<typeof expenseTaxFactsSchema>;

export const expenseSplitInputSchema = z
  .object({
    categoryId: z.uuid(),
    grossAmount: z.string().regex(amountRegex),
    discountAmount: z.string().regex(amountRegex),
    feeAmount: z.string().regex(amountRegex),
    taxFacts: expenseTaxFactsSchema.nullable().optional()
  })
  .strict();

export type ExpenseSplitInput = z.infer<typeof expenseSplitInputSchema>;

export const expenseRecoveryInputSchema = z
  .object({
    id: z.uuid().optional(),
    counterpartyMemberId: z.uuid().nullable().optional(),
    counterpartyName: z.string().trim().max(50).nullable().optional(),
    targetAmount: z.string().regex(amountRegex),
    receivedAmount: z.string().regex(amountRegex),
    depositAccountId: z.uuid().nullable().optional()
  })
  .strict()
  .refine((item) => Boolean(item.counterpartyMemberId) !== Boolean(item.counterpartyName?.trim()), {
    message: '회수 대상을 구성원 또는 직접 입력 중 하나로 지정해 주세요.'
  });

export type ExpenseRecoveryInput = z.infer<typeof expenseRecoveryInputSchema>;

export const expenseBalanceReflectionSchema = z
  .object({
    accountId: z.uuid(),
    delta: z.string().regex(signedDeltaRegex),
    accountVersion: z.string().regex(/^\d+$/)
  })
  .strict();

export type ExpenseBalanceReflectionInput = z.infer<typeof expenseBalanceReflectionSchema>;

export const expenseAdjustmentReflectionSchema = z
  .object({
    assetId: z.uuid(),
    sourceAssetId: z.uuid().nullable().optional(),
    delta: z.string().regex(signedDeltaRegex)
  })
  .strict();

export type ExpenseAdjustmentReflectionInput = z.infer<typeof expenseAdjustmentReflectionSchema>;

const expenseMutationBaseSchema = z
  .object({
    cardId: z.uuid().nullable().optional(),
    assetId: z.uuid().nullable().optional(),
    userMemberId: z.uuid(),
    transactionDate: z.string().regex(isoDateRegex),
    budgetMonth: z.string().regex(yearMonthRegex),
    merchant: z.string().trim().min(1).max(80),
    memo: z.string().trim().max(200).nullable().optional(),
    approvedAmount: z.string().regex(amountRegex),
    cardDiscount: z.string().regex(amountRegex),
    discountPerformanceRule: z.enum(CARD_DISCOUNT_PERFORMANCE_RULE_VALUES).nullable().optional(),
    ...prepaidFields.shape,
    cardPoints: z.string().regex(amountRegex).nullable().optional(),
    paymentPlan: z.enum(['lump_sum', 'installment']),
    installmentKind: z.enum(INSTALLMENT_KIND_CODES).optional(),
    installmentMonths: z.number().int().min(2).max(120).optional(),
    installmentRound: z.number().int().min(1).max(120).optional(),
    installmentPrincipal: z.string().regex(amountRegex).nullable().optional(),
    installmentFee: z.string().regex(amountRegex).optional(),
    status: z.enum(EXPENSE_PAYMENT_STATUS_CODES),
    fundingAssetId: z.uuid().nullable().optional(),
    includeInCardPerformance: z.boolean(),
    sourceKind: z.enum(EXPENSE_SOURCE_KINDS).optional(),
    sourceRuleId: z.uuid().nullable().optional(),
    splits: z.array(expenseSplitInputSchema).min(1).max(30),
    recoveries: z.array(expenseRecoveryInputSchema).max(30),
    balanceReflections: z.array(expenseBalanceReflectionSchema).max(20).optional(),
    adjustmentReflections: z.array(expenseAdjustmentReflectionSchema).max(20).optional()
  })
  .strict();

const prepaidError = { message: '선불금 현금영수증 발급 유형과 금액을 확인해 주세요. 발급 금액은 선불금 사용액을 넘을 수 없어요.' };
export const createExpenseSchema = expenseMutationBaseSchema.refine(validPrepaidReceipt, prepaidError).refine((input) => Boolean(input.cardId) !== Boolean(input.assetId), {
  message: '결제 수단을 카드 또는 자산 중 하나로 선택해 주세요.'
});

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;

export const updateExpenseSchema = expenseMutationBaseSchema
  .extend({
    version: z.string().regex(/^\d+$/)
  })
  .refine(validPrepaidReceipt, prepaidError)
  .refine((input) => Boolean(input.cardId) !== Boolean(input.assetId), {
    message: '결제 수단을 카드 또는 자산 중 하나로 선택해 주세요.'
  });

export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;

export const deleteExpenseQuerySchema = z.object({
  version: z.string().regex(/^\d+$/).optional()
});

export type DeleteExpenseQueryInput = z.infer<typeof deleteExpenseQuerySchema>;

export class ExpenseTaxFactsDto {
  @ApiPropertyOptional({ enum: ['worker', 'freelancer', 'business'] })
  taxScope?: 'worker' | 'freelancer' | 'business';

  @ApiPropertyOptional({ enum: [...EXPENSE_YEAR_END_TAX_OPTIONS] })
  yearEndTaxType?: (typeof EXPENSE_YEAR_END_TAX_OPTIONS)[number];

  @ApiPropertyOptional({ enum: [...EXPENSE_CASH_RECEIPT_OPTIONS] })
  cashReceiptType?: (typeof EXPENSE_CASH_RECEIPT_OPTIONS)[number];

  @ApiPropertyOptional()
  isBusinessExpense?: boolean;

  @ApiPropertyOptional()
  businessId?: string;

  @ApiPropertyOptional({ enum: [...EXPENSE_PROOF_OPTIONS] })
  proofType?: (typeof EXPENSE_PROOF_OPTIONS)[number];

  @ApiPropertyOptional({ type: String, nullable: true })
  inputVatAmount?: string | null;
}

export class ExpenseSplitDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  categoryId!: string;

  @ApiProperty()
  grossAmount!: string;

  @ApiProperty()
  discountAmount!: string;

  @ApiProperty()
  feeAmount!: string;

  @ApiProperty()
  receivableShare!: string;

  @ApiProperty({ type: ExpenseTaxFactsDto, nullable: true })
  taxFacts!: ExpenseTaxFactsDto | null;
}

export class ExpenseRecoveryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  counterpartyMemberId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  counterpartyName!: string | null;

  @ApiProperty()
  targetAmount!: string;

  @ApiProperty()
  receivedAmount!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  depositAccountId!: string | null;

  @ApiProperty()
  version!: string;
}

export class ExpenseOccurrenceRecordDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  expenseId!: string;

  @ApiProperty()
  version!: string;

  @ApiProperty()
  expenseVersion!: string;

  @ApiProperty()
  transactionDate!: string;

  @ApiProperty()
  budgetMonth!: string;

  @ApiProperty({ type: String, nullable: true })
  scheduledOn!: string | null;

  @ApiProperty()
  merchant!: string;

  @ApiProperty({ type: String, nullable: true })
  memo!: string | null;

  @ApiProperty()
  approvedAmount!: string;

  @ApiProperty()
  cardDiscount!: string;

  @ApiProperty({ enum: [...CARD_DISCOUNT_PERFORMANCE_RULE_VALUES], nullable: true })
  discountPerformanceRule!: CardDiscountPerformanceRule | null;

  @ApiProperty({ type: String, nullable: true })
  cardPoints!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  prepaidAmount?: string | null;

  @ApiPropertyOptional({ enum: [...EXPENSE_CASH_RECEIPT_OPTIONS], nullable: true })
  prepaidReceiptType?: (typeof EXPENSE_CASH_RECEIPT_OPTIONS)[number] | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  prepaidReceiptAmount?: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  cardId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  assetId!: string | null;

  @ApiProperty({ format: 'uuid' })
  ownerMemberId!: string;

  @ApiProperty({ format: 'uuid' })
  userMemberId!: string;

  @ApiProperty({ format: 'uuid' })
  paymentAssetId!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  fundingAssetId!: string | null;

  @ApiProperty({ enum: [...EXPENSE_PAYMENT_STATUS_CODES] })
  status!: ExpensePaymentStatusCode;

  @ApiProperty({ enum: [...EXPENSE_SOURCE_KINDS] })
  sourceKind!: ExpenseSourceKind;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  sourceRuleId!: string | null;

  @ApiProperty({ type: Number, nullable: true })
  installmentNo!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  installmentTotalCount!: number | null;

  @ApiProperty({ enum: [...INSTALLMENT_KIND_CODES], nullable: true })
  installmentKind!: InstallmentKindCode | null;

  @ApiProperty({ type: Number, nullable: true })
  installmentInitialNo!: number | null;

  @ApiProperty()
  installmentPrincipal!: string;

  @ApiProperty()
  installmentFee!: string;

  @ApiProperty()
  payableAmount!: string;

  @ApiProperty()
  installmentFixedPrincipalSum!: string;

  @ApiProperty()
  installmentRemainingEditableCount!: number;

  @ApiProperty()
  hasLockedSiblingRounds!: boolean;

  @ApiProperty({ type: String, nullable: true })
  performanceState!: string | null;

  @ApiProperty({ type: [ExpenseSplitDto] })
  splits!: ExpenseSplitDto[];

  @ApiProperty({ type: [ExpenseRecoveryDto] })
  recoveries!: ExpenseRecoveryDto[];
}

export class ExpenseCategoryOptionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  iconKey!: string;

  @ApiProperty()
  color!: number;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  isSavings!: boolean;
}

export class ExpenseMemberBusinessDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  active!: boolean;
}

export class ExpenseMemberTaxProfileDto {
  @ApiProperty({ type: Boolean })
  isWorker!: boolean;

  @ApiProperty({ type: Boolean })
  isBusiness!: boolean;

  @ApiPropertyOptional({ type: Boolean })
  isFreelancer?: boolean;

  @ApiProperty({ type: [ExpenseMemberBusinessDto] })
  businesses!: ExpenseMemberBusinessDto[];
}

export class ExpenseMemberOptionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: ExpenseMemberTaxProfileDto, nullable: true })
  taxProfile!: ExpenseMemberTaxProfileDto | null;
}

export class ExpenseCardOptionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  displayName!: string;

  @ApiProperty()
  lastFour!: string;

  @ApiPropertyOptional()
  issuer?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  plateColor?: string | null;

  @ApiPropertyOptional({ enum: ['vertical', 'horizontal'] })
  plateOrientation?: 'vertical' | 'horizontal';

  @ApiProperty({ enum: ['credit', 'debit'] })
  cardType!: 'credit' | 'debit';

  @ApiProperty({ format: 'uuid' })
  ownerMemberId!: string;

  @ApiProperty({ format: 'uuid' })
  paymentAssetId!: string;

  @ApiProperty({ format: 'uuid' })
  fundingAssetId!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty({ type: String, nullable: true })
  installmentRule!: string | null;

  @ApiProperty()
  performanceRuleConfirmed!: boolean;

  @ApiProperty()
  hasPerformanceCondition!: boolean;

  @ApiProperty({ type: String, nullable: true })
  exclusionText!: string | null;
}

export class ExpenseAccountOptionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ format: 'uuid' })
  ownerMemberId!: string;

  @ApiProperty()
  kind!: string;

  @ApiProperty()
  subtype!: string;

  @ApiProperty()
  valuationMode!: string;

  @ApiProperty()
  status!: string;

  @ApiPropertyOptional()
  isPrivate?: boolean;
}

export class ExpensesMonthlyResponseDto {
  @ApiProperty({ format: 'uuid' })
  ledgerId!: string;

  @ApiProperty()
  year!: number;

  @ApiProperty()
  month!: number;

  @ApiProperty({ enum: ['owner', 'admin', 'member'], nullable: true })
  role!: 'owner' | 'admin' | 'member' | null;

  @ApiProperty({ format: 'uuid' })
  myMemberId!: string;

  @ApiProperty()
  taxRecordingEnabled!: boolean;

  @ApiProperty()
  activeInstallmentCount!: number;

  @ApiProperty({ type: [ExpenseCategoryOptionDto] })
  categories!: ExpenseCategoryOptionDto[];

  @ApiProperty({ type: [ExpenseMemberOptionDto] })
  members!: ExpenseMemberOptionDto[];

  @ApiProperty({ type: [ExpenseCardOptionDto] })
  cards!: ExpenseCardOptionDto[];

  @ApiProperty({ type: [ExpenseAccountOptionDto] })
  accounts!: ExpenseAccountOptionDto[];

  @ApiProperty({ type: [ExpenseOccurrenceRecordDto] })
  expenses!: ExpenseOccurrenceRecordDto[];
}

export class ExpenseAdjustedAccountDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  balance!: string;

  @ApiProperty()
  version!: string;
}

export class ExpenseMutationResponseDto {
  @ApiProperty()
  ok!: boolean;

  @ApiProperty({ format: 'uuid' })
  occurrenceId!: string;

  @ApiProperty({ format: 'uuid' })
  expenseId!: string;

  @ApiProperty()
  version!: string;

  @ApiProperty({ type: [ExpenseAdjustedAccountDto] })
  adjustedAccounts!: ExpenseAdjustedAccountDto[];
}

export class ExpenseDeleteResponseDto {
  @ApiProperty()
  ok!: boolean;

  @ApiProperty({ type: [String] })
  deletedOccurrenceIds!: string[];
}
