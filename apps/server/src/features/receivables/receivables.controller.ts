import { BadRequestException, Body, Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../auth/auth.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema } from '../ledger-settings/access/ledger-access.service';

import { BulkReceiveResponseDto, ReceivablesResponseDto, bulkReceiveSchema } from './receivables.dto';
import { ReceivablesService } from './receivables.service';

@ApiTags('Receivables')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/receivables')
export class ReceivablesController {
  constructor(
    private readonly receivables: ReceivablesService,
    private readonly auth: AuthService
  ) {}

  @Get()
  @ApiOperation({ operationId: 'getReceivables', summary: '1/N 정산 목록 조회' })
  @ApiOkResponse({ type: ReceivablesResponseDto })
  getReceivables(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('조회 조건을 확인해 주세요.');
    return this.receivables.getReceivables(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }

  @Post('bulk-receive')
  @ApiOperation({ operationId: 'bulkReceiveReceivables', summary: '1/N 정산 일괄 회수 처리' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['items', 'applyToBalance'],
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            required: ['receivableId', 'version', 'depositAccountId'],
            properties: {
              receivableId: { type: 'string', format: 'uuid' },
              version: { type: 'string' },
              depositAccountId: { type: 'string', format: 'uuid' },
              sourceAccountId: { type: 'string', format: 'uuid', nullable: true }
            }
          }
        },
        applyToBalance: { type: 'boolean' },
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
        }
      }
    }
  })
  @ApiOkResponse({ type: BulkReceiveResponseDto })
  bulkReceive(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, bulkReceiveSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('선택한 정산 정보를 확인해 주세요.');
    return this.receivables.bulkReceive(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }
}
