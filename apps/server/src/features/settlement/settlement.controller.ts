import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { AuthService } from '../auth/auth.service';
import { type AuthenticatedRequest } from '../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema } from '../ledger-settings/access/ledger-access.service';

import { SettlementMonthlyService } from './settlement-monthly.service';
import { MonthlySettlementResponseDto, SettlementOkDto, createMonthSchema, monthlyQuerySchema, updateMonthlyBudgetsSchema } from './settlement.dto';

@ApiTags('Settlement')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/settlement')
export class SettlementController {
  constructor(
    private readonly monthly: SettlementMonthlyService,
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
  @ApiOkResponse({ type: SettlementOkDto })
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
  @ApiOkResponse({ type: SettlementOkDto })
  updateMonthlyBudgets(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedBody = updateMonthlyBudgetsSchema.safeParse(body);
    if (!parsedId.success || !parsedBody.success) throw new BadRequestException('입력한 정보를 확인해 주세요.');
    return this.monthly.updateMonthlyBudgets(req.authenticated, parsedId.data, parsedBody.data, ensureRequestKeySecret(this.auth, req, res));
  }
}
