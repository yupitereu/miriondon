import { BadRequestException, Controller, Get, Param, Req, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { AuthService } from '../auth/auth.service';
import { type AuthenticatedRequest } from '../auth/session.guard';

import { ensureRequestKeySecret, ledgerIdSchema } from './access/ledger-access.service';
import { LedgerSettingsQueryService } from './ledger-settings-query.service';
import { LedgerSettingsResponseDto } from './ledger-settings.dto';

@ApiTags('Ledger settings')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/settings')
export class LedgerSettingsController {
  constructor(
    private readonly query: LedgerSettingsQueryService,
    private readonly auth: AuthService
  ) {}

  /** 가계부 설정 전체(기본 정보·구성원·자산·카드·카테고리·고정거래·카드 결제주기)를 복호화해 조회한다. */
  @Get()
  @ApiOperation({ operationId: 'getLedgerSettings', summary: '가계부 설정 조회' })
  @ApiOkResponse({ type: LedgerSettingsResponseDto })
  get(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');

    return this.query.get(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }
}
