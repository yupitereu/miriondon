import { ConfigService } from '@nestjs/config';

import { RedisService } from '../redis/redis.service';

import { CryptoService } from './crypto.service';
import { DataKeyCacheService } from './data-key-cache.service';

describe('DataKeyCacheService', () => {
  const cached = new Map<string, string>();
  const redis = {
    getJson: jest.fn(async (key: string) => cached.get(key) ?? null),
    cacheSessionKey: jest.fn(async (_session: string, key: string, value: string, _ttl: number) => {
      cached.set(key, value);
      return true;
    })
  };
  const crypto = new CryptoService({ get: () => Buffer.alloc(32, 9).toString('base64') } as unknown as ConfigService);
  const owner = '11111111-1111-4111-8111-111111111111';
  const ledgerOne = '22222222-2222-4222-8222-222222222222';
  const ledgerTwo = '33333333-3333-4333-8333-333333333333';
  const unwrap = jest.spyOn(crypto, 'unwrap').mockImplementation(async (_name, _wrapped, scope) => Buffer.alloc(32, scope.kind === 'account' ? 1 : 2));
  const service = new DataKeyCacheService(redis as unknown as RedisService, crypto);
  const context = {
    sessionKey: `session:${'a'.repeat(64)}`,
    userRef: crypto.hash('USER_REF_HMAC_KEY', owner).toString('hex'),
    version: 1,
    secret: Buffer.alloc(32, 3).toString('base64url'),
    kmsKeyRef: 'kms-key',
    wrappedKey: Buffer.from('wrapped')
  };
  beforeEach(() => {
    cached.clear();
    jest.clearAllMocks();
  });

  it('separates account and ledger keys and reuses only the matching session cache', async () => {
    const account = { ...context, scope: { kind: 'account' as const, id: owner } };
    const ledger = { ...context, scope: { kind: 'ledger' as const, id: ledgerOne } };
    expect(await service.getKey(account)).toEqual(Buffer.alloc(32, 1));
    expect(await service.getKey(ledger)).toEqual(Buffer.alloc(32, 2));
    expect(await service.getKey(account)).toEqual(Buffer.alloc(32, 1));
    expect(await service.getKey(ledger)).toEqual(Buffer.alloc(32, 2));
    expect(unwrap).toHaveBeenCalledTimes(2);
    expect([...cached.keys()].some((key) => key.startsWith('dek-account:'))).toBe(true);
    expect([...cached.keys()].some((key) => key.startsWith('dek-ledger:'))).toBe(true);
    expect(redis.cacheSessionKey).toHaveBeenLastCalledWith(context.sessionKey, expect.any(String), expect.any(String), 1800);
  });

  it('uses a different cache for another session, ledger or cookie', async () => {
    const ledger = { ...context, scope: { kind: 'ledger' as const, id: ledgerOne } };
    await service.getKey(ledger);
    await service.getKey({ ...ledger, scope: { kind: 'ledger', id: ledgerTwo } });
    await service.getKey({ ...ledger, sessionKey: `session:${'c'.repeat(64)}` });
    await service.getKey({ ...ledger, secret: Buffer.alloc(32, 4).toString('base64url') });
    expect(unwrap).toHaveBeenCalledTimes(4);
    expect(cached.size).toBe(4);
    expect(redis.cacheSessionKey).toHaveBeenLastCalledWith(expect.any(String), expect.any(String), expect.any(String), 1800);
  });

  it('rejects a substituted cached ciphertext and invalid cache context', async () => {
    const ledger = { ...context, scope: { kind: 'ledger' as const, id: ledgerOne } };
    await service.getKey(ledger);
    const [entry] = cached.entries();
    if (!entry) throw new Error('캐시된 키가 없습니다.');
    const [key, value] = entry;
    cached.set(key, Buffer.from(value, 'base64').subarray(0, 20).toString('base64'));
    await expect(service.getKey(ledger)).rejects.toThrow();
    await expect(service.getKey({ ...ledger, scope: { kind: 'account', id: ledgerOne } })).rejects.toThrow('Account scope');
  });

  it('does not cache or return a key if the session expires during KMS access', async () => {
    const plaintext = Buffer.alloc(32, 2);
    unwrap.mockResolvedValueOnce(plaintext);
    redis.cacheSessionKey.mockResolvedValueOnce(false);
    await expect(service.getKey({ ...context, scope: { kind: 'ledger', id: ledgerOne } })).rejects.toThrow();
    expect(plaintext.equals(Buffer.alloc(32))).toBe(true);
  });
});
