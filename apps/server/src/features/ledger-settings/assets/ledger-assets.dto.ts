import { ApiProperty } from '@nestjs/swagger';
import {
  metalForSubtype,
  supportsAssetPrincipal,
  ASSET_KIND_VALUES,
  ASSET_SUBTYPE_CODES_BY_KIND,
  ASSET_SUBTYPE_VALUES,
  CARD_PLATE_COLOR_VALUES,
  CARD_PLATE_LABEL_MAX_LENGTH,
  CARD_PLATE_ORIENTATION_VALUES,
  METAL_UNIT_VALUES
} from '@repo/domain';
import { z } from 'zod';

export const assetQuantitySchema = z.string().regex(/^\d{1,15}(?:\.\d{1,6})?$/);

export class LedgerAssetUpdatedDto {
  @ApiProperty() ok!: boolean;
  @ApiProperty() version!: string;
}

export class MarketPriceDto {
  @ApiProperty() baseUnit!: string;
  @ApiProperty() price!: string;
  @ApiProperty() provider!: string;
  @ApiProperty() priceType!: string;
  @ApiProperty() quotedAt!: string;
  @ApiProperty() fetchedAt!: string;
}

export class ExchangeRateDto extends MarketPriceDto {
  @ApiProperty() currency!: string;
}

export const assetSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    institution: z.string().trim().max(80),
    ownerMemberId: z.uuid(),
    kind: z.enum(ASSET_KIND_VALUES),
    subtype: z.string(),
    inactive: z.boolean(),
    isPrivate: z.boolean().optional(),
    memo: z.string().trim().max(300),
    version: z.string().regex(/^\d+$/)
  })
  .strict();

export const createAssetSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    institution: z.string().trim().max(80),
    ownerMemberId: z.uuid(),
    kind: z.enum(ASSET_KIND_VALUES),
    subtype: z.enum(ASSET_SUBTYPE_VALUES),
    balance: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable()
      .default('0')
      .transform((value) => value ?? '0'),
    principal: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable()
      .optional(),
    memo: z.string().trim().max(300),
    isPrivate: z.boolean().optional(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    quantity: assetQuantitySchema.optional(),
    quantityUnit: z.enum(METAL_UNIT_VALUES).optional()
  })
  .strict()
  .refine((value) => {
    const isMetal = metalForSubtype(value.subtype) !== null;
    const isForeign = value.subtype === 'foreign_cash' || value.subtype === 'foreign_currency_account';
    return (
      (ASSET_SUBTYPE_CODES_BY_KIND[value.kind] as readonly string[]).includes(value.subtype) &&
      (!['cash_account', 'savings_deposit'].includes(value.kind) || value.subtype !== 'cash' || value.currency === 'KRW') &&
      (!isForeign || (value.currency !== 'KRW' && value.quantity !== undefined)) &&
      (isMetal ? value.currency === 'KRW' && value.quantity !== undefined && value.quantityUnit !== undefined : value.quantityUnit === undefined) &&
      (isForeign || isMetal || value.quantity === undefined) &&
      (value.principal == null || supportsAssetPrincipal(value.kind, value.subtype))
    );
  });

export const cardSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    ownerMemberId: z.uuid().optional(),
    lastFour: z.string().regex(/^(?:\d{4})?$/),
    paymentAssetId: z.uuid(),
    fundingAssetId: z.uuid(),
    annualFeeMonth: z.number().int().min(1).max(12).nullable().optional(),
    plateColor: z.enum(CARD_PLATE_COLOR_VALUES).nullable().optional(),
    plateOrientation: z.enum(CARD_PLATE_ORIENTATION_VALUES).optional(),
    plateLabel: z.string().trim().max(CARD_PLATE_LABEL_MAX_LENGTH).nullable().optional(),
    paymentDay: z.number().int().min(1).max(31).nullable(),
    inactive: z.boolean().optional(),
    version: z.string().regex(/^\d+$/)
  })
  .strict();

export type EditableAssetInput = z.infer<typeof assetSettingsSchema>;
export type NewAssetInput = z.infer<typeof createAssetSchema>;
export const reorderAssetsSchema = z
  .object({
    assetIds: z.array(z.uuid()).min(1)
  })
  .strict();

export const reorderCardsSchema = z
  .object({
    cardIds: z.array(z.uuid()).min(1)
  })
  .strict();

export type ReorderAssetsInput = z.infer<typeof reorderAssetsSchema>;
export type ReorderCardsInput = z.infer<typeof reorderCardsSchema>;
export type EditableCardInput = z.infer<typeof cardSettingsSchema>;
