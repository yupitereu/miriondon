import { randomUUID } from 'node:crypto';

import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, UploadedFile, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { z } from 'zod';

import { AuthService } from '../auth/auth.service';
import { type AuthenticatedRequest } from '../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema, LedgerOkDto } from '../ledger-settings/access/ledger-access.service';

import { AiActionApplyService } from './ai-action-apply.service';
import { actionSchema, AiActionApplyRequestDto, AiActionApplyResponseDto, AiActionDto, AiActionReviewDto, applyAiActionsSchema } from './ai-actions.dto';
import { AiActionsService } from './ai-actions.service';
import { MAX_AI_ATTACHMENTS, MAX_AI_ATTACHMENT_BYTES, parseAiAttachments, type UploadedAiFile } from './ai-attachments';
import { AiChatResultService } from './ai-chat-result.service';
import { AiImportService } from './ai-import.service';
import { casualNotice, prefersCasual } from './ai-reply';
import { AiRulesService } from './ai-rules.service';
import { IMPORT_BATCH_SIZE, MAX_IMPORT_ROWS } from './ai-transaction-table';
import { AI_ENTRY_SOURCES, AI_RULE_MAX_LENGTH, AiChatResponseDto, AiRulesDto, AiTranscribeResponseDto, aiChatRequestSchema, updateAiRulesSchema } from './ai.dto';
import { AiService, MAX_AI_AUDIO_BYTES } from './ai.service';

@ApiTags('AI Assistant')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/ai')
export class AiController {
  constructor(
    private readonly ai: AiService,
    private readonly chatResults: AiChatResultService,
    private readonly imports: AiImportService,
    private readonly actions: AiActionsService,
    private readonly actionApply: AiActionApplyService,
    private readonly rules: AiRulesService,
    private readonly auth: AuthService
  ) {}

  /** 이전 대화에서 검토를 다시 시작할 때 최신 권한과 연결 상태를 읽기 전용으로 확인한다. */
  @Post('actions/review')
  @ApiOperation({ operationId: 'reviewAiAction', summary: '꿀이 작업 실행 가능 여부 재확인' })
  @ApiBody({ type: AiActionDto })
  @ApiOkResponse({ type: AiActionReviewDto })
  async reviewAction(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const input = z.tuple([ledgerIdSchema, actionSchema]).safeParse([ledgerId, body]);
    if (!input.success) throw new BadRequestException('검토할 작업을 확인해 주세요.');
    const secret = ensureRequestKeySecret(this.auth, req, res);
    const [review] = await this.actions.review(req.authenticated, input.data[0], secret, [input.data[1]]);
    if (review?.reason) {
      const preferences = await this.rules.settings(req.authenticated, input.data[0], secret);
      if ('shared' in preferences && prefersCasual(preferences)) review.reason = casualNotice(review.reason);
    }
    return review;
  }

  /** 사용자가 일괄 검토 화면에서 최종 승인한 여러 작업을 한 번에 적용한다. */
  @Post('actions/apply')
  @ApiOperation({ operationId: 'applyAiActions', summary: '꿀이 작업 일괄 적용' })
  @ApiBody({ type: AiActionApplyRequestDto })
  @ApiOkResponse({ type: AiActionApplyResponseDto })
  async applyActions(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const input = z.tuple([ledgerIdSchema, applyAiActionsSchema]).safeParse([ledgerId, body]);
    if (!input.success) throw new BadRequestException('적용할 작업을 확인해 주세요.');
    const secret = ensureRequestKeySecret(this.auth, req, res);
    return this.actionApply.applyBatch(req.authenticated, input.data[0], secret, input.data[1].actions);
  }

  /** 가계부 공통 규칙과 현재 사용자의 규칙을 조회한다. */
  @Get('rules')
  @ApiOperation({ operationId: 'getAiRules', summary: 'AI 비서 규칙 조회' })
  @ApiOkResponse({ type: AiRulesDto })
  getRules(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Res({ passthrough: true }) res: Response) {
    const id = ledgerIdSchema.safeParse(ledgerId);
    if (!id.success) throw new BadRequestException('가계부를 확인해 주세요.');
    return this.rules.settings(req.authenticated, id.data, ensureRequestKeySecret(this.auth, req, res));
  }

  /** 권한과 기존 버전을 확인해 변경한 규칙을 저장한다. */
  @Patch('rules')
  @ApiOperation({ operationId: 'updateAiRules', summary: 'AI 비서 규칙 저장' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['personal', 'revision'],
      properties: {
        shared: { type: 'string', maxLength: AI_RULE_MAX_LENGTH },
        personal: { type: 'string', maxLength: AI_RULE_MAX_LENGTH },
        revision: { type: 'string' }
      }
    }
  })
  @ApiOkResponse({ type: LedgerOkDto })
  updateRules(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, updateAiRulesSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('AI 비서 규칙을 확인해 주세요.');
    return this.rules.settings(req.authenticated, parsed.data[0], ensureRequestKeySecret(this.auth, req, res), parsed.data[1]);
  }

  /** 현재 가계부 컨텍스트 기반으로 AI 비서와 대화하고 허용된 화면 이동 및 초안을 제안한다. */
  @Post('chat')
  @ApiOperation({ operationId: 'chatWithAiAssistant', summary: 'AI 비서 대화 (조회·안내·화면 이동·초안)' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['messages'],
      properties: {
        messages: {
          type: 'array',
          items: {
            type: 'object',
            required: ['role', 'content'],
            properties: {
              role: { type: 'string', enum: ['user', 'assistant'] },
              content: { type: 'string' }
            }
          }
        },
        entrySource: { type: 'string', enum: [...AI_ENTRY_SOURCES] },
        currentPath: { type: 'string' }
      }
    }
  })
  @ApiOkResponse({ type: AiChatResponseDto })
  chat(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, aiChatRequestSchema]).safeParse([ledgerId, body]);
    if (!parsed.success) throw new BadRequestException('메시지 형식을 확인해 주세요.');

    const [target, input] = parsed.data;
    const secret = ensureRequestKeySecret(this.auth, req, res);
    return this.chatResults.run(req.authenticated, target, secret, input.clientRequestId, () => this.ai.chat(req.authenticated, target, input, secret));
  }

  /** 이미지(영수증·캡처)·PDF·CSV·HTML/XLS 표 파일과 함께 AI 비서와 대화한다. */
  @Post('chat-with-files')
  @ApiOperation({ operationId: 'chatWithAiAssistantFiles', summary: 'AI 비서 파일 첨부 대화' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['payload'],
      properties: {
        payload: { type: 'string', description: 'aiChatRequestSchema JSON 문자열' },
        files: { type: 'array', items: { type: 'string', format: 'binary' } }
      }
    }
  })
  @ApiOkResponse({ type: AiChatResponseDto })
  @UseInterceptors(
    FilesInterceptor('files', MAX_AI_ATTACHMENTS, {
      storage: memoryStorage(),
      limits: { fileSize: MAX_AI_ATTACHMENT_BYTES }
    })
  )
  async chatWithFiles(
    @Req() req: AuthenticatedRequest,
    @Param('ledgerId') ledgerId: string,
    @Body('payload') rawPayload: unknown,
    @UploadedFiles() files: UploadedAiFile[] | undefined,
    @Res({ passthrough: true }) res: Response
  ) {
    let payloadJson: unknown;
    try {
      payloadJson = typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload;
    } catch {
      throw new BadRequestException('요청 형식을 확인해 주세요.');
    }

    const parsed = z.tuple([ledgerIdSchema, aiChatRequestSchema]).safeParse([ledgerId, payloadJson]);
    if (!parsed.success) throw new BadRequestException('메시지 형식을 확인해 주세요.');

    const [target, input] = parsed.data;
    const secret = ensureRequestKeySecret(this.auth, req, res);
    const request = input.messages.at(-1)?.content ?? '';
    const wantsFixed = /고정\s*(지출|수입)|매월/.test(request) || input.entrySource === 'fixed-expense' || input.entrySource === 'fixed-income';
    const importing = /추출|등록|추가|초안|가져|입력|검토/.test(request);
    const structuredImport = importing && !/비교|합계|통계|요약|제외|만\s*(?:등록|추가)|부터|\d+월/.test(request);
    const attachments = await parseAiAttachments(files, structuredImport);
    const tables = attachments.filter((file) => file.kind !== 'image' && file.completeTable);
    const rows = tables.flatMap((file) => (file.kind === 'image' ? [] : (file.statementRows ?? [])));
    const cancelled = tables.reduce((sum, file) => sum + (file.kind === 'image' ? 0 : (file.cancelled ?? 0)), 0);
    if (rows.length + cancelled > MAX_IMPORT_ROWS) throw new BadRequestException('한 번에 취소 포함 1,000건까지 처리할 수 있어요.');
    const fixed = rows.some((r) => r.recurringDay);
    const income = !!rows[0]?.income;
    const uniform = rows.every((r) => !!r.income === income && !!r.recurringDay === fixed);
    const expectedKind = /수입/.test(request) === /지출/.test(request) ? input.entrySource?.split('-').at(-1) : /수입/.test(request) ? 'income' : 'expense';
    const matches = uniform && fixed === wantsFixed && (!expectedKind || expectedKind === (income ? 'income' : 'expense'));
    if (rows.length + cancelled > IMPORT_BATCH_SIZE || (structuredImport && (fixed || income) && matches && tables.length === attachments.length)) {
      if (tables.length !== attachments.length) throw new BadRequestException('거래 표와 다른 자료를 따로 첨부해 주세요.');
      if (!matches) throw new BadRequestException('지출·수입과 고정 거래를 구분해 요청해 주세요. 고정 거래에는 매월 실행일이 필요해요.');
      if (!structuredImport) throw new BadRequestException('대량 거래는 기간이나 조건을 적용한 표를 첨부하고 전체 내역 추출을 요청해 주세요.');
      if (!rows.length) return { reply: `취소·거절 ${cancelled}건을 제외하면 등록할 거래가 없어요.`, navigation: null };
      return this.imports.run(req.authenticated, target, secret, randomUUID(), { rows, cancelled, request });
    }
    return this.chatResults.run(req.authenticated, target, secret, input.clientRequestId, () => this.ai.chat(req.authenticated, target, input, secret, attachments));
  }

  /** 녹음된 음성 파일을 텍스트로 변환한다. */
  @Post('transcribe')
  @ApiOperation({ operationId: 'transcribeAiAudio', summary: 'AI 비서 음성 텍스트 변환' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' }
      }
    }
  })
  @ApiOkResponse({ type: AiTranscribeResponseDto })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_AI_AUDIO_BYTES }
    })
  )
  transcribe(
    @Req() req: AuthenticatedRequest,
    @Param('ledgerId') ledgerId: string,
    @UploadedFile() file: UploadedAiFile | undefined,
    @Res({ passthrough: true }) res: Response
  ) {
    const id = ledgerIdSchema.safeParse(ledgerId);
    if (!id.success) throw new BadRequestException('가계부를 확인해 주세요.');
    return this.ai.transcribeAudio(req.authenticated, id.data, ensureRequestKeySecret(this.auth, req, res), file);
  }

  /** 연결이 끊긴 AI 대화 요청의 임시 보관 결과(최대 1시간)를 조회한다. */
  @Get('chat-results/:requestId')
  @ApiOperation({ operationId: 'getAiChatResult', summary: 'AI 비서 임시 응답 조회' })
  getChatResult(
    @Req() req: AuthenticatedRequest,
    @Param('ledgerId') ledgerId: string,
    @Param('requestId') requestId: string,
    @Query('consume') consume: string | undefined,
    @Res({ passthrough: true }) res: Response
  ) {
    const parsed = z.tuple([ledgerIdSchema, z.string().uuid()]).safeParse([ledgerId, requestId]);
    if (!parsed.success) throw new BadRequestException('요청 정보를 확인해 주세요.');
    return this.chatResults.get(req.authenticated, parsed.data[0], ensureRequestKeySecret(this.auth, req, res), parsed.data[1], consume === '1');
  }

  /** 클라이언트가 정상 수신한 AI 임시 응답을 즉시 삭제한다. */
  @Delete('chat-results/:requestId')
  @ApiOperation({ operationId: 'deleteAiChatResult', summary: 'AI 비서 임시 응답 삭제' })
  deleteChatResult(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('requestId') requestId: string, @Res({ passthrough: true }) res: Response) {
    const parsed = z.tuple([ledgerIdSchema, z.string().uuid()]).safeParse([ledgerId, requestId]);
    if (!parsed.success) throw new BadRequestException('요청 정보를 확인해 주세요.');
    return this.chatResults.remove(req.authenticated, parsed.data[0], ensureRequestKeySecret(this.auth, req, res), parsed.data[1]);
  }

  /** 분석 진행 상태를 읽고 중단된 묶음만 이어서 처리한다. */
  @Post('imports/:id')
  @ApiOperation({ operationId: 'resumeAiImport', summary: '거래 분석 진행 상태 조회 및 재시도' })
  @ApiBody({ schema: { type: 'object', properties: { retry: { type: 'boolean' }, answer: { type: 'string' } } } })
  @ApiOkResponse({ type: AiChatResponseDto })
  importStatus(@Req() req: AuthenticatedRequest, @Param('ledgerId') ledgerId: string, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = z
      .tuple([ledgerIdSchema, z.string().uuid(), z.object({ retry: z.boolean().optional(), answer: z.string().trim().min(1).max(2000).optional() }).strict()])
      .safeParse([ledgerId, id, body]);
    if (!parsed.success) throw new BadRequestException('거래 분석 요청을 확인해 주세요.');
    return this.imports.run(req.authenticated, ledgerId, ensureRequestKeySecret(this.auth, req, res), id, undefined, parsed.data[2].retry, parsed.data[2].answer);
  }
}
