import { HttpException, HttpStatus } from '@nestjs/common';

import { AiCreditsService, calculateAiCreditCost } from './ai-credits.service';

describe('calculateAiCreditCost', () => {
  it('calculates 1 credit minimum for small usage', () => {
    expect(calculateAiCreditCost({ inputTokens: 100, cachedInputTokens: 0, outputTokens: 20 })).toBe(1);
    expect(calculateAiCreditCost({ inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 })).toBe(1);
  });

  it('weights cached input at 0.1x and output at 5x per 3000 weighted tokens', () => {
    // uncached=1000, cached=5000 (500 weighted), output=400 (2000 weighted) => 3500 => ceil(3500/3000) = 2
    expect(calculateAiCreditCost({ inputTokens: 6000, cachedInputTokens: 5000, outputTokens: 400 })).toBe(2);
    // uncached=3356, cached=5030 (503 weighted), output=2012 (10060 weighted) => 13919 => ceil(13919/3000) = 5
    expect(calculateAiCreditCost({ inputTokens: 8386, cachedInputTokens: 5030, outputTokens: 2012 })).toBe(5);
  });
});

describe('AiCreditsService', () => {
  const periodStart = new Date('2026-12-01T00:00:00Z');
  const futureSoon = new Date('2026-12-20T00:00:00Z');
  const futureLater = new Date('2026-12-28T00:00:00Z');
  const expired = new Date('2025-01-01T00:00:00Z');

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-16T00:00:00Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('throws 402 Payment Required when no eligible credits remain', async () => {
    const selectMock = jest
      .fn()
      .mockReturnValueOnce({ from: () => ({ where: () => ({ limit: async () => [{ status: 'free', periodStart: null }] }) }) })
      .mockReturnValueOnce({
        from: () => ({
          where: async () => [
            { id: 'g-exp', kind: 'event', remaining: 50n, refundReserved: 0n, expiresAt: expired, createdAt: periodStart },
            { id: 'g-pur', kind: 'purchased', remaining: 10n, refundReserved: 10n, expiresAt: null, createdAt: periodStart }
          ]
        })
      });

    const service = new AiCreditsService({ orm: { select: selectMock } } as never, { hash: jest.fn() } as never);
    await expect(service.assertHasAvailableCredits('ledger-1')).rejects.toThrow(HttpException);
    try {
      const selectMock2 = jest
        .fn()
        .mockReturnValueOnce({ from: () => ({ where: () => ({ limit: async () => [] }) }) })
        .mockReturnValueOnce({ from: () => ({ where: async () => [] }) });
      const service2 = new AiCreditsService({ orm: { select: selectMock2 } } as never, { hash: jest.fn() } as never);
      await service2.assertHasAvailableCredits('ledger-1');
    } catch (error) {
      expect((error as HttpException).getStatus()).toBe(HttpStatus.PAYMENT_REQUIRED);
    }
  });

  it.each([
    { nextBillingDate: '2026-12-19', monthlyExpiry: null, order: ['g-monthly', 'g-event-soon', 'g-event-late'] },
    { nextBillingDate: '2026-12-25', monthlyExpiry: null, order: ['g-event-soon', 'g-monthly', 'g-event-late'] },
    { nextBillingDate: '2026-12-30', monthlyExpiry: futureLater, order: ['g-event-soon', 'g-event-late', 'g-monthly'] },
    { nextBillingDate: '2026-12-30', monthlyExpiry: new Date('2026-12-18T00:00:00Z'), order: ['g-monthly', 'g-event-soon', 'g-event-late'] }
  ])('debits by expiry before non-expiring credits ($nextBillingDate, $monthlyExpiry)', async ({ nextBillingDate, monthlyExpiry, order }) => {
    const updatedGrants: Array<{ remaining: bigint }> = [];
    const insertedEvents: Array<{ grantId: string; amount: bigint; kind: string }> = [];

    const grants = [
      { id: 'g-purchased', kind: 'purchased', remaining: 10n, refundReserved: 8n, expiresAt: null, subscriptionPeriodStart: null, createdAt: periodStart }, // usable: 2
      { id: 'g-monthly', kind: 'monthly', remaining: 2n, refundReserved: 0n, expiresAt: monthlyExpiry, subscriptionPeriodStart: periodStart, createdAt: periodStart }, // usable: 2
      { id: 'g-event-late', kind: 'event', remaining: 1n, refundReserved: 0n, expiresAt: futureLater, subscriptionPeriodStart: null, createdAt: periodStart }, // usable: 1
      { id: 'g-event-soon', kind: 'event', remaining: 1n, refundReserved: 0n, expiresAt: futureSoon, subscriptionPeriodStart: null, createdAt: periodStart } // usable: 1
    ];

    let selectCall = 0;
    const tx = {
      select: jest.fn(() => ({
        from: () => ({
          where: () => ({
            for: async () => {
              selectCall += 1;
              return selectCall === 1 ? [{ status: 'paid', periodStart, nextBillingDate }] : grants;
            }
          })
        })
      })),
      insert: jest.fn(() => ({
        values: async (val: Record<string, unknown>) => {
          if ('grantId' in val) {
            insertedEvents.push({ grantId: String(val.grantId), amount: val.amount as bigint, kind: String(val.kind) });
          }
        }
      })),
      update: jest.fn(() => ({
        set: (val: { remaining: bigint }) => ({
          where: async () => {
            updatedGrants.push(val);
          }
        })
      }))
    };

    const db = { orm: { transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx) } };
    const crypto = { hash: jest.fn().mockReturnValue(Buffer.alloc(32, 1)) };
    const service = new AiCreditsService(db as never, crypto as never);

    // Cost: uncached 0 + output 3000*5 = 15000 => 5 credits needed (total available is 6)
    const result = await service.consumeCredits({
      ledgerId: 'ledger-1',
      actorMemberId: 'member-1',
      requestDigest: 'digest',
      usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 3000 }
    });

    expect(result).toEqual({ creditsUsed: 5, remainingCredits: 1 });
    expect(insertedEvents).toEqual([...order.map((grantId) => ({ grantId, amount: grantId === 'g-monthly' ? 2n : 1n, kind: 'debit' })), { grantId: 'g-purchased', amount: 1n, kind: 'debit' }]);
    expect(updatedGrants).toEqual([{ remaining: 0n }, { remaining: 0n }, { remaining: 0n }, { remaining: 9n }]);
  });
});
