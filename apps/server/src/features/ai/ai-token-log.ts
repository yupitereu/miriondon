import { appendFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { Logger } from '@nestjs/common';
import { z } from 'zod';

const logger = new Logger('AiTokenLog');

const usageSchema = z
  .object({
    input_tokens: z.number().optional(),
    output_tokens: z.number().optional(),
    total_tokens: z.number().optional(),
    input_tokens_details: z.object({ cached_tokens: z.number().optional() }).passthrough().optional(),
    output_tokens_details: z.object({ reasoning_tokens: z.number().optional() }).passthrough().optional()
  })
  .passthrough();

export type AiTokenUsage = {
  inputTokens: number | null;
  cachedInputTokens: number | null;
  outputTokens: number | null;
  reasoningTokens: number | null;
  totalTokens: number | null;
};

export const extractResponseUsage = (payload: unknown): AiTokenUsage => {
  const root = z.object({ usage: usageSchema.optional() }).passthrough().safeParse(payload);
  const usage = root.success ? root.data.usage : undefined;
  return {
    inputTokens: usage?.input_tokens ?? null,
    cachedInputTokens: usage?.input_tokens_details?.cached_tokens ?? null,
    outputTokens: usage?.output_tokens ?? null,
    reasoningTokens: usage?.output_tokens_details?.reasoning_tokens ?? null,
    totalTokens: usage?.total_tokens ?? null
  };
};

export const aiTokenLogPath = () => resolve(process.env.AI_TOKEN_LOG_FILE || join(process.cwd(), 'logs', 'ai-token-usage.jsonl'));
export const aiTokenSummaryLogPath = () => resolve(process.env.AI_TOKEN_SUMMARY_FILE || join(dirname(aiTokenLogPath()), 'ai-token-summary.log'));

const extractLastUserText = (input: unknown): string => {
  if (!input || typeof input !== 'object') return '';
  const msgs = 'requestMessages' in input && Array.isArray(input.requestMessages) ? input.requestMessages : [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i] as { role?: string; content?: unknown };
    if (m?.role === 'user' && typeof m.content === 'string' && !m.content.startsWith('<ledger_context>')) {
      return m.content.replace(/\s+/g, ' ').trim().slice(0, 80);
    }
  }
  return '';
};

export const writeLocalAiTokenLog = async (entry: {
  feature: 'ai_chat';
  model: string;
  reasoningEffort?: 'low' | 'medium';
  status: 'completed' | 'failed';
  durationMs: number;
  turnCount: number;
  contextBytes: number;
  toolCalls?: string[];
  input: unknown;
  output: unknown;
  usage: AiTokenUsage | null;
}) => {
  const deployed = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
  const jestWithoutOverride = Boolean(process.env.JEST_WORKER_ID) && !process.env.AI_TOKEN_LOG_FILE;
  if (deployed || jestWithoutOverride) return;

  try {
    const filePath = aiTokenLogPath();
    const summaryPath = aiTokenSummaryLogPath();
    await mkdir(dirname(filePath), { recursive: true });
    const timestamp = new Date().toISOString();
    const record = {
      timestamp,
      status: entry.status,
      model: entry.model,
      reasoningEffort: entry.reasoningEffort ?? null,
      durationMs: entry.durationMs,
      toolCalls: entry.toolCalls ?? [],
      usage: entry.usage,
      turnCount: entry.turnCount,
      contextBytes: entry.contextBytes,
      feature: entry.feature,
      input: entry.input,
      output: entry.output
    };
    const u = entry.usage;
    const usageText = u
      ? `total=${u.totalTokens ?? '-'} (in=${u.inputTokens ?? '-'}, cached=${u.cachedInputTokens ?? '-'}, out=${u.outputTokens ?? '-'}, reason=${u.reasoningTokens ?? '-'})`
      : 'usage=none';
    const toolsText = entry.toolCalls?.length ? entry.toolCalls.join(',') : 'none';
    const effortText = entry.reasoningEffort ?? '-';
    const question = extractLastUserText(entry.input);
    const summaryLine = `[${timestamp}] ${entry.status} | ${entry.model} (effort=${effortText}) | ${entry.durationMs}ms | ${usageText} | tools=${toolsText} | Q="${question}"`;

    await Promise.all([appendFile(filePath, `${JSON.stringify(record)}\n`, { encoding: 'utf8', mode: 0o600 }), appendFile(summaryPath, `${summaryLine}\n`, { encoding: 'utf8', mode: 0o600 })]);
  } catch {
    logger.warn('로컬 AI 토큰 사용량 로그 기록 실패');
  }
};

export const addUsage = (acc: AiTokenUsage, next: AiTokenUsage): AiTokenUsage => ({
  inputTokens: (acc.inputTokens ?? 0) + (next.inputTokens ?? 0),
  cachedInputTokens: (acc.cachedInputTokens ?? 0) + (next.cachedInputTokens ?? 0),
  outputTokens: (acc.outputTokens ?? 0) + (next.outputTokens ?? 0),
  reasoningTokens: (acc.reasoningTokens ?? 0) + (next.reasoningTokens ?? 0),
  totalTokens: (acc.totalTokens ?? 0) + (next.totalTokens ?? 0)
});
