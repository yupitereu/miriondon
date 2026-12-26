import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PREPAY_METHODS } from '@repo/domain';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../auth/auth.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema } from '../ledger-settings/access/ledger-access.service';

import { DeleteInstallmentResponseDto, InstallmentsResponseDto, PrepayInstallmentResponseDto, installmentIdSchema, prepayInstallmentSchema } from './installments.dto';
import { InstallmentsService } from './installments.service';

@ApiTags('Installments')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/installments')
export class InstallmentsController {
  constructor(
    private readonly installments: InstallmentsService,
    private readonly auth: AuthService
  ) {}

  @Get()
  @ApiOperation({ operationId: 'getInstallments', summary: '할부 현황 목록 조회' })
  @ApiOkResponse({ type: InstallmentsResponseDto })
  getInstallments(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('조회 조건을 확인해 주세요.');
    return this.installments.getInstallments(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }

  @Post(':installmentId/prepay')
  @ApiOperation({ operationId: 'prepayInstallment', summary: '할부 선결제 처리' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['rounds', 'method', 'payoffFee', 'payoffAmount', 'budgetMonth', 'payoffDate', 'status'],
      properties: {
        rounds: { type: 'array', items: { type: 'object', required: ['id', 'version'], properties: { id: { type: 'string' }, version: { type: 'string' } } } },
        method: { type: 'string', enum: [...PREPAY_METHODS] },
        payoffFee: { type: 'string' },
        payoffAmount: { type: 'string' },
        budgetMonth: { type: 'string' },
        payoffDate: { type: 'string' },
        status: { type: 'string', enum: ['needs_preparation', 'pending', 'paid'] },
        balanceReflections: {
          type: 'array',
          items: {
            type: 'object',
            required: ['accountId', 'delta', 'accountVersion'],
            properties: {
              accountId: { type: 'string' },
              delta: { type: 'string' },
              accountVersion: { type: 'string' }
            }
          }
        }
      }
    }
  })
  @ApiOkResponse({ type: PrepayInstallmentResponseDto })
  prepay(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('installmentId') installmentId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, installmentIdSchema, prepayInstallmentSchema]).safeParse([ledgerId, installmentId, body]);
    if (!parsed.success) throw new BadRequestException('입력한 선결제 정보를 확인해 주세요.');
    return this.installments.prepay(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }

  @Delete(':installmentId')
  @ApiOperation({ operationId: 'deleteInstallment', summary: '할부 전체 삭제' })
  @ApiOkResponse({ type: DeleteInstallmentResponseDto })
  deleteInstallment(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('installmentId') installmentId: string, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, installmentIdSchema]).safeParse([ledgerId, installmentId]);
    if (!parsed.success) throw new BadRequestException('할부 삭제 조건을 확인해 주세요.');
    return this.installments.deleteInstallment(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }
}
