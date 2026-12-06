import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from '@upstash/redis';

export const DATA_KEY_CACHE_IDLE_SECONDS = 30 * 60;

type RedisCredentials = {
  url?: string;
  token?: string;
};

@Injectable()
export class RedisService {
  constructor(private readonly configService: ConfigService) {}

  private client: Redis | null = null;

  private getCredentials(): RedisCredentials {
    const read = (key: string) => this.configService.get<string>(key)?.trim() ?? process.env[key]?.trim();
    const url = read('UPSTASH_REDIS_REST_URL');
    const token = read('UPSTASH_REDIS_REST_TOKEN');

    if (url || token) {
      return { url, token };
    }

    return { url: read('KV_REST_API_URL'), token: read('KV_REST_API_TOKEN') };
  }

  private createClient() {
    const { url, token } = this.getCredentials();
    if (!url || !token) {
      return null;
    }

    return new Redis({ url, token });
  }

  private getClient() {
    if (!this.client) {
      this.client = this.createClient();
    }

    return this.client;
  }

  isConfigured() {
    const { url, token } = this.getCredentials();
    return Boolean(url && token);
  }

  async ping() {
    const client = this.getClient();
    if (!client) {
      throw new Error('Upstash Redis is not configured.');
    }

    await client.ping();
    return true;
  }

  async getJson<T>(key: string): Promise<T | null> {
    const client = this.getClient();
    if (!client) {
      throw new Error('Upstash Redis is not configured.');
    }

    return client.get<T>(key);
  }

  async setJson<T>(key: string, value: T, ttlSeconds?: number) {
    const client = this.getClient();
    if (!client) {
      throw new Error('Upstash Redis is not configured.');
    }

    if (ttlSeconds) {
      await client.set(key, value, { ex: ttlSeconds });
    } else {
      await client.set(key, value);
    }
  }

  async setWithExpiry(key: string, value: unknown, ttlSeconds: number) {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    await client.set(key, value, { ex: ttlSeconds });
  }

  async consume<T>(key: string): Promise<T | null> {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    return client.getdel<T>(key);
  }

  async reserveInvitationDelivery(userRef: string, recipientRef: string): Promise<boolean> {
    if (!/^[0-9a-f]{64}$/.test(userRef) || !/^[0-9a-f]{64}$/.test(recipientRef)) throw new Error('Invalid invitation rate identity');
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    const result = await client.eval<[number, number, number, number], number>(
      `for i = 1, 3 do
  if tonumber(redis.call('GET', KEYS[i]) or '0') >= tonumber(ARGV[i]) then return 0 end
end
for i = 1, 3 do
  local count = redis.call('INCR', KEYS[i])
  if count == 1 then redis.call('EXPIRE', KEYS[i], tonumber(ARGV[4])) end
end
return 1`,
      ['invitation-rate:global', `invitation-rate:user:${userRef}`, `invitation-rate:recipient:${recipientRef}`],
      [100, 20, 3, 86400]
    );
    return result === 1;
  }

  async touchSession(key: string, now: number, idleSeconds: number): Promise<unknown> {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    return client.eval<[number, number], unknown>(
      `local value = redis.call('GET', KEYS[1])
if not value then return nil end
local session = cjson.decode(value)
session.absoluteExpiresAt = nil
session.lastSeenAt = tonumber(ARGV[1])
local updated = cjson.encode(session)
redis.call('SET', KEYS[1], updated, 'EX', tonumber(ARGV[2]))
return updated`,
      [key],
      [now, idleSeconds]
    );
  }

  async cacheSessionKey(sessionKey: string, cacheKey: string, value: string, ttlSeconds: number) {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    const indexKey = `session-deks:${sessionKey.slice(8)}`;
    const stored = await client.eval<[string, number, number], number>(
      `local sessionTtl = redis.call('PTTL', KEYS[1])
if sessionTtl <= 0 then return 0 end
redis.call('SET', KEYS[2], ARGV[1], 'PX', math.min(sessionTtl, tonumber(ARGV[2]) * 1000))
redis.call('SADD', KEYS[3], KEYS[2])
redis.call('EXPIRE', KEYS[3], tonumber(ARGV[3]))
return 1`,
      [sessionKey, cacheKey, indexKey],
      [JSON.stringify(value), ttlSeconds, DATA_KEY_CACHE_IDLE_SECONDS]
    );
    return stored === 1;
  }

  async deleteSession(sessionKey: string) {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    const indexKey = `session-deks:${sessionKey.slice(8)}`;
    await client.eval<[], number>(
      `redis.call('DEL', KEYS[1])
local cached = redis.call('SMEMBERS', KEYS[2])
for _, key in ipairs(cached) do redis.call('DEL', key) end
redis.call('DEL', KEYS[2])
return 1`,
      [sessionKey, indexKey],
      []
    );
  }

  async delete(key: string) {
    const client = this.getClient();
    if (!client) {
      throw new Error('Upstash Redis is not configured.');
    }

    await client.del(key);
  }
}
