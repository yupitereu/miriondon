import { randomBytes, randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';

import { CryptoService } from '../../infra/crypto/crypto.service';

import { AiImportService } from './ai-import.service';
import type { AiModelDraftItem } from './ai.dto';

const mockWorkers: Promise<void>[] = [];
jest.mock('@vercel/functions', () => ({ waitUntil: (work: Promise<void>) => mockWorkers.push(work) }));

it('1,000건 중 실패한 묶음만 재개하고 전부 완료됐을 때 한 번만 검증·차감한다', async () => {
  const data = new Map<string, unknown>();
  const redis = {
    getJson: async (k: string) => data.get(k),
    setWithExpiry: async (k: string, v: unknown) => data.set(k, v),
    claimImport: async (k: string, v: string) => {
      if (data.has(k)) return false;
      data.set(k, v);
      return true;
    },
    releaseImport: async (k: string) => data.delete(k)
  };
  const key = randomBytes(32);
  const config = new ConfigService({ OPENAI_API_KEY: 'test' });
  const credits = { assertHasAvailableCredits: jest.fn(), consumeCredits: jest.fn().mockResolvedValue({ creditsUsed: 12, remainingCredits: 30 }) };
  const tools = {
    loadBaseContext: async () => ({ today: '2026-12-01', categories: ['생활'], members: [{ name: '나' }], cards: [], assets: [{ name: '통장' }], myMemberName: '나' }),
    resolveDrafts: jest.fn(async (_ledger: string, _key: Buffer, _member: string, raw: AiModelDraftItem[]) =>
      raw.map((d) => ({ ...d, missingFields: d.paymentMethodName === '별칭' ? ['asset'] : [] }))
    )
  };
  const service = new AiImportService(
    config,
    new CryptoService(config),
    redis as never,
    { resolve: async () => ({ row: { memberId: 'one' }, key: Buffer.from(key), nameVersion: 1 }) } as never,
    tools as never,
    credits as never,
    { enforceRateLimit: jest.fn() } as never
  );
  const attempts = new Map<number, number>();
  let active = 0,
    peak = 0;
  const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_, init) => {
    const rows: { id: number; amount: number }[] = JSON.parse(JSON.parse(String(init?.body)).input[1].content).rows;
    const first = rows[0]!.amount;
    attempts.set(first, (attempts.get(first) ?? 0) + 1);
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    if (first === 51 && attempts.get(first)! <= 2) return new Response(null, { status: 503 });
    const items = rows.map(({ id }) => ({ id, category: 0, method: 0, member: 0, performance: null, reason: null })).reverse();
    return new Response(JSON.stringify({ status: 'completed', usage: { input_tokens: 100, output_tokens: 10 }, output: [{ type: 'message', content: [{ text: JSON.stringify({ items }) }] }] }));
  });
  try {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ date: '2026-12-10', title: '가맹점' + i, amount: i + 1, cardDiscount: 0, cardPoints: null }));
    const args = [{ user: { id: 'u' } } as never, 'ledger', 'secret', randomUUID()] as const;
    const initial = await service.run(...args, { request: '지출 추출', rows, cancelled: 0 });
    expect(initial.importJob?.total).toBe(1000);
    await mockWorkers.shift();
    expect((await service.run(...args)).importJob).toMatchObject({ completed: 100, status: 'failed' });
    expect(credits.consumeCredits).not.toHaveBeenCalled();
    expect(JSON.stringify([...data.values()])).not.toContain('가맹점');
    await service.run(...args, undefined, true);
    await mockWorkers.shift();
    const result = await service.run(...args);
    expect(result.drafts?.map((d) => d.amount)).toEqual(rows.map((r) => r.amount));
    expect(peak).toBe(3);
    expect(fetch).toHaveBeenCalledTimes(22);
    expect(attempts.get(51)).toBe(3);
    expect(tools.resolveDrafts).toHaveBeenCalledTimes(1);
    expect(credits.consumeCredits).toHaveBeenCalledTimes(1);
    expect(credits.consumeCredits).toHaveBeenCalledWith(expect.objectContaining({ usage: expect.objectContaining({ inputTokens: 2000, outputTokens: 200 }) }));
    await expect(service.run({ user: { id: 'other' } } as never, 'ledger', 'secret', args[3])).rejects.toThrow('만료');
    const follow = [args[0], args[1], args[2], randomUUID()] as const;
    const income = rows.slice(0, 36).map((r, i) => ({ ...r, date: '', recurringDay: 10, income: { payer: '회사', type: '이자소득', account: i % 18 === 0 ? '별칭' : '통장' } }));
    await service.run(...follow, { request: '고정 수입 등록', rows: income, cancelled: 0 });
    await mockWorkers.shift();
    const before = await service.run(...follow);
    expect(before.needsInput).toBe(true);
    await service.run(...follow, undefined, false, '별칭은 통장과 같아');
    await mockWorkers.shift();
    const after = await service.run(...follow);
    expect(JSON.parse(JSON.parse(String(fetch.mock.calls.at(-1)?.[1]?.body)).input[1].content).rows.map((r: { amount: number }) => r.amount)).toEqual([1, 19]);
    expect(after.needsInput).toBe(false);
    expect(after.drafts?.map((d) => d.id)).toEqual(before.drafts?.map((d) => d.id));
    expect(after.drafts?.[18]).toMatchObject({ kind: 'income', incomeType: 'interest', amount: 19, recurring: { day: 10 }, paymentMethodName: '통장' });
  } finally {
    fetch.mockRestore();
  }
});
