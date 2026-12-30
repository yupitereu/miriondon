import { ApiExtraModels, ApiProperty, ApiPropertyOptional, getSchemaPath } from '@nestjs/swagger';
import { MAX_INITIAL_CARRYOVER_AMOUNT } from '@repo/domain';
import { z } from 'zod';

export const monthlyQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional()
});

export const annualQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional()
});

export const updateMonthlyBudgetsSchema = z
  .object({
    year: z.number().int().min(2000).max(2100),
    month: z.number().int().min(1).max(12),
    budgets: z
      .array(
        z
          .object({
            categoryId: z.uuid(),
            amount: z.number().int().min(0).max(999_999_999_999)
          })
          .strict()
      )
      .min(1)
  })
  .strict();

const initialCarryoverAmount = z.number().int().min(-MAX_INITIAL_CARRYOVER_AMOUNT).max(MAX_INITIAL_CARRYOVER_AMOUNT);

export const updateInitialCarryoversSchema = z
  .object({
    monthId: z.uuid(),
    carryovers: z.array(z.object({ categoryId: z.uuid(), amount: initialCarryoverAmount, previousAmount: initialCarryoverAmount.nullable() }).strict()).min(1)
  })
  .strict()
  .refine(({ carryovers }) => new Set(carryovers.map(({ categoryId }) => categoryId)).size === carryovers.length);

export const ONBOARDING_STEP_IDS = ['members', 'cards', 'fixed', 'budget'] as const;

export const updateOnboardingGuideSchema = z
  .object({
    checkedSteps: z.array(z.enum(ONBOARDING_STEP_IDS)).optional(),
    dismissed: z.boolean().optional()
  })
  .strict();

export type MonthlyQueryInput = z.infer<typeof monthlyQuerySchema>;
export type AnnualQueryInput = z.infer<typeof annualQuerySchema>;

export type UpdateMonthlyBudgetsInput = z.infer<typeof updateMonthlyBudgetsSchema>;
export type UpdateInitialCarryoversInput = z.infer<typeof updateInitialCarryoversSchema>;
export type UpdateOnboardingGuideInput = z.infer<typeof updateOnboardingGuideSchema>;

export class SettlementOkDto {
  @ApiProperty() ok!: boolean;
}

class SettlementInitialCarryoverChangeDto {
  @ApiProperty({ format: 'uuid' }) categoryId!: string;
  @ApiProperty({ type: 'integer', minimum: -MAX_INITIAL_CARRYOVER_AMOUNT, maximum: MAX_INITIAL_CARRYOVER_AMOUNT }) amount!: number;
  @ApiProperty({ type: 'integer', nullable: true }) previousAmount!: number | null;
}

export class UpdateInitialCarryoversRequestDto {
  @ApiProperty({ format: 'uuid' }) monthId!: string;
  @ApiProperty({ type: [SettlementInitialCarryoverChangeDto] }) carryovers!: SettlementInitialCarryoverChangeDto[];
}

class SettlementInitialCarryoverCategoryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: Number, nullable: true }) amount!: number | null;
}

export class SettlementInitialCarryoverDto {
  @ApiProperty({ format: 'uuid' }) monthId!: string;
  @ApiProperty({ type: [SettlementInitialCarryoverCategoryDto] }) categories!: SettlementInitialCarryoverCategoryDto[];
}

export class SettlementOnboardingStateDto {
  @ApiProperty({ type: [String] }) checkedSteps!: string[];
  @ApiProperty({ type: String, nullable: true }) dismissedAt!: string | null;
}

export class SettlementCategoryBudgetDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['consumption', 'saving'] }) nature!: 'consumption' | 'saving';
  @ApiPropertyOptional() color?: number;
  @ApiPropertyOptional() iconKey?: string;
  @ApiProperty() budget!: number;
  @ApiProperty() defaultBudget!: number;
  @ApiProperty() carryOver!: number;
  @ApiProperty() spent!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'number' } }) spentByMemberId!: Record<string, number>;
}

export class SettlementDailyPointDto {
  @ApiProperty() day!: number;
  @ApiProperty() amount!: number;
  @ApiProperty() consumptionAmount!: number;
  @ApiProperty() savingAmount!: number;
}

export class SettlementIncomeLineDto {
  @ApiProperty() name!: string;
  @ApiProperty() amount!: number;
}

export class SettlementIncomeAmountsDto {
  @ApiProperty() payments!: number;
  @ApiProperty() deductions!: number;
  @ApiProperty() net!: number;
  @ApiProperty() paymentCount!: number;
  @ApiProperty() deductionCount!: number;
}

@ApiExtraModels(SettlementIncomeAmountsDto)
export class SettlementMonthlyIncomeTotalsDto {
  @ApiProperty() month!: number;
  @ApiProperty({ type: 'object', additionalProperties: { $ref: getSchemaPath(SettlementIncomeAmountsDto) } })
  byMemberId!: Record<string, SettlementIncomeAmountsDto>;
}

export class SettlementAccountPaymentItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() amount!: number;
  @ApiProperty() date!: string;
  @ApiProperty({ enum: ['card', 'transfer'] }) kind!: 'card' | 'transfer';
}

export class SettlementAccountPaymentDto {
  @ApiProperty({ format: 'uuid' }) accountId!: string;
  @ApiProperty() accountName!: string;
  @ApiProperty({ format: 'uuid' }) ownerMemberId!: string;
  @ApiProperty({ description: '선택 월의 남은 납부 예정액 (신용카드 출금 예정일, 그 외 거래일 기준)' }) totalDue!: number;
  @ApiProperty({ description: '직전 납부월의 미납액' }) previousMonthUnpaid!: number;
  @ApiProperty({ type: [SettlementAccountPaymentItemDto] }) previousMonthEntries!: SettlementAccountPaymentItemDto[];
  @ApiProperty({ type: [SettlementAccountPaymentItemDto] }) entries!: SettlementAccountPaymentItemDto[];
}

export class SettlementCardBenefitDto {
  @ApiProperty() name!: string;
  @ApiProperty() limit!: string;
}

export class SettlementCardTierDto {
  @ApiProperty() step!: number;
  @ApiProperty() threshold!: number;
  @ApiProperty({ type: [SettlementCardBenefitDto] }) benefits!: SettlementCardBenefitDto[];
}

export class SettlementCardAppliedRuleDto {
  @ApiProperty() title!: string;
  @ApiProperty() basisLabel!: string;
  @ApiProperty({ type: Number, nullable: true }) amount!: number | null;
}

export class SettlementCardRuleDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiPropertyOptional() periodCaption?: string;
  @ApiPropertyOptional() isNoCondition?: boolean;
  @ApiPropertyOptional({ type: SettlementCardAppliedRuleDto }) applied?: SettlementCardAppliedRuleDto;
  @ApiPropertyOptional({ type: Number, nullable: true, description: '예정 거래가 있는 경우 오늘까지의 규칙별 실적. 확인 불가는 null' }) amountThroughToday?: number | null;
  @ApiProperty({ type: Number, nullable: true }) currentAmount!: number | null;
  @ApiProperty({ type: [SettlementCardTierDto] }) tiers!: SettlementCardTierDto[];
}

export class SettlementCardBillDto {
  @ApiProperty() monthKey!: string;
  @ApiProperty() amount!: number;
  @ApiProperty() date!: string;
  @ApiProperty() usagePeriod!: string;
}

export class SettlementCardMerchantBenefitDto {
  @ApiProperty() merchant!: string;
  @ApiProperty() discount!: number;
  @ApiProperty() points!: number;
}

export class SettlementCardPerformanceItemDto {
  @ApiPropertyOptional({ description: '한국 날짜 기준 미래 거래' }) planned?: boolean;
  @ApiProperty({ format: 'uuid' }) occurrenceId!: string;
  @ApiProperty() transactionDate!: string;
  @ApiProperty() merchant!: string;
  @ApiProperty() payableAmount!: number;
  @ApiProperty() performanceAmount!: number;
}

export class SettlementCardItemDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() issuer!: string;
  @ApiProperty() lastFour!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) plateColor?: string | null;
  @ApiPropertyOptional({ enum: ['vertical', 'horizontal'] }) plateOrientation?: 'vertical' | 'horizontal';
  @ApiPropertyOptional({ type: String, nullable: true }) plateLabel?: string | null;
  @ApiProperty({ enum: ['credit', 'debit'] }) cardType!: 'credit' | 'debit';
  @ApiProperty({ format: 'uuid' }) ownerMemberId!: string;
  @ApiProperty() needsReview!: boolean;
  @ApiPropertyOptional() officialUrl?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) benefitDescription?: string | null;
  @ApiProperty({ type: Number, nullable: true }) currentPerformance!: number | null;
  @ApiProperty({ type: Number, nullable: true }) previousPerformance!: number | null;
  @ApiProperty({ type: [SettlementCardBillDto] }) bills!: SettlementCardBillDto[];
  @ApiProperty({ type: [SettlementCardMerchantBenefitDto] }) merchantBenefits!: SettlementCardMerchantBenefitDto[];
  @ApiProperty({ type: [SettlementCardPerformanceItemDto] }) performanceItems!: SettlementCardPerformanceItemDto[];
  @ApiProperty({ type: [SettlementCardRuleDto] }) rules!: SettlementCardRuleDto[];
  @ApiProperty({ type: [SettlementCardTierDto] }) tiers!: SettlementCardTierDto[];
}

export class SettlementExpenseStructureAmountsDto {
  @ApiProperty() fixedSpent!: number;
  @ApiProperty() variableSpent!: number;
  @ApiProperty() installmentSpent!: number;
}

@ApiExtraModels(SettlementExpenseStructureAmountsDto)
export class SettlementExpenseStructureDto extends SettlementExpenseStructureAmountsDto {
  @ApiProperty({ type: 'object', additionalProperties: { $ref: getSchemaPath(SettlementExpenseStructureAmountsDto) } })
  byMemberId!: Record<string, SettlementExpenseStructureAmountsDto>;
}

@ApiExtraModels(SettlementIncomeAmountsDto, SettlementExpenseStructureDto)
export class MonthlySettlementResponseDto {
  @ApiProperty() year!: number;
  @ApiProperty() month!: number;
  @ApiProperty() hasMonthBudgets!: boolean;
  @ApiProperty() activeCategoryCount!: number;
  @ApiProperty({ type: [Number] }) createdMonths!: number[];
  @ApiProperty({ type: SettlementInitialCarryoverDto, nullable: true }) initialCarryover!: SettlementInitialCarryoverDto | null;
  @ApiProperty({ type: [SettlementCategoryBudgetDto] }) categories!: SettlementCategoryBudgetDto[];
  @ApiProperty({ type: 'object', additionalProperties: { $ref: getSchemaPath(SettlementIncomeAmountsDto) } })
  incomeByMemberId!: Record<string, SettlementIncomeAmountsDto>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'number' } }) previousMonthIncomeByMemberId!: Record<string, number>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'object', additionalProperties: { type: 'number' } } })
  previousMonthExpenseByCategoryAndMember!: Record<string, Record<string, number>>;
  @ApiProperty({ type: [SettlementDailyPointDto] }) dailyCumulativeCurrent!: SettlementDailyPointDto[];
  @ApiProperty({ type: [SettlementDailyPointDto] }) dailyCumulativePrevious!: SettlementDailyPointDto[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'array', items: { $ref: getSchemaPath(SettlementDailyPointDto) } } })
  dailyCumulativeCurrentByMemberId!: Record<string, SettlementDailyPointDto[]>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'array', items: { $ref: getSchemaPath(SettlementDailyPointDto) } } })
  dailyCumulativePreviousByMemberId!: Record<string, SettlementDailyPointDto[]>;
  @ApiProperty() plannedSpent!: number;
  @ApiPropertyOptional() expenseCount?: number;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'number' } }) expenseCountByMemberId?: Record<string, number>;
  @ApiProperty({ type: SettlementExpenseStructureDto }) expenseStructure!: SettlementExpenseStructureDto;
  @ApiProperty() referenceDay!: number;
  @ApiProperty({ type: [SettlementAccountPaymentDto] }) accountPayments!: SettlementAccountPaymentDto[];
  @ApiProperty({ type: [SettlementCardItemDto] }) cards!: SettlementCardItemDto[];
  @ApiProperty({ type: SettlementOnboardingStateDto }) onboarding!: SettlementOnboardingStateDto;
}

export class AnnualSettlementCategoryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['consumption', 'saving'] }) nature!: 'consumption' | 'saving';
  @ApiPropertyOptional() color?: number;
  @ApiPropertyOptional() iconKey?: string;
}

export class AnnualSettlementBudgetItemDto {
  @ApiProperty() month!: number;
  @ApiProperty({ format: 'uuid' }) categoryId!: string;
  @ApiProperty() amount!: number;
  @ApiProperty() initialCarry!: number;
}

export class AnnualSettlementExpenseItemDto {
  @ApiProperty() month!: number;
  @ApiProperty({ format: 'uuid' }) categoryId!: string;
  @ApiProperty({ format: 'uuid' }) ownerMemberId!: string;
  @ApiProperty() amount!: number;
}

export class AnnualSettlementCategoryTotalDto {
  @ApiProperty({ format: 'uuid' }) categoryId!: string;
  @ApiProperty() budget!: number;
  @ApiProperty() expense!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'number' } }) expenseByMemberId!: Record<string, number>;
}

export class AnnualSettlementIncomeItemDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() month!: number;
  @ApiProperty({ format: 'uuid' }) ownerMemberId!: string;
  @ApiProperty() kind!: string;
  @ApiProperty({ type: String, nullable: true, required: false }) payer?: string | null;
  @ApiProperty({ enum: ['received', 'pending'] }) status!: 'received' | 'pending';
  @ApiProperty() isFixed!: boolean;
  @ApiProperty({ type: [SettlementIncomeLineDto] }) payments!: SettlementIncomeLineDto[];
  @ApiProperty({ type: [SettlementIncomeLineDto] }) deductions!: SettlementIncomeLineDto[];
}

export class AnnualSettlementPreviousIncomeTotalDto {
  @ApiProperty() month!: number;
  @ApiProperty({ format: 'uuid' }) ownerMemberId!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() net!: number;
}

@ApiExtraModels(SettlementIncomeAmountsDto, SettlementMonthlyIncomeTotalsDto, SettlementExpenseStructureDto)
export class AnnualSettlementResponseDto {
  @ApiProperty() year!: number;
  @ApiProperty({ type: [Number] }) availableYears!: number[];
  @ApiProperty({ type: Number, nullable: true }) remainingAsOfMonth!: number | null;
  @ApiProperty({ type: [Number] }) createdMonths!: number[];
  @ApiProperty({ type: [AnnualSettlementCategoryDto] }) categories!: AnnualSettlementCategoryDto[];
  @ApiProperty({ type: [AnnualSettlementBudgetItemDto] }) budgets!: AnnualSettlementBudgetItemDto[];
  @ApiProperty({ type: [AnnualSettlementCategoryTotalDto] }) annualTotals!: AnnualSettlementCategoryTotalDto[];
  @ApiProperty({ type: [AnnualSettlementExpenseItemDto] }) expenses!: AnnualSettlementExpenseItemDto[];
  @ApiProperty({ type: SettlementExpenseStructureDto }) expenseStructure!: SettlementExpenseStructureDto;
  @ApiProperty({ type: [AnnualSettlementIncomeItemDto] }) incomes!: AnnualSettlementIncomeItemDto[];
  @ApiProperty({ type: [SettlementMonthlyIncomeTotalsDto] }) monthlyIncomeTotals!: SettlementMonthlyIncomeTotalsDto[];
  @ApiProperty({ type: [AnnualSettlementExpenseItemDto] }) previousYearExpenses!: AnnualSettlementExpenseItemDto[];
  @ApiProperty({ type: [AnnualSettlementPreviousIncomeTotalDto] }) previousYearIncomes!: AnnualSettlementPreviousIncomeTotalDto[];
  @ApiProperty({ type: [SettlementMonthlyIncomeTotalsDto] }) previousYearMonthlyIncomeTotals!: SettlementMonthlyIncomeTotalsDto[];
  @ApiProperty() hasCards!: boolean;
  @ApiProperty() hasMonthBudgets!: boolean;
  @ApiProperty({ type: SettlementOnboardingStateDto }) onboarding!: SettlementOnboardingStateDto;
}
