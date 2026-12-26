import { randomBytes, randomUUID, timingSafeEqual, createHash } from 'node:crypto';

import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DataKeyCacheService } from '../../infra/crypto/data-key-cache.service';
import { DatabaseService } from '../../infra/database/database.service';
import { userKeys, users } from '../../infra/database/schema';
import { RedisService } from '../../infra/redis/redis.service';

import { KakaoService } from './kakao.service';

type Session = { userRef: string; authVersion: string; issuedAt: number; lastSeenAt: number; newAccount?: boolean; isDemo?: boolean };
export type AuthFinishStage = 'oauth-state' | 'kakao-profile' | 'account-lookup' | 'account-key' | 'account-persist' | 'account-reload' | 'session-store';

export class AuthFinishError extends Error {
  constructor(
    readonly stage: AuthFinishStage,
    cause: unknown
  ) {
    super(cause instanceof Error ? cause.message : 'Kakao authentication failed', { cause });
    this.name = 'AuthFinishError';
  }
}

export const SESSION_IDLE_SECONDS = 7 * 24 * 60 * 60;
export const DEMO_SESSION_SECONDS = 60 * 60;
export const CURRENT_TERMS_VERSION = '2026-12-22';

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly crypto: CryptoService,
    private readonly keyCache: DataKeyCacheService,
    private readonly kakao: KakaoService,
    private readonly config: ConfigService
  ) {}

  origin(): string {
    const value = this.config.get<string>('CLIENT_ORIGIN');
    if (!value) throw new Error('CLIENT_ORIGIN is not configured');
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== value || (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)))
      throw new Error('CLIENT_ORIGIN is invalid');
    return url.origin;
  }

  cookieOptions(maxAge?: number) {
    const secure = new URL(this.origin()).protocol === 'https:';
    return { httpOnly: true, secure, sameSite: secure ? ('none' as const) : ('lax' as const), path: '/', ...(maxAge === undefined ? {} : { maxAge }) };
  }

  private sessionKey(id: string): string {
    return `session:${this.crypto.hash('SESSION_HMAC_KEY', id).toString('hex')}`;
  }
  private validRandom(value: string | undefined): value is string {
    return !!value && /^[A-Za-z0-9_-]{43}$/.test(value);
  }

  newKeySecret(sessionId: string): string {
    if (!this.validRandom(sessionId)) throw new UnauthorizedException();
    const raw = randomBytes(32).toString('base64url');
    const issued = String(Date.now());
    const signature = this.crypto.hash('SESSION_HMAC_KEY', `key-cookie:${sessionId}:${raw}:${issued}`).toString('base64url');
    return `${raw}.${issued}.${signature}`;
  }

  keySecretDetails(sessionId: string | undefined, token: string | undefined): { raw: string } | null {
    if (!this.validRandom(sessionId) || !token) return null;
    const parts = token.split('.');
    if (parts.length !== 3 || !this.validRandom(parts[0]) || typeof parts[1] !== 'string' || !/^\d{13}$/.test(parts[1]) || !this.validRandom(parts[2])) return null;
    const issued = Number(parts[1]);
    if (issued > Date.now()) return null;
    const expected = this.crypto.hash('SESSION_HMAC_KEY', `key-cookie:${sessionId}:${parts[0]}:${parts[1]}`).toString('base64url');
    if (!timingSafeEqual(Buffer.from(parts[2]), Buffer.from(expected))) return null;
    return { raw: parts[0] };
  }

  ensureKeySecret(sessionId: string, token: string | undefined): { raw: string; token: string; issued: boolean } {
    const existing = this.keySecretDetails(sessionId, token);
    if (existing && token) return { raw: existing.raw, token, issued: false };
    const created = this.newKeySecret(sessionId);
    const details = this.keySecretDetails(sessionId, created);
    if (!details) throw new Error('Unable to create key cache secret');
    return { raw: details.raw, token: created, issued: true };
  }

  async enforceStartRateLimit(clientIp: string) {
    const ipHash = createHash('sha256').update(clientIp || 'unknown').digest('hex').slice(0, 32);
    const result = await this.redis.consumeRateLimit(`ratelimit:auth-start:${ipHash}`, 30, 60);
    if (!result.allowed) {
      throw new HttpException('로그인 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  async start(forceLogin = false): Promise<{ state: string; url: string }> {
    let stage: 'client-origin' | 'crypto-config' | 'kakao-config' | 'redis-state' = 'client-origin';
    try {
      this.origin();
      stage = 'crypto-config';
      this.crypto.validateKeys();
      const state = randomBytes(32).toString('base64url');
      stage = 'kakao-config';
      const url = this.kakao.authorizationUrl(state, forceLogin);
      stage = 'redis-state';
      await this.redis.setWithExpiry(`oauth:${createHash('sha256').update(state).digest('hex')}`, '1', 300);
      return { state, url };
    } catch (error) {
      console.error('[auth] Kakao login start failed', {
        stage,
        causeType: error instanceof Error ? error.name : 'unknown',
        ...(stage !== 'redis-state' && error instanceof Error ? { reason: error.message } : {})
      });
      throw error;
    }
  }

  async finish(state: string | undefined, cookie: string | undefined, code: string | undefined) {
    let stage: AuthFinishStage = 'oauth-state';
    try {
      if (!this.validRandom(state) || !this.validRandom(cookie) || !timingSafeEqual(Buffer.from(state), Buffer.from(cookie))) throw new UnauthorizedException();
      const stored = await this.redis.consume(`oauth:${createHash('sha256').update(state).digest('hex')}`);
      if (!stored || !code || code.length > 2048) throw new UnauthorizedException();

      stage = 'kakao-profile';
      const profile = await this.kakao.getProfile(code);
      const hash = this.crypto.hash('KAKAO_LOOKUP_HMAC_KEY', profile.id);

      stage = 'account-lookup';
      let result = await this.db.orm.select().from(users).where(eq(users.kakaoLookupHash, hash)).limit(1);
      let newAccount = false;
      if (!result[0]) {
        const id = randomUUID();
        const ref = this.crypto.hash('USER_REF_HMAC_KEY', id);
        stage = 'account-key';
        const material = await this.crypto.createKey({ kind: 'account', id });
        try {
          const aad = (field: string) => `account:${id}:users:${id}:${field}:1`;
          const recovery = this.crypto.wrapRecoveryKey(material.key, { kind: 'account', id }, 1);
          const subject = this.crypto.encrypt(material.key, profile.id, aad('kakao_subject'));
          const name = profile.nickname === null ? null : this.crypto.encrypt(material.key, profile.nickname, aad('display_name'));
          const email = profile.email === null ? null : this.crypto.encrypt(material.key, profile.email, aad('email'));
          stage = 'account-persist';
          await this.db.orm.transaction(async (tx) => {
            const created = await tx
              .insert(users)
              .values({ id, kakaoSubjectCipher: subject, kakaoLookupHash: hash, displayNameCipher: name, emailCipher: email, sessionUserRef: ref })
              .onConflictDoNothing({ target: users.kakaoLookupHash })
              .returning({ id: users.id });
            newAccount = created.length > 0;
            if (created.length)
              await tx.insert(userKeys).values({
                id: randomUUID(),
                userId: id,
                keyVersion: 1,
                kmsKeyRef: material.name,
                wrappedKey: material.wrapped,
                recoveryWrappedKey: recovery.wrapped,
                recoveryKeyFingerprint: recovery.fingerprint,
                status: 'active'
              });
          });
        } finally {
          material.key.fill(0);
        }
        stage = 'account-reload';
        result = await this.db.orm.select().from(users).where(eq(users.kakaoLookupHash, hash)).limit(1);
      }
      const account = result[0];
      if (!account || account.accountStatus !== 'active') throw new UnauthorizedException();
      const id = randomBytes(32).toString('base64url');
      const keySecret = this.newKeySecret(id);
      const now = Date.now();
      const session: Session = {
        userRef: account.sessionUserRef.toString('hex'),
        authVersion: String(account.authVersion),
        issuedAt: now,
        lastSeenAt: now,
        newAccount
      };
      stage = 'session-store';
      const sessionKey = this.sessionKey(id);
      await this.redis.setWithExpiry(sessionKey, session, SESSION_IDLE_SECONDS);
      await this.redis.registerUserSession(session.userRef, sessionKey, SESSION_IDLE_SECONDS);
      return { id, keySecret };
    } catch (error) {
      throw new AuthFinishError(stage, error);
    }
  }

  async createDemoSession(account: typeof users.$inferSelect) {
    const id = randomBytes(32).toString('base64url');
    const keySecret = this.newKeySecret(id);
    const now = Date.now();
    const session: Session = {
      userRef: account.sessionUserRef.toString('hex'),
      authVersion: String(account.authVersion),
      issuedAt: now,
      lastSeenAt: now,
      isDemo: true
    };
    const sessionKey = this.sessionKey(id);
    await this.redis.setWithExpiry(sessionKey, session, DEMO_SESSION_SECONDS);
    await this.redis.registerUserSession(session.userRef, sessionKey, DEMO_SESSION_SECONDS);
    return { id, keySecret, sessionKey };
  }

  async authenticate(id: string | undefined) {
    if (!this.validRandom(id)) throw new UnauthorizedException();
    const key = this.sessionKey(id);
    const raw = await this.redis.getJson<Session>(key);
    if (!raw) throw new UnauthorizedException();
    const session = typeof raw === 'string' ? (JSON.parse(raw) as Session) : (raw as Session);
    if (
      !session ||
      typeof session !== 'object' ||
      typeof session.userRef !== 'string' ||
      typeof session.authVersion !== 'string' ||
      !Number.isFinite(session.issuedAt) ||
      !Number.isFinite(session.lastSeenAt)
    )
      throw new UnauthorizedException();
    if (!/^[0-9a-f]{64}$/.test(session.userRef) || !/^\d+$/.test(session.authVersion)) throw new UnauthorizedException();
    const [user] = await this.db.orm
      .select()
      .from(users)
      .where(and(eq(users.sessionUserRef, Buffer.from(session.userRef, 'hex')), eq(users.accountStatus, 'active'), eq(users.authVersion, BigInt(session.authVersion))))
      .limit(1);
    if (!user) throw new UnauthorizedException();
    if (user.isDemo && user.demoExpiresAt && user.demoExpiresAt.getTime() <= Date.now()) throw new UnauthorizedException();
    const ttl = user.isDemo || session.isDemo ? DEMO_SESSION_SECONDS : SESSION_IDLE_SECONDS;
    const touched = await this.redis.touchSession(key, Date.now(), ttl);
    if (!touched) throw new UnauthorizedException();
    const refreshed = typeof touched === 'string' ? (JSON.parse(touched) as Session) : (touched as Session);
    if (!refreshed || refreshed.userRef !== session.userRef || refreshed.authVersion !== session.authVersion || refreshed.issuedAt !== session.issuedAt) throw new UnauthorizedException();
    return { id, key, user, userRef: session.userRef, newAccount: session.newAccount === true, isDemo: Boolean(user.isDemo) };
  }

  async me(authenticated: Awaited<ReturnType<AuthService['authenticate']>>, keySecret: string | undefined) {
    const { id, key, user, userRef } = authenticated;
    const keyDetails = this.keySecretDetails(id, keySecret);
    if (!keyDetails) throw new UnauthorizedException();
    const decryptedKeys = new Map<number, Buffer>();
    const readField = async (value: Buffer | null, field: string) => {
      if (!value) return null;
      const version = this.crypto.keyVersion(value);
      let accountKey = decryptedKeys.get(version);
      if (!accountKey) {
        const [record] = await this.db.orm
          .select()
          .from(userKeys)
          .where(and(eq(userKeys.userId, user.id), eq(userKeys.keyVersion, version)))
          .limit(1);
        if (!record) throw new Error('Account key is unavailable');
        accountKey = await this.keyCache.getKey({
          scope: { kind: 'account', id: user.id },
          sessionKey: key,
          userRef,
          version,
          secret: keyDetails.raw,
          kmsKeyRef: record.kmsKeyRef,
          wrappedKey: record.wrappedKey
        });
        decryptedKeys.set(version, accountKey);
      }
      return this.crypto.decrypt(accountKey, value, `account:${user.id}:users:${user.id}:${field}:${version}`);
    };
    try {
      const termsAccepted = Boolean(user.termsAgreedAt && user.privacyAgreedAt && user.termsVersion === CURRENT_TERMS_VERSION);
      return {
        id: user.id,
        displayName: await readField(user.displayNameCipher, 'display_name'),
        email: await readField(user.emailCipher, 'email'),
        termsAccepted,
        isDemo: Boolean(user.isDemo)
      };
    } finally {
      decryptedKeys.forEach((accountKey) => accountKey.fill(0));
    }
  }

  async acceptTerms(userId: string) {
    const now = new Date();
    await this.db.orm
      .update(users)
      .set({
        termsAgreedAt: now,
        privacyAgreedAt: now,
        termsVersion: CURRENT_TERMS_VERSION,
        updatedAt: now
      })
      .where(eq(users.id, userId));
    return { ok: true, termsAccepted: true };
  }

  async logout(id: string | undefined) {
    if (this.validRandom(id)) await this.redis.deleteSession(this.sessionKey(id));
  }

  async revokeAllSessions(userRef: string, fallbackSessionId?: string) {
    await this.redis.deleteAllUserSessions(userRef);
    if (this.validRandom(fallbackSessionId)) await this.redis.deleteSession(this.sessionKey(fallbackSessionId));
  }
}
