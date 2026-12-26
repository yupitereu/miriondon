import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { AuthService } from '../auth/auth.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema } from '../ledger-settings/access/ledger-access.service';

import {
  LedgerMonthKeysDto,
  SettlementMonthDeleteDto,
  SettlementMonthDeletePreviewDto,
  SettlementMonthPreviewDto,
  SettlementMonthSaveDto,
  createMonthSchema,
  previewMonthSchema
} from './ledger-months.dto';
import { LedgerMonthsService } from './ledger-months.service';

@ApiTags('Settlement')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/settlement/months')
export class LedgerMonthsController {
  constructor(
    private readonly months: LedgerMonthsService,
    private readonly auth: AuthService
  ) {}
  /** 월 선택 셀렉터가 공통으로 사용하는 생성월 목록을 반환합니다. */
  @Get()
  @ApiOperation({ operationId: 'getLedgerMonthKeys', summary: '가계부 생성월 목록 조회' })
  @ApiOkResponse({ type: LedgerMonthKeysDto })
  getLedgerMonthKeys(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');
    return this.months.getLedgerMonthKeys(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 생성 대상 규칙과 기존 할부 회차를 저장 없이 확인한다. */
  @Get('preview')
  @ApiOperation({ operationId: 'previewSettlementMonth', summary: '월별 장부 생성 미리보기' })
  @ApiQuery({ name: 'year', type: Number })
  @ApiQuery({ name: 'month', type: Number })
  @ApiOkResponse({ type: SettlementMonthPreviewDto })
  previewMonth(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const id = ledgerIdSchema.safeParse(ledgerId);
    const parsed = previewMonthSchema.safeParse(query);
    if (!id.success || !parsed.success) throw new BadRequestException('대상 월을 확인해 주세요.');
    return this.months.previewMonth(req.authenticated, id.data, { year: parsed.data.year, month: parsed.data.month }, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 확인한 생성 계획을 저장한다. */
  @Post()
  @ApiOperation({ operationId: 'createSettlementMonth', summary: '월별 예산 생성' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['year', 'month'],
      properties: {
        year: { type: 'integer' },
        month: { type: 'integer' },
        previewToken: { type: 'string' }
      }
    }
  })
  @ApiOkResponse({ type: SettlementMonthSaveDto })
  createMonth(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedBody = createMonthSchema.safeParse(body);
    if (!parsedId.success || !parsedBody.success) throw new BadRequestException('입력한 정보를 확인해 주세요.');
    return this.months.createMonth(req.authenticated, parsedId.data, parsedBody.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 마지막 미래 월 장부 삭제 전 영향 건수를 확인한다. */
  @Get('delete-preview')
  @ApiOperation({ operationId: 'previewDeleteSettlementMonth', summary: '월별 장부 삭제 미리보기' })
  @ApiQuery({ name: 'year', type: Number })
  @ApiQuery({ name: 'month', type: Number })
  @ApiOkResponse({ type: SettlementMonthDeletePreviewDto })
  previewDeleteMonth(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const id = ledgerIdSchema.safeParse(ledgerId);
    const parsed = previewMonthSchema.safeParse(query);
    if (!id.success || !parsed.success) throw new BadRequestException('대상 월을 확인해 주세요.');
    return this.months.previewDeleteMonth(req.authenticated, id.data, { year: parsed.data.year, month: parsed.data.month }, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가장 마지막 미래 월 장부와 해당 월 예산·고정/일반 거래를 삭제한다(할부 회차는 유지). */
  @Delete()
  @ApiOperation({ operationId: 'deleteSettlementMonth', summary: '마지막 미래 월 장부 삭제' })
  @ApiQuery({ name: 'year', type: Number })
  @ApiQuery({ name: 'month', type: Number })
  @ApiOkResponse({ type: SettlementMonthDeleteDto })
  deleteMonth(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const id = ledgerIdSchema.safeParse(ledgerId);
    const parsed = previewMonthSchema.safeParse(query);
    if (!id.success || !parsed.success) throw new BadRequestException('대상 월을 확인해 주세요.');
    return this.months.deleteMonth(req.authenticated, id.data, { year: parsed.data.year, month: parsed.data.month }, ensureRequestKeySecret(this.auth, req, res));
  }
}
