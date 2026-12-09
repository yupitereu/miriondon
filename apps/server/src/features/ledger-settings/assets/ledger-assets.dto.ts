import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

export const assetQuantitySchema = z.string().regex(/^\d{1,15}(?:\.\d{1,6})?$/);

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
    kind: z.enum(['cash_account', 'savings_investment', 'receivable_deposit', 'liability']),
    subtype: z.string(),
    inactive: z.boolean(),
    memo: z.string().trim().max(300),
    version: z.string().regex(/^\d+$/)
  })
  .strict();

export const createAssetSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    institution: z.string().trim().max(80),
    ownerMemberId: z.uuid(),
    kind: z.enum(['cash_account', 'savings_investment', 'receivable_deposit', 'liability']),
    subtype: z.enum([
      'cash',
      'bank_account',
      'savings',
      'investment',
      'pension',
      'foreign_currency_account',
      'foreign_cash',
      'gold_account',
      'physical_gold',
      'real_estate',
      'loan_receivable',
      'rental_deposit_asset',
      'loan_payable',
      'borrowed_money',
      'rental_deposit_liability',
      'other_liability'
    ]),
    balance: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable()
      .default('0')
      .transform((value) => value ?? '0'),
    memo: z.string().trim().max(300),
    currency: z.string().regex(/^[A-Z]{3}$/),
    quantity: assetQuantitySchema.optional(),
    quantityUnit: z.enum(['g', '돈']).optional()
  })
  .strict()
  .refine((value) => {
    const compatible: Record<string, readonly string[]> = {
      cash_account: ['cash', 'bank_account'],
      savings_investment: ['bank_account', 'savings', 'investment', 'pension', 'foreign_currency_account', 'foreign_cash', 'gold_account', 'physical_gold', 'real_estate'],
      receivable_deposit: ['loan_receivable', 'rental_deposit_asset'],
      liability: ['loan_payable', 'borrowed_money', 'rental_deposit_liability', 'other_liability']
    };
    const isGold = value.subtype === 'gold_account' || value.subtype === 'physical_gold';
    return (
      (compatible[value.kind] ?? []).includes(value.subtype) &&
      (value.kind !== 'cash_account' || value.subtype !== 'cash' || value.currency === 'KRW') &&
      (value.subtype !== 'foreign_cash' || (value.currency !== 'KRW' && value.quantity !== undefined)) &&
      (isGold ? value.currency === 'KRW' && value.quantity !== undefined && value.quantityUnit !== undefined : value.quantityUnit === undefined) &&
      (value.subtype === 'foreign_cash' || isGold || value.quantity === undefined)
    );
  });

export const cardSettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    ownerMemberId: z.uuid().optional(),
    lastFour: z.string().regex(/^\d{4}$/),
    paymentAssetId: z.uuid(),
    fundingAssetId: z.uuid(),
    paymentDay: z.number().int().min(1).max(31).nullable(),
    inactive: z.boolean().optional(),
    version: z.string().regex(/^\d+$/)
  })
  .strict();

export type EditableAssetInput = z.infer<typeof assetSettingsSchema>;
export type NewAssetInput = z.infer<typeof createAssetSchema>;
export type EditableCardInput = z.infer<typeof cardSettingsSchema>;
