import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Logger } from '@nestjs/common';

import { writeCardSearchLog } from './card-search-log';

describe('card search diagnostic logs', () => {
  const original = { ...process.env };
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'card-search-log-'));
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    process.env.NODE_ENV = 'test';
    process.env.CARD_SEARCH_LOG_DIR = directory;
  });
  afterEach(async () => {
    process.env = { ...original };
    jest.restoreAllMocks();
    await rm(directory, { recursive: true, force: true });
  });

  it('appends detailed stages to one local file', async () => {
    await writeCardSearchLog('test-id', 'catalog_search', 'completed', { query: '카드', products: [] });
    await writeCardSearchLog('test-id', 'source_collection', 'failed', { response: '원문' });
    const records = (await readFile(join(directory, 'test-id.jsonl'), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(records).toEqual([
      expect.objectContaining({ searchLogId: 'test-id', stage: 'catalog_search', result: { query: '카드', products: [] } }),
      expect.objectContaining({ searchLogId: 'test-id', stage: 'source_collection', status: 'failed', result: { response: '원문' } })
    ]);
  });

  it('omits details in production even when debugging is enabled', async () => {
    process.env.VERCEL = '1';
    process.env.VERCEL_ENV = 'production';
    process.env.CARD_SEARCH_DEBUG_LOG = 'true';
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    await writeCardSearchLog('test-id', 'source_collection', 'completed', { response: '원문' });
    expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toMatchObject({ searchLogId: 'test-id', stage: 'source_collection', status: 'completed' });
    expect(String(log.mock.calls[0]?.[0])).not.toContain('원문');
  });

  it('allows explicitly enabled detail logs in preview', async () => {
    process.env.VERCEL = '1';
    process.env.VERCEL_ENV = 'preview';
    process.env.NODE_ENV = 'production';
    process.env.CARD_SEARCH_DEBUG_LOG = 'true';
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    await writeCardSearchLog('test-id', 'source_collection', 'completed', { response: '원문' });
    expect(JSON.parse(String(log.mock.calls[0]?.[0])).result).toEqual({ response: '원문' });
  });

  it('does not interrupt a search if its local log cannot be written', async () => {
    const file = join(directory, 'not-a-directory');
    await writeFile(file, 'test');
    process.env.CARD_SEARCH_LOG_DIR = file;
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await expect(writeCardSearchLog('test-id', 'source_collection', 'failed', {})).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
