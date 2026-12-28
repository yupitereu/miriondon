import { BadRequestException, Body, Controller, Delete, Param, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../../auth/auth.service';
import { type AuthenticatedRequest } from '../../auth/session.guard';
import { LedgerOkDto, ensureRequestKeySecret, ledgerIdSchema } from '../access/ledger-access.service';

import { LedgerMemberSettingsService } from './ledger-member-settings.service';
import { memberInviteSchema, memberRoleSchema, memberTaxProfileSchema, outsiderSchema, outsiderUpdateSchema, reorderMembersSchema } from './ledger-members.dto';

@ApiTags('Ledger members & outsiders')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId')
export class LedgerMemberSettingsController {
  constructor(
    private readonly members: LedgerMemberSettingsService,
    private readonly auth: AuthService
  ) {}

  /** 가계부에 새 구성원을 초대한다(기존 미참여 인물 연결 포함). */
  @Post('members')
  @ApiOperation({ operationId: 'inviteLedgerSettingsMember', summary: '가계부 구성원 초대' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'email', 'role'],
      properties: { name: { type: 'string' }, email: { type: 'string', format: 'email' }, role: { type: 'string', enum: ['admin', 'member'] }, personId: { type: 'string', format: 'uuid' } }
    }
  })
  @ApiOkResponse({ type: LedgerOkDto })
  inviteMember(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, memberInviteSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('초대 정보를 확인해 주세요.');

    return this.members.inviteMember(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부에 미참여 인물을 추가한다. */
  @Post('outsiders')
  @ApiOperation({ operationId: 'addLedgerSettingsOutsider', summary: '미참여 인물 추가' })
  @ApiBody({ schema: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } } })
  @ApiOkResponse({ type: LedgerOkDto })
  addOutsider(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, outsiderSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('미참여 인물 이름을 확인해 주세요.');

    return this.members.addOutsider(req.authenticated, parsed.data[0], parsed.data[1].name, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 미참여 인물의 이름과 프로필 색상을 수정한다. */
  @Patch('outsiders/:personId')
  @ApiOperation({ operationId: 'updateLedgerSettingsOutsider', summary: '미참여 인물 정보 수정' })
  @ApiBody({ schema: { type: 'object', required: ['name'], properties: { name: { type: 'string' }, avatarColor: { type: 'string' } } } })
  @ApiOkResponse({ type: LedgerOkDto })
  updateOutsider(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('personId') personId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), outsiderUpdateSchema]).safeParse([ledgerId, personId, body]);
    if (!parsed.success) throw new BadRequestException('미참여 인물 정보를 확인해 주세요.');

    return this.members.updateOutsider(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2].name, parsed.data[2].avatarColor, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 미참여 인물의 세무 상태 및 사업자 정보를 수정한다. */
  @Patch('outsiders/:personId/tax-profile')
  @ApiOperation({ operationId: 'updateLedgerSettingsOutsiderTaxProfile', summary: '미참여 인물 세무 설정 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['businesses'],
      properties: { taxStatus: { type: 'string', enum: ['해당 없음', '근로자', '근로자의 부양가족'] }, isFreelancer: { type: 'boolean' }, businesses: { type: 'array', items: { type: 'object', additionalProperties: true } } }
    }
  })
  @ApiOkResponse({ type: LedgerOkDto })
  updateOutsiderTaxProfile(
    @Req() req: AuthenticatedRequest,
    @Param('ledgerId') ledgerId: string,
    @Param('personId') personId: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response
  ) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), memberTaxProfileSchema]).safeParse([ledgerId, personId, body]);
    if (!parsed.success) throw new BadRequestException('세무 정보를 확인해 주세요.');

    return this.members.updateOutsiderTaxProfile(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 미참여 인물을 비활성화한다. */
  @Delete('outsiders/:personId')
  @ApiOperation({ operationId: 'removeLedgerSettingsOutsider', summary: '미참여 인물 비활성화' })
  @ApiOkResponse({ type: LedgerOkDto })
  removeOutsider(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('personId') personId: string, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid()]).safeParse([ledgerId, personId]);
    if (!parsed.success) throw new BadRequestException('미참여 인물 정보를 확인해 주세요.');

    return this.members.removeOutsider(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부 구성원 표시 순서를 변경한다. */
  @Patch('members/reorder')
  @ApiOperation({ operationId: 'reorderLedgerSettingsMembers', summary: '가계부 구성원 순서 변경' })
  @ApiBody({ schema: { type: 'object', required: ['memberIds'], properties: { memberIds: { type: 'array', items: { type: 'string', format: 'uuid' } } } } })
  @ApiOkResponse({ type: LedgerOkDto })
  reorderMembers(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, reorderMembersSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('구성원 순서를 확인해 주세요.');

    return this.members.reorderMembers(req.authenticated, parsed.data[0], parsed.data[1].memberIds, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부 구성원의 역할을 변경한다. */
  @Patch('members/:memberId')
  @ApiOperation({ operationId: 'updateLedgerSettingsMemberRole', summary: '가계부 구성원 역할 변경' })
  @ApiBody({ schema: { type: 'object', required: ['role'], properties: { role: { type: 'string', enum: ['owner', 'admin', 'member'] } } } })
  @ApiOkResponse({ type: LedgerOkDto })
  updateMemberRole(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('memberId') memberId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), memberRoleSchema]).safeParse([ledgerId, memberId, body]);
    if (!parsed.success) throw new BadRequestException('구성원 역할을 확인해 주세요.');

    return this.members.updateMemberRole(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2].role, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 초대 대기 구성원의 세무 설정을 수정한다. */
  @Patch('members/:memberId/tax-profile')
  @ApiOperation({ operationId: 'updateLedgerSettingsMemberTaxProfile', summary: '초대 구성원 세무 설정 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['businesses'],
      properties: { taxStatus: { type: 'string', enum: ['해당 없음', '근로자', '근로자의 부양가족'] }, isFreelancer: { type: 'boolean' }, businesses: { type: 'array', items: { type: 'object', additionalProperties: true } } }
    }
  })
  @ApiOkResponse({ type: LedgerOkDto })
  updateMemberTaxProfile(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('memberId') memberId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), memberTaxProfileSchema]).safeParse([ledgerId, memberId, body]);
    if (!parsed.success) throw new BadRequestException('세무 정보를 확인해 주세요.');

    return this.members.updateMemberTaxProfile(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부 구성원을 내보내거나 초대를 취소한다. */
  @Delete('members/:memberId')
  @ApiOperation({ operationId: 'removeLedgerSettingsMember', summary: '가계부 구성원 내보내기 또는 초대 취소' })
  @ApiOkResponse({ type: LedgerOkDto })
  removeMember(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('memberId') memberId: string, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid()]).safeParse([ledgerId, memberId]);
    if (!parsed.success) throw new BadRequestException('구성원 정보를 확인해 주세요.');

    return this.members.removeMember(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 소유자가 아닌 참여 구성원이 스스로 가계부에서 나간다. */
  @Post('leave')
  @ApiOperation({ operationId: 'leaveLedger', summary: '가계부 나가기' })
  @ApiOkResponse({ type: LedgerOkDto })
  leaveLedger(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');

    return this.members.leaveLedger(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }
}
