import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from '@upstash/redis';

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

  async touchSession(key: string, now: number, idleSeconds: number): Promise<unknown> {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    return client.eval<[number, number], unknown>(
      `local value = redis.call('GET', KEYS[1])
if not value then return nil end
local session = cjson.decode(value)
local ttl = math.min(tonumber(ARGV[2]), math.floor((session.absoluteExpiresAt - tonumber(ARGV[1])) / 1000))
if ttl <= 0 then redis.call('DEL', KEYS[1]); return nil end
session.lastSeenAt = tonumber(ARGV[1])
local updated = cjson.encode(session)
redis.call('SET', KEYS[1], updated, 'EX', ttl)
return updated`,
      [key],
      [now, idleSeconds]
    );
  }

  async cacheSessionKey(sessionKey: string, cacheKey: string, value: string, ttlSeconds: number) {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    const indexKey = `session-deks:${sessionKey.slice(8)}`;
    await client.eval<[string, number], number>(
      `if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
redis.call('SET', KEYS[2], ARGV[1], 'EX', tonumber(ARGV[2]))
redis.call('SADD', KEYS[3], KEYS[2])
redis.call('EXPIRE', KEYS[3], 28800)
return 1`,
      [sessionKey, cacheKey, indexKey],
      [JSON.stringify(value), ttlSeconds]
    );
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
