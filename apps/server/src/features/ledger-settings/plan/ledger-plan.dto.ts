import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CREDIT_PACK_CODE_VALUES, PLAN_CODE_VALUES, type CreditPackCode, type PlanCode } from '@repo/domain';
import { z } from 'zod';

export type { CreditPackCode, PlanCode };

export const changePlanSchema = z
  .object({
    targetPlan: z.enum(PLAN_CODE_VALUES),
    retainMemberId: z.uuid().nullable().optional()
  })
  .strict();

export const keepMemberSchema = z.object({ retainMemberId: z.uuid() }).strict();
export const chargeCreditsSchema = z.object({ pack: z.enum(CREDIT_PACK_CODE_VALUES) }).strict();

class LedgerPlanScheduledChangeDto {
  @ApiProperty({ enum: ['free', 'basic', 'plus'] }) targetPlan!: string;
  @ApiProperty() effectiveDate!: string;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' }) retainMemberId!: string | null;
}

class LedgerPlanEventGrantDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() issued!: number;
  @ApiProperty() remaining!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) expiresAt!: string | null;
  @ApiProperty() active!: boolean;
}

class LedgerPlanCreditsDto {
  @ApiProperty() totalAvailable!: number;
  @ApiProperty() eventRemaining!: number;
  @ApiProperty() eventGranted!: number;
  @ApiProperty() monthlyRemaining!: number;
  @ApiProperty() monthlyProvided!: number;
  @ApiProperty() chargedRemaining!: number;
  @ApiProperty() totalCharged!: number;
  @ApiProperty({ type: [LedgerPlanEventGrantDto] }) eventGrants!: LedgerPlanEventGrantDto[];
}

export class LedgerPlanResponseDto {
  @ApiProperty({ enum: ['free', 'basic', 'plus', 'family'] }) plan!: string;
  @ApiProperty({ enum: ['free', 'trial', 'paid'] }) status!: string;
  @ApiProperty() monthlyPrice!: number;
  @ApiProperty() seatLimit!: number;
  @ApiProperty() monthlyCreditQuota!: number;
  @ApiProperty({ type: String, nullable: true }) nextBillingDate!: string | null;
  @ApiProperty({ type: String, enum: ['available', 'used', 'expired', 'revoked'], nullable: true }) trialPassStatus!: string | null;
  @ApiProperty() trialEligible!: boolean;
  @ApiProperty({ type: Number, nullable: true }) trialMonths!: number | null;
  @ApiProperty({ type: String, nullable: true }) trialPassExpiresAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) trialEndsOn!: string | null;
  @ApiPropertyOptional({ type: LedgerPlanScheduledChangeDto, nullable: true }) scheduledChange!: LedgerPlanScheduledChangeDto | null;
  @ApiProperty({ type: LedgerPlanCreditsDto }) credits!: LedgerPlanCreditsDto;
}
