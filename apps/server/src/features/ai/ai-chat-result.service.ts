import { gunzipSync, gzipSync } from 'node:zlib';

import { HttpException, Injectable, Logger } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { RedisService } from '../../infra/redis/redis.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';

import type { AiChatResponseDto } from './ai.dto';

type Auth = AuthenticatedRequest['authenticated'];

type StoredChatResult =
  | { status: 'pending' }
  | { status: 'done'; result: AiChatResponseDto }
  | { status: 'failed'; message: string };

export type AiChatResultPollDto =
  | { status: 'missing' }
  | { status: 'pending' }
  | { status: 'done'; result: AiChatResponseDto }
  | { status: 'failed'; message: string };

const DONE_TTL_SECONDS = 3600;
const FAILED_TTL_SECONDS = 300;

/**
 * iOS PWA 백그라운드 전환 등으로 연결이 끊겨도 AI 응답을 복구할 수 있도록
 * clientRequestId 기준으로 결과를 Redis에 암호화해 1시간 동안 임시 보관한다.
 */
@Injectable()
export class AiChatResultService {
  private readonly logger = new Logger(AiChatResultService.name);

  constructor(
    private readonly crypto: CryptoService,
    private readonly redis: RedisService,
    private readonly access: LedgerAccessService
  ) {}

  private keyPath(ledgerId: string, userId: string, requestId: string) {
    return `ai-chat-result:${ledgerId}:${userId}:${requestId}`;
  }

  private async save(path: string, key: Buffer, version: number, value: StoredChatResult, ttlSeconds: number) {
    const compressed = gzipSync(JSON.stringify(value)).toString('base64');
    const encrypted = this.crypto.encrypt(key, compressed, path, version).toString('base64');
    await this.redis.setWithExpiry(path, encrypted, ttlSeconds);
  }

  private async read(path: string, key: Buffer): Promise<StoredChatResult | null> {
    const raw = await this.redis.getJson<string>(path);
    if (!raw || typeof raw !== 'string') return null;
    try {
      const decrypted = this.crypto.decrypt(key, Buffer.from(raw, 'base64'), path);
      const decompressed = gunzipSync(Buffer.from(decrypted, 'base64')).toString('utf8');
      return JSON.parse(decompressed) as StoredChatResult;
    } catch {
      return null;
    }
  }

  async run(auth: Auth, ledgerId: string, secret: string, requestId: string | undefined, task: () => Promise<AiChatResponseDto>): Promise<AiChatResponseDto> {
    if (!requestId) return task();

    const { key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    const path = this.keyPath(ledgerId, auth.user.id, requestId);
    const bgKey = Buffer.from(key);

    try {
      const existing = await this.read(path, key);
      if (existing?.status === 'done') {
        bgKey.fill(0);
        return existing.result;
      }
      await this.save(path, key, nameVersion, { status: 'pending' }, DONE_TTL_SECONDS).catch((error: unknown) => {
        this.logger.warn(`AI chat pending cache save failed: ${error instanceof Error ? error.message : 'unknown'}`);
      });
    } finally {
      key.fill(0);
    }

    const work = task()
      .then(async (result) => {
        await this.save(path, bgKey, nameVersion, { status: 'done', result }, DONE_TTL_SECONDS).catch((error: unknown) => {
          this.logger.warn(`AI chat result cache save failed: ${error instanceof Error ? error.message : 'unknown'}`);
        });
        return result;
      })
      .catch(async (error: unknown) => {
        const message =
          error instanceof HttpException
            ? typeof error.getResponse() === 'string'
              ? (error.getResponse() as string)
              : ((error.getResponse() as { message?: string }).message ?? '꿀이의 답변을 받지 못했어요. 잠시 후 다시 시도해 주세요.')
            : '꿀이의 답변을 받지 못했어요. 잠시 후 다시 시도해 주세요.';
        await this.save(path, bgKey, nameVersion, { status: 'failed', message }, FAILED_TTL_SECONDS).catch(() => undefined);
        throw error;
      })
      .finally(() => {
        bgKey.fill(0);
      });

    // iOS PWA가 응답 대기 중 백그라운드로 내려가 연결이 끊겨도 서버리스 함수가 결과를 저장할 수 있게 한다.
    waitUntil(work.catch(() => undefined));
    return work;
  }

  async get(auth: Auth, ledgerId: string, secret: string, requestId: string, consume = false): Promise<AiChatResultPollDto> {
    const { key } = await this.access.resolve(auth, ledgerId, secret);
    const path = this.keyPath(ledgerId, auth.user.id, requestId);
    try {
      const stored = await this.read(path, key);
      if (!stored) return { status: 'missing' };
      if (stored.status === 'done' && consume) {
        await this.redis.delete(path).catch(() => undefined);
      }
      return stored;
    } finally {
      key.fill(0);
    }
  }

  async remove(auth: Auth, ledgerId: string, secret: string, requestId: string): Promise<{ ok: true }> {
    const { key } = await this.access.resolve(auth, ledgerId, secret);
    key.fill(0);
    await this.redis.delete(this.keyPath(ledgerId, auth.user.id, requestId)).catch(() => undefined);
    return { ok: true };
  }
}
