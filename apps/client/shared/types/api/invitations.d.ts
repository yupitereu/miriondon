/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface InvitationSendDto {
  ledgerId: string;
}

export interface InvitationSendResponseDto {
  sent: number;
  failed: number;
  limited: number;
  expired: number;
}

export interface ExpiredInvitationDto {
  ledgerId: string;
  memberId: string;
  ledgerName: string;
  memberName: string;
}

export interface InvitationResendDto {
  ledgerId: string;
  memberId: string;
  email: string;
}

export interface InvitationTokenDto {
  token: string;
}

export interface InvitationPreviewDto {
  ledgerName: string;
  inviterName: string;
  invitedName: string;
  email: string | null;
  role: string;
  newAccount: boolean;
}

export interface InvitationStatusDto {
  valid: boolean;
}

export interface InvitationAcceptDto {
  ledgerId: string;
}

export interface InvitationDeclineDto {
  ok: boolean;
}
