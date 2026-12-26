import { ConfigService } from '@nestjs/config';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DataKeyCacheService } from '../../infra/crypto/data-key-cache.service';
import { DatabaseService } from '../../infra/database/database.service';
import { RedisService } from '../../infra/redis/redis.service';

import { AuthService } from './auth.service';
import { KakaoService } from './kakao.service';

describe('AuthService', () => {
  const limit = jest.fn();
  const where = jest.fn(() => ({ limit }));
  const select = jest.fn(() => ({ from: () => ({ where }) }));
  const insertValues = jest.fn();
  const insert = jest.fn(() => ({ values: insertValues }));
  const transaction = jest.fn();
  const db = { orm: { select, insert, transaction } };
  const redis = {
    setWithExpiry: jest.fn(),
    consume: jest.fn(),
    getJson: jest.fn(),
    touchSession: jest.fn(),
    deleteSession: jest.fn(),
    registerUserSession: jest.fn(),
    deleteAllUserSessions: jest.fn()
  };
  const crypto = {
    validateKeys: jest.fn(),
    hash: jest.fn(() => Buffer.alloc(32, 1)),
    createKey: jest.fn(),
    wrapRecoveryKey: jest.fn(() => ({ wrapped: Buffer.from('recovery'), fingerprint: 'a'.repeat(64) })),
    encrypt: jest.fn(() => Buffer.from('encrypted'))
  };
  const keyCache = { getKey: jest.fn() };
  const kakao = { authorizationUrl: jest.fn(() => 'https://kauth.kakao.com/oauth/authorize'), getProfile: jest.fn() };
  const config = { get: (key: string) => (key === 'CLIENT_ORIGIN' ? 'http://localhost:4000' : undefined) } as ConfigService;
  const service = new AuthService(
    db as unknown as DatabaseService,
    redis as unknown as RedisService,
    crypto as unknown as CryptoService,
    keyCache as unknown as DataKeyCacheService,
    kakao as unknown as KakaoService,
    config
  );
  beforeEach(() => jest.clearAllMocks());

  it('stores a unique one-use state for five minutes before redirecting', async () => {
    const result = await service.start();
    expect(result.state).toHaveLength(43);
    expect(redis.setWithExpiry).toHaveBeenCalledWith(expect.stringMatching(/^oauth:[a-f0-9]{64}$/), '1', 300);
    expect(kakao.authorizationUrl).toHaveBeenCalledWith(result.state, false);
  });

  it('rejects a state from another browser without calling Kakao', async () => {
    await expect(service.finish('A'.repeat(43), 'B'.repeat(43), 'code')).rejects.toThrow();
    expect(redis.consume).not.toHaveBeenCalled();
    expect(kakao.getProfile).not.toHaveBeenCalled();
  });

  it('rejects expired or replayed state without calling Kakao', async () => {
    redis.consume.mockResolvedValue(null);
    await expect(service.finish('A'.repeat(43), 'A'.repeat(43), 'code')).rejects.toThrow();
    expect(kakao.getProfile).not.toHaveBeenCalled();
  });

  it('rejects a missing session before reading user data', async () => {
    redis.getJson.mockResolvedValue(null);
    await expect(service.authenticate('A'.repeat(43))).rejects.toThrow();
    expect(select).not.toHaveBeenCalled();
  });

  it('refreshes an active legacy session older than 30 days without its old absolute deadline', async () => {
    const session = { userRef: '01'.repeat(32), authVersion: '1', issuedAt: Date.now() - 40 * 86400000, lastSeenAt: Date.now() - 86400000, absoluteExpiresAt: Date.now() - 10 * 86400000 };
    redis.getJson.mockResolvedValue(session);
    redis.touchSession.mockResolvedValue({ userRef: session.userRef, authVersion: session.authVersion, issuedAt: session.issuedAt, lastSeenAt: Date.now() });
    limit.mockResolvedValueOnce([{ id: 'user' }]);
    await expect(service.authenticate('A'.repeat(43))).resolves.toMatchObject({ user: { id: 'user' } });
    expect(redis.touchSession).toHaveBeenCalledWith(expect.stringMatching(/^session:/), expect.any(Number), 604800);
  });

  it('does not refresh a session for a locked or invalidated account', async () => {
    redis.getJson.mockResolvedValue({ userRef: '01'.repeat(32), authVersion: '1', issuedAt: Date.now(), lastSeenAt: Date.now() });
    limit.mockResolvedValueOnce([]);
    await expect(service.authenticate('A'.repeat(43))).rejects.toThrow();
    expect(redis.touchSession).not.toHaveBeenCalled();
  });

  it('rejects invalid session timestamps without refreshing it', async () => {
    redis.getJson.mockResolvedValue({ userRef: '01'.repeat(32), authVersion: '1', issuedAt: 'invalid', lastSeenAt: Date.now() });
    await expect(service.authenticate('A'.repeat(43))).rejects.toThrow();
    expect(select).not.toHaveBeenCalled();
    expect(redis.touchSession).not.toHaveBeenCalled();
  });

  it('rejects a session revoked between validation and refresh', async () => {
    redis.getJson.mockResolvedValue({ userRef: '01'.repeat(32), authVersion: '1', issuedAt: Date.now(), lastSeenAt: Date.now() });
    limit.mockResolvedValueOnce([{ id: 'user' }]);
    redis.touchSession.mockResolvedValue(null);
    await expect(service.authenticate('A'.repeat(43))).rejects.toThrow();
  });

  it('creates an encrypted account and key atomically for a new Kakao member', async () => {
    const account = { id: 'test-id', sessionUserRef: Buffer.alloc(32, 1), authVersion: 1n, accountStatus: 'active' };
    redis.consume.mockResolvedValue('1');
    kakao.getProfile.mockResolvedValue({ id: '123456789', nickname: '가명', email: null });
    limit.mockResolvedValueOnce([]).mockResolvedValueOnce([account]);
    const plaintext = Buffer.alloc(32, 3);
    crypto.createKey.mockResolvedValue({ key: plaintext, wrapped: Buffer.from('wrapped'), name: 'kms-key' });
    insertValues.mockReturnValueOnce({ onConflictDoNothing: () => ({ returning: async () => [{ id: 'test-id' }] }) }).mockResolvedValueOnce(undefined);
    transaction.mockImplementation(async (fn: (client: { insert: jest.Mock }) => Promise<void>) => fn({ insert }));
    const session = await service.finish('A'.repeat(43), 'A'.repeat(43), 'code');
    expect(crypto.wrapRecoveryKey).toHaveBeenCalledWith(plaintext, expect.objectContaining({ kind: 'account' }), 1);
    expect(insert).toHaveBeenCalledTimes(2);
    expect(redis.setWithExpiry).toHaveBeenCalledWith(expect.stringMatching(/^session:/), expect.objectContaining({ authVersion: '1' }), 604800);
    expect(session.id).toHaveLength(43);
    expect(plaintext.equals(Buffer.alloc(32))).toBe(true);
  });

  it('does not create an account when a recovery copy cannot be made', async () => {
    redis.consume.mockResolvedValue('1');
    kakao.getProfile.mockResolvedValue({ id: '123', nickname: null, email: null });
    limit.mockResolvedValueOnce([]);
    const plaintext = Buffer.alloc(32, 5);
    crypto.createKey.mockResolvedValue({ key: plaintext, wrapped: Buffer.from('wrapped'), name: 'kms-key' });
    crypto.wrapRecoveryKey.mockImplementationOnce(() => {
      throw new Error('Recovery key unavailable');
    });
    await expect(service.finish('A'.repeat(43), 'A'.repeat(43), 'code')).rejects.toThrow('Recovery key unavailable');
    expect(transaction).not.toHaveBeenCalled();
    expect(plaintext.equals(Buffer.alloc(32))).toBe(true);
  });

  it('does not issue a session for a locked account', async () => {
    redis.consume.mockResolvedValue('1');
    kakao.getProfile.mockResolvedValue({ id: '123', nickname: null, email: null });
    limit.mockResolvedValueOnce([{ accountStatus: 'locked' }]);
    await expect(service.finish('A'.repeat(43), 'A'.repeat(43), 'code')).rejects.toThrow();
    expect(redis.setWithExpiry).not.toHaveBeenCalled();
  });

  it('keeps the cache cookie valid beyond eight hours while binding it to its session', () => {
    const realCrypto = new CryptoService({ get: () => Buffer.alloc(32, 7).toString('base64') } as unknown as ConfigService);
    const actual = new AuthService(
      db as unknown as DatabaseService,
      redis as unknown as RedisService,
      realCrypto,
      keyCache as unknown as DataKeyCacheService,
      kakao as unknown as KakaoService,
      config
    );
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const token = actual.newKeySecret('A'.repeat(43));
      expect(actual.keySecretDetails('A'.repeat(43), token)).not.toBeNull();
      expect(actual.keySecretDetails('B'.repeat(43), token)).toBeNull();
      const reused = actual.ensureKeySecret('A'.repeat(43), token);
      expect(reused).toEqual({ raw: token.split('.')[0], token, issued: false });
      const replaced = actual.ensureKeySecret('B'.repeat(43), token);
      expect(replaced.issued).toBe(true);
      expect(actual.keySecretDetails('B'.repeat(43), replaced.token)?.raw).toBe(replaced.raw);
      jest.setSystemTime(new Date('2026-01-01T08:00:00Z'));
      expect(actual.keySecretDetails('A'.repeat(43), token)).not.toBeNull();
      jest.setSystemTime(new Date('2025-12-31T23:59:59Z'));
      expect(actual.keySecretDetails('A'.repeat(43), token)).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('removes the session and its key cache when logging out', async () => {
    await service.logout('A'.repeat(43));
    expect(redis.deleteSession).toHaveBeenCalledWith(expect.stringMatching(/^session:[a-f0-9]{64}$/));
  });
});
