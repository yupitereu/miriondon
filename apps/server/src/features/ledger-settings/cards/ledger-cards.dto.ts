import { ApiProperty } from '@nestjs/swagger';
import {
  CARD_INSTALLMENT_RULE_VALUES,
  CARD_PLATE_COLOR_VALUES,
  CARD_PLATE_LABEL_MAX_LENGTH,
  CARD_PLATE_ORIENTATION_VALUES,
  CARD_RULE_PERIOD_OPTIONS,
  CARD_TYPE_VALUES,
  type CardInstallmentRule,
  type CardType
} from '@repo/domain';
import { z } from 'zod';

export const cardQuerySchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/[가-힣a-zA-Z0-9]/);
export const cardSearchOffsetSchema = z.coerce.number().int().min(0).max(5000).default(0);
export const cardDiscoverySchema = z.object({ query: cardQuerySchema, searchLogId: z.uuid().optional() }).strict();
export const createCardSchema = z
  .object({
    productId: z.uuid(),
    ownerMemberId: z.uuid().optional(),
    name: z.string().trim().min(1).max(80),
    lastFour: z.string().regex(/^(?:\d{4})?$/),
    paymentAssetId: z.uuid(),
    fundingAssetId: z.uuid(),
    annualFeeMonth: z.number().int().min(1).max(12).nullable().optional(),
    plateColor: z.enum(CARD_PLATE_COLOR_VALUES).nullable().optional(),
    plateOrientation: z.enum(CARD_PLATE_ORIENTATION_VALUES).optional(),
    plateLabel: z.string().trim().max(CARD_PLATE_LABEL_MAX_LENGTH).nullable().optional(),
    paymentDay: z.number().int().min(1).max(31).nullable(),
    requestId: z.uuid()
  })
  .strict();

export class CardProductDto {
  @ApiProperty({ required: false, type: Boolean }) requiresAnnualFeeMonth?: boolean;
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() issuer!: string;
  @ApiProperty({ type: String, nullable: true }) partner!: string | null;
  @ApiProperty({ type: String, nullable: true }) edition!: string | null;
  @ApiProperty({ enum: [...CARD_TYPE_VALUES] }) cardType!: CardType;
  @ApiProperty({ type: String, nullable: true }) sourceUrl!: string | null;
}
export class CardProductsDto {
  @ApiProperty({ type: [CardProductDto] }) products!: CardProductDto[];
  @ApiProperty() institutionOnly!: boolean;
  @ApiProperty({ required: false }) hasMore?: boolean;
  @ApiProperty({ format: 'uuid', required: false }) searchLogId?: string;
}
export const createManualCardProductSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    issuer: z.string().trim().min(1).max(80),
    cardType: z.enum(CARD_TYPE_VALUES),
    installmentRule: z.enum(CARD_INSTALLMENT_RULE_VALUES).default('first_month_total'),
    performanceRules: z
      .array(
        z
          .object({
            period: z.enum(CARD_RULE_PERIOD_OPTIONS),
            anchorMonth: z.number().int().min(1).max(12).nullable().optional(),
            tiers: z
              .array(
                z
                  .object({
                    threshold: z.number().int().nonnegative().safe(),
                    benefit: z.string().trim().max(2000)
                  })
                  .strict()
              )
              .max(12)
          })
          .strict()
      )
      .max(6),
    exclusionText: z.string().trim().max(15000).nullable(),
    benefitDescription: z.string().trim().max(15000).nullable()
  })
  .strict();

export class ManualCardAnalysisTierDto {
  @ApiProperty() threshold!: number;
  @ApiProperty() benefit!: string;
}

export class ManualCardAnalysisRuleDto {
  @ApiProperty() period!: string;
  @ApiProperty({ type: Number, nullable: true }) anchorMonth!: number | null;
  @ApiProperty({ type: [ManualCardAnalysisTierDto] }) tiers!: ManualCardAnalysisTierDto[];
}

export class ManualCardAnalysisDto {
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) issuer!: string | null;
  @ApiProperty({ enum: [...CARD_TYPE_VALUES] }) cardType!: CardType;
  @ApiProperty({ enum: [...CARD_INSTALLMENT_RULE_VALUES] }) installmentRule!: CardInstallmentRule;
  @ApiProperty({ type: [ManualCardAnalysisRuleDto] }) performanceRules!: ManualCardAnalysisRuleDto[];
  @ApiProperty({ type: String, nullable: true }) exclusionText!: string | null;
  @ApiProperty({ type: String, nullable: true }) benefitDescription!: string | null;
}

export class CreatedCardDto {
  @ApiProperty() ok!: boolean;
  @ApiProperty({ format: 'uuid' }) id!: string;
}
export type NewCardInput = z.infer<typeof createCardSchema>;
export type NewManualCardProductInput = z.infer<typeof createManualCardProductSchema>;
