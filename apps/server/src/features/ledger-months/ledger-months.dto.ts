import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

export const previewMonthSchema = z.object({ year: z.coerce.number().int().min(2000).max(2100), month: z.coerce.number().int().min(1).max(12) });
export const createMonthSchema = z
  .object({
    year: z.number().int().min(2000).max(2100),
    month: z.number().int().min(1).max(12),
    previewToken: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional()
  })
  .strict();

export type CreateMonthInput = z.infer<typeof createMonthSchema>;
export class SettlementMonthSaveDto {
  @ApiProperty() ok!: boolean;
  @ApiProperty() firstMonthChanged!: boolean;
}

export class LedgerMonthKeysDto {
  @ApiProperty({ type: [String] }) createdMonthKeys!: string[];
}

export class SettlementMonthPreviewDto {
  @ApiProperty() previous!: boolean;
  @ApiProperty() incomeCount!: number;
  @ApiProperty() expenseCount!: number;
  @ApiProperty() installmentCount!: number;
  @ApiProperty() previewToken!: string;
}

export class SettlementMonthDeletePreviewDto {
  @ApiProperty() manualExpenseCount!: number;
  @ApiProperty() manualIncomeCount!: number;
  @ApiProperty() recurringExpenseCount!: number;
  @ApiProperty() recurringIncomeCount!: number;
  @ApiProperty() installmentCount!: number;
}

export class SettlementMonthDeleteDto {
  @ApiProperty() ok!: boolean;
}
