import { ApiProperty } from '@nestjs/swagger';

export class SettlementFixedExpenseRuleDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: Number }) day!: number;
  @ApiProperty({ type: Number }) amount!: number;
  @ApiProperty({ type: Number }) discountAmount!: number;
  @ApiProperty({ type: Number }) monthlyAmount!: number;
}

export class SettlementFixedExpensesResponseDto {
  @ApiProperty({ type: [SettlementFixedExpenseRuleDto] }) rules!: SettlementFixedExpenseRuleDto[];
}
