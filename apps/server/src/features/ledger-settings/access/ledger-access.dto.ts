import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

export const ledgerIdSchema = z.uuid();

export class LedgerAdjustedAccountDto {
  @ApiProperty() id!: string;
  @ApiProperty() balance!: string;
  @ApiProperty() version!: string;
}

export class LedgerOkDto {
  @ApiProperty() ok!: boolean;
  @ApiPropertyOptional({ type: LedgerAdjustedAccountDto }) adjustedAccount?: LedgerAdjustedAccountDto;
}
