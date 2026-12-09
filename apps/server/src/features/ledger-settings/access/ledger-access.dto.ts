import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

export const ledgerIdSchema = z.uuid();

export class LedgerOkDto {
  @ApiProperty() ok!: boolean;
}
