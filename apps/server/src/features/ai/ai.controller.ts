import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Req, Res, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { z } from 'zod';

import { AuthService } from '../auth/auth.service';
import { type AuthenticatedRequest } from '../auth/session.guard';
import { ensureRequestKeySecret, ledgerIdSchema, LedgerOkDto } from '../ledger-settings/access/ledger-access.service';

import { AiActionApplyService } from './ai-action-apply.service';
import {
  actionSchema,
  AiActionApplyRequestDto,
  AiActionApplyResponseDto,
  AiActionDto,
  AiActionReviewDto,
  applyAiActionsSchema
} from './ai-actions.dto';
import { AiActionsService } from './ai-actions.service';
import { MAX_AI_ATTACHMENTS, MAX_AI_ATTACHMENT_BYTES, parseAiAttachments, type UploadedAiFile } from './ai-attachments';
import { casualNotice, prefersCasual } from './ai-reply';
import { AiRulesService } from './ai-rules.service';
import { AI_ENTRY_SOURCES, AI_RULE_MAX_LENGTH, AiChatResponseDto, AiRulesDto, aiChatRequestSchema, updateAiRulesSchema } from './ai.dto';
import { AiService } from './ai.service';

@ApiTags('AI Assistant')
@ApiCookieAuth('session')
@Controller('ledgers/:ledgerId/ai')
export class AiController {
  constructor(
    private readonly ai: AiService,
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

    return this.ai.chat(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res));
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

    const attachments = await parseAiAttachments(files);
    return this.ai.chat(req.authenticated, parsed.data[0], parsed.data[1], ensureRequestKeySecret(this.auth, req, res), attachments);
  }
}
