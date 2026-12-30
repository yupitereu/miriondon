import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { RedisService } from '../../infra/redis/redis.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';

import { completeBudgetTable, describeActionReply, mergeIncomeChanges } from './ai-action-policy';
import { AiActionsService, collectActionTargets } from './ai-actions.service';
import { normalizeAssetCreation } from './ai-asset-draft';
import { applyStatementAmounts, spreadsheetBatches, type ParsedAiAttachment, type UploadedAiFile } from './ai-attachments';
import { AiCreditsService } from './ai-credits.service';
import { expenseSheetPlan, reconcileExpenseRows } from './ai-expense-sheet';
import { reconcilePayslips } from './ai-payslip';
import { ATTACHMENT_DEVELOPER_PROMPT, PREFERENCES_DEVELOPER_PROMPT, STATIC_SYSTEM_PROMPT } from './ai-prompts';
import { casualNotice, prefersCasual } from './ai-reply';
import { addUsage, extractResponseUsage, writeLocalAiTokenLog, type AiTokenUsage } from './ai-token-log';
import { AI_READ_TOOLS, AiToolsService, type ExpenseSource, type IncomeSource } from './ai-tools.service';
import { ALLOWED_AI_ROUTES, aiModelOutputSchema, type AiChatRequestInput, type AiChatResponseDto, type AiTranscribeResponseDto } from './ai.dto';

const AI_CHAT_TIMEOUT_MS = 90_000;
const AI_ATTACHMENT_TIMEOUT_MS = 180_000;
const AI_CHAT_TOTAL_TIMEOUT_MS = 240_000;
const AI_TRANSCRIBE_TIMEOUT_MS = 30_000;
export const MAX_AI_AUDIO_BYTES = 5 * 1024 * 1024;
const AI_CHAT_MINUTE_LIMIT = 15;
const MAX_TOOL_ROUNDS = 4;

const resolveAudioFormat = (file: UploadedAiFile): { mimeType: string; ext: string } | null => {
  const baseMime = (file.mimetype || '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (baseMime === 'audio/webm' || baseMime === 'video/webm') return { mimeType: 'audio/webm', ext: 'webm' };
  if (baseMime === 'audio/mp4' || baseMime === 'video/mp4' || baseMime === 'audio/m4a' || baseMime === 'audio/x-m4a') return { mimeType: 'audio/mp4', ext: 'm4a' };
  if (baseMime === 'audio/ogg') return { mimeType: 'audio/ogg', ext: 'ogg' };
  if (baseMime === 'audio/mpeg' || baseMime === 'audio/mp3') return { mimeType: 'audio/mpeg', ext: 'mp3' };
  if (baseMime === 'audio/wav' || baseMime === 'audio/x-wav') return { mimeType: 'audio/wav', ext: 'wav' };

  const buf = file.buffer;
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return { mimeType: 'audio/webm', ext: 'webm' };
  if (buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp') return { mimeType: 'audio/mp4', ext: 'm4a' };
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'OggS') return { mimeType: 'audio/ogg', ext: 'ogg' };
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE') return { mimeType: 'audio/wav', ext: 'wav' };
  if (buf.length >= 3 && (buf.subarray(0, 3).toString('ascii') === 'ID3' || (buf[0] === 0xff && ((buf[1] ?? 0) & 0xe0) === 0xe0))) return { mimeType: 'audio/mpeg', ext: 'mp3' };
  return null;
};

const DENIED_MONTH_MESSAGE = '월별 장부는 소유자 또는 관리자만 생성할 수 있어요.';
const MISSING_DRAFT_FIELD_LABELS: Record<string, string> = {
  amount: '금액',
  day: '매월 실행일',
  member: '구성원',
  paymentMethod: '결제수단',
  asset: '입금 계좌',
  category: '지출 분류',
  payer: '지급처',
  incomeType: '수입 종류'
};

type ReviewedAction = Awaited<ReturnType<AiActionsService['review']>>[number];

type ChatResponseAssemblyInput = {
  reply: string;
  navigation: AiChatResponseDto['navigation'];
  needsInput: boolean;
  deniedMonth: boolean;
  createMonth: string | null | undefined;
  unknownSource: boolean;
  reviews: ReviewedAction[];
  resolvedDrafts: NonNullable<AiChatResponseDto['drafts']> | null;
  notice: (text: string) => string;
};

/** 검토 중 판단하는 중복 후보·실적·명세서 경고와 실제 필수 입력 누락을 구별해 추가 질문을 모은다. */
const collectFollowUpQuestions = ({ reply, needsInput, deniedMonth, unknownSource, reviews, resolvedDrafts, notice }: Omit<ChatResponseAssemblyInput, 'navigation' | 'createMonth'>): string[] => {
  // 한 요청을 나눠 먼저 저장하면 후속 답변에서 같은 작업이 다시 제안될 수 있어 함께 보류한다.
  const questions = reviews
    .filter((r) => r.needsInput)
    .map((r) => [r.kind === 'incomeEdit' ? r.label.split(' · ').slice(1).join(' · ') : r.label, r.kind === 'assetCreate' ? r.value : null, r.reason].filter(Boolean).join(' · '));

  const missingGroups = new Map<string, string[]>();
  for (const draft of resolvedDrafts ?? []) {
    if (draft.autoExcluded || draft.userExcluded) continue;
    const fields = draft.missingFields
      .map((field) => MISSING_DRAFT_FIELD_LABELS[field])
      .filter(Boolean)
      .join(', ');
    if (!fields) continue;
    const names = missingGroups.get(fields) ?? [];
    names.push([draft.date, draft.title, draft.amount ? draft.amount.toLocaleString('ko-KR') + '원' : null].filter(Boolean).join(' '));
    missingGroups.set(fields, names);
  }
  for (const [fields, names] of missingGroups) {
    questions.push(names.slice(0, 3).join(', ') + (names.length > 3 ? ' 외 ' + (names.length - 3) + '건' : '') + ' · ' + fields + notice(' 정보를 알려 주세요.'));
  }

  if (unknownSource) questions.push(notice('원본 거래를 확인할 수 없어요. 거래일과 사용처 또는 지급처를 알려 주세요.'));
  // 모델이 모호한 작업만 생략하고 완성된 작업을 함께 보낸 경우에도 추가 질문을 덮어쓰지 않는다.
  if (!questions.length && needsInput) questions.push(notice(reply));

  if (questions.length) {
    for (const r of reviews) if (r.reason && !r.needsInput) questions.push(r.label + ' · ' + r.reason);
    if (deniedMonth) questions.push(notice(DENIED_MONTH_MESSAGE));
  }
  return questions;
};

/** 모델 출력과 서버 검증 결과를 우선순위에 따라 최종 응답 페이로드로 조립한다. */
const assembleChatResponse = (input: ChatResponseAssemblyInput): Omit<AiChatResponseDto, 'creditsUsed' | 'remainingCredits'> => {
  const { reply, navigation, deniedMonth, createMonth, reviews, resolvedDrafts, notice } = input;
  const questions = collectFollowUpQuestions(input);

  if (questions.length && !reviews.length && !input.unknownSource && !createMonth && !deniedMonth && resolvedDrafts?.every((d) => d.kind === 'expense' && !d.recurring) && resolvedDrafts.length) {
    const pending = resolvedDrafts.filter((d) => !d.autoExcluded && !d.userExcluded && d.missingFields.length);
    return {
      reply: notice(`지출 ${resolvedDrafts.length}건을 검토할 수 있어요. 확인이 필요한 항목은 검토창에서 직접 수정할 수 있어요.`),
      needsInput: pending.length > 0,
      navigation: null,
      drafts: resolvedDrafts
    };
  }
  if (questions.length) {
    return { reply: questions.join('\n\n'), needsInput: true, navigation: null };
  }

  const actionsPart = reviews.length ? { actions: reviews } : {};
  const draftsPart = resolvedDrafts ? { drafts: resolvedDrafts } : {};

  if (deniedMonth) {
    return { reply: notice(DENIED_MONTH_MESSAGE), navigation: null, ...actionsPart, ...draftsPart };
  }
  if (createMonth) {
    return { reply: `${createMonth.slice(0, 4)}년 ${Number(createMonth.slice(5))}월 장부 생성 조건 확인`, navigation: null, createMonth, ...actionsPart };
  }
  if (reviews.length) {
    return { reply: resolvedDrafts ? notice(reply) : notice(describeActionReply(reviews)), navigation: null, ...actionsPart, ...draftsPart };
  }
  return { reply: notice(reply), navigation, ...draftsPart };
};

// 변환 전 입력 스키마를 사용해 모델 응답과 서버 검증의 필드·열거값을 일치시킨다.
const responseSchema = (withAttachments: boolean, text: string) => {
  const omit = new Set<string>();
  if (!withAttachments) {
    omit.add('incomeTotals');
    if (!/할부|개월|회차|분납|무이자|원금|\d+\s*\/\s*\d+/.test(text)) for (const k of ['installmentRound', 'installmentKind', 'installmentPrincipal', 'installmentFee']) omit.add(k);
    if (!/정산|회수|나눠|분담|받|대신|더치|갚|청구|송금|입금|반반|부담|각자|1\s*\/|n빵/i.test(text)) omit.add('recoveries');
    if (!/직전 검토 초안/.test(text)) {
      omit.add('sourceRowId');
      omit.add('userExcluded');
    }
  }
  const schema = z.toJSONSchema(aiModelOutputSchema, {
    target: 'draft-7',
    io: 'input',
    override: ({ jsonSchema: node }) => {
      if (node.properties) {
        if (node.properties.paymentPlanText) for (const field of omit) delete node.properties[field];
        node.additionalProperties = false;
        node.required = Object.keys(node.properties);
      }
      // 스칼라의 null 허용은 타입 배열로 보내고, 상세 금액 한도는 서버에서도 검증한다.
      const [value, empty] = node.anyOf ?? [];
      if (value && typeof value === 'object' && typeof value.type === 'string' && typeof empty === 'object' && empty.type === 'null' && node.anyOf?.length === 2 && !value.properties && !value.items) {
        delete node.anyOf;
        Object.assign(node, value, { type: [value.type, 'null'] });
        if (value.enum) node.enum = [...value.enum, null];
      }
      if (node.format === 'uuid') delete node.pattern;
      if (node.maximum === Number.MAX_SAFE_INTEGER || node.maximum === 999_999_999_999) delete node.maximum;
      if (node.minimum === Number.MIN_SAFE_INTEGER || node.minimum === -999_999_999_999) delete node.minimum;
    }
  });
  delete schema.$schema;
  return schema;
};

type FunctionCallItem = {
  type: 'function_call';
  call_id: string;
  name: string;
  arguments: string;
};

function parseResponseOutput(payload: unknown): {
  status: string;
  functionCalls: FunctionCallItem[];
  outputText: string;
} | null {
  const parsed = z
    .object({
      status: z.string(),
      output: z.array(z.object({ type: z.string() }).passthrough())
    })
    .passthrough()
    .safeParse(payload);
  if (!parsed.success) return null;

  const functionCalls: FunctionCallItem[] = [];
  let outputText = '';

  for (const item of parsed.data.output) {
    if (item.type === 'function_call') {
      const fc = z.object({ call_id: z.string(), name: z.string(), arguments: z.string() }).safeParse(item);
      if (fc.success) functionCalls.push({ type: 'function_call', ...fc.data });
    } else if (item.type === 'message') {
      const msg = z.object({ content: z.array(z.unknown()).optional() }).safeParse(item);
      for (const content of msg.success ? (msg.data.content ?? []) : []) {
        const part = z.object({ type: z.string(), text: z.string().optional() }).passthrough().safeParse(content);
        if (part.success && part.data.type === 'output_text') outputText += part.data.text ?? '';
      }
    }
  }

  return { status: parsed.data.status, functionCalls, outputText };
}

const COMPLEX_QUERY_PATTERN =
  /(%|퍼센트|대비|비교|가장|제일|최대|최소|합계|총액|얼마|몇|왜|추이|분석|예산|할부|미수금|정산|평균|남은|카드|실적|혜택|청구|올해|연간|구성원|멤버|설정|플랜|요금제|크레딧|고정|규칙)/;
const SIMPLE_NAV_OR_GUIDE_PATTERN = /^(?:.*?(?:열어줘|열어|이동해|이동|가줘|어디|사용법|도움말|알려줘).*)$/;

export const resolveReasoningEffort = (messages: AiChatRequestInput['messages']): 'low' | 'medium' => {
  const lastUser =
    [...messages]
      .reverse()
      .find((m) => m.role === 'user')
      ?.content.trim() ?? '';
  if (!lastUser) return 'low';
  if (COMPLEX_QUERY_PATTERN.test(lastUser) || lastUser.length >= 45) return 'medium';
  if (SIMPLE_NAV_OR_GUIDE_PATTERN.test(lastUser) || lastUser.length < 25) return 'low';
  return 'medium';
};

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService,
    private readonly redis: RedisService,
    private readonly tools: AiToolsService,
    private readonly credits: AiCreditsService,
    private readonly actions: AiActionsService
  ) {}

  async enforceRateLimit(userId: string, ledgerId: string) {
    let perMinute: { allowed: boolean };
    try {
      perMinute = await this.redis.consumeRateLimit(`ratelimit:ai-chat:min:${userId}:${ledgerId}`, AI_CHAT_MINUTE_LIMIT, 60);
    } catch {
      this.logger.warn(`AI chat rate limit check unavailable for ledger ${ledgerId}`);
      throw new ServiceUnavailableException('지금은 꿀이가 요청을 처리할 수 없어요. 잠시 후 다시 시도해 주세요.');
    }

    if (!perMinute.allowed) {
      throw new HttpException('꿀이에게 요청이 몰렸어요. 잠시 후 다시 시도해 주세요.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  async chat(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: AiChatRequestInput, secret: string, attachments: ParsedAiAttachment[] = []): Promise<AiChatResponseDto> {
    const apiKey = this.config.get<string>('OPENAI_API_KEY')?.trim();
    if (!apiKey) {
      throw new ServiceUnavailableException('꿀이 설정이 아직 완료되지 않았어요. 잠시 후 다시 시도해 주세요.');
    }

    const { row, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    const model = this.config.get<string>('OPENAI_AI_CHAT_MODEL')?.trim() || this.config.get<string>('OPENAI_CARD_SEARCH_MODEL')?.trim() || 'gpt-6-luna';
    const reasoningEffort = attachments.length > 0 ? 'medium' : resolveReasoningEffort(input.messages);
    const startedAt = Date.now();
    const safeCurrentPath = ALLOWED_AI_ROUTES.find((route) => route === input.currentPath) ?? null;

    let contextBytes = 0;
    let logInput: unknown = {};
    let totalUsage: AiTokenUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0, totalTokens: 0 };
    const calledTools: string[] = [];
    const incomeSources = new Map<string, IncomeSource>();
    const targets = new Map<string, Map<string, string | undefined>>();
    const expenseSources = new Map<string, ExpenseSource>();
    const rawResponses: unknown[] = [];

    try {
      await this.enforceRateLimit(auth.user.id, ledgerId);
      await this.credits.assertHasAvailableCredits(ledgerId);
      const ledgerName = this.crypto.decrypt(key, row.nameCipher, `ledger:${ledgerId}:ledgers:${ledgerId}:name:${nameVersion}`);
      const { preferences, ...baseContext } = await this.tools.loadBaseContext(auth.user.id, ledgerId, ledgerName, key);

      const contextMessage = `<ledger_context>\n${JSON.stringify({
        ...baseContext,
        myRole: row.role,
        entrySource: input.entrySource ?? null,
        currentPath: safeCurrentPath
      })}\n</ledger_context>`;
      contextBytes = Buffer.byteLength(contextMessage, 'utf8');

      const lastMessage = input.messages.at(-1)?.content ?? '';
      const sheetRows = attachments.flatMap((file) => (file.kind === 'image' ? [] : (file.expenseRows ?? [])));
      const batches = spreadsheetBatches(attachments, lastMessage);
      const schema = responseSchema(attachments.length > 0, input.messages.map((m) => m.content).join('\n'));
      const history = input.messages.slice(0, -1).map(({ role, content }) => ({ role, content }));
      const prefix: Array<Record<string, unknown>> = [{ role: 'system', content: STATIC_SYSTEM_PROMPT }, { role: 'user', content: contextMessage }, ...history];
      // 저장된 규칙 원문은 진단 로그에 남기지 않고 사용자 데이터로만 전달한다.
      const casual = prefersCasual(preferences);
      const notice = casual ? casualNotice : (text: string) => text;
      if (preferences?.shared || preferences?.personal) {
        const content = JSON.stringify({ assistant_preferences: preferences });
        prefix.push(
          { role: 'user', content },
          {
            role: 'developer',
            content: (casual ? '이 가계부에서는 반말로 답하세요. ' : '') + PREFERENCES_DEVELOPER_PROMPT
          }
        );
        contextBytes += Buffer.byteLength(content, 'utf8');
      }
      if (attachments.length) {
        prefix.push({ role: 'developer', content: ATTACHMENT_DEVELOPER_PROMPT });
      }

      logInput = {
        entrySource: input.entrySource ?? null,
        currentPath: safeCurrentPath,
        attachments: attachments.map((a) => ({ name: a.name, kind: a.kind, bytes: a.bytes })),
        requestMessages: [
          { role: 'system', content: STATIC_SYSTEM_PROMPT },
          { role: 'user', content: contextMessage },
          ...input.messages.map((message) => ({ role: message.role, content: message.content }))
        ]
      };

      const runBatch = async (files: ParsedAiAttachment[], batchIndex: number) => {
        const logFailure = async (reason: string, round: number, response?: Response) => {
          const durationMs = Date.now() - startedAt;
          this.logger.warn(
            `AI chat ${reason} durationMs=${durationMs} batch=${batchIndex + 1}/${batches.length} round=${round + 1} status=${response?.status ?? '-'} requestId=${response?.headers?.get('x-request-id') ?? '-'}`
          );
          await writeLocalAiTokenLog({
            feature: 'ai_chat',
            model,
            status: 'failed',
            durationMs,
            turnCount: input.messages.length,
            contextBytes,
            toolCalls: calledTools,
            input: logInput,
            output: { reason, batch: batchIndex + 1, round: round + 1, rawResponses },
            usage: totalUsage
          });
        };

        let plan =
          files.length === 1 && batches.length === 1 && !history.length && (!input.entrySource || input.entrySource === 'expense')
            ? expenseSheetPlan(sheetRows, lastMessage, baseContext, preferences)
            : undefined;
        const conversationInput = [...prefix];
        if (batches.length > 1) {
          conversationInput.push({
            role: 'developer',
            content: `거래 표 중 ${batchIndex + 1}/${batches.length}번째 부분입니다. 현재 부분의 초안만 작성하세요. 다른 부분은 서버가 합칩니다. 추가 확인이 필요하면 needsInput=true로 질문하세요.`
          });
        }
        const contentParts: Array<Record<string, unknown>> = [{ type: 'input_text', text: lastMessage }];
        for (const attachment of files) {
          if (attachment.kind === 'image') {
            contentParts.push({ type: 'input_image', image_url: attachment.dataUrl, detail: 'auto' });
          } else {
            contentParts.push({
              type: 'input_text',
              text: `<attached_file name="${attachment.name}" kind="${attachment.kind}">\n${attachment.expenseRows?.length && attachment.expenseRows.length <= 100 ? '원본 행 ID 순서: ' + attachment.expenseRows.map((r) => r.sourceRowId).join(',') + '\n' : ''}${attachment.text}\n</attached_file>`
            });
          }
        }
        conversationInput.push({ role: 'user', content: files.length ? contentParts : lastMessage });

        for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
          const remaining = Math.max(0, AI_CHAT_TOTAL_TIMEOUT_MS - (Date.now() - startedAt));
          const signal = AbortSignal.timeout(Math.min(remaining, files.length ? AI_ATTACHMENT_TIMEOUT_MS : AI_CHAT_TIMEOUT_MS));
          let payload: unknown;
          let response: Response | undefined;
          try {
            response = await fetch('https://api.openai.com/v1/responses', {
              method: 'POST',
              headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                model,
                reasoning: { effort: reasoningEffort },
                input: plan?.input ?? conversationInput,
                tools: plan ? [] : AI_READ_TOOLS,
                text: {
                  format: {
                    type: 'json_schema',
                    name: 'ai_chat_response',
                    strict: true,
                    schema: plan?.format ?? schema
                  }
                }
              }),
              signal
            });
            if (!response.ok) throw new Error('upstream HTTP error');
            payload = await response.json();
          } catch (error) {
            const timeout = signal.aborted || (typeof error === 'object' && error !== null && 'name' in error && error.name === 'TimeoutError') || response?.status === 504 || response?.status === 408;
            const reason = timeout ? 'upstream_timeout' : response && !response.ok ? `http_${response.status}` : error instanceof SyntaxError ? 'invalid_response_json' : 'upstream_network_error';
            await logFailure(reason, round, response);
            if (timeout) throw new HttpException('꿀이의 응답 대기 시간이 초과됐어요. 다시 시도해 주세요.', HttpStatus.GATEWAY_TIMEOUT);
            if (reason === 'upstream_network_error') throw new ServiceUnavailableException('AI 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
            if (reason === 'invalid_response_json') throw new ServiceUnavailableException('꿀이의 답변을 읽지 못했어요. 잠시 후 다시 시도해 주세요.');
            throw new ServiceUnavailableException(
              response?.status === 429 ? 'AI 서비스에 요청이 몰렸어요. 잠시 후 다시 시도해 주세요.' : 'AI 서비스에서 오류가 발생했어요. 잠시 후 다시 시도해 주세요.'
            );
          }

          rawResponses.push(payload);
          totalUsage = addUsage(totalUsage, extractResponseUsage(payload));

          const parsed = parseResponseOutput(payload);
          if (!parsed || parsed.status !== 'completed') {
            await logFailure('incomplete_or_invalid_output', round, response);
            throw new ServiceUnavailableException('꿀이의 답변을 정리하지 못했어요. 잠시 후 다시 시도해 주세요.');
          }

          if (parsed.functionCalls.length > 0 && round < MAX_TOOL_ROUNDS) {
            for (const call of parsed.functionCalls) {
              calledTools.push(call.name);
              const toolResult = await this.tools.executeTool(auth, ledgerId, key, secret, call.name, call.arguments, expenseSources, incomeSources);
              collectActionTargets(targets, call.name, toolResult);
              conversationInput.push(call);
              conversationInput.push({
                type: 'function_call_output',
                call_id: call.call_id,
                output: JSON.stringify(toolResult)
              });
            }
            continue;
          }

          let jsonOutput: unknown;
          try {
            jsonOutput = JSON.parse(parsed.outputText);
          } catch {
            await logFailure('invalid_output_text_json', round, response);
            throw new ServiceUnavailableException('꿀이의 답변을 정리하지 못했어요. 잠시 후 다시 시도해 주세요.');
          }

          if (plan) {
            const compact = aiModelOutputSchema.safeParse(plan.decode(jsonOutput));
            if (compact.success) return compact.data;
            plan = undefined;
            continue;
          }
          const validated = aiModelOutputSchema.safeParse(jsonOutput);
          if (!validated.success) {
            await logFailure('schema_validation_failed', round, response);
            throw new ServiceUnavailableException('AI 비서 응답 형식을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
          }

          return validated.data;
        }

        throw new ServiceUnavailableException('AI 비서 도구 호출 한도를 초과했어요. 질문을 조금 더 구체적으로 입력해 주세요.');
      };

      // 모든 읽기 작업이 끝난 후에만 키를 지우고, 검증과 크레딧 차감은 합친 결과에 한 번만 적용한다.
      const results: PromiseSettledResult<Awaited<ReturnType<typeof runBatch>>>[] = [];
      for (let index = 0; index < batches.length; index += 3) {
        const wave = await Promise.allSettled(batches.slice(index, index + 3).map((batch, i) => runBatch(batch, index + i)));
        results.push(...wave);
        if (wave.some((result) => result.status === 'rejected')) break;
      }
      const outputs = results.map((result) => {
        if (result.status === 'rejected') throw result.reason;
        return result.value;
      });
      const output = outputs[0];
      if (!output) throw new ServiceUnavailableException('꿀이의 답변을 읽지 못했어요.');
      if (outputs.length > 1) {
        const questions = outputs.filter(
          (item) => (item.needsInput && !item.drafts?.every((d) => d.kind === 'expense' && !d.recurring)) || !item.drafts?.length || item.actions?.length || item.createMonth
        );
        output.needsInput = questions.length > 0;
        output.drafts = questions.length ? null : outputs.flatMap((item) => item.drafts ?? []);
        output.reply = questions.length ? [...new Set(questions.map((item) => item.reply))].join('\n\n') : notice(`전체 표에서 초안 ${output.drafts?.length}건을 만들었어요. 항목을 확인해 주세요.`);
        output.actions = null;
        output.createMonth = null;
        output.navigation = null;
      }

      const deniedMonth = Boolean(output.createMonth && row.role === 'member');
      const createMonth = deniedMonth ? null : output.createMonth;
      const unknownSource = Boolean(
        output.drafts?.some(
          (d) =>
            (d.sourceExpenseId && (d.kind !== 'expense' || !d.recurring || !expenseSources.has(d.sourceExpenseId))) ||
            (d.sourceIncomeId && (d.kind !== 'income' || !d.recurring || !incomeSources.has(d.sourceIncomeId)))
        )
      );
      const resolvedDrafts =
        !createMonth && !unknownSource && output.drafts && output.drafts.length > 0
          ? await this.tools.resolveDrafts(
              ledgerId,
              key,
              row.memberId,
              reconcilePayslips(reconcileExpenseRows(applyStatementAmounts(output.drafts, attachments), sheetRows, lastMessage), attachments),
              attachments.length > 0,
              baseContext.cards,
              expenseSources,
              incomeSources
            )
          : null;

      const requests = mergeIncomeChanges(normalizeAssetCreation(completeBudgetTable(output.actions ?? [], lastMessage, targets.get('categories')), lastMessage), lastMessage, baseContext.today);
      const reviews = requests.length ? await this.actions.review(auth, ledgerId, secret, requests, targets, { key, nameVersion }) : [];
      for (const review of reviews) if (review.reason) review.reason = notice(review.reason);

      const creditResult = await this.credits.consumeCredits({
        ledgerId,
        actorMemberId: row.memberId,
        requestDigest: JSON.stringify({
          ledgerId,
          userId: auth.user.id,
          lastMessage,
          startedAt
        }),
        usage: totalUsage
      });

      const result: AiChatResponseDto = {
        ...assembleChatResponse({
          reply: output.reply,
          navigation: output.navigation,
          needsInput: Boolean(output.needsInput),
          deniedMonth,
          createMonth,
          unknownSource,
          reviews,
          resolvedDrafts,
          notice
        }),
        creditsUsed: creditResult.creditsUsed,
        remainingCredits: creditResult.remainingCredits
      };

      await writeLocalAiTokenLog({
        feature: 'ai_chat',
        model,
        reasoningEffort,
        status: 'completed',
        durationMs: Date.now() - startedAt,
        turnCount: input.messages.length,
        contextBytes,
        toolCalls: calledTools,
        input: logInput,
        output: { result, rawResponses },
        usage: totalUsage
      });

      return result;
    } finally {
      key.fill(0);
    }
  }

  /** 녹음된 음성 파일을 한국어 텍스트로 변환한다. */
  async transcribeAudio(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string, file: UploadedAiFile | undefined): Promise<AiTranscribeResponseDto> {
    const apiKey = this.config.get<string>('OPENAI_API_KEY')?.trim();
    if (!apiKey) {
      throw new ServiceUnavailableException('꿀이 설정이 아직 완료되지 않았어요. 잠시 후 다시 시도해 주세요.');
    }
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('녹음된 음성이 비어 있어요. 다시 말씀해 주세요.');
    }
    if (file.buffer.length > MAX_AI_AUDIO_BYTES) {
      throw new BadRequestException('음성 녹음은 5MB 이하만 보낼 수 있어요. 조금 더 짧게 말씀해 주세요.');
    }
    const format = resolveAudioFormat(file);
    if (!format) {
      throw new BadRequestException('지원하지 않는 음성 형식이에요.');
    }

    const { key } = await this.access.resolve(auth, ledgerId, secret);
    const model = this.config.get<string>('OPENAI_AI_TRANSCRIBE_MODEL')?.trim() || 'gpt-4o-mini-transcribe';

    try {
      await this.enforceRateLimit(auth.user.id, ledgerId);
      await this.credits.assertHasAvailableCredits(ledgerId);

      const formData = new FormData();
      formData.append('model', model);
      formData.append('language', 'ko');
      formData.append('file', new Blob([new Uint8Array(file.buffer)], { type: format.mimeType }), `voice.${format.ext}`);

      const signal = AbortSignal.timeout(AI_TRANSCRIBE_TIMEOUT_MS);
      let response: Response | undefined;
      let payload: unknown;
      try {
        response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}` },
          body: formData,
          signal
        });
        if (!response.ok) throw new Error('upstream HTTP error');
        payload = await response.json();
      } catch (error) {
        const timeout = signal.aborted || (typeof error === 'object' && error !== null && 'name' in error && error.name === 'TimeoutError') || response?.status === 504 || response?.status === 408;
        this.logger.warn(`AI transcribe failed status=${response?.status ?? '-'} timeout=${timeout}`);
        if (timeout) throw new HttpException('음성 변환 시간이 초과됐어요. 다시 시도해 주세요.', HttpStatus.GATEWAY_TIMEOUT);
        throw new ServiceUnavailableException('음성을 변환하지 못했어요. 잠시 후 다시 시도해 주세요.');
      }

      const text = typeof (payload as { text?: unknown })?.text === 'string' ? (payload as { text: string }).text.trim() : '';
      if (!text) {
        throw new BadRequestException('음성을 인식하지 못했어요. 조금 더 또렷하게 말씀해 주세요.');
      }
      return { text };
    } finally {
      key.fill(0);
    }
  }
}
