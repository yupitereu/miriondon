import { BadRequestException, Controller, Get, Param, Req, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { AuthService } from '../../auth/auth.service';
import type { AuthenticatedRequest } from '../../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema } from '../access/ledger-access.service';

import { LedgerMemberProfilesResponseDto } from './ledger-member-profiles.dto';
import { LedgerMemberProfilesService } from './ledger-member-profiles.service';

@ApiTags('Ledger members & outsiders')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/member-profiles')
export class LedgerMemberProfilesController {
  constructor(
    private readonly profiles: LedgerMemberProfilesService,
    private readonly auth: AuthService
  ) {}

  /** 가계부 프로필 카드에 필요한 구성원 프로필 목록을 조회한다. */
  @Get()
  @ApiOperation({ operationId: 'getLedgerMemberProfiles', summary: '가계부 구성원 프로필 조회' })
  @ApiOkResponse({ type: LedgerMemberProfilesResponseDto })
  get(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');

    return this.profiles.get(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }
}
