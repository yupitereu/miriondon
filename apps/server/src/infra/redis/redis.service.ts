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

  async reserveCardSearch(userHash: string, queryHash: string, token: string): Promise<'ok' | 'busy' | 'limit'> {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    const result = await client.eval<[string, number, number, number, number], number>(
      `if redis.call('EXISTS', KEYS[3]) == 1 then return 2 end
if tonumber(redis.call('GET', KEYS[1]) or '0') >= tonumber(ARGV[2]) or tonumber(redis.call('GET', KEYS[2]) or '0') >= tonumber(ARGV[3]) then return 0 end
redis.call('SET', KEYS[3], ARGV[1], 'EX', tonumber(ARGV[5]))
for i = 1, 2 do
  local count = redis.call('INCR', KEYS[i])
  if count == 1 then redis.call('EXPIRE', KEYS[i], tonumber(ARGV[4])) end
end
return 1`,
      ['card-search:global', `card-search:user:${userHash}`, `card-search:query:${queryHash}`],
      [token, 300, 20, 3600, 300]
    );
    return result === 1 ? 'ok' : result === 2 ? 'busy' : 'limit';
  }

  async claimImport(key: string, token: string) {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    return (await client.set(key, token, { nx: true, ex: 285 })) === 'OK';
  }

  async releaseImport(key: string, token: string) {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    await client.eval<[string], number>(`if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`, [key], [token]);
  }

  async releaseCardSearch(queryHash: string, token: string) {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    await client.eval<[string], number>(`if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`, [`card-search:query:${queryHash}`], [token]);
  }

  async reserveCardSourceRequest(issuer: string, token: string): Promise<number> {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    return client.eval<[string, number, number, number], number>(
      `local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
local next = tonumber(redis.call('GET', KEYS[2]) or '0')
if now < next then return next - now end
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return math.max(1, tonumber(oldest[2]) - now)
end
redis.call('ZADD', KEYS[1], now + tonumber(ARGV[4]), ARGV[1])
redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[4]))
redis.call('SET', KEYS[2], now + tonumber(ARGV[3]), 'PX', tonumber(ARGV[3]))
return 0`,
      [`card-source:active:${issuer}`, `card-source:next:${issuer}`],
      [token, 2, 1000, 30000]
    );
  }

  async releaseCardSourceRequest(issuer: string, token: string) {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    await client.zrem(`card-source:active:${issuer}`, token);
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

  async registerUserSession(userRef: string, sessionKey: string, ttlSeconds: number) {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    const indexKey = `user-sessions:${userRef}`;
    await client.eval<[string, number], number>(
      `redis.call('SADD', KEYS[1], ARGV[1])
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
return 1`,
      [indexKey],
      [sessionKey, ttlSeconds]
    );
  }

  async deleteAllUserSessions(userRef: string) {
    const client = this.getClient();
    if (!client) throw new Error('Upstash Redis is not configured.');
    const indexKey = `user-sessions:${userRef}`;
    await client.eval<[], number>(
      `local sessions = redis.call('SMEMBERS', KEYS[1])
for _, sessionKey in ipairs(sessions) do
  redis.call('DEL', sessionKey)
  local dekIndex = 'session-deks:' .. string.sub(sessionKey, 9)
  local cached = redis.call('SMEMBERS', dekIndex)
  for _, dekKey in ipairs(cached) do redis.call('DEL', dekKey) end
  redis.call('DEL', dekIndex)
end
redis.call('DEL', KEYS[1])
return 1`,
      [indexKey],
      []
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

  async clearLedgerKeys(ledgerId: string) {
    const client = this.getClient();
    if (!client) throw new Error('Redis 미설정');
    let cursor = '0';
    do {
      const [next, keys] = await client.scan(cursor, { match: 'dek-ledger:*:*:' + ledgerId + ':*', count: 200 });
      if (keys.length) await client.del(...keys);
      cursor = String(next);
    } while (cursor !== '0');
  }

  async consumeRateLimit(key: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; count: number }> {
    const client = this.getClient();
    if (!client) {
      throw new Error('Upstash Redis is not configured.');
    }

    const count = await client.eval<[number], number>(
      `local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1])) end
return count`,
      [key],
      [windowSeconds]
    );
    return { allowed: count <= limit, count };
  }

  async delete(key: string) {
    const client = this.getClient();
    if (!client) {
      throw new Error('Upstash Redis is not configured.');
    }

    await client.del(key);
  }
}
