import { randomUUID } from 'node:crypto';

import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { aiUsageOperations, creditEvents, creditGrants, ledgerSubscriptions } from '../../infra/database/schema';

export const AI_CREDIT_WEIGHTED_TOKENS_PER_CREDIT = 3_000;
export const AI_CREDIT_CACHED_INPUT_WEIGHT = 0.1;
export const AI_CREDIT_OUTPUT_WEIGHT = 5;

export type AiCreditUsageInput = {
  inputTokens: number | null;
  cachedInputTokens: number | null;
  outputTokens: number | null;
};

export const calculateAiCreditCost = (usage: AiCreditUsageInput): number => {
  const safeInput = Math.max(0, typeof usage.inputTokens === 'number' && Number.isFinite(usage.inputTokens) ? usage.inputTokens : 0);
  const safeCached = Math.min(safeInput, Math.max(0, typeof usage.cachedInputTokens === 'number' && Number.isFinite(usage.cachedInputTokens) ? usage.cachedInputTokens : 0));
  const uncachedInput = safeInput - safeCached;
  const safeOutput = Math.max(0, typeof usage.outputTokens === 'number' && Number.isFinite(usage.outputTokens) ? usage.outputTokens : 0);
  const weightedTokens = uncachedInput + safeCached * AI_CREDIT_CACHED_INPUT_WEIGHT + safeOutput * AI_CREDIT_OUTPUT_WEIGHT;
  return Math.max(1, Math.ceil(weightedTokens / AI_CREDIT_WEIGHTED_TOKENS_PER_CREDIT));
};

type GrantRow = typeof creditGrants.$inferSelect;
type SubscriptionRow = typeof ledgerSubscriptions.$inferSelect;

type EligibleGrant = {
  grant: GrantRow;
  usable: number;
  expiresAtMs: number;
  priority: number;
};

const selectEligibleGrants = (grants: GrantRow[], subscription: SubscriptionRow | undefined, now: Date): EligibleGrant[] => {
  const eligible: EligibleGrant[] = [];
  // 월간분의 다음 결제일은 차감 순서에만 사용한다. 실제 사용 가능 여부는 구독 기간으로 판단한다.
  const monthlyReset = subscription?.nextBillingDate ? Date.parse(`${subscription.nextBillingDate}T00:00:00+09:00`) : Infinity;

  for (const grant of grants) {
    const expiresAtMs = grant.expiresAt?.getTime() ?? Infinity;
    if (grant.kind === 'event') {
      const active = !grant.expiresAt || grant.expiresAt > now;
      const usable = active ? Math.max(0, Number(grant.remaining)) : 0;
      if (usable > 0) eligible.push({ grant, usable, expiresAtMs, priority: 0 });
    } else if (grant.kind === 'monthly') {
      const active =
        Boolean(subscription) &&
        subscription!.status !== 'free' &&
        Boolean(subscription!.periodStart) &&
        grant.subscriptionPeriodStart?.getTime() === subscription!.periodStart!.getTime() &&
        (!grant.expiresAt || grant.expiresAt > now);
      const usable = active ? Math.max(0, Number(grant.remaining)) : 0;
      if (usable > 0) eligible.push({ grant, usable, expiresAtMs: Math.min(expiresAtMs, monthlyReset), priority: 1 });
    } else if (grant.kind === 'purchased') {
      const usable = Math.max(0, Number(grant.remaining) - Number(grant.refundReserved));
      if (usable > 0) eligible.push({ grant, usable, expiresAtMs, priority: 2 });
    }
  }

  eligible.sort((a, b) => {
    if (a.expiresAtMs !== b.expiresAtMs) return a.expiresAtMs - b.expiresAtMs;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.grant.createdAt.getTime() - b.grant.createdAt.getTime();
  });

  return eligible;
};

@Injectable()
export class AiCreditsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService
  ) {}

  async assertHasAvailableCredits(ledgerId: string): Promise<number> {
    const now = new Date();
    const [[subscription], grants] = await Promise.all([
      this.db.orm.select().from(ledgerSubscriptions).where(eq(ledgerSubscriptions.ledgerId, ledgerId)).limit(1),
      this.db.orm.select().from(creditGrants).where(eq(creditGrants.ledgerId, ledgerId))
    ]);

    const totalAvailable = selectEligibleGrants(grants, subscription, now).reduce((sum, item) => sum + item.usable, 0);
    if (totalAvailable < 1) {
      throw new HttpException('AI 크레딧이 부족해요. 플랜을 업그레이드하거나 크레딧을 충전해 주세요.', HttpStatus.PAYMENT_REQUIRED);
    }
    return totalAvailable;
  }

  async consumeCredits(params: {
    ledgerId: string;
    actorMemberId: string;
    requestDigest: string;
    idempotencyKey?: string;
    usage: AiCreditUsageInput;
  }): Promise<{ creditsUsed: number; remainingCredits: number }> {
    const requestedCost = calculateAiCreditCost(params.usage);
    const now = new Date();

    return this.db.orm.transaction(async (tx) => {
      const [subscription] = await tx.select().from(ledgerSubscriptions).where(eq(ledgerSubscriptions.ledgerId, params.ledgerId)).for('update');
      const grants = await tx.select().from(creditGrants).where(eq(creditGrants.ledgerId, params.ledgerId)).for('update');

      const eligible = selectEligibleGrants(grants, subscription, now);
      const totalAvailableBefore = eligible.reduce((sum, item) => sum + item.usable, 0);
      if (params.idempotencyKey) {
        const [prior] = await tx
          .select({ cost: aiUsageOperations.cost })
          .from(aiUsageOperations)
          .where(and(eq(aiUsageOperations.ledgerId, params.ledgerId), eq(aiUsageOperations.idempotencyKey, params.idempotencyKey)))
          .limit(1);
        if (prior) return { creditsUsed: Number(prior.cost), remainingCredits: totalAvailableBefore };
      }
      const actualDeducted = Math.min(totalAvailableBefore, requestedCost);

      const operationId = randomUUID();
      await tx.insert(aiUsageOperations).values({
        id: operationId,
        ledgerId: params.ledgerId,
        idempotencyKey: params.idempotencyKey ?? randomUUID(),
        status: 'completed',
        cost: BigInt(actualDeducted),
        actorMemberId: params.actorMemberId,
        requestHash: this.crypto.hash('SESSION_HMAC_KEY', params.requestDigest),
        requestHashKeyVersion: 1,
        createdAt: now,
        updatedAt: now
      });

      let left = actualDeducted;
      for (const { grant, usable } of eligible) {
        if (left <= 0) break;
        const take = Math.min(usable, left);
        if (take <= 0) continue;

        await tx
          .update(creditGrants)
          .set({ remaining: grant.remaining - BigInt(take) })
          .where(and(eq(creditGrants.ledgerId, params.ledgerId), eq(creditGrants.id, grant.id)));

        await tx.insert(creditEvents).values({
          id: randomUUID(),
          ledgerId: params.ledgerId,
          grantId: grant.id,
          operationId,
          kind: 'debit',
          amount: BigInt(take),
          aiUsageOperationId: operationId,
          createdAt: now
        });

        left -= take;
      }

      return {
        creditsUsed: actualDeducted,
        remainingCredits: Math.max(0, totalAvailableBefore - actualDeducted)
      };
    });
  }
}
