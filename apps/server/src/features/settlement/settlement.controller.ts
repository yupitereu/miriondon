import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { AuthService } from '../auth/auth.service';
import { type AuthenticatedRequest } from '../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema } from '../ledger-settings/access/ledger-access.service';

import { SettlementAnnualService } from './settlement-annual.service';
import { SettlementMonthlyService } from './settlement-monthly.service';
import { SettlementOnboardingService } from './settlement-onboarding.service';
import {
  AnnualSettlementResponseDto,
  LedgerMonthKeysDto,
  MonthlySettlementResponseDto,
  ONBOARDING_STEP_IDS,
  SettlementMonthSaveDto,
  SettlementOkDto,
  UpdateInitialCarryoversRequestDto,
  annualQuerySchema,
  createMonthSchema,
  monthlyQuerySchema,
  updateInitialCarryoversSchema,
  updateMonthlyBudgetsSchema,
  updateOnboardingGuideSchema
} from './settlement.dto';

@ApiTags('Settlement')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/settlement')
export class SettlementController {
  constructor(
    private readonly monthly: SettlementMonthlyService,
    private readonly annual: SettlementAnnualService,
    private readonly onboarding: SettlementOnboardingService,
    private readonly auth: AuthService
  ) {}

  @Get('monthly')
  @ApiOperation({ operationId: 'getMonthlySettlement', summary: '월별 결산 조회' })
  @ApiQuery({ name: 'year', required: false, type: Number })
  @ApiQuery({ name: 'month', required: false, type: Number })
  @ApiOkResponse({ type: MonthlySettlementResponseDto })
  getMonthly(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedQuery = monthlyQuerySchema.safeParse(query);
    if (!parsedId.success || !parsedQuery.success) throw new BadRequestException('조회 조건을 확인해 주세요.');
    return this.monthly.getMonthly(req.authenticated, parsedId.data, parsedQuery.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 지정 연도의 연간 결산 요약 및 월별·카테고리별 내역을 반환합니다. */
  @Get('annual')
  @ApiOperation({ operationId: 'getAnnualSettlement', summary: '연간 결산 조회' })
  @ApiQuery({ name: 'year', required: false, type: Number })
  @ApiOkResponse({ type: AnnualSettlementResponseDto })
  getAnnual(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedQuery = annualQuerySchema.safeParse(query);
    if (!parsedId.success || !parsedQuery.success) throw new BadRequestException('조회 조건을 확인해 주세요.');
    return this.annual.getAnnual(req.authenticated, parsedId.data, parsedQuery.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 월 선택 셀렉터가 공통으로 사용하는 생성월 목록을 반환합니다. */
  @Get('months')
  @ApiOperation({ operationId: 'getLedgerMonthKeys', summary: '가계부 생성월 목록 조회' })
  @ApiOkResponse({ type: LedgerMonthKeysDto })
  getLedgerMonthKeys(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');
    return this.monthly.getLedgerMonthKeys(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }

  @Post('months')
  @ApiOperation({ operationId: 'createSettlementMonth', summary: '월별 예산 생성' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['year', 'month'],
      properties: {
        year: { type: 'integer' },
        month: { type: 'integer' }
      }
    }
  })
  @ApiOkResponse({ type: SettlementMonthSaveDto })
  createMonth(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedBody = createMonthSchema.safeParse(body);
    if (!parsedId.success || !parsedBody.success) throw new BadRequestException('입력한 정보를 확인해 주세요.');
    return this.monthly.createMonth(req.authenticated, parsedId.data, parsedBody.data, ensureRequestKeySecret(this.auth, req, res));
  }

  @Patch('monthly/budgets')
  @ApiOperation({ operationId: 'updateMonthlyBudgets', summary: '월별 예산 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['year', 'month', 'budgets'],
      properties: {
        year: { type: 'integer' },
        month: { type: 'integer' },
        budgets: {
          type: 'array',
          items: {
            type: 'object',
            required: ['categoryId', 'amount'],
            properties: {
              categoryId: { type: 'string', format: 'uuid' },
              amount: { type: 'integer' }
            }
          }
        }
      }
    }
  })
  @ApiOkResponse({ type: SettlementMonthSaveDto })
  updateMonthlyBudgets(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedBody = updateMonthlyBudgetsSchema.safeParse(body);
    if (!parsedId.success || !parsedBody.success) throw new BadRequestException('입력한 정보를 확인해 주세요.');
    return this.monthly.updateMonthlyBudgets(req.authenticated, parsedId.data, parsedBody.data, ensureRequestKeySecret(this.auth, req, res));
  }

  @Patch('monthly/initial-carryovers')
  @ApiOperation({ operationId: 'updateInitialCarryovers', summary: '첫 달의 분류별 시작 이월금 저장' })
  @ApiBody({ type: UpdateInitialCarryoversRequestDto })
  @ApiOkResponse({ type: SettlementOkDto })
  updateInitialCarryovers(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedBody = updateInitialCarryoversSchema.safeParse(body);
    if (!parsedId.success || !parsedBody.success) throw new BadRequestException('입력한 이월금을 확인해 주세요.');
    return this.monthly.updateInitialCarryovers(req.authenticated, parsedId.data, parsedBody.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부 시작 가이드의 완료 단계 및 닫기 상태를 저장합니다. */
  @Patch('onboarding')
  @ApiOperation({ operationId: 'updateSettlementOnboardingGuide', summary: '가계부 시작 가이드 상태 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        checkedSteps: { type: 'array', items: { type: 'string', enum: [...ONBOARDING_STEP_IDS] } },
        dismissed: { type: 'boolean' }
      }
    }
  })
  @ApiOkResponse({ type: SettlementOkDto })
  updateOnboardingGuide(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedBody = updateOnboardingGuideSchema.safeParse(body);
    if (!parsedId.success || !parsedBody.success) throw new BadRequestException('입력한 정보를 확인해 주세요.');
    return this.onboarding.updateOnboardingGuide(req.authenticated, parsedId.data, parsedBody.data, ensureRequestKeySecret(this.auth, req, res));
  }
}
