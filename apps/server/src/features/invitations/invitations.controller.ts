import { BadRequestException, Body, Controller, Get, Header, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { Public, resolveClientIp, type AuthenticatedRequest } from '../auth/session.guard';

import {
  ExpiredInvitationDto,
  InvitationAcceptDto,
  InvitationDeclineDto,
  InvitationPreviewDto,
  InvitationResendDto,
  InvitationSendDto,
  InvitationSendResponseDto,
  InvitationStatusDto,
  InvitationTokenDto,
  invitationResendSchema,
  invitationSendSchema,
  invitationTokenSchema
} from './invitations.dto';
import { InvitationsService } from './invitations.service';

@ApiTags('Invitations')
@ApiCookieAuth('session')
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  /** 대기 중인 가계부 초대 이메일을 발송한다. */
  @Post('send')
  @HttpCode(200)
  @ApiOperation({ operationId: 'sendInvitations', summary: '대기 중인 초대 메일 발송' })
  @ApiBody({ type: InvitationSendDto })
  @ApiOkResponse({ type: InvitationSendResponseDto })
  send(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = invitationSendSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();

    return this.invitations.send(req.authenticated, parsed.data.ledgerId);
  }

  /** 만료된 초대 목록을 조회한다. */
  @Get('expired')
  @ApiOperation({ operationId: 'listExpiredInvitations', summary: '만료된 초대 목록' })
  @ApiOkResponse({ type: ExpiredInvitationDto, isArray: true })
  listExpired(@Req() req: AuthenticatedRequest) {
    return this.invitations.listExpired(req.authenticated);
  }

  /** 만료되거나 실패한 초대 이메일을 재발송한다. */
  @Post('resend')
  @HttpCode(200)
  @ApiOperation({ operationId: 'resendInvitation', summary: '초대 이메일 재발송' })
  @ApiBody({ type: InvitationResendDto })
  @ApiOkResponse({ type: InvitationSendResponseDto })
  resend(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = invitationResendSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();

    return this.invitations.resend(req.authenticated, parsed.data.ledgerId, parsed.data.memberId, parsed.data.email.trim());
  }

  /** 초대 토큰으로 가계부·초대자·대상 정보를 미리 확인한다. */
  @Post('preview')
  @HttpCode(200)
  @ApiOperation({ operationId: 'previewInvitation', summary: '초대 확인' })
  @ApiBody({ type: InvitationTokenDto })
  @ApiOkResponse({ type: InvitationPreviewDto })
  preview(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = invitationTokenSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();

    return this.invitations.preview(req.authenticated, parsed.data.token);
  }

  /** 초대 토큰의 유효 여부를 비인증 상태로 확인한다. */
  @Post('status')
  @Public()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'getInvitationStatus', summary: '초대 유효 여부 확인' })
  @ApiBody({ type: InvitationTokenDto })
  @ApiOkResponse({ type: InvitationStatusDto })
  status(@Req() req: Request, @Body() body: unknown) {
    const parsed = invitationTokenSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();

    return this.invitations.status(parsed.data.token, resolveClientIp(req));
  }

  /** 초대를 수락해 가계부 구성원으로 합류한다. */
  @Post('accept')
  @HttpCode(200)
  @ApiOperation({ operationId: 'acceptInvitation', summary: '초대 수락' })
  @ApiBody({ type: InvitationTokenDto })
  @ApiOkResponse({ type: InvitationAcceptDto })
  accept(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = invitationTokenSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();

    return this.invitations.accept(req.authenticated, parsed.data.token);
  }

  /** 초대를 거절한다. */
  @Post('decline')
  @HttpCode(200)
  @ApiOperation({ operationId: 'declineInvitation', summary: '초대 거절' })
  @ApiBody({ type: InvitationTokenDto })
  @ApiOkResponse({ type: InvitationDeclineDto })
  decline(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = invitationTokenSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();

    return this.invitations.decline(req.authenticated, parsed.data.token);
  }
}
