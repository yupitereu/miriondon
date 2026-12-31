import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EXPENSE_PAYMENT_STATUS_CODES, type ExpensePaymentStatusCode } from '@repo/domain';
import { z } from 'zod';

const signedAmountRegex = /^-?\d{1,15}$/;

export const fundsQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional()
});

export type FundsQueryInput = z.infer<typeof fundsQuerySchema>;

export const saveFundAdjustmentSchema = z
  .object({
    assetId: z.uuid(),
    sourceAssetId: z.uuid().nullable().optional(),
    amount: z.string().regex(signedAmountRegex),
    memo: z.string().trim().max(200).optional()
  })
  .strict();

export type SaveFundAdjustmentInput = z.infer<typeof saveFundAdjustmentSchema>;

export const fundTransitionItemSchema = z
  .object({
    occurrenceId: z.uuid(),
    version: z.string().regex(/^\d+$/)
  })
  .strict();

export type FundTransitionItemInput = z.infer<typeof fundTransitionItemSchema>;

export const fundBalanceReflectionSchema = z
  .object({
    accountId: z.uuid(),
    accountVersion: z.string().regex(/^\d+$/),
    delta: z.string().regex(signedAmountRegex)
  })
  .strict();

export type FundBalanceReflectionInput = z.infer<typeof fundBalanceReflectionSchema>;

export const fundAdjustmentReflectionSchema = z
  .object({
    assetId: z.uuid(),
    sourceAssetId: z.uuid().optional(),
    delta: z.string().regex(signedAmountRegex)
  })
  .strict();

export const transitionFundStatusSchema = z
  .object({
    targetStatus: z.enum(EXPENSE_PAYMENT_STATUS_CODES),
    items: z.array(fundTransitionItemSchema).min(1).max(200),
    balanceReflections: z.array(fundBalanceReflectionSchema).max(50).optional(),
    adjustmentReflections: z.array(fundAdjustmentReflectionSchema).max(50).optional()
  })
  .strict();

export type TransitionFundStatusInput = z.infer<typeof transitionFundStatusSchema>;

export class FundTransactionItemDto {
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

  @ApiProperty()
  transactionDate!: string;

  @ApiProperty()
  merchant!: string;

  @ApiPropertyOptional()
  installmentLabel?: string;

  @ApiProperty()
  memo!: string;

  @ApiProperty()
  paymentMethod!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  cardId?: string | null;

  @ApiProperty()
  paymentAssetId!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  fundingAssetId?: string | null;

  @ApiProperty()
  amount!: string;

  @ApiProperty({ enum: [...EXPENSE_PAYMENT_STATUS_CODES] })
  status!: ExpensePaymentStatusCode;
}

export class FundAccountMetaDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  isCash!: boolean;

  @ApiProperty()
  balance!: string;

  @ApiProperty()
  version!: string;

  @ApiProperty()
  adjustment!: string;

  @ApiPropertyOptional()
  adjustmentMemo?: string;
}

export class FundSourceAccountDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  kind!: string;

  @ApiProperty()
  subtype!: string;

  @ApiProperty()
  isCash!: boolean;

  @ApiProperty()
  balance!: string;

  @ApiProperty()
  version!: string;
}

export class FundAdjustmentSummaryDto {
  @ApiProperty()
  assetId!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  sourceAssetId?: string | null;

  @ApiProperty()
  amount!: string;

  @ApiPropertyOptional()
  memo?: string;
}

export class FundsMonthlyResponseDto {
  @ApiProperty()
  year!: number;

  @ApiProperty()
  month!: number;

  @ApiProperty({ type: [FundTransactionItemDto] })
  items!: FundTransactionItemDto[];

  @ApiProperty({ type: [FundAccountMetaDto] })
  accounts!: FundAccountMetaDto[];

  @ApiProperty({ type: [FundSourceAccountDto] })
  sourceAccounts!: FundSourceAccountDto[];

  @ApiProperty({ type: [FundAdjustmentSummaryDto] })
  adjustments!: FundAdjustmentSummaryDto[];

  @ApiProperty({ type: [String] })
  paymentMethodOptions!: string[];
}

export class FundAdjustmentResponseDto {
  @ApiProperty()
  ok!: boolean;

  @ApiProperty()
  assetId!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  sourceAssetId?: string | null;

  @ApiProperty()
  adjustment!: string;
}

export class FundAdjustedAccountDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  balance!: string;

  @ApiProperty()
  version!: string;
}

export class FundTransitionResponseDto {
  @ApiProperty()
  ok!: boolean;

  @ApiProperty({ type: [String] })
  updatedIds!: string[];

  @ApiProperty({ type: [FundAdjustedAccountDto] })
  adjustedAccounts!: FundAdjustedAccountDto[];
}

export const confirmTransactionsSchema = z
  .object({
    tokens: z.array(z.string().regex(/^[a-f0-9]{64}$/)).min(1),
    accounts: z.array(z.object({ id: z.uuid(), version: z.string().regex(/^\d+$/) }).strict())
  })
  .strict();
export type ConfirmTransactionsInput = z.infer<typeof confirmTransactionsSchema>;

export class FundConfirmationDetailDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() date!: string;
  @ApiProperty() amount!: string;
  @ApiProperty({ enum: ['needs_preparation', 'pending'] }) status!: 'needs_preparation' | 'pending';
  @ApiPropertyOptional({ type: Number, nullable: true }) installmentNo?: number | null;
  @ApiPropertyOptional({ type: String, nullable: true }) memo?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) userMemberId?: string | null;
}

export class FundConfirmationDto {
  @ApiProperty() preparationCount!: number;
  @ApiProperty() pendingCount!: number;
  @ApiProperty() token!: string;
  @ApiProperty({ enum: ['income', 'expense'] }) kind!: 'income' | 'expense';
  @ApiProperty() date!: string;
  @ApiProperty() title!: string;
  @ApiProperty() amount!: string;
  @ApiProperty() accountId!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) ownerMemberId?: string | null;
  @ApiPropertyOptional({ type: [FundConfirmationDetailDto] }) details?: FundConfirmationDetailDto[];
}
export class FundConfirmationsDto {
  @ApiProperty({ type: [FundConfirmationDto] }) items!: FundConfirmationDto[];
  @ApiProperty({ type: [FundSourceAccountDto] }) accounts!: FundSourceAccountDto[];
}

export class FundCardBillItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() merchant!: string;
  @ApiProperty() transactionDate!: string;
  @ApiProperty() amount!: number;
  @ApiProperty({ enum: ['needs_preparation', 'pending', 'paid'] }) status!: 'needs_preparation' | 'pending' | 'paid';
  @ApiPropertyOptional({ type: Number, nullable: true }) installmentNo?: number | null;
  @ApiProperty() userMemberId!: string;
}

export class FundCardBillDto {
  @ApiProperty() cardId!: string;
  @ApiProperty() cardName!: string;
  @ApiProperty() ownerMemberId!: string;
  @ApiProperty() withdrawalDate!: string;
  @ApiProperty() usagePeriod!: string;
  @ApiProperty() totalAmount!: number;
  @ApiProperty() paidCount!: number;
  @ApiProperty() pendingCount!: number;
  @ApiProperty({ type: [FundCardBillItemDto] }) items!: FundCardBillItemDto[];
}

export class FundsCardBillsResponseDto {
  @ApiProperty() year!: number;
  @ApiProperty() month!: number;
  @ApiProperty({ type: [FundCardBillDto] }) bills!: FundCardBillDto[];
}
