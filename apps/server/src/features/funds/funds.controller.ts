import { BadRequestException, Body, Controller, Get, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../auth/auth.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema } from '../ledger-settings/access/ledger-access.service';

import {
  FundConfirmationsDto,
  FundsCardBillsResponseDto,
  confirmTransactionsSchema,
  FundAdjustmentResponseDto,
  FundTransitionResponseDto,
  FundsMonthlyResponseDto,
  fundsQuerySchema,
  saveFundAdjustmentSchema,
  transitionFundStatusSchema
} from './funds.dto';
import { FundsService } from './funds.service';

@ApiTags('Funds')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/funds')
export class FundsController {
  constructor(
    private readonly funds: FundsService,
    private readonly auth: AuthService
  ) {}

  /** 가계부 전체의 예정일 경과 내역을 조회한다. */
  @Get('confirmations')
  @ApiOperation({ operationId: 'getFundConfirmations', summary: '입출금 확인 대상 조회' })
  @ApiOkResponse({ type: FundConfirmationsDto })
  getConfirmations(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const id = ledgerIdSchema.safeParse(ledgerId);
    if (!id.success) throw new BadRequestException('가계부를 확인해 주세요.');
    return this.funds.getConfirmations(req.authenticated, id.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 확인한 입출금과 선택한 계좌 잔액을 함께 반영한다. */
  @Put('confirmations')
  @ApiOperation({ operationId: 'confirmTransactions', summary: '입출금 일괄 완료' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['tokens', 'accounts'],
      properties: {
        tokens: { type: 'array', items: { type: 'string' } },
        accounts: { type: 'array', items: { type: 'object', required: ['id', 'version'], properties: { id: { type: 'string' }, version: { type: 'string' } } } }
      }
    }
  })
  @ApiOkResponse({ type: FundTransitionResponseDto })
  confirmTransactions(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, confirmTransactionsSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('확인할 입출금을 선택해 주세요.');
    return this.funds.transitionStatus(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  @Get('card-bills')
  @ApiOperation({ operationId: 'getMonthlyCardBills', summary: '월별 신용카드 출금 예정·완료 대금 조회' })
  @ApiQuery({ name: 'year', required: false, type: Number })
  @ApiQuery({ name: 'month', required: false, type: Number })
  @ApiOkResponse({ type: FundsCardBillsResponseDto })
  getCardBills(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedQuery = fundsQuerySchema.safeParse(query);
    if (!parsedId.success || !parsedQuery.success) throw new BadRequestException('조회 조건을 확인해 주세요.');
    return this.funds.getCardBills(req.authenticated, parsedId.data, parsedQuery.data, ensureRequestKeySecret(this.auth, req, res));
  }

  @Get()
  @ApiOperation({ operationId: 'getMonthlyFunds', summary: '월별 납부 관리 조회' })
  @ApiQuery({ name: 'year', required: false, type: Number })
  @ApiQuery({ name: 'month', required: false, type: Number })
  @ApiOkResponse({ type: FundsMonthlyResponseDto })
  getFunds(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedQuery = fundsQuerySchema.safeParse(query);
    if (!parsedId.success || !parsedQuery.success) throw new BadRequestException('조회 조건을 확인해 주세요.');
    return this.funds.getFunds(req.authenticated, parsedId.data, parsedQuery.data, ensureRequestKeySecret(this.auth, req, res));
  }

  @Put('adjustments')
  @ApiOperation({ operationId: 'saveFundAdjustment', summary: '계좌별 준비 보정액 저장' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['assetId', 'amount'],
      properties: {
        assetId: { type: 'string', format: 'uuid' },
        sourceAssetId: { type: 'string', format: 'uuid', nullable: true },
        amount: { type: 'string' },
        memo: { type: 'string' }
      }
    }
  })
  @ApiOkResponse({ type: FundAdjustmentResponseDto })
  saveAdjustment(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, saveFundAdjustmentSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('입력한 보정 금액 정보를 확인해 주세요.');
    return this.funds.saveAdjustment(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  @Post('transition')
  @ApiOperation({ operationId: 'transitionFundStatus', summary: '납부 상태 일괄 변경' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['targetStatus', 'items'],
      properties: {
        targetStatus: { type: 'string', enum: ['needs_preparation', 'pending', 'paid'] },
        items: {
          type: 'array',
          items: {
            type: 'object',
            required: ['occurrenceId', 'version'],
            properties: {
              occurrenceId: { type: 'string', format: 'uuid' },
              version: { type: 'string' }
            }
          }
        },
        balanceReflections: {
          type: 'array',
          items: {
            type: 'object',
            required: ['accountId', 'accountVersion', 'delta'],
            properties: {
              accountId: { type: 'string', format: 'uuid' },
              accountVersion: { type: 'string' },
              delta: { type: 'string' }
            }
          }
        },
        adjustmentReflections: {
          type: 'array',
          items: {
            type: 'object',
            required: ['assetId', 'delta'],
            properties: {
              assetId: { type: 'string', format: 'uuid' },
              sourceAssetId: { type: 'string', format: 'uuid' },
              delta: { type: 'string' }
            }
          }
        }
      }
    }
  })
  @ApiOkResponse({ type: FundTransitionResponseDto })
  transitionStatus(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, transitionFundStatusSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('선택한 납부 변경 정보를 확인해 주세요.');
    return this.funds.transitionStatus(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }
}
