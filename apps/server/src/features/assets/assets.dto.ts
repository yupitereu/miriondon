import { ApiProperty } from '@nestjs/swagger';
import { ASSET_KIND_VALUES, ASSET_SUBTYPE_VALUES, METAL_UNIT_VALUES } from '@repo/domain';
import { z } from 'zod';

export const updateAssetBalanceSchema = z
  .object({
    balance: z
      .string()
      .regex(/^-?\d{1,15}$/)
      .optional(),
    principal: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable()
      .optional(),
    quantity: z
      .string()
      .regex(/^\d{1,15}(?:\.\d{1,6})?$/)
      .optional(),
    quantityUnit: z.enum(METAL_UNIT_VALUES).optional(),
    version: z.string().regex(/^\d+$/)
  })
  .strict()
  .refine((data) => data.balance !== undefined || data.quantity !== undefined || data.principal !== undefined, {
    message: '잔액, 보유량 또는 투자 원금 중 하나를 입력해 주세요.'
  });

export type UpdateAssetBalanceInput = z.infer<typeof updateAssetBalanceSchema>;

export class AssetMarketQuoteDto {
  @ApiProperty({ enum: ['fx', 'gold', 'silver'] }) assetKind!: 'fx' | 'gold' | 'silver';
  @ApiProperty() unitLabel!: string;
  @ApiProperty() quantity!: number;
  @ApiProperty({ type: Number, nullable: true }) ratePerUnit!: number | null;
  @ApiProperty({ type: String, nullable: true }) rateSource!: string | null;
  @ApiProperty({ type: String, nullable: true }) rateUpdatedAt!: string | null;
}

export class AssetExpectedFlowDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['inflow', 'outflow'] }) direction!: 'inflow' | 'outflow';
  @ApiProperty({ enum: ['planned-income', 'receivable', 'fund-reserve'] }) kind!: 'planned-income' | 'receivable' | 'fund-reserve';
  @ApiProperty() label!: string;
  @ApiProperty() subLabel!: string;
  @ApiProperty({ format: 'uuid', required: false }) transferAccountId?: string;
  @ApiProperty({ format: 'uuid', required: false }) cardId?: string;
  @ApiProperty({ required: false }) cardName?: string;
  @ApiProperty({ required: false }) dueDate?: string;
  @ApiProperty({ format: 'uuid', required: false }) counterpartyMemberId?: string;
  @ApiProperty() amount!: number;
}

export class AssetOverviewItemDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) institution!: string | null;
  @ApiProperty({ enum: ASSET_KIND_VALUES }) kind!: (typeof ASSET_KIND_VALUES)[number];
  @ApiProperty({ enum: ASSET_SUBTYPE_VALUES }) subtype!: (typeof ASSET_SUBTYPE_VALUES)[number];
  @ApiProperty({ type: String, nullable: true }) currency!: string | null;
  @ApiProperty({ format: 'uuid' }) ownerMemberId!: string;
  @ApiProperty() isPrivate!: boolean;
  @ApiProperty() canEdit!: boolean;
  @ApiProperty({ type: Number, nullable: true }) currentValuation!: number | null;
  @ApiProperty({ type: Number, nullable: true }) principal!: number | null;
  @ApiProperty({ type: String, nullable: true }) memo!: string | null;
  @ApiProperty({ type: String, nullable: true }) counterparty!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) counterpartyMemberId!: string | null;
  @ApiProperty({ type: AssetMarketQuoteDto, nullable: true }) marketQuote!: AssetMarketQuoteDto | null;
  @ApiProperty({ type: [AssetExpectedFlowDto] }) expectedFlows!: AssetExpectedFlowDto[];
  @ApiProperty() sortOrder!: number;
  @ApiProperty() version!: string;
  @ApiProperty() updatedAt!: string;
}

export class AssetReceivablePersonSummaryDto {
  @ApiProperty() key!: string;
  @ApiProperty({ type: String, nullable: true }) personName!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) personMemberId!: string | null;
  @ApiProperty() amount!: number;
  @ApiProperty() count!: number;
}

export class GoldReferenceRateDto {
  @ApiProperty({ description: '평가액 계산용 1g당 원화 단가(반올림 전)' }) gramPrice!: string;
  @ApiProperty() ratePerGram!: number;
  @ApiProperty() ratePerDon!: number;
  @ApiProperty() provider!: string;
  @ApiProperty() quotedAt!: string;
}

export class AssetsOverviewResponseDto {
  @ApiProperty({ format: 'uuid' }) ledgerId!: string;
  @ApiProperty() ledgerName!: string;
  @ApiProperty({ enum: ['owner', 'admin', 'member'] }) role!: 'owner' | 'admin' | 'member';
  @ApiProperty({ format: 'uuid' }) myMemberId!: string;
  @ApiProperty({ type: [AssetOverviewItemDto] }) assets!: AssetOverviewItemDto[];
  @ApiProperty() livingBudgetBaseline!: number;
  @ApiProperty({ type: [AssetReceivablePersonSummaryDto] }) receivablesByPerson!: AssetReceivablePersonSummaryDto[];
  @ApiProperty() totalUncollected!: number;
  @ApiProperty({ type: GoldReferenceRateDto, nullable: true }) silverReferenceRate!: GoldReferenceRateDto | null;
  @ApiProperty({ type: GoldReferenceRateDto, nullable: true }) goldReferenceRate!: GoldReferenceRateDto | null;
}

export class AssetStateDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, nullable: true }) balance!: string | null;
  @ApiProperty({ type: String, nullable: true }) principal!: string | null;
  @ApiProperty({ type: String, nullable: true }) quantity!: string | null;
  @ApiProperty({ type: String, nullable: true }) quantityUnit!: string | null;
  @ApiProperty() version!: string;
}

export class UpdateAssetBalanceResponseDto extends AssetStateDto {
  @ApiProperty() ok!: boolean;
  @ApiProperty() updatedAt!: string;
}
