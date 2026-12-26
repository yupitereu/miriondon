import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ASSET_KIND_VALUES, METAL_UNIT_VALUES } from '@repo/domain';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../../auth/auth.service';
import { type AuthenticatedRequest } from '../../auth/session.guard';
import { LedgerOkDto, ensureRequestKeySecret, ledgerIdSchema } from '../access/ledger-access.service';

import { LedgerAssetSettingsService } from './ledger-asset-settings.service';
import { ExchangeRateDto, LedgerAssetUpdatedDto, MarketPriceDto, assetSettingsSchema, cardSettingsSchema, createAssetSchema, reorderAssetsSchema, reorderCardsSchema } from './ledger-assets.dto';

/**
 * 가계부 자산·카드 설정 조회(환율·금·은 시세) 및 생성·수정·삭제 엔드포인트를 제공합니다.
 */
@ApiTags('Ledger assets & cards')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId')
export class LedgerAssetSettingsController {
  constructor(
    private readonly assets: LedgerAssetSettingsService,
    private readonly auth: AuthService
  ) {}

  /** 외화 자산 등록·평가 시 참고할 최신 원화 환율을 조회합니다. */
  @Get('assets/exchange-rates/:currency')
  @ApiOperation({ operationId: 'getLedgerAssetExchangeRate', summary: '외화 자산 참고 환율 조회' })
  @ApiOkResponse({ type: ExchangeRateDto })
  exchangeRate(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('currency') currency: string, @Res({ passthrough: true }) res: Response) {
    const parsed = z
      .tuple([
        ledgerIdSchema,
        z
          .string()
          .regex(/^[A-Z]{3}$/)
          .refine((value) => value !== 'KRW')
      ])
      .safeParse([ledgerId, currency]);
    if (!parsed.success) throw new BadRequestException('통화를 확인해 주세요.');
    return this.assets.getExchangeRate(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 금 자산 등록·평가 시 참고할 최신 금 시세를 조회합니다. */
  @Get('assets/gold-price')
  @ApiOperation({ operationId: 'getLedgerAssetGoldPrice', summary: '금 자산 참고 시세 조회' })
  @ApiOkResponse({ type: MarketPriceDto })
  goldPrice(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsed = ledgerIdSchema.safeParse(ledgerId);
    if (!parsed.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');
    return this.assets.getMetalPrice(req.authenticated, parsed.data, ensureRequestKeySecret(this.auth, req, res), 'gold');
  }

  /** 은 자산 등록·평가 시 참고할 최신 은 시세를 조회합니다. */
  @Get('assets/silver-price')
  @ApiOperation({ operationId: 'getLedgerAssetSilverPrice', summary: '은 자산 참고 시세 조회' })
  @ApiOkResponse({ type: MarketPriceDto })
  silverPrice(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const parsed = ledgerIdSchema.safeParse(ledgerId);
    if (!parsed.success) throw new BadRequestException('가계부 정보를 확인해 주세요.');
    return this.assets.getMetalPrice(req.authenticated, parsed.data, ensureRequestKeySecret(this.auth, req, res), 'silver');
  }

  /** 가계부 자산의 표시 순서를 일괄 변경합니다. */
  @Patch('assets/reorder')
  @ApiOperation({ operationId: 'reorderLedgerSettingsAssets', summary: '가계부 자산 순서 변경' })
  @ApiOkResponse({ type: LedgerOkDto })
  reorderAssets(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, reorderAssetsSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('자산 순서 정보를 확인해 주세요.');
    return this.assets.reorderAssets(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부 자산의 이름·기관·구분·메모 및 사용 중지 여부(inactive)를 수정합니다. */
  @Patch('assets/:assetId')
  @ApiOperation({ operationId: 'updateLedgerSettingsAsset', summary: '가계부 자산 설정 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'institution', 'ownerMemberId', 'kind', 'subtype', 'inactive', 'memo', 'version'],
      properties: {
        name: { type: 'string' },
        institution: { type: 'string' },
        ownerMemberId: { type: 'string', format: 'uuid' },
        kind: { type: 'string', enum: [...ASSET_KIND_VALUES] },
        subtype: { type: 'string' },
        inactive: { type: 'boolean' },
        memo: { type: 'string' },
        version: { type: 'string' }
      }
    }
  })
  @ApiOkResponse({ type: LedgerAssetUpdatedDto })
  updateAsset(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('assetId') assetId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), assetSettingsSchema]).safeParse([ledgerId, assetId, body]);
    if (!parsed.success) throw new BadRequestException('자산 정보를 확인해 주세요.');
    return this.assets.updateAsset(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부에 새 자산(계좌·현금·투자·채권·부채 등)을 추가합니다. */
  @Post('assets')
  @ApiOperation({ operationId: 'createLedgerSettingsAsset', summary: '가계부 자산 추가' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'institution', 'ownerMemberId', 'kind', 'subtype', 'memo', 'currency'],
      properties: {
        name: { type: 'string' },
        institution: { type: 'string' },
        ownerMemberId: { type: 'string', format: 'uuid' },
        kind: { type: 'string', enum: [...ASSET_KIND_VALUES] },
        subtype: { type: 'string' },
        balance: { type: 'string', nullable: true },
        memo: { type: 'string' },
        currency: { type: 'string' },
        quantity: { type: 'string', pattern: '^\\d{1,15}(?:\\.\\d{1,6})?$' },
        quantityUnit: { type: 'string', enum: [...METAL_UNIT_VALUES] }
      }
    }
  })
  @ApiOkResponse({ type: LedgerOkDto })
  createAsset(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, createAssetSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('자산 정보를 확인해 주세요.');
    return this.assets.createAsset(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부 카드의 표시 순서를 일괄 변경합니다. */
  @Patch('cards/reorder')
  @ApiOperation({ operationId: 'reorderLedgerCards', summary: '가계부 카드 순서 변경' })
  @ApiOkResponse({ type: LedgerOkDto })
  reorderCards(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, reorderCardsSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('카드 순서 정보를 확인해 주세요.');
    return this.assets.reorderCards(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부에 등록된 카드의 표시명·끝 4자리·결제/송금 계좌·결제일 및 사용 중지 여부(inactive)를 수정합니다. */
  @Patch('cards/:cardId')
  @ApiOperation({ operationId: 'updateLedgerSettingsCard', summary: '가계부 카드 설정 수정' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'lastFour', 'paymentAssetId', 'fundingAssetId', 'paymentDay', 'version'],
      properties: {
        name: { type: 'string' },
        ownerMemberId: { type: 'string', format: 'uuid' },
        lastFour: { type: 'string' },
        paymentAssetId: { type: 'string', format: 'uuid' },
        fundingAssetId: { type: 'string', format: 'uuid' },
        annualFeeMonth: { type: 'integer', minimum: 1, maximum: 12, nullable: true },
        plateColor: { type: 'string', nullable: true },
        plateOrientation: { type: 'string', enum: ['vertical', 'horizontal'] },
        plateLabel: { type: 'string', nullable: true, maxLength: 15 },
        paymentDay: { type: 'integer', nullable: true },
        inactive: { type: 'boolean' },
        version: { type: 'string' }
      }
    }
  })
  @ApiOkResponse({ type: LedgerOkDto })
  updateCard(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('cardId') cardId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid(), cardSettingsSchema]).safeParse([ledgerId, cardId, body]);
    if (!parsed.success) throw new BadRequestException('카드 정보를 확인해 주세요.');
    return this.assets.updateCard(req.authenticated, parsed.data[0], parsed.data[1], parsed.data[2], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부 자산을 삭제합니다 (잔액·보유량이 0이고 연결된 카드·고정 거래가 없어야 함). */
  @Delete('assets/:assetId')
  @ApiOperation({ operationId: 'deleteLedgerSettingsAsset', summary: '가계부 자산 삭제' })
  @ApiOkResponse({ type: LedgerOkDto })
  deleteAsset(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('assetId') assetId: string, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid()]).safeParse([ledgerId, assetId]);
    if (!parsed.success) throw new BadRequestException('자산 정보를 확인해 주세요.');
    return this.assets.deleteAsset(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 가계부 카드를 삭제합니다. */
  @Delete('cards/:cardId')
  @ApiOperation({ operationId: 'deleteLedgerSettingsCard', summary: '가계부 카드 삭제' })
  @ApiOkResponse({ type: LedgerOkDto })
  deleteCard(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('cardId') cardId: string, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.uuid()]).safeParse([ledgerId, cardId]);
    if (!parsed.success) throw new BadRequestException('카드 정보를 확인해 주세요.');
    return this.assets.deleteCard(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }
}
