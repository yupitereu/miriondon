import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CARD_DISCOUNT_PERFORMANCE_RULE_VALUES, type CardDiscountPerformanceRule } from '@repo/domain';
import { z } from 'zod';

export const basicSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(30),
    icon: z.enum(['home', 'book', 'user', 'users', 'heart', 'baby', 'wallet', 'piggy-bank', 'briefcase', 'plane', 'graduation', 'sparkles']),
    taxEnabled: z.boolean()
  })
  .strict();

export type LedgerBasicSettingsInput = z.infer<typeof basicSettingsSchema>;

export class LedgerSettingsLedgerDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) memberId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() icon!: string;
  @ApiProperty() taxEnabled!: boolean;
  @ApiProperty({ enum: ['owner', 'admin', 'member'] }) role!: string;
  @ApiProperty() version!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ type: String, nullable: true }) firstMonth!: string | null;
}

export class LedgerSettingsMemberDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['소유자', '관리자', '구성원'] }) role!: string;
  @ApiProperty() pending!: boolean;
  @ApiPropertyOptional() invitationExpired?: boolean;
  @ApiPropertyOptional({ format: 'uuid' }) linkedPersonId?: string;
  @ApiPropertyOptional() linkedPersonName?: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: true }) taxProfile?: Record<string, unknown>;
}

export class LedgerSettingsOutsiderDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: true }) taxProfile?: Record<string, unknown>;
}

export class LedgerSettingsAssetDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() institution!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() subtype!: string;
  @ApiProperty({ format: 'uuid' }) ownerMemberId!: string;
  @ApiProperty() inactive!: boolean;
  @ApiProperty() sortOrder!: number;
  @ApiProperty({ type: String, nullable: true }) balance!: string | null;
  @ApiProperty({ type: String, nullable: true }) quantity!: string | null;
  @ApiProperty({ type: String, nullable: true }) quantityUnit!: string | null;
  @ApiProperty({ type: String, nullable: true }) currency!: string | null;
  @ApiProperty() memo!: string;
  @ApiProperty() version!: string;
  @ApiProperty() updatedAt!: string;
}

export class LedgerSettingsCardTierDto {
  @ApiProperty() rank!: number;
  @ApiProperty({ type: String, nullable: true }) threshold!: string | null;
  @ApiProperty({ type: String, nullable: true }) benefitText!: string | null;
}

export class LedgerSettingsCardRuleDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() periodType!: string;
  @ApiProperty() periodUnit!: string;
  @ApiProperty() periodLength!: number;
  @ApiProperty() anchorType!: string;
  @ApiProperty({ type: Number, nullable: true }) anchorMonth!: number | null;
  @ApiProperty() periodOffset!: number;
  @ApiProperty() aggregationType!: string;
  @ApiProperty({ type: [LedgerSettingsCardTierDto] }) tiers!: LedgerSettingsCardTierDto[];
}

export class LedgerSettingsCardDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) productName!: string | null;
  @ApiProperty() issuer!: string;
  @ApiProperty() lastFour!: string;
  @ApiProperty({ format: 'uuid' }) ownerMemberId!: string;
  @ApiProperty({ format: 'uuid' }) paymentAssetId!: string;
  @ApiProperty({ format: 'uuid' }) fundingAssetId!: string;
  @ApiPropertyOptional({ type: Number, nullable: true }) annualFeeMonth?: number | null;
  @ApiPropertyOptional({ type: String, nullable: true }) plateColor?: string | null;
  @ApiPropertyOptional({ enum: ['vertical', 'horizontal'] }) plateOrientation?: 'vertical' | 'horizontal';
  @ApiPropertyOptional({ type: String, nullable: true }) plateLabel?: string | null;
  @ApiProperty({ type: Number, nullable: true }) paymentDay!: number | null;
  @ApiProperty() cardType!: string;
  @ApiProperty({ format: 'uuid' }) conditionId!: string;
  @ApiProperty({ enum: ['first_month_total', 'monthly_payment'] }) installmentRule!: string;
  @ApiProperty({ type: String, nullable: true }) exclusionText!: string | null;
  @ApiProperty({ type: String, nullable: true }) performanceDescription!: string | null;
  @ApiProperty({ type: [LedgerSettingsCardRuleDto] }) performanceRules!: LedgerSettingsCardRuleDto[];
  @ApiProperty({ type: String, nullable: true }) benefitDescription!: string | null;
  @ApiProperty({ type: String, nullable: true }) conditionSourceUrl!: string | null;
  @ApiProperty() status!: string;
  @ApiProperty() sortOrder!: number;
  @ApiProperty() version!: string;
  @ApiProperty({ required: false }) futureInstallmentCount?: number;
}

export class LedgerSettingsCategoryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() type!: string;
  @ApiProperty() order!: number;
  @ApiProperty() status!: string;
  @ApiProperty() sortOrder!: number;
  @ApiProperty() color!: number;
  @ApiProperty() iconKey!: string;
  @ApiProperty({ type: String, nullable: true }) defaultBudget!: string | null;
  @ApiProperty() hasTransactions!: boolean;
  @ApiProperty() hasInitialCarryover!: boolean;
  @ApiProperty() hasFutureTransactions!: boolean;
  @ApiProperty() hasActiveInstallments!: boolean;
  @ApiProperty({ type: Number, nullable: true }) lastYearMonthlyAverageSpend!: number | null;
  @ApiProperty({ type: Number, nullable: true }) yearlyMonthlyAverageSpend!: number | null;
  @ApiProperty() currentMonthBudget!: number;
  @ApiProperty() currentMonthSpent!: number;
  @ApiProperty() currentMonthRemaining!: number;
}

export class LedgerSettingsRecurringIncomeItemDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['payment', 'deduction'] }) itemType!: 'payment' | 'deduction';
  @ApiProperty() label!: string;
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
  @ApiProperty({ type: String, nullable: true }) taxClass!: string | null;
  @ApiProperty({ type: String, nullable: true }) templateCode!: string | null;
  @ApiProperty() sortOrder!: number;
}

export class LedgerSettingsRecurringRuleDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: String, nullable: true }) payer!: string | null;
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
  @ApiProperty({ format: 'uuid' }) ownerMemberId!: string;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) personId!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) cardId!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) assetId!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid', required: false }) fundingAssetId?: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) categoryId!: string | null;
  @ApiProperty() day!: number;
  @ApiProperty({ type: String, enum: ['none', 'previous_business_day', 'next_business_day'], required: false })
  holidayAdjustment?: 'none' | 'previous_business_day' | 'next_business_day';
  @ApiProperty() monthOffset!: number;
  @ApiProperty({ type: String, nullable: true }) incomeType!: string | null;
  @ApiProperty({ type: Object, nullable: true, required: false }) incomeDetails?: Record<string, unknown> | null;
  @ApiProperty({ type: String, nullable: true, required: false }) discountAmount?: string | null;
  @ApiProperty({ type: String, nullable: true, required: false }) cardPoints?: string | null;
  @ApiProperty({ type: Boolean, nullable: true, required: false }) performanceIncluded?: boolean | null;
  @ApiProperty({ type: String, enum: [...CARD_DISCOUNT_PERFORMANCE_RULE_VALUES], nullable: true, required: false })
  discountPerformanceRule?: CardDiscountPerformanceRule | null;
  @ApiProperty({ type: Object, nullable: true, required: false }) expenseDetails?: Record<string, unknown> | null;
  @ApiProperty() status!: string;
  @ApiProperty() sortOrder!: number;
  @ApiProperty() version!: string;
  @ApiProperty({ type: [LedgerSettingsRecurringIncomeItemDto] }) items!: LedgerSettingsRecurringIncomeItemDto[];
}

export class LedgerSettingsResponseDto {
  @ApiProperty({ type: LedgerSettingsLedgerDto }) ledger!: LedgerSettingsLedgerDto;
  @ApiProperty({ type: [LedgerSettingsMemberDto] }) members!: LedgerSettingsMemberDto[];
  @ApiProperty({ type: [LedgerSettingsOutsiderDto] }) outsiders!: LedgerSettingsOutsiderDto[];
  @ApiProperty({ type: [LedgerSettingsAssetDto] }) assets!: LedgerSettingsAssetDto[];
  @ApiProperty({ type: [LedgerSettingsCardDto] }) cards!: LedgerSettingsCardDto[];
  @ApiProperty({ type: [LedgerSettingsCategoryDto] }) categories!: LedgerSettingsCategoryDto[];
  @ApiProperty({ type: [LedgerSettingsRecurringRuleDto] }) recurringRules!: LedgerSettingsRecurringRuleDto[];
  @ApiPropertyOptional({ type: Object, additionalProperties: { type: 'array', items: { type: 'integer' } } })
  cardPaymentDaysByIssuer?: Record<string, number[]>;
  @ApiPropertyOptional({ type: Object, additionalProperties: { type: 'integer' } })
  cardDefaultPaymentDayByIssuer?: Record<string, number>;
  @ApiPropertyOptional({ type: Object, additionalProperties: { type: 'object', additionalProperties: { type: 'string' } } })
  cardBillingPeriodsByIssuer?: Record<string, Record<number, string>>;
}
