import { ConfigService } from '@nestjs/config';
import { Redis } from '@upstash/redis';

import { RedisService } from './redis.service';

const mockEval = jest.fn();
jest.mock('@upstash/redis', () => ({ Redis: jest.fn().mockImplementation(() => ({ ping: jest.fn(), eval: mockEval })) }));

describe('RedisService credentials', () => {
  const createService = (values: Record<string, string>) => {
    const config = { get: (key: string) => values[key] } as ConfigService;
    return new RedisService(config);
  };

  beforeEach(() => jest.clearAllMocks());

  it('prefers the direct Upstash credentials over the legacy integration', async () => {
    const service = createService({
      UPSTASH_REDIS_REST_URL: 'https://new.example',
      UPSTASH_REDIS_REST_TOKEN: 'new-token',
      KV_REST_API_URL: 'https://old.example',
      KV_REST_API_TOKEN: 'old-token'
    });

    await service.ping();

    expect(Redis).toHaveBeenCalledWith({ url: 'https://new.example', token: 'new-token' });
  });

  it('does not mix an incomplete Upstash pair with legacy credentials', () => {
    const service = createService({ UPSTASH_REDIS_REST_URL: 'https://new.example', KV_REST_API_TOKEN: 'old-token' });

    expect(service.isConfigured()).toBe(false);
  });

  it('refreshes the cache index for 30 minutes even when one cache has a shorter lifetime', async () => {
    const service = createService({ UPSTASH_REDIS_REST_URL: 'https://new.example', UPSTASH_REDIS_REST_TOKEN: 'new-token' });
    const sessionKey = `session:${'a'.repeat(64)}`;
    const cacheKey = 'dek-account:example';
    await service.cacheSessionKey(sessionKey, cacheKey, 'encrypted', 100);
    expect(mockEval).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('EXPIRE', KEYS[3], tonumber(ARGV[3]))"),
      [sessionKey, cacheKey, `session-deks:${'a'.repeat(64)}`],
      [JSON.stringify('encrypted'), 100, 1800]
    );
  });

  it('rejects cache writes when the session is missing or expired', async () => {
    const service = createService({ UPSTASH_REDIS_REST_URL: 'https://new.example', UPSTASH_REDIS_REST_TOKEN: 'new-token' });
    mockEval.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    await expect(service.cacheSessionKey('session:example', 'dek-account:example', 'encrypted', 1800)).resolves.toBe(false);
    await expect(service.cacheSessionKey('session:example', 'dek-account:example', 'encrypted', 1800)).resolves.toBe(true);
    expect(mockEval.mock.calls[0]?.[0]).toContain("redis.call('PTTL', KEYS[1])");
  });

  it('applies global, per-user, and per-recipient delivery limits atomically', async () => {
    const service = createService({ UPSTASH_REDIS_REST_URL: 'https://new.example', UPSTASH_REDIS_REST_TOKEN: 'new-token' });
    mockEval.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    const userRef = 'a'.repeat(64);
    const recipientRef = 'b'.repeat(64);
    await expect(service.reserveInvitationDelivery(userRef, recipientRef)).resolves.toBe(true);
    await expect(service.reserveInvitationDelivery(userRef, recipientRef)).resolves.toBe(false);
    expect(mockEval).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('INCR', KEYS[i])"),
      ['invitation-rate:global', `invitation-rate:user:${userRef}`, `invitation-rate:recipient:${recipientRef}`],
      [100, 20, 3, 86400]
    );
    expect(mockEval.mock.calls[0]?.[0]).toContain("redis.call('EXPIRE', KEYS[i], tonumber(ARGV[4]))");
  });

  it('fails closed when the rate-limit service is unavailable', async () => {
    const service = createService({ UPSTASH_REDIS_REST_URL: 'https://new.example', UPSTASH_REDIS_REST_TOKEN: 'new-token' });
    mockEval.mockRejectedValueOnce(new Error('unavailable'));
    await expect(service.reserveInvitationDelivery('a'.repeat(64), 'b'.repeat(64))).rejects.toThrow('unavailable');
  });
});
