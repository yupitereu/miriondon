import { BadRequestException, Body, Controller, Get, Header, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { Public, type AuthenticatedRequest } from '../auth/session.guard';

import { InvitationsService } from './invitations.service';

class InvitationTokenDto {
  @ApiProperty() token!: string;
}
class InvitationSendDto {
  @ApiProperty({ format: 'uuid' }) ledgerId!: string;
}
class ExpiredInvitationDto {
  @ApiProperty({ format: 'uuid' }) ledgerId!: string;
  @ApiProperty({ format: 'uuid' }) memberId!: string;
  @ApiProperty() ledgerName!: string;
  @ApiProperty() memberName!: string;
}
class InvitationResendDto {
  @ApiProperty({ format: 'uuid' }) ledgerId!: string;
  @ApiProperty({ format: 'uuid' }) memberId!: string;
  @ApiProperty({ format: 'email' }) email!: string;
}
class InvitationSendResponseDto {
  @ApiProperty() sent!: number;
  @ApiProperty() failed!: number;
  @ApiProperty() limited!: number;
  @ApiProperty() expired!: number;
}
class InvitationPreviewDto {
  @ApiProperty() ledgerName!: string;
  @ApiProperty() inviterName!: string;
  @ApiProperty() invitedName!: string;
  @ApiProperty({ nullable: true, type: String }) email!: string | null;
  @ApiProperty() role!: string;
  @ApiProperty() newAccount!: boolean;
}
class InvitationAcceptDto {
  @ApiProperty({ format: 'uuid' }) ledgerId!: string;
}
class InvitationDeclineDto {
  @ApiProperty() ok!: boolean;
}
class InvitationStatusDto {
  @ApiProperty() valid!: boolean;
}

@ApiTags('Invitations')
@ApiCookieAuth('session')
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}
  @Post('send')
  @HttpCode(200)
  @ApiOperation({ operationId: 'sendInvitations', summary: '대기 중인 초대 메일 발송' })
  @ApiBody({ type: InvitationSendDto })
  @ApiOkResponse({ type: InvitationSendResponseDto })
  send(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const p = z.object({ ledgerId: z.uuid() }).strict().safeParse(body);
    if (!p.success) throw new BadRequestException();
    return this.invitations.send(req.authenticated, p.data.ledgerId);
  }
  @Get('expired')
  @ApiOperation({ operationId: 'listExpiredInvitations', summary: '만료된 초대 목록' })
  @ApiOkResponse({ type: ExpiredInvitationDto, isArray: true })
  listExpired(@Req() req: AuthenticatedRequest) {
    return this.invitations.listExpired(req.authenticated);
  }
  @Post('resend')
  @HttpCode(200)
  @ApiOperation({ operationId: 'resendInvitation', summary: '초대 이메일 재발송' })
  @ApiBody({ type: InvitationResendDto })
  @ApiOkResponse({ type: InvitationSendResponseDto })
  resend(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = z
      .object({ ledgerId: z.uuid(), memberId: z.uuid(), email: z.email().max(254) })
      .strict()
      .safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    return this.invitations.resend(req.authenticated, parsed.data.ledgerId, parsed.data.memberId, parsed.data.email.trim());
  }
  @Post('preview')
  @HttpCode(200)
  @ApiOperation({ operationId: 'previewInvitation', summary: '초대 확인' })
  @ApiBody({ type: InvitationTokenDto })
  @ApiOkResponse({ type: InvitationPreviewDto })
  preview(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const p = z.object({ token: z.string() }).strict().safeParse(body);
    if (!p.success) throw new BadRequestException();
    return this.invitations.preview(req.authenticated, p.data.token);
  }
  @Post('status')
  @Public()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'getInvitationStatus', summary: '초대 유효 여부 확인' })
  @ApiBody({ type: InvitationTokenDto })
  @ApiOkResponse({ type: InvitationStatusDto })
  status(@Body() body: unknown) {
    const parsed = z.object({ token: z.string() }).strict().safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    return this.invitations.status(parsed.data.token);
  }
  @Post('accept')
  @HttpCode(200)
  @ApiOperation({ operationId: 'acceptInvitation', summary: '초대 수락' })
  @ApiBody({ type: InvitationTokenDto })
  @ApiOkResponse({ type: InvitationAcceptDto })
  accept(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const p = z.object({ token: z.string() }).strict().safeParse(body);
    if (!p.success) throw new BadRequestException();
    return this.invitations.accept(req.authenticated, p.data.token);
  }

  @Post('decline')
  @HttpCode(200)
  @ApiOperation({ operationId: 'declineInvitation', summary: '초대 거절' })
  @ApiBody({ type: InvitationTokenDto })
  @ApiOkResponse({ type: InvitationDeclineDto })
  decline(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = z.object({ token: z.string() }).strict().safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    return this.invitations.decline(req.authenticated, parsed.data.token);
  }
}
