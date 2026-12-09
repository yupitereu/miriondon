import { BadRequestException, Body, Controller, Delete, Param, Patch, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { AuthService } from '../auth/auth.service';
import { type AuthenticatedRequest } from '../auth/session.guard';

import { LedgerOkDto, ensureRequestKeySecret, ledgerIdSchema } from './access/ledger-access.service';
import { LedgerBasicSettingsService } from './ledger-basic-settings.service';
import { basicSettingsSchema } from './ledger-settings.dto';

@ApiTags('Ledger settings')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId')
export class LedgerBasicSettingsController {
  constructor(
    private readonly basic: LedgerBasicSettingsService,
    private readonly auth: AuthService
  ) {}

  /** 가계부 이름·아이콘·세무정보 기록 여부를 수정한다. */
  @Patch('basic')
  @ApiOperation({ operationId: 'updateLedgerBasicSettings', summary: '가계부 기본 정보 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'icon', 'taxEnabled'],
      properties: {
        name: { type: 'string', maxLength: 30 },
        icon: { type: 'string', enum: ['home', 'book', 'user', 'users', 'heart', 'baby', 'wallet', 'piggy-bank', 'briefcase', 'plane', 'graduation', 'sparkles'] },
        taxEnabled: { type: 'boolean' }
      }
    }
  })
  @ApiOkResponse({ type: LedgerOkDto })
  updateBasic(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedBody = basicSettingsSchema.safeParse(body);
    if (!parsedId.success || !parsedBody.success) throw new BadRequestException('입력한 정보를 확인해 주세요.');

    return this.basic.updateBasic(req.authenticated, parsedId.data, parsedBody.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부를 논리 삭제 처리한다(30일 복구 유예). */
  @Delete()
  @ApiOperation({ operationId: 'deleteLedger', summary: '가계부 삭제 (30일 복구 유예)' })
  @ApiOkResponse({ type: LedgerOkDto })
  deleteLedger(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');

    return this.basic.deleteLedger(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }
}
