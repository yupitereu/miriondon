import { BadRequestException, Body, Controller, Get, Param, Patch, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { AuthService } from '../auth/auth.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema } from '../ledger-settings/access/ledger-access.service';

import { AssetStateDto, AssetsOverviewResponseDto, UpdateAssetBalanceResponseDto, updateAssetBalanceSchema } from './assets.dto';
import { AssetsService } from './assets.service';

@ApiTags('Assets')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/assets')
export class AssetsController {
  constructor(
    private readonly assets: AssetsService,
    private readonly auth: AuthService
  ) {}

  @Get()
  @ApiOperation({ operationId: 'getAssetsOverview', summary: '자산 현황 조회' })
  @ApiOkResponse({ type: AssetsOverviewResponseDto })
  getAssetsOverview(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');
    return this.assets.getAssetsOverview(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부 화면에서 공유하는 자산 잔액·수량·버전을 조회한다. */
  @Get('state')
  @ApiOperation({ operationId: 'getAssetStates', summary: '가계부 자산 잔액·버전 조회' })
  @ApiOkResponse({ type: [AssetStateDto] })
  getAssetStates(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    if (!parsedId.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');
    return this.assets.getAssetStates(req.authenticated, parsedId.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 자산의 최신 버전을 확인하고 잔액·보유량을 저장한다. */
  @Patch(':assetId/balance')
  @ApiOperation({ operationId: 'updateAssetBalance', summary: '자산 잔액·보유량 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['version'],
      properties: {
        balance: { type: 'string' },
        quantity: { type: 'string' },
        quantityUnit: { type: 'string', enum: ['g', '돈'] },
        version: { type: 'string' }
      }
    }
  })
  @ApiOkResponse({ type: UpdateAssetBalanceResponseDto })
  updateAssetBalance(
    @Req() req: AuthenticatedRequest,
    @Param('ledgerId') ledgerId: string,
    @Param('assetId') assetId: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response
  ) {
    const parsedId = ledgerIdSchema.safeParse(ledgerId);
    const parsedAssetId = ledgerIdSchema.safeParse(assetId);
    const parsedBody = updateAssetBalanceSchema.safeParse(body);
    if (!parsedId.success || !parsedAssetId.success || !parsedBody.success) {
      throw new BadRequestException('입력값을 확인해 주세요.');
    }
    return this.assets.updateAssetBalance(req.authenticated, parsedId.data, parsedAssetId.data, parsedBody.data, ensureRequestKeySecret(this.auth, req, res));
  }
}
