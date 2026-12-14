import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../auth/auth.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema } from '../ledger-settings/access/ledger-access.service';

import { IncomeDeleteResponseDto, IncomeMutationResponseDto, IncomesMonthlyResponseDto, createIncomeSchema, deleteIncomeQuerySchema, incomesQuerySchema, updateIncomeSchema } from './incomes.dto';
import { IncomesService } from './incomes.service';

@ApiTags('Incomes')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/incomes')
export class IncomesController {
  constructor(
    private readonly incomes: IncomesService,
    private readonly auth: AuthService
  ) {}

  @Get()
  @ApiOperation({ operationId: 'getMonthlyIncomes', summary: '월별 수입 내역 조회' })
  @ApiQuery({ name: 'year', required: false, type: Number })
  @ApiQuery({ name: 'month', required: false, type: Number })
  @ApiOkResponse({ type: IncomesMonthlyResponseDto })
  getMonthlyIncomes(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedQuery = incomesQuerySchema.safeParse(query);
    if (!parsedId.success || !parsedQuery.success) throw new BadRequestException('조회 조건을 확인해 주세요.');
    return this.incomes.getMonthlyIncomes(req.authenticated, parsedId.data, parsedQuery.data, ensureRequestKeySecret(this.auth, req, res));
  }

  @Post()
  @ApiOperation({ operationId: 'createIncome', summary: '수입 내역 등록' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['ownerMemberId', 'assetId', 'incomeType', 'title', 'paymentDate', 'budgetMonth', 'attributionMonth', 'status', 'items'],
      properties: {
        ownerMemberId: { type: 'string', format: 'uuid' },
        assetId: { type: 'string', format: 'uuid' },
        incomeType: { type: 'string' },
        title: { type: 'string' },
        payer: { type: 'string', nullable: true },
        paymentDate: { type: 'string' },
        budgetMonth: { type: 'string' },
        attributionMonth: { type: 'string' },
        status: { type: 'string', enum: ['pending', 'received'] },
        sourceRuleId: { type: 'string', format: 'uuid' },
        reflectAccountBalance: { type: 'boolean' },
        balanceAccountVersion: { type: 'string' },
        items: { type: 'array', items: { type: 'object' } },
        details: { type: 'object' }
      }
    }
  })
  @ApiOkResponse({ type: IncomeMutationResponseDto })
  createIncome(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, createIncomeSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('입력한 수입 정보를 확인해 주세요.');
    return this.incomes.createIncome(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  @Patch(':incomeId')
  @ApiOperation({ operationId: 'updateIncome', summary: '수입 내역 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['ownerMemberId', 'assetId', 'incomeType', 'title', 'paymentDate', 'budgetMonth', 'attributionMonth', 'status', 'items', 'version'],
      properties: {
        ownerMemberId: { type: 'string', format: 'uuid' },
        assetId: { type: 'string', format: 'uuid' },
        incomeType: { type: 'string' },
        title: { type: 'string' },
        payer: { type: 'string', nullable: true },
        paymentDate: { type: 'string' },
        budgetMonth: { type: 'string' },
        attributionMonth: { type: 'string' },
        status: { type: 'string', enum: ['pending', 'received'] },
        items: { type: 'array', items: { type: 'object' } },
        details: { type: 'object' },
        reflectAccountBalance: { type: 'boolean' },
        balanceAccountVersion: { type: 'string' },
        previousBalanceAccountVersion: { type: 'string' },
        version: { type: 'string' }
      }
    }
  })
  @ApiOkResponse({ type: IncomeMutationResponseDto })
  updateIncome(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('incomeId') incomeId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), updateIncomeSchema]).safeParse([ledgerId, incomeId, body]);
    if (!parsed.success) throw new BadRequestException('입력한 수입 정보를 확인해 주세요.');
    return this.incomes.updateIncome(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }

  @Delete(':incomeId')
  @ApiOperation({ operationId: 'deleteIncome', summary: '수입 내역 삭제' })
  @ApiQuery({ name: 'version', required: false, type: String })
  @ApiQuery({ name: 'reflectAccountBalance', required: false, type: Boolean })
  @ApiQuery({ name: 'balanceAccountVersion', required: false, type: String })
  @ApiOkResponse({ type: IncomeDeleteResponseDto })
  deleteIncome(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('incomeId') incomeId: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), deleteIncomeQuerySchema]).safeParse([ledgerId, incomeId, query]);
    if (!parsed.success) throw new BadRequestException('수입 내역 정보를 확인해 주세요.');
    return this.incomes.deleteIncome(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }
}
