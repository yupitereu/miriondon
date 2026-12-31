import { BadRequestException, Body, Controller, Get, Param, Patch, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { AuthService } from '../auth/auth.service';
import { type AuthenticatedRequest } from '../auth/session.guard';
import { SettlementMonthSaveDto } from '../ledger-months/ledger-months.dto';
import { ensureRequestKeySecret, ledgerIdSchema } from '../ledger-settings/access/ledger-access.service';

import { SettlementAnnualService } from './settlement-annual.service';
import { SettlementFixedExpensesResponseDto } from './settlement-fixed-expenses.dto';
import { SettlementFixedExpensesService } from './settlement-fixed-expenses.service';
import { SettlementMonthlyService } from './settlement-monthly.service';
import { SettlementOnboardingService } from './settlement-onboarding.service';
import {
  AnnualSettlementResponseDto,
  MonthlySettlementResponseDto,
  ONBOARDING_STEP_IDS,
  SettlementOkDto,
  UpdateInitialCarryoversRequestDto,
  annualQuerySchema,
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
    private readonly fixedExpenses: SettlementFixedExpensesService,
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

  /** 연간 고정 지출 시뮬레이션에 필요한 활성 규칙만 조회합니다. */
  @Get('annual/fixed-expenses')
  @ApiOperation({ operationId: 'getAnnualSettlementFixedExpenses', summary: '연간 결산 고정 지출 규칙 조회' })
  @ApiOkResponse({ type: SettlementFixedExpensesResponseDto })
  getAnnualFixedExpenses(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('조회 조건을 확인해 주세요.');
    return this.fixedExpenses.getRules(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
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
