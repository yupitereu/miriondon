import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { INCOME_TYPE_CODES, type IncomeTypeCode } from '@repo/domain';
import { z } from 'zod';

const yearMonthRegex = /^\d{4}-(0[1-9]|1[0-2])$/;
const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const amountRegex = /^\d{1,15}$/;

export const incomesQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional()
});

export type IncomesQueryInput = z.infer<typeof incomesQuerySchema>;

export const incomeItemInputSchema = z
  .object({
    itemType: z.enum(['payment', 'deduction']),
    label: z.string().trim().min(1).max(30),
    amount: z
      .string()
      .regex(/^-?\d{1,15}$/)
      .nullable(),
    taxClass: z.enum(['taxable', 'non_taxable']).nullable().optional(),
    templateCode: z.string().trim().max(60).nullable().optional()
  })
  .strict()
  .refine((item) => item.itemType === 'payment' || !item.amount?.startsWith('-'), { path: ['amount'], message: '공제액은 음수일 수 없어요.' });

export type IncomeItemInput = z.infer<typeof incomeItemInputSchema>;

export const incomeDetailsInputSchema = z
  .object({
    businessId: z.string().trim().max(80).optional(),
    relatedAssetId: z.uuid().nullable().optional(),
    employment: z.enum(['상용근로', '일용근로']).optional(),
    vatStatus: z.enum(['포함', '별도', '해당 없음']).optional(),
    vatAmount: z.string().regex(amountRegex).optional(),
    financialSource: z.enum(['국내', '국외']).optional(),
    domesticWithholding: z.enum(['원천징수함', '원천징수 없음']).optional(),
    financialProduct: z.string().trim().max(50).optional(),
    pensionWithdrawal: z.enum(['연금수령', '연금외수령']).optional(),
    paymentReason: z.string().trim().max(50).optional(),
    necessaryExpenses: z.string().regex(amountRegex).optional(),
    serviceStart: z.string().regex(isoDateRegex).optional(),
    serviceEnd: z.string().regex(isoDateRegex).optional(),
    retirementAccountTransfer: z.enum(['이체함', '이체하지 않음']).optional(),
    taxDeferral: z.enum(['과세이연 적용', '과세이연 미적용']).optional(),
    disposedAsset: z.string().trim().max(50).optional(),
    disposalDate: z.string().regex(isoDateRegex).optional(),
    acquisitionCost: z.string().regex(amountRegex).optional(),
    disposalExpenses: z.string().regex(amountRegex).optional()
  })
  .strict();

export type IncomeDetailsInput = z.infer<typeof incomeDetailsInputSchema>;

const incomeInputSchema = z
  .object({
    ownerMemberId: z.uuid(),
    assetId: z.uuid(),
    incomeType: z.enum(INCOME_TYPE_CODES),
    title: z.string().trim().min(1).max(80),
    payer: z.string().trim().max(50).nullable().optional(),
    paymentDate: z.string().regex(isoDateRegex),
    budgetMonth: z.string().regex(yearMonthRegex),
    attributionMonth: z.string().regex(yearMonthRegex),
    status: z.enum(['pending', 'received']),
    sourceRuleId: z.uuid().optional(),
    reflectAccountBalance: z.boolean().optional(),
    balanceAccountVersion: z.string().regex(/^\d+$/).optional(),
    items: z.array(incomeItemInputSchema).min(1).max(100),
    details: incomeDetailsInputSchema.optional()
  })
  .strict();

export const createIncomeSchema = incomeInputSchema.refine((input) => !input.reflectAccountBalance || (input.status === 'received' && Boolean(input.balanceAccountVersion)), {
  message: '입금 완료와 계좌 잔액 정보를 확인해 주세요.'
});

export type CreateIncomeInput = z.infer<typeof createIncomeSchema>;

export const updateIncomeSchema = incomeInputSchema
  .extend({
    version: z.string().regex(/^\d+$/),
    reflectAccountBalance: z.boolean().optional(),
    balanceAccountVersion: z.string().regex(/^\d+$/).optional(),
    previousBalanceAccountVersion: z.string().regex(/^\d+$/).optional()
  })
  .refine((input) => !input.reflectAccountBalance || Boolean(input.balanceAccountVersion), { message: '계좌 잔액 정보를 다시 확인해 주세요.' })
  .strict();

export type UpdateIncomeInput = z.infer<typeof updateIncomeSchema>;

export const deleteIncomeQuerySchema = z
  .object({
    version: z.string().regex(/^\d+$/).optional(),
    reflectAccountBalance: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    balanceAccountVersion: z.string().regex(/^\d+$/).optional()
  })
  .refine((input) => !input.reflectAccountBalance || Boolean(input.balanceAccountVersion), { message: '계좌 잔액 정보를 다시 확인해 주세요.' });

export type DeleteIncomeQueryInput = z.infer<typeof deleteIncomeQuerySchema>;

export class IncomeItemDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ['payment', 'deduction'] })
  itemType!: 'payment' | 'deduction';

  @ApiProperty()
  label!: string;

  @ApiProperty({ type: String, nullable: true })
  amount!: string | null;

  @ApiProperty({ enum: ['taxable', 'non_taxable'], nullable: true })
  taxClass!: 'taxable' | 'non_taxable' | null;

  @ApiProperty({ type: String, nullable: true })
  templateCode!: string | null;
}

export class IncomeDetailsDto {
  @ApiPropertyOptional()
  businessId?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  relatedAssetId?: string | null;

  @ApiPropertyOptional({ enum: ['상용근로', '일용근로'] })
  employment?: '상용근로' | '일용근로';

  @ApiPropertyOptional({ enum: ['포함', '별도', '해당 없음'] })
  vatStatus?: '포함' | '별도' | '해당 없음';

  @ApiPropertyOptional()
  vatAmount?: string;

  @ApiPropertyOptional({ enum: ['국내', '국외'] })
  financialSource?: '국내' | '국외';

  @ApiPropertyOptional({ enum: ['원천징수함', '원천징수 없음'] })
  domesticWithholding?: '원천징수함' | '원천징수 없음';

  @ApiPropertyOptional()
  financialProduct?: string;

  @ApiPropertyOptional({ enum: ['연금수령', '연금외수령'] })
  pensionWithdrawal?: '연금수령' | '연금외수령';

  @ApiPropertyOptional()
  paymentReason?: string;

  @ApiPropertyOptional()
  necessaryExpenses?: string;

  @ApiPropertyOptional()
  serviceStart?: string;

  @ApiPropertyOptional()
  serviceEnd?: string;

  @ApiPropertyOptional({ enum: ['이체함', '이체하지 않음'] })
  retirementAccountTransfer?: '이체함' | '이체하지 않음';

  @ApiPropertyOptional({ enum: ['과세이연 적용', '과세이연 미적용'] })
  taxDeferral?: '과세이연 적용' | '과세이연 미적용';

  @ApiPropertyOptional()
  disposedAsset?: string;

  @ApiPropertyOptional()
  disposalDate?: string;

  @ApiPropertyOptional()
  acquisitionCost?: string;

  @ApiPropertyOptional()
  disposalExpenses?: string;
}

export class IncomeRecordDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  ownerMemberId!: string;

  @ApiProperty()
  assetId!: string;

  @ApiProperty({ enum: INCOME_TYPE_CODES })
  incomeType!: IncomeTypeCode;

  @ApiProperty()
  title!: string;

  @ApiProperty({ type: String, nullable: true })
  payer!: string | null;

  @ApiProperty({ type: String, nullable: true })
  paymentDate!: string | null;

  @ApiProperty()
  budgetMonth!: string;

  @ApiProperty()
  attributionMonth!: string;

  @ApiProperty({ enum: ['pending', 'received'] })
  status!: 'pending' | 'received';

  @ApiProperty()
  recurring!: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  sourceRuleId?: string | null;

  @ApiProperty()
  version!: string;

  @ApiProperty({ type: [IncomeItemDto] })
  payments!: IncomeItemDto[];

  @ApiProperty({ type: [IncomeItemDto] })
  deductions!: IncomeItemDto[];

  @ApiProperty({ type: IncomeDetailsDto, nullable: true })
  details!: IncomeDetailsDto | null;
}

export class IncomeMemberBusinessDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  active!: boolean;
}

export class IncomeMemberTaxProfileDto {
  @ApiProperty({ type: Boolean })
  isWorker!: boolean;

  @ApiProperty({ type: Boolean })
  isBusiness!: boolean;

  @ApiPropertyOptional({ type: Boolean })
  isFreelancer?: boolean;

  @ApiProperty({ type: [IncomeMemberBusinessDto] })
  businesses!: IncomeMemberBusinessDto[];
}

export class IncomeMemberDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ type: IncomeMemberTaxProfileDto, nullable: true })
  taxProfile!: IncomeMemberTaxProfileDto | null;
}

export class IncomeDepositAccountDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  ownerMemberId!: string;

  @ApiPropertyOptional()
  kind?: string;

  @ApiProperty()
  subtype!: string;

  @ApiProperty()
  status!: string;
}

export class IncomeRelatedAssetDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  ownerMemberId!: string;

  @ApiProperty()
  kind!: string;

  @ApiProperty()
  subtype!: string;

  @ApiProperty()
  status!: string;
}

export class IncomesMonthlyResponseDto {
  @ApiProperty()
  ledgerId!: string;

  @ApiProperty()
  year!: number;

  @ApiProperty()
  month!: number;

  @ApiProperty({ enum: ['owner', 'admin', 'member'], nullable: true })
  role!: 'owner' | 'admin' | 'member' | null;

  @ApiProperty()
  myMemberId!: string;

  @ApiProperty()
  taxRecordingEnabled!: boolean;

  @ApiProperty({ type: [IncomeMemberDto] })
  members!: IncomeMemberDto[];

  @ApiProperty({ type: [IncomeDepositAccountDto] })
  depositAccounts!: IncomeDepositAccountDto[];

  @ApiProperty({ type: [IncomeRelatedAssetDto] })
  relatedAssets!: IncomeRelatedAssetDto[];

  @ApiProperty({ type: [IncomeRecordDto] })
  incomes!: IncomeRecordDto[];

  @ApiProperty()
  monthlyBudgetTotal!: number;
}

export class AffectedMonthIncomeSummaryDto {
  @ApiProperty()
  month!: string;

  @ApiProperty()
  netTotal!: number;
}

export class IncomeAdjustedAccountDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() balance!: string;
  @ApiProperty() version!: string;
}

export class IncomeMutationResponseDto {
  @ApiProperty()
  ok!: boolean;

  @ApiProperty()
  id!: string;

  @ApiProperty()
  version!: string;

  @ApiProperty({ type: [AffectedMonthIncomeSummaryDto] })
  affectedMonths!: AffectedMonthIncomeSummaryDto[];

  @ApiPropertyOptional({ type: IncomeAdjustedAccountDto })
  adjustedAccount?: IncomeAdjustedAccountDto;
}

export class IncomeDeleteResponseDto {
  @ApiProperty()
  ok!: boolean;

  @ApiProperty({ type: [AffectedMonthIncomeSummaryDto] })
  affectedMonths!: AffectedMonthIncomeSummaryDto[];

  @ApiPropertyOptional({ type: IncomeAdjustedAccountDto })
  adjustedAccount?: IncomeAdjustedAccountDto;
}
