import { BadRequestException, Body, Controller, Get, Param, Post, Query, Req, Res, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthService } from '../../auth/auth.service';
import { type AuthenticatedRequest } from '../../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema } from '../access/ledger-access.service';

import {
  CardProductDto,
  CardProductsDto,
  CreatedCardDto,
  ManualCardAnalysisDto,
  cardDiscoverySchema,
  cardQuerySchema,
  cardSearchOffsetSchema,
  createCardSchema,
  createManualCardProductSchema
} from './ledger-cards.dto';
import { LedgerCardsService } from './ledger-cards.service';

/**
 * 가계부 카드 상품 검색·AI 탐색·직접 등록·카드 등록 엔드포인트를 제공합니다.
 */
@ApiTags('Ledger cards')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId')
export class LedgerCardsController {
  constructor(
    private readonly cards: LedgerCardsService,
    private readonly auth: AuthService
  ) {}

  /** 공용 카드 상품 카탈로그에서 검색어와 오프셋으로 카드 상품을 조회합니다. */
  @Get('card-products')
  @ApiOperation({ operationId: 'searchLedgerCardProducts', summary: '공용 카드 상품 검색' })
  @ApiQuery({ name: 'query', type: String, required: true })
  @ApiQuery({ name: 'offset', type: Number, required: false })
  @ApiOkResponse({ type: CardProductsDto })
  search(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Query('query') query: string, @Query('offset') offset: string | undefined, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, cardQuerySchema, cardSearchOffsetSchema]).safeParse([ledgerId, query, offset ?? 0]);
    if (!parsed.success) throw new BadRequestException('카드 검색어를 확인해 주세요.');
    return this.cards.search(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res), parsed.data[2]);
  }

  /** 카탈로그에 없는 카드 상품을 웹/AI로 탐색해 공용 상품으로 수집·반환합니다. */
  @Post('card-products/discover')
  @ApiOperation({ operationId: 'discoverLedgerCardProducts', summary: '카드 상품 AI 탐색' })
  @ApiBody({ schema: { type: 'object', required: ['query'], properties: { query: { type: 'string', minLength: 2, maxLength: 80 }, searchLogId: { type: 'string', format: 'uuid' } } } })
  @ApiCreatedResponse({ type: CardProductsDto })
  discover(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, cardDiscoverySchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('카드 검색어를 확인해 주세요.');
    return this.cards.discover(req.authenticated, parsed.data[0], parsed.data[1].query, ensureRequestKeySecret(this.auth, req, res), parsed.data[1].searchLogId);
  }

  /** 사용자가 첨부한 이미지·문서(최대 5개) 또는 텍스트를 AI로 분석해 카드 상품 초안을 추출합니다. */
  @Post('card-products/analyze-manual')
  @UseInterceptors(FilesInterceptor('files', 5, { limits: { fileSize: 4 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ operationId: 'analyzeManualLedgerCardProduct', summary: '직접 등록 카드 자료 AI 분석' })
  @ApiCreatedResponse({ type: ManualCardAnalysisDto })
  analyzeManual(
    @Req() req: AuthenticatedRequest,
    @Param('ledgerId') ledgerId: string,
    @UploadedFiles() files: Array<{ originalname: string; mimetype: string; size: number; buffer: Buffer }> | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response
  ) {
    const parsedLedger = ledgerIdSchema.safeParse(ledgerId);
    const parsedBody = z
      .object({ query: z.string().max(80).optional(), sourceText: z.string().max(30000).optional() })
      .passthrough()
      .safeParse(body ?? {});
    if (!parsedLedger.success || !parsedBody.success) throw new BadRequestException('카드 자료를 확인해 주세요.');
    return this.cards.analyzeManual(req.authenticated, parsedLedger.data, ensureRequestKeySecret(this.auth, req, res), {
      query: parsedBody.data.query,
      sourceText: parsedBody.data.sourceText,
      files: files ?? []
    });
  }

  /** 사용자가 직접 입력한 정보로 검수 대기 상태의 카드 상품을 생성합니다. */
  @Post('card-products/manual')
  @ApiOperation({ operationId: 'createManualLedgerCardProduct', summary: '직접 등록 카드 상품 생성 (검수 대기)' })
  @ApiCreatedResponse({ type: CardProductDto })
  createManual(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, createManualCardProductSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('직접 등록 카드 정보를 확인해 주세요.');
    return this.cards.createManualProduct(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }

  /** 선택한 카드 상품을 기반으로 가계부에 실제 카드를 등록합니다 (requestId 기반 멱등 처리). */
  @Post('cards')
  @ApiOperation({ operationId: 'createLedgerCard', summary: '가계부 카드 등록' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['productId', 'name', 'lastFour', 'paymentAssetId', 'fundingAssetId', 'paymentDay', 'requestId'],
      properties: {
        productId: { type: 'string', format: 'uuid' },
        ownerMemberId: { type: 'string', format: 'uuid' },
        name: { type: 'string' },
        lastFour: { type: 'string', pattern: '^\\d{4}$' },
        paymentAssetId: { type: 'string', format: 'uuid' },
        fundingAssetId: { type: 'string', format: 'uuid' },
        annualFeeMonth: { type: 'integer', minimum: 1, maximum: 12, nullable: true },
        plateColor: { type: 'string', nullable: true },
        plateOrientation: { type: 'string', enum: ['vertical', 'horizontal'] },
        plateLabel: { type: 'string', nullable: true, maxLength: 15 },
        paymentDay: { type: 'integer', nullable: true },
        requestId: { type: 'string', format: 'uuid' }
      }
    }
  })
  @ApiCreatedResponse({ type: CreatedCardDto })
  create(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, createCardSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('카드 정보를 확인해 주세요.');
    return this.cards.create(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
  }
}
