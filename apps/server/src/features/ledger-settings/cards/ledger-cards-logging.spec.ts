import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CryptoService } from '../../../infra/crypto/crypto.service';
import type { DatabaseService } from '../../../infra/database/database.service';
import type { RedisService } from '../../../infra/redis/redis.service';
import type { AuthenticatedRequest } from '../../auth/session.guard';
import type { LedgerAccessService } from '../access/ledger-access.service';

import type { CardDiscoveryService } from './card-discovery.service';
import { LedgerCardsService } from './ledger-cards.service';

describe('card search diagnostic flow', () => {
  const original = { ...process.env };
  let directory: string;
  const contexts = new Map<string, unknown>();
  const setJson = jest.fn(async (key: string, value: unknown, _ttl: number) => {
    contexts.set(key, value);
  });
  const redis = {
    setJson,
    getJson: jest.fn(async (key: string) => contexts.get(key) ?? null),
    reserveCardSearch: jest.fn(async () => 'ok'),
    releaseCardSearch: jest.fn(async () => undefined)
  } as unknown as RedisService;
  const access = { resolve: jest.fn(async () => ({ key: Buffer.alloc(32) })) } as unknown as LedgerAccessService;
  const discovery = {
    find: jest.fn(async (_query: string, _existing: unknown, onCollected: (trace: unknown, status: 'completed') => Promise<void>) => {
      await onCollected({ searches: [], attempts: [], pages: [] }, 'completed');
      return [];
    })
  } as unknown as CardDiscoveryService;
  const service = new LedgerCardsService({} as DatabaseService, {} as CryptoService, redis, access, discovery);
  Object.defineProperty(service, 'findProducts', { value: jest.fn(async () => []) });
  Object.defineProperty(service, 'isInstitutionOnly', { value: jest.fn(async () => false) });
  const auth = { user: { id: 'user-1' } } as unknown as AuthenticatedRequest['authenticated'];

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'card-search-flow-'));
    process.env.CARD_SEARCH_LOG_DIR = directory;
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    process.env.NODE_ENV = 'test';
    contexts.clear();
  });
  afterEach(async () => {
    process.env = { ...original };
    jest.clearAllMocks();
    await rm(directory, { recursive: true, force: true });
  });

  it('links the local catalog and discovery logs via an expiring authorized context', async () => {
    const found = await service.search(auth, 'ledger-1', '테스트 카드', 'secret');
    if (!found.searchLogId) throw new Error('Missing search ID');
    expect(setJson).toHaveBeenCalledWith(`card-search:context:${found.searchLogId}`, { userId: 'user-1', ledgerId: 'ledger-1', query: '테스트 카드' }, 86400);
    await service.discover(auth, 'ledger-1', '테스트 카드', 'secret', found.searchLogId);
    const lines = (await readFile(join(directory, `${found.searchLogId}.jsonl`), 'utf8')).trim().split('\n');
    const events = lines.map((line) => JSON.parse(line));
    expect(events.map((event) => event.stage)).toEqual(['catalog_search', 'database_before_discovery', 'reservation', 'source_collection', 'discovery_result']);
    expect(lines.join('\n')).not.toContain('user-1');
    await expect(service.discover(auth, 'ledger-1', '다른 카드', 'secret', found.searchLogId)).rejects.toThrow('검색 기록');
    const other = { user: { id: 'user-2' } } as unknown as AuthenticatedRequest['authenticated'];
    await expect(service.discover(other, 'ledger-1', '테스트 카드', 'secret', found.searchLogId)).rejects.toThrow('검색 기록');
    contexts.clear();
    await expect(service.discover(auth, 'ledger-1', '테스트 카드', 'secret', found.searchLogId)).rejects.toThrow('검색 기록');
  });

  it('keeps catalog search available if Redis is unavailable', async () => {
    setJson.mockRejectedValueOnce(new Error('Redis unavailable'));
    const found = await service.search(auth, 'ledger-1', '테스트 카드', 'secret');
    expect(found).toEqual({ products: [], hasMore: false, institutionOnly: false });
  });
});
