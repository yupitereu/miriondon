import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CARD_DISCOUNT_PERFORMANCE_RULE_VALUES,
  EXPENSE_CASH_RECEIPT_OPTIONS,
  EXPENSE_PAYMENT_STATUS_CODES,
  EXPENSE_PROOF_OPTIONS,
  EXPENSE_SOURCE_KINDS,
  EXPENSE_YEAR_END_TAX_OPTIONS,
  INSTALLMENT_KIND_CODES,
  PREPAY_METHODS,
  type PrepayMethod,
  type ExpensePaymentStatusCode,
  type ExpenseSourceKind,
  type CardDiscountPerformanceRule,
  type InstallmentKindCode
} from '@repo/domain';
import { z } from 'zod';

const yearMonthRegex = /^\d{4}-(0[1-9]|1[0-2])$/;
const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const amountRegex = /^\d{1,15}$/;
const signedDeltaRegex = /^-?\d{1,15}$/;

export const installmentBalanceReflectionSchema = z
  .object({
    accountId: z.uuid(),
    delta: z.string().regex(signedDeltaRegex),
    accountVersion: z.string().regex(/^\d+$/)
  })
  .strict()
  .refine((item) => BigInt(item.delta) !== BigInt(0), {
    message: '반영 금액은 0원일 수 없어요.'
  });

export type InstallmentBalanceReflectionInput = z.infer<typeof installmentBalanceReflectionSchema>;

export const prepayInstallmentSchema = z
  .object({
    rounds: z
      .array(z.object({ id: z.uuid(), version: z.string().regex(/^\d+$/) }).strict())
      .min(1)
      .max(120),
    method: z.enum(PREPAY_METHODS),
    payoffFee: z.string().regex(amountRegex),
    payoffAmount: z.string().regex(amountRegex),
    budgetMonth: z.string().regex(yearMonthRegex),
    payoffDate: z.string().regex(isoDateRegex),
    status: z.enum(EXPENSE_PAYMENT_STATUS_CODES),
    balanceReflections: z.array(installmentBalanceReflectionSchema).max(20).optional()
  })
  .strict()
  .refine((input) => Number(input.payoffAmount) > Number(input.payoffFee), {
    message: '선결제 원금을 1원 이상 입력해 주세요.'
  });

export type PrepayInstallmentInput = z.infer<typeof prepayInstallmentSchema>;

export const installmentIdSchema = z.uuid();

export class InstallmentRoundTaxFactsDto {
  @ApiPropertyOptional({ enum: ['worker', 'business'] })
  taxScope?: 'worker' | 'business';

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

export class InstallmentRoundSplitDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  categoryId!: string;

  @ApiProperty()
  grossAmount!: string;

  @ApiProperty()
  discountAmount!: string;

  @ApiProperty()
  feeAmount!: string;

  @ApiProperty()
  receivableShare!: string;

  @ApiPropertyOptional({ type: InstallmentRoundTaxFactsDto, nullable: true })
  taxFacts?: InstallmentRoundTaxFactsDto | null;
}

export class InstallmentRoundRecoveryDto {
  @ApiProperty()
  id!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  counterpartyMemberId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  counterpartyName!: string | null;

  @ApiProperty()
  targetAmount!: string;

  @ApiProperty()
  receivedAmount!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  depositAccountId!: string | null;

  @ApiProperty()
  version!: string;
}

export class InstallmentRoundRecordDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  expenseId!: string;

  @ApiProperty()
  version!: string;

  @ApiProperty()
  expenseVersion!: string;

  @ApiProperty()
  transactionDate!: string;

  @ApiProperty()
  budgetMonth!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  scheduledOn!: string | null;

  @ApiProperty()
  merchant!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  memo!: string | null;

  @ApiProperty()
  approvedAmount!: string;

  @ApiProperty()
  cardDiscount!: string;

  @ApiPropertyOptional({ enum: [...CARD_DISCOUNT_PERFORMANCE_RULE_VALUES], nullable: true })
  discountPerformanceRule!: CardDiscountPerformanceRule | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  cardPoints!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  prepaidAmount?: string | null;

  @ApiPropertyOptional({ enum: [...EXPENSE_CASH_RECEIPT_OPTIONS], nullable: true })
  prepaidReceiptType?: (typeof EXPENSE_CASH_RECEIPT_OPTIONS)[number] | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  prepaidReceiptAmount?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  cardId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  assetId!: string | null;

  @ApiProperty()
  ownerMemberId!: string;

  @ApiProperty()
  userMemberId!: string;

  @ApiProperty()
  paymentAssetId!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  fundingAssetId!: string | null;

  @ApiProperty({ enum: [...EXPENSE_PAYMENT_STATUS_CODES] })
  status!: ExpensePaymentStatusCode;

  @ApiProperty({ enum: [...EXPENSE_SOURCE_KINDS] })
  sourceKind!: ExpenseSourceKind;

  @ApiPropertyOptional({ type: String, nullable: true })
  sourceRuleId!: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  installmentNo!: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  installmentTotalCount!: number | null;

  @ApiPropertyOptional({ enum: [...INSTALLMENT_KIND_CODES], nullable: true })
  installmentKind!: InstallmentKindCode | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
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

  @ApiPropertyOptional({ type: String, nullable: true })
  performanceState!: string | null;

  @ApiProperty({ type: [InstallmentRoundSplitDto] })
  splits!: InstallmentRoundSplitDto[];

  @ApiProperty({ type: [InstallmentRoundRecoveryDto] })
  recoveries!: InstallmentRoundRecoveryDto[];
}

export class InstallmentRoundDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  version!: string;

  @ApiProperty()
  roundNumber!: number;

  @ApiProperty()
  totalMonths!: number;

  @ApiPropertyOptional()
  roundLabel?: string;

  @ApiProperty()
  isPayoffRound!: boolean;

  @ApiProperty({ description: 'YYYY.MM' })
  yearMonth!: string;

  @ApiProperty({ description: 'MM.DD' })
  dateLabel!: string;

  @ApiProperty({ description: 'YYYY-MM-DD' })
  dueDate!: string;

  @ApiProperty()
  basePrincipal!: string;

  @ApiProperty()
  amount!: string;

  @ApiProperty({ enum: [...EXPENSE_PAYMENT_STATUS_CODES] })
  status!: ExpensePaymentStatusCode;

  @ApiProperty()
  hasRecovery!: boolean;

  @ApiProperty()
  recoveryAmount!: string;

  @ApiProperty({ type: InstallmentRoundRecordDto })
  occurrenceRecord!: InstallmentRoundRecordDto;
}

export class InstallmentPlanDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  expenseId!: string;

  @ApiProperty()
  merchant!: string;

  @ApiProperty()
  memo!: string;

  @ApiProperty()
  categoryName!: string;

  @ApiProperty()
  paymentMethod!: string;

  @ApiPropertyOptional({ enum: PREPAY_METHODS })
  defaultPrepayMethod?: PrepayMethod;

  @ApiPropertyOptional({ type: String })
  prepayCredit?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  cardId?: string | null;

  @ApiProperty()
  userMemberId!: string;

  @ApiProperty({ description: 'YYYY-MM-DD' })
  approvalDate!: string;

  @ApiProperty()
  approvedAmount!: string;

  @ApiProperty()
  cardDiscount!: string;

  @ApiProperty({ enum: [...INSTALLMENT_KIND_CODES] })
  installmentKind!: InstallmentKindCode;

  @ApiProperty()
  totalMonths!: number;

  @ApiProperty()
  includeInCardPerformance!: boolean;

  @ApiProperty({ enum: ['active', 'completed'] })
  status!: 'active' | 'completed';

  @ApiProperty()
  isEarlyPaid!: boolean;

  @ApiPropertyOptional()
  settledNote?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD' })
  completedDate?: string;

  @ApiProperty({ type: [InstallmentRoundDto] })
  rounds!: InstallmentRoundDto[];
}

export class InstallmentsResponseDto {
  @ApiProperty({ type: [InstallmentPlanDto] })
  plans!: InstallmentPlanDto[];

  @ApiProperty({ type: [String] })
  cardOptions!: string[];
}

export class PrepayAdjustedAccountDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  balance!: string;

  @ApiProperty()
  version!: string;
}

export class PrepayInstallmentResponseDto {
  @ApiProperty()
  ok!: boolean;

  @ApiProperty()
  installmentId!: string;

  @ApiProperty()
  payoffOccurrenceId!: string;

  @ApiProperty()
  isFullySettled!: boolean;

  @ApiProperty({ type: [String] })
  closedOccurrenceIds!: string[];

  @ApiPropertyOptional({ type: [PrepayAdjustedAccountDto] })
  adjustedAccounts?: PrepayAdjustedAccountDto[];
}

export class DeleteInstallmentResponseDto {
  @ApiProperty()
  ok!: boolean;

  @ApiProperty()
  installmentId!: string;

  @ApiProperty({ type: [String] })
  deletedOccurrenceIds!: string[];
}
