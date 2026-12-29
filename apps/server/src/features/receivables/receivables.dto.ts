import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CARD_DISCOUNT_PERFORMANCE_RULE_VALUES,
  EXPENSE_CASH_RECEIPT_OPTIONS,
  EXPENSE_PAYMENT_STATUS_CODES,
  EXPENSE_PROOF_OPTIONS,
  EXPENSE_SOURCE_KINDS,
  EXPENSE_YEAR_END_TAX_OPTIONS,
  INSTALLMENT_KIND_CODES,
  type ExpensePaymentStatusCode,
  type ExpenseSourceKind,
  type CardDiscountPerformanceRule,
  type InstallmentKindCode
} from '@repo/domain';
import { z } from 'zod';

const signedAmountRegex = /^-?\d{1,15}$/;

export const bulkReceiveItemSchema = z
  .object({
    receivableId: z.uuid(),
    version: z.string().regex(/^\d+$/),
    depositAccountId: z.uuid(),
    sourceAccountId: z.uuid().nullable().optional()
  })
  .strict();

export type BulkReceiveItemInput = z.infer<typeof bulkReceiveItemSchema>;

export const receivableBalanceReflectionSchema = z
  .object({
    accountId: z.uuid(),
    accountVersion: z.string().regex(/^\d+$/),
    delta: z.string().regex(signedAmountRegex)
  })
  .strict();

export type ReceivableBalanceReflectionInput = z.infer<typeof receivableBalanceReflectionSchema>;

export const bulkReceiveSchema = z
  .object({
    items: z.array(bulkReceiveItemSchema).min(1).max(200),
    applyToBalance: z.boolean(),
    balanceReflections: z.array(receivableBalanceReflectionSchema).max(50).optional()
  })
  .strict();

export type BulkReceiveInput = z.infer<typeof bulkReceiveSchema>;

export class ReceivableRoundTaxFactsDto {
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

export class ReceivableRoundSplitDto {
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

  @ApiPropertyOptional({ type: ReceivableRoundTaxFactsDto, nullable: true })
  taxFacts?: ReceivableRoundTaxFactsDto | null;
}

export class ReceivableRoundRecoveryDto {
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

export class ReceivableOccurrenceRecordDto {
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

  @ApiProperty({ type: [ReceivableRoundSplitDto] })
  splits!: ReceivableRoundSplitDto[];

  @ApiProperty({ type: [ReceivableRoundRecoveryDto] })
  recoveries!: ReceivableRoundRecoveryDto[];
}

export class ReceivableEntryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  version!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  counterpartyMemberId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  counterpartyName?: string | null;

  @ApiProperty()
  isMember!: boolean;

  @ApiProperty()
  isNonMember!: boolean;

  @ApiProperty()
  targetAmount!: string;

  @ApiProperty()
  receivedAmount!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  depositAccountId?: string | null;

  @ApiProperty()
  depositAccountName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  sourceAccountId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  sourceAccountName?: string | null;
}

export class ReceivableRecordDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  expenseId!: string;

  @ApiProperty()
  version!: string;

  @ApiProperty({ description: 'YYYY.MM' })
  yearMonth!: string;

  @ApiProperty({ description: 'MM.DD' })
  dateLabel!: string;

  @ApiProperty({ description: 'YYYY-MM-DD' })
  transactionDate!: string;

  @ApiProperty()
  merchant!: string;

  @ApiProperty()
  memo!: string;

  @ApiProperty()
  categoryLabel!: string;

  @ApiProperty()
  paymentMethod!: string;

  @ApiProperty({ enum: [...EXPENSE_PAYMENT_STATUS_CODES] })
  paymentStatus!: ExpensePaymentStatusCode;

  @ApiProperty()
  actualAmount!: string;

  @ApiProperty({ type: [ReceivableEntryDto] })
  entries!: ReceivableEntryDto[];

  @ApiProperty({ type: ReceivableOccurrenceRecordDto })
  occurrenceRecord!: ReceivableOccurrenceRecordDto;
}

export class ReceivableAccountOptionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  ownerMemberId!: string;

  @ApiProperty()
  isCash!: boolean;

  @ApiPropertyOptional()
  kind?: string;

  @ApiProperty()
  subtype!: string;

  @ApiProperty()
  balance!: string;

  @ApiProperty()
  version!: string;
}

export class ReceivablesResponseDto {
  @ApiProperty({ type: [ReceivableRecordDto] })
  records!: ReceivableRecordDto[];

  @ApiProperty({ type: [ReceivableAccountOptionDto] })
  accounts!: ReceivableAccountOptionDto[];
}

export class ReceivableAdjustedAccountDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  balance!: string;

  @ApiProperty()
  version!: string;
}

export class BulkReceiveResponseDto {
  @ApiProperty()
  ok!: boolean;

  @ApiProperty({ type: [String] })
  updatedReceivableIds!: string[];

  @ApiProperty({ type: [ReceivableAdjustedAccountDto] })
  adjustedAccounts!: ReceivableAdjustedAccountDto[];
}
