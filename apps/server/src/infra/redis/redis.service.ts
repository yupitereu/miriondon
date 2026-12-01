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

    await client.set(key, value);
    if (ttlSeconds) {
      await client.expire(key, ttlSeconds);
    }
  }

  async delete(key: string) {
    const client = this.getClient();
    if (!client) {
      throw new Error('Upstash Redis is not configured.');
    }

    await client.del(key);
  }
}
