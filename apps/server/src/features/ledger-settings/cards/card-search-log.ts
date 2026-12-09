import { appendFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { Logger } from '@nestjs/common';

const logger = new Logger('CardSearch');

export const cardSearchLogDirectory = () => resolve(process.env.CARD_SEARCH_LOG_DIR || join(process.cwd(), 'logs', 'card-search'));

export const writeCardSearchLog = async (searchLogId: string, stage: string, status: 'completed' | 'failed', result: unknown) => {
  const record = { timestamp: new Date().toISOString(), searchLogId, stage, status, result: result ?? null };
  const deployed = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
  if (deployed) {
    const detailsEnabled = (process.env.VERCEL_ENV ? process.env.VERCEL_ENV !== 'production' : process.env.NODE_ENV !== 'production') && process.env.CARD_SEARCH_DEBUG_LOG === 'true';
    const reason = result && typeof result === 'object' && 'reason' in result && typeof result.reason === 'string' ? result.reason.slice(0, 120) : undefined;
    logger.log(JSON.stringify(detailsEnabled ? record : { timestamp: record.timestamp, searchLogId, stage, status, reason }));
    return;
  }
  try {
    const directory = cardSearchLogDirectory();
    await mkdir(directory, { recursive: true });
    await appendFile(join(directory, `${searchLogId}.jsonl`), `${JSON.stringify(record)}\n`, { encoding: 'utf8', mode: 0o600 });
  } catch {
    logger.warn(`카드 검색 진단 로그 기록 실패: ${searchLogId}`);
  }
};
