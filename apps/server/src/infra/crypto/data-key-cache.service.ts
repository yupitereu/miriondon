import { createHash } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { RedisService } from '../redis/redis.service';

import { assertKeyScope, CryptoService, type KeyScope } from './crypto.service';

const IDLE_SECONDS = 30 * 60;

type CachedKeyRequest = {
  scope: KeyScope;
  sessionKey: string;
  userRef: string;
  version: number;
  secret: string;
  remainingSeconds: number;
  kmsKeyRef: string;
  wrappedKey: Buffer;
};

@Injectable()
export class DataKeyCacheService {
  constructor(
    private readonly redis: RedisService,
    private readonly crypto: CryptoService
  ) {}

  // Callers must authenticate and authorize access to the scope before looking up its key.
  // The returned plaintext key belongs to the caller and must be wiped after use.
  async getKey(request: CachedKeyRequest): Promise<Buffer> {
    const { scope, sessionKey, userRef, version, remainingSeconds, kmsKeyRef, wrappedKey } = request;
    if (!/^session:[a-f0-9]{64}$/.test(sessionKey) || !/^[a-f0-9]{64}$/.test(userRef) || !/^[A-Za-z0-9_-]{43}$/.test(request.secret)) throw new Error('Invalid cache session context');
    if (!Number.isInteger(version) || version < 1 || version > 2147483647 || !Number.isInteger(remainingSeconds) || remainingSeconds < 1) throw new Error('Invalid cache lifetime or version');
    assertKeyScope(scope);
    if (scope.kind === 'account' && this.crypto.hash('USER_REF_HMAC_KEY', scope.id).toString('hex') !== userRef) throw new Error('Account scope does not match session user');
    const secretHash = createHash('sha256').update(request.secret).digest('hex');
    const secret = Buffer.from(request.secret, 'base64url');
    const cacheIdentity = scope.kind === 'account' ? userRef : `${userRef}:${scope.id}`;
    const cacheKey = `dek-${scope.kind}:${sessionKey.slice(8)}:${cacheIdentity}:${version}:${secretHash}`;
    const cacheAad = scope.kind === 'account' ? `account:${sessionKey}:${userRef}:${version}` : `ledger:${sessionKey}:${userRef}:${scope.id}:${version}`;
    let key: Buffer | undefined;
    try {
      const cached = await this.redis.getJson<string>(cacheKey);
      if (cached) {
        key = Buffer.from(this.crypto.decrypt(secret, Buffer.from(cached, 'base64'), cacheAad), 'base64');
        if (key.length !== 32) throw new Error('Invalid cached data key');
        await this.redis.cacheSessionKey(sessionKey, cacheKey, cached, Math.min(IDLE_SECONDS, remainingSeconds));
      } else {
        key = await this.crypto.unwrap(kmsKeyRef, wrappedKey, scope);
        const encrypted = this.crypto.encrypt(secret, key.toString('base64'), cacheAad).toString('base64');
        await this.redis.cacheSessionKey(sessionKey, cacheKey, encrypted, Math.min(IDLE_SECONDS, remainingSeconds));
      }
      return key;
    } catch (error) {
      key?.fill(0);
      throw error;
    } finally {
      secret.fill(0);
    }
  }
}
