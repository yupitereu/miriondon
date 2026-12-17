import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { EXPENSE_CASH_RECEIPT_OPTIONS } from '@repo/domain';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../auth/auth.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema } from '../ledger-settings/access/ledger-access.service';

import {
  ExpenseDeleteResponseDto,
  ExpenseMutationResponseDto,
  ExpensesMonthlyResponseDto,
  createExpenseSchema,
  deleteExpenseQuerySchema,
  expensesQuerySchema,
  updateExpenseSchema
} from './expenses.dto';
import { ExpensesService } from './expenses.service';

@ApiTags('Expenses')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/expenses')
export class ExpensesController {
  constructor(
    private readonly expenses: ExpensesService,
    private readonly auth: AuthService
  ) {}

  @Get()
  @ApiOperation({ operationId: 'getMonthlyExpenses', summary: '월별 지출 내역 조회' })
  @ApiQuery({ name: 'year', required: false, type: Number })
  @ApiQuery({ name: 'month', required: false, type: Number })
  @ApiOkResponse({ type: ExpensesMonthlyResponseDto })
  getMonthlyExpenses(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedQuery = expensesQuerySchema.safeParse(query);
    if (!parsedId.success || !parsedQuery.success) throw new BadRequestException('조회 조건을 확인해 주세요.');
    return this.expenses.getMonthlyExpenses(req.authenticated, parsedId.data, parsedQuery.data, ensureRequestKeySecret(this.auth, req, res));
  }

  @Post()
  @ApiOperation({ operationId: 'createExpense', summary: '지출 내역 등록' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['userMemberId', 'transactionDate', 'budgetMonth', 'merchant', 'approvedAmount', 'cardDiscount', 'paymentPlan', 'status', 'includeInCardPerformance', 'splits', 'recoveries'],
      properties: {
        cardId: { type: 'string', format: 'uuid', nullable: true },
        assetId: { type: 'string', format: 'uuid', nullable: true },
        userMemberId: { type: 'string', format: 'uuid' },
        transactionDate: { type: 'string' },
        budgetMonth: { type: 'string' },
        merchant: { type: 'string' },
        memo: { type: 'string', nullable: true },
        approvedAmount: { type: 'string' },
        cardDiscount: { type: 'string' },
        discountPerformanceRule: { type: 'string', enum: ['approved_amount', 'actual_paid', 'excluded'], nullable: true },
        prepaidAmount: { type: 'string', nullable: true },
        prepaidReceiptType: { type: 'string', enum: [...EXPENSE_CASH_RECEIPT_OPTIONS], nullable: true },
        prepaidReceiptAmount: { type: 'string', nullable: true },
        cardPoints: { type: 'string', nullable: true },
        paymentPlan: { type: 'string', enum: ['lump_sum', 'installment'] },
        installmentKind: { type: 'string', enum: ['interest_free', 'interest_bearing'] },
        installmentMonths: { type: 'number' },
        installmentRound: { type: 'number' },
        installmentPrincipal: { type: 'string', nullable: true },
        installmentFee: { type: 'string' },
        status: { type: 'string', enum: ['needs_preparation', 'pending', 'paid'] },
        fundingAssetId: { type: 'string', format: 'uuid', nullable: true },
        includeInCardPerformance: { type: 'boolean' },
        sourceKind: { type: 'string' },
        sourceRuleId: { type: 'string', format: 'uuid', nullable: true },
        splits: { type: 'array', items: { type: 'object' } },
        recoveries: { type: 'array', items: { type: 'object' } },
        balanceReflections: { type: 'array', items: { type: 'object' } }
      }
    }
  })
  @ApiOkResponse({ type: ExpenseMutationResponseDto })
  createExpense(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, createExpenseSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('입력한 지출 정보를 확인해 주세요.');
    return this.expenses.createExpense(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  @Patch(':occurrenceId')
  @ApiOperation({ operationId: 'updateExpense', summary: '지출 내역 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: [
        'userMemberId',
        'transactionDate',
        'budgetMonth',
        'merchant',
        'approvedAmount',
        'cardDiscount',
        'paymentPlan',
        'status',
        'includeInCardPerformance',
        'splits',
        'recoveries',
        'version'
      ],
      properties: {
        cardId: { type: 'string', format: 'uuid', nullable: true },
        assetId: { type: 'string', format: 'uuid', nullable: true },
        userMemberId: { type: 'string', format: 'uuid' },
        transactionDate: { type: 'string' },
        budgetMonth: { type: 'string' },
        merchant: { type: 'string' },
        memo: { type: 'string', nullable: true },
        approvedAmount: { type: 'string' },
        cardDiscount: { type: 'string' },
        discountPerformanceRule: { type: 'string', enum: ['approved_amount', 'actual_paid', 'excluded'], nullable: true },
        prepaidAmount: { type: 'string', nullable: true },
        prepaidReceiptType: { type: 'string', enum: [...EXPENSE_CASH_RECEIPT_OPTIONS], nullable: true },
        prepaidReceiptAmount: { type: 'string', nullable: true },
        cardPoints: { type: 'string', nullable: true },
        paymentPlan: { type: 'string', enum: ['lump_sum', 'installment'] },
        installmentKind: { type: 'string', enum: ['interest_free', 'interest_bearing'] },
        installmentMonths: { type: 'number' },
        installmentRound: { type: 'number' },
        installmentPrincipal: { type: 'string', nullable: true },
        installmentFee: { type: 'string' },
        status: { type: 'string', enum: ['needs_preparation', 'pending', 'paid'] },
        fundingAssetId: { type: 'string', format: 'uuid', nullable: true },
        includeInCardPerformance: { type: 'boolean' },
        splits: { type: 'array', items: { type: 'object' } },
        recoveries: { type: 'array', items: { type: 'object' } },
        balanceReflections: { type: 'array', items: { type: 'object' } },
        version: { type: 'string' }
      }
    }
  })
  @ApiOkResponse({ type: ExpenseMutationResponseDto })
  updateExpense(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('occurrenceId') occurrenceId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), updateExpenseSchema]).safeParse([ledgerId, occurrenceId, body]);
    if (!parsed.success) throw new BadRequestException('입력한 지출 정보를 확인해 주세요.');
    return this.expenses.updateExpense(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }

  @Delete(':occurrenceId')
  @ApiOperation({ operationId: 'deleteExpense', summary: '지출 내역 삭제' })
  @ApiQuery({ name: 'version', required: false, type: String })
  @ApiOkResponse({ type: ExpenseDeleteResponseDto })
  deleteExpense(
    @Req() req: AuthenticatedRequest,
    @Param('ledgerId') ledgerId: string,
    @Param('occurrenceId') occurrenceId: string,
    @Query() query: unknown,
    @Res({ passthrough: true }) res: Response
  ) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), deleteExpenseQuerySchema]).safeParse([ledgerId, occurrenceId, query]);
    if (!parsed.success) throw new BadRequestException('지출 내역 정보를 확인해 주세요.');
    return this.expenses.deleteExpense(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }
}
