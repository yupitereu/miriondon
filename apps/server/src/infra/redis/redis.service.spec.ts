import { ConfigService } from '@nestjs/config';
import { Redis } from '@upstash/redis';

import { RedisService } from './redis.service';

jest.mock('@upstash/redis', () => ({ Redis: jest.fn().mockImplementation(() => ({ ping: jest.fn() })) }));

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
});
