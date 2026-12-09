import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

export const invitationTokenSchema = z.object({ token: z.string() }).strict();
export const invitationSendSchema = z.object({ ledgerId: z.uuid() }).strict();
export const invitationResendSchema = z.object({ ledgerId: z.uuid(), memberId: z.uuid(), email: z.email().max(254) }).strict();

export class InvitationTokenDto {
  @ApiProperty() token!: string;
}

export class InvitationSendDto {
  @ApiProperty({ format: 'uuid' }) ledgerId!: string;
}

export class ExpiredInvitationDto {
  @ApiProperty({ format: 'uuid' }) ledgerId!: string;
  @ApiProperty({ format: 'uuid' }) memberId!: string;
  @ApiProperty() ledgerName!: string;
  @ApiProperty() memberName!: string;
}

export class InvitationResendDto {
  @ApiProperty({ format: 'uuid' }) ledgerId!: string;
  @ApiProperty({ format: 'uuid' }) memberId!: string;
  @ApiProperty({ format: 'email' }) email!: string;
}

export class InvitationSendResponseDto {
  @ApiProperty() sent!: number;
  @ApiProperty() failed!: number;
  @ApiProperty() limited!: number;
  @ApiProperty() expired!: number;
}

export class InvitationPreviewDto {
  @ApiProperty() ledgerName!: string;
  @ApiProperty() inviterName!: string;
  @ApiProperty() invitedName!: string;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
  @ApiProperty() role!: string;
  @ApiProperty() newAccount!: boolean;
}

export class InvitationAcceptDto {
  @ApiProperty({ format: 'uuid' }) ledgerId!: string;
}

export class InvitationDeclineDto {
  @ApiProperty() ok!: boolean;
}

export class InvitationStatusDto {
  @ApiProperty() valid!: boolean;
}
