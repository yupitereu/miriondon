import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../../auth/auth.service';
import { type AuthenticatedRequest } from '../../auth/session.guard';
import { LedgerOkDto, ensureRequestKeySecret, ledgerIdSchema } from '../access/ledger-access.service';

import { LedgerPlanResponseDto, changePlanSchema, chargeCreditsSchema, keepMemberSchema } from './ledger-plan.dto';
import { LedgerPlanService } from './ledger-plan.service';

@ApiTags('Ledger plan & credits')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/plan')
export class LedgerPlanController {
  constructor(
    private readonly plan: LedgerPlanService,
    private readonly auth: AuthService
  ) {}

  /** 가계부 요금제 및 AI 크레딧 잔여량을 조회한다. */
  @Get()
  @ApiOperation({ operationId: 'getLedgerPlan', summary: '가계부 플랜 및 AI 크레딧 조회' })
  @ApiOkResponse({ type: LedgerPlanResponseDto })
  getPlan(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');

    return this.plan.getPlan(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 이용권으로 플러스 무료 체험을 시작한다. */
  @Post('trial')
  @ApiOperation({ operationId: 'startLedgerPlanTrial', summary: '이용권으로 플러스 무료 체험 시작' })
  @ApiOkResponse({ type: LedgerOkDto })
  startTrial(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');

    return this.plan.startTrial(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 플랜 업그레이드(즉시) 또는 다운그레이드(다음 결제일 예약)를 처리한다. */
  @Post('change')
  @ApiOperation({ operationId: 'changeLedgerPlan', summary: '플랜 업그레이드(즉시) 또는 다운그레이드(다음 결제일 예약)' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['targetPlan'],
      properties: { targetPlan: { type: 'string', enum: ['free', 'basic', 'plus', 'family'] }, retainMemberId: { type: 'string', format: 'uuid', nullable: true } }
    }
  })
  @ApiOkResponse({ type: LedgerOkDto })
  changePlan(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, changePlanSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('플랜 변경 정보를 확인해 주세요.');

    return this.plan.changePlan(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 예약된 다운그레이드 시 유지할 구성원을 변경한다. */
  @Patch('scheduled')
  @ApiOperation({ operationId: 'updateScheduledPlanKeepMember', summary: '예약된 플러스 전환 시 유지할 구성원 변경' })
  @ApiBody({ schema: { type: 'object', required: ['retainMemberId'], properties: { retainMemberId: { type: 'string', format: 'uuid' } } } })
  @ApiOkResponse({ type: LedgerOkDto })
  updateScheduledKeepMember(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, keepMemberSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('유지할 구성원 정보를 확인해 주세요.');

    return this.plan.updateScheduledKeepMember(req.authenticated, parsed.data[0], parsed.data[1].retainMemberId, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 예약된 플랜 전환을 취소한다. */
  @Delete('scheduled')
  @ApiOperation({ operationId: 'cancelScheduledPlanChange', summary: '예약된 플랜 전환 취소' })
  @ApiOkResponse({ type: LedgerOkDto })
  cancelScheduledChange(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');

    return this.plan.cancelScheduledChange(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** AI 크레딧 팩을 충전한다. */
  @Post('credits/charge')
  @ApiOperation({ operationId: 'chargeLedgerCredits', summary: 'AI 크레딧 팩 충전' })
  @ApiBody({ schema: { type: 'object', required: ['pack'], properties: { pack: { type: 'string', enum: ['500', '1500'] } } } })
  @ApiOkResponse({ type: LedgerOkDto })
  chargeCredits(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, chargeCreditsSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('크레딧 팩 정보를 확인해 주세요.');

    return this.plan.chargeCredits(req.authenticated, parsed.data[0], parsed.data[1].pack, ensureRequestKeySecret(this.auth, req, res));
  }
}
