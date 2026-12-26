import { createHmac, randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { getKstDateParts, PLAN_SEAT_LIMITS } from '@repo/domain';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { CryptoService } from '../../../infra/crypto/crypto.service';
import { DatabaseService } from '../../../infra/database/database.service';
import { billingPeriods, creditGrants, ledgerMembers, ledgerSubscriptions, payments, subscriptionChanges, trialUses, userPasses } from '../../../infra/database/schema';
import type { AuthenticatedRequest } from '../../auth/session.guard';
import { LedgerAccessService } from '../access/ledger-access.service';

import type { CreditPackCode, PlanCode } from './ledger-plan.dto';

export type { CreditPackCode, PlanCode } from './ledger-plan.dto';

const PLAN_RANK: Record<PlanCode, number> = { free: 0, basic: 1, plus: 2, family: 3 };
const PLAN_LIMITS = PLAN_SEAT_LIMITS;
export const PLAN_PRICES: Record<PlanCode, number> = { free: 0, basic: 2900, plus: 5900, family: 9900 };
export const PLAN_MONTHLY_CREDITS: Record<PlanCode, number> = { free: 0, basic: 500, plus: 1500, family: 3500 };
export const CREDIT_PACKS: Record<CreditPackCode, { credits: number; price: number }> = {
  '500': { credits: 500, price: 2500 },
  '1500': { credits: 1500, price: 6900 }
};

const addMonthsClamped = (year: number, month: number, anchorDay: number, months = 1) => {
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const targetYear = target.getUTCFullYear();
  const targetMonth = target.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const day = Math.min(anchorDay, lastDay);
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

const diffDaysKst = (fromIso: string, toIso: string) => {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromMs = Date.UTC(fy!, fm! - 1, fd!);
  const toMs = Date.UTC(ty!, tm! - 1, td!);
  return Math.max(0, Math.round((toMs - fromMs) / 86_400_000));
};

const signupPass = (userId: string) =>
  and(
    eq(userPasses.userId, userId),
    eq(userPasses.benefitKind, 'signup_trial'),
    eq(userPasses.targetPlan, 'plus')
  );

const availablePass = (userId: string) =>
  and(
    signupPass(userId),
    isNull(userPasses.trialUseId),
    isNull(userPasses.revokedAt),
    sql`(${userPasses.expiresAt} IS NULL OR ${userPasses.expiresAt} > clock_timestamp())`
  );

@Injectable()
export class LedgerPlanService {
  private readonly logger = new Logger(LedgerPlanService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService
  ) {}

  async getPlan(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string) {
    const { row, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const [subscription] = await this.db.orm.select().from(ledgerSubscriptions).where(eq(ledgerSubscriptions.ledgerId, ledgerId)).limit(1);
      const currentPlan = (subscription?.plan as PlanCode | undefined) ?? 'free';
      const currentStatus = (subscription?.status as 'free' | 'trial' | 'paid' | undefined) ?? 'free';

      const [pendingChange] = await this.db.orm
        .select()
        .from(subscriptionChanges)
        .where(and(eq(subscriptionChanges.ledgerId, ledgerId), eq(subscriptionChanges.status, 'pending')))
        .limit(1);

      // 이용권 조회 장애가 구독과 크레딧 조회를 막지 않도록 한다. 체험 이력을 확인할 수 없으면 시작을 허용하지 않는다.
      const [trialResult, passResult] = await Promise.allSettled([
        this.db.orm.select({ expiresOn: trialUses.expiresOn }).from(trialUses).where(eq(trialUses.ledgerId, ledgerId)).limit(1),
        row.role === 'owner' ? this.db.orm.select().from(userPasses).where(signupPass(auth.user.id)).limit(1) : []
      ]);
      if (trialResult.status === 'rejected') this.logger.warn('가계부 체험 이력 조회 실패');
      if (passResult.status === 'rejected') this.logger.warn('가입 이용권 조회 실패');
      const ledgerTrial = trialResult.status === 'fulfilled' ? trialResult.value[0] : undefined;
      const pass = passResult.status === 'fulfilled' ? passResult.value[0] : undefined;

      const grants = await this.db.orm.select().from(creditGrants).where(eq(creditGrants.ledgerId, ledgerId)).orderBy(desc(creditGrants.createdAt));

      const now = new Date();
      const trialPassStatus = !pass ? null : pass.trialUseId ? 'used' : pass.revokedAt ? 'revoked' : pass.expiresAt && pass.expiresAt <= now ? 'expired' : 'available';
      const eventGrants = grants
        .filter((g) => g.kind === 'event')
        .map((g) => ({
          id: g.id,
          title: g.sourceKind === 'ledger_creation' ? '가계부 생성 무료 크레딧' : g.sourceKind === 'welcome' ? '이벤트 참여' : '프로모션 혜택',
          issued: Number(g.granted),
          remaining: Number(g.remaining),
          expiresAt: g.expiresAt?.toISOString() ?? null,
          active: !g.expiresAt || g.expiresAt > now
        }));

      const activeEventRemaining = eventGrants.filter((g) => g.active).reduce((sum, g) => sum + g.remaining, 0);
      const activeEventGranted = eventGrants.filter((g) => g.active).reduce((sum, g) => sum + g.issued, 0);

      const currentMonthlyGrant =
        currentStatus !== 'free' && subscription?.periodStart
          ? grants.find((g) => g.kind === 'monthly' && g.subscriptionPeriodStart?.getTime() === subscription.periodStart?.getTime() && (!g.expiresAt || g.expiresAt > now))
          : undefined;
      const monthlyRemaining = currentMonthlyGrant ? Number(currentMonthlyGrant.remaining) : 0;
      const monthlyProvided = currentPlan === 'free' ? 0 : currentMonthlyGrant ? Number(currentMonthlyGrant.granted) : PLAN_MONTHLY_CREDITS[currentPlan];

      const purchasedGrants = grants.filter((g) => g.kind === 'purchased');
      const chargedRemaining = purchasedGrants.reduce((sum, g) => sum + Math.max(0, Number(g.remaining) - Number(g.refundReserved)), 0);
      const totalCharged = purchasedGrants.reduce((sum, g) => sum + Number(g.granted), 0);

      return {
        plan: currentPlan,
        status: currentStatus,
        monthlyPrice: PLAN_PRICES[currentPlan],
        seatLimit: PLAN_LIMITS[currentPlan],
        monthlyCreditQuota: PLAN_MONTHLY_CREDITS[currentPlan],
        nextBillingDate: subscription?.nextBillingDate ?? null,
        trialEligible: currentPlan === 'free' && trialResult.status === 'fulfilled' && !ledgerTrial && trialPassStatus === 'available',
        trialPassStatus,
        trialMonths: pass?.durationMonths ?? null,
        trialPassExpiresAt: pass?.expiresAt?.toISOString() ?? null,
        trialEndsOn: currentStatus === 'trial' ? ledgerTrial?.expiresOn ?? null : null,
        scheduledChange: pendingChange
          ? {
              targetPlan: pendingChange.targetPlan as 'free' | 'basic' | 'plus',
              effectiveDate: pendingChange.effectiveDate,
              retainMemberId: pendingChange.retainMemberId
            }
          : null,
        credits: {
          totalAvailable: activeEventRemaining + monthlyRemaining + chargedRemaining,
          eventRemaining: activeEventRemaining,
          eventGranted: activeEventGranted,
          monthlyRemaining,
          monthlyProvided,
          chargedRemaining,
          totalCharged,
          eventGrants
        }
      };
    } finally {
      key.fill(0);
    }
  }

  async startTrial(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string) {
    const { row, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (row.role !== 'owner') throw new ForbiddenException('가계부 소유자만 무료 체험을 시작할 수 있습니다.');
      const now = new Date();
      const kstToday = getKstDateParts(now);
      const nextBillingDate = addMonthsClamped(kstToday.year, kstToday.month, kstToday.day);

      await this.db.orm.transaction(async (tx) => {
        const [subscription] = await tx.select().from(ledgerSubscriptions).where(eq(ledgerSubscriptions.ledgerId, ledgerId)).for('update');
        if (subscription && subscription.plan !== 'free') {
          throw new ConflictException('무료 플랜 가계부에서만 플러스 무료 체험을 시작할 수 있습니다.');
        }
        const [pass] = await tx.select().from(userPasses).where(availablePass(auth.user.id)).for('update');
        if (!pass) throw new ConflictException('사용 가능한 무료 체험 이용권이 없어요.');
        const [ledgerTrial] = await tx.select({ id: trialUses.id }).from(trialUses).where(eq(trialUses.ledgerId, ledgerId)).limit(1);
        if (ledgerTrial) throw new ConflictException('이미 무료 체험을 사용한 가계부예요.');

        const trialId = randomUUID();
        const expiresOn = addMonthsClamped(kstToday.year, kstToday.month, kstToday.day, pass.durationMonths);
        await tx.insert(trialUses).values({ id: trialId, ledgerId, userId: auth.user.id, startedAt: now, expiresOn });
        const [used] = await tx.update(userPasses).set({ trialUseId: trialId }).where(availablePass(auth.user.id)).returning({ id: userPasses.id });
        if (!used) throw new ConflictException('무료 체험 이용권이 만료됐어요.');

        await tx
          .update(billingPeriods)
          .set({ endedAt: now })
          .where(and(eq(billingPeriods.ledgerId, ledgerId), isNull(billingPeriods.endedAt)));

        await tx.insert(billingPeriods).values({
          id: randomUUID(),
          ledgerId,
          anchorDate: kstToday.iso,
          nextAnchorDate: nextBillingDate,
          startedAt: now
        });

        if (subscription) {
          await tx
            .update(ledgerSubscriptions)
            .set({
              plan: 'plus',
              status: 'trial',
              anchorDay: kstToday.day,
              periodStart: now,
              nextBillingDate,
              updatedAt: now,
              version: subscription.version + BigInt(1)
            })
            .where(eq(ledgerSubscriptions.ledgerId, ledgerId));
        } else {
          await tx.insert(ledgerSubscriptions).values({
            ledgerId,
            plan: 'plus',
            status: 'trial',
            anchorDay: kstToday.day,
            periodStart: now,
            nextBillingDate,
            updatedAt: now
          });
        }

        await tx.insert(creditGrants).values({
          id: randomUUID(),
          ledgerId,
          kind: 'monthly',
          granted: BigInt(PLAN_MONTHLY_CREDITS.plus),
          remaining: BigInt(PLAN_MONTHLY_CREDITS.plus),
          subscriptionPeriodStart: now,
          sourceKind: 'trial',
          expiresAt: new Date(`${nextBillingDate}T00:00:00+09:00`),
          issuanceKey: randomUUID(),
          trialUseId: trialId,
          createdAt: now
        });
      });

      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async changePlan(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: { targetPlan: PlanCode; retainMemberId?: string | null }, secret: string) {
    const { row, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (row.role !== 'owner') throw new ForbiddenException('가계부 소유자만 플랜을 변경할 수 있습니다.');
      const now = new Date();
      const kstToday = getKstDateParts(now);

      return await this.db.orm.transaction(async (tx) => {
        const [subscription] = await tx.select().from(ledgerSubscriptions).where(eq(ledgerSubscriptions.ledgerId, ledgerId)).for('update');
        const currentPlan = (subscription?.plan as PlanCode | undefined) ?? 'free';
        const currentStatus = (subscription?.status as 'free' | 'trial' | 'paid' | undefined) ?? 'free';

        if (input.targetPlan === currentPlan && currentStatus !== 'trial') {
          throw new BadRequestException('현재 이용 중인 플랜과 동일한 플랜입니다.');
        }

        const isUpgrade = PLAN_RANK[input.targetPlan] > PLAN_RANK[currentPlan] || (currentStatus === 'trial' && input.targetPlan === 'plus');

        if (isUpgrade) {
          // 기존 예약 취소
          await tx
            .update(subscriptionChanges)
            .set({ status: 'canceled' })
            .where(and(eq(subscriptionChanges.ledgerId, ledgerId), eq(subscriptionChanges.status, 'pending')));

          const isMidCycleUpgrade = currentPlan !== 'free' && PLAN_RANK[input.targetPlan] > PLAN_RANK[currentPlan] && Boolean(subscription?.periodStart && subscription?.nextBillingDate);
          let chargeAmount = PLAN_PRICES[input.targetPlan];
          let nextMonthlyCredits = PLAN_MONTHLY_CREDITS[input.targetPlan];
          let periodStart = now;
          let anchorDay = kstToday.day;
          let nextBillingDate = addMonthsClamped(kstToday.year, kstToday.month, kstToday.day);
          let billingPeriodId: string;
          let paymentKind: 'subscription' | 'upgrade' = 'subscription';
          let previousPaymentId: string | null = null;
          let supersedesGrantId: string | null = null;

          if (isMidCycleUpgrade && subscription?.periodStart && subscription.nextBillingDate) {
            const periodStartIso = getKstDateParts(subscription.periodStart).iso;
            const totalDays = Math.max(1, diffDaysKst(periodStartIso, subscription.nextBillingDate));
            const elapsedDays = Math.min(totalDays, diffDaysKst(periodStartIso, kstToday.iso));
            const remainingDays = Math.max(0, totalDays - elapsedDays);

            const targetRemainingPrice = (PLAN_PRICES[input.targetPlan] * remainingDays) / totalDays;
            const currentRemainingPrice = currentStatus === 'trial' ? 0 : (PLAN_PRICES[currentPlan] * remainingDays) / totalDays;
            chargeAmount = Math.max(0, Math.round(targetRemainingPrice - currentRemainingPrice));

            const [existingMonthly] = await tx
              .select()
              .from(creditGrants)
              .where(and(eq(creditGrants.ledgerId, ledgerId), eq(creditGrants.kind, 'monthly'), eq(creditGrants.subscriptionPeriodStart, subscription.periodStart)))
              .limit(1);

            const usedCurrent = existingMonthly ? Math.max(0, Number(existingMonthly.granted) - Number(existingMonthly.remaining)) : 0;
            const elapsedCurrentQuota = (PLAN_MONTHLY_CREDITS[currentPlan] * elapsedDays) / totalDays;
            const excessUsed = Math.max(0, usedCurrent - elapsedCurrentQuota);
            const targetRemainingQuota = (PLAN_MONTHLY_CREDITS[input.targetPlan] * remainingDays) / totalDays;
            nextMonthlyCredits = Math.max(0, Math.round(targetRemainingQuota - excessUsed));

            if (existingMonthly) {
              supersedesGrantId = existingMonthly.id;
              await tx
                .update(creditGrants)
                .set({ remaining: BigInt(0) })
                .where(eq(creditGrants.id, existingMonthly.id));
            }

            periodStart = subscription.periodStart;
            anchorDay = subscription.anchorDay ?? kstToday.day;
            nextBillingDate = subscription.nextBillingDate;

            const [openPeriod] = await tx
              .select({ id: billingPeriods.id })
              .from(billingPeriods)
              .where(and(eq(billingPeriods.ledgerId, ledgerId), isNull(billingPeriods.endedAt)))
              .orderBy(desc(billingPeriods.createdAt))
              .limit(1);

            if (openPeriod) {
              billingPeriodId = openPeriod.id;
            } else {
              billingPeriodId = randomUUID();
              await tx.insert(billingPeriods).values({
                id: billingPeriodId,
                ledgerId,
                anchorDate: periodStartIso,
                nextAnchorDate: nextBillingDate,
                startedAt: periodStart
              });
            }

            if (currentStatus === 'paid') {
              const [confirmedBasic] = await tx
                .select({ id: payments.id })
                .from(payments)
                .where(
                  and(
                    eq(payments.ledgerId, ledgerId),
                    eq(payments.billingPeriodId, billingPeriodId),
                    eq(payments.kind, 'subscription'),
                    inArray(payments.targetPlan, ['basic', 'plus']),
                    eq(payments.status, 'succeeded')
                  )
                )
                .limit(1);
              if (confirmedBasic) {
                paymentKind = 'upgrade';
                previousPaymentId = confirmedBasic.id;
              }
            }
          } else {
            await tx
              .update(billingPeriods)
              .set({ endedAt: now })
              .where(and(eq(billingPeriods.ledgerId, ledgerId), isNull(billingPeriods.endedAt)));

            billingPeriodId = randomUUID();
            await tx.insert(billingPeriods).values({
              id: billingPeriodId,
              ledgerId,
              anchorDate: kstToday.iso,
              nextAnchorDate: nextBillingDate,
              startedAt: now
            });
          }

          if (currentStatus === 'trial') {
            await tx
              .update(trialUses)
              .set({ endedAt: now })
              .where(and(eq(trialUses.ledgerId, ledgerId), isNull(trialUses.endedAt)));
          }

          const paymentId = randomUUID();
          const idempotencyKey = randomUUID();
          const amountCipher = this.crypto.encrypt(key, String(chargeAmount), `ledger:${ledgerId}:payments:${paymentId}:amount:${nameVersion}`, nameVersion);
          const requestHash = createHmac('sha256', key).update(`${ledgerId}:${paymentKind}:${input.targetPlan}:${idempotencyKey}`).digest();

          await tx.insert(payments).values({
            id: paymentId,
            ledgerId,
            payerUserId: auth.user.id,
            kind: paymentKind,
            targetPlan: input.targetPlan,
            amountCipher,
            status: 'succeeded',
            provider: 'internal_bypass',
            providerReference: `internal-${paymentId}`,
            idempotencyKey,
            billingPeriodId,
            previousPaymentId,
            requestHash,
            requestHashKeyVersion: nameVersion,
            createdAt: now,
            succeededAt: now
          });

          if (subscription) {
            await tx
              .update(ledgerSubscriptions)
              .set({
                plan: input.targetPlan,
                status: 'paid',
                anchorDay,
                periodStart,
                nextBillingDate,
                updatedAt: now,
                version: subscription.version + BigInt(1)
              })
              .where(eq(ledgerSubscriptions.ledgerId, ledgerId));
          } else {
            await tx.insert(ledgerSubscriptions).values({
              ledgerId,
              plan: input.targetPlan,
              status: 'paid',
              anchorDay,
              periodStart,
              nextBillingDate,
              updatedAt: now
            });
          }

          await tx.insert(creditGrants).values({
            id: randomUUID(),
            ledgerId,
            kind: 'monthly',
            granted: BigInt(nextMonthlyCredits),
            remaining: BigInt(nextMonthlyCredits),
            paymentId,
            subscriptionPeriodStart: periodStart,
            sourceKind: paymentKind === 'upgrade' ? 'upgrade_proration' : 'subscription',
            issuanceKey: randomUUID(),
            supersedesGrantId,
            createdAt: now
          });

          return { ok: true, mode: 'immediate' as const, chargedAmount: chargeAmount, monthlyCredits: nextMonthlyCredits };
        }

        // 다운그레이드 예약 (basic -> free, plus -> basic/free, family -> plus/basic/free)
        if (input.targetPlan === 'family') {
          throw new BadRequestException('패밀리 플랜은 하향 전환 대상이 아닙니다.');
        }

        const [activeTrial] = currentStatus === 'trial'
          ? await tx.select({ expiresOn: trialUses.expiresOn }).from(trialUses).where(eq(trialUses.ledgerId, ledgerId)).limit(1)
          : [];
        const effectiveDate = activeTrial?.expiresOn ?? subscription?.nextBillingDate ?? addMonthsClamped(kstToday.year, kstToday.month, kstToday.day);
        let retainMemberId: string | null = null;

        if (input.targetPlan === 'plus' && currentPlan === 'family') {
          const nonOwners = await tx
            .select({ id: ledgerMembers.id })
            .from(ledgerMembers)
            .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.status, 'joined'), sql`${ledgerMembers.role} <> 'owner'`));

          if (nonOwners.length > 1) {
            if (!input.retainMemberId || !nonOwners.some((m) => m.id === input.retainMemberId)) {
              throw new BadRequestException('플러스 플랜으로 전환 시 유지할 참여 구성원 1명을 선택해 주세요.');
            }
            retainMemberId = input.retainMemberId;
          } else if (nonOwners.length === 1) {
            retainMemberId = nonOwners[0]!.id;
          }
        }

        await tx
          .update(subscriptionChanges)
          .set({ status: 'canceled' })
          .where(and(eq(subscriptionChanges.ledgerId, ledgerId), eq(subscriptionChanges.status, 'pending')));

        await tx.insert(subscriptionChanges).values({
          id: randomUUID(),
          ledgerId,
          targetPlan: input.targetPlan,
          status: 'pending',
          retainMemberId,
          effectiveDate,
          createdAt: now
        });

        return { ok: true, mode: 'scheduled' as const, effectiveDate };
      });
    } finally {
      key.fill(0);
    }
  }

  async updateScheduledKeepMember(auth: AuthenticatedRequest['authenticated'], ledgerId: string, retainMemberId: string, secret: string) {
    const { row, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (row.role !== 'owner') throw new ForbiddenException('가계부 소유자만 유지할 구성원을 변경할 수 있습니다.');
      const [pending] = await this.db.orm
        .select()
        .from(subscriptionChanges)
        .where(and(eq(subscriptionChanges.ledgerId, ledgerId), eq(subscriptionChanges.status, 'pending')))
        .limit(1);
      if (!pending || pending.targetPlan !== 'plus') {
        throw new NotFoundException('예약된 플러스 플랜 전환 내역이 없습니다.');
      }
      const [member] = await this.db.orm
        .select({ id: ledgerMembers.id })
        .from(ledgerMembers)
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, retainMemberId), eq(ledgerMembers.status, 'joined'), sql`${ledgerMembers.role} <> 'owner'`))
        .limit(1);
      if (!member) throw new BadRequestException('유지할 수 있는 참여 구성원을 선택해 주세요.');

      await this.db.orm.update(subscriptionChanges).set({ retainMemberId }).where(eq(subscriptionChanges.id, pending.id));
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async cancelScheduledChange(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string) {
    const { row, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (row.role !== 'owner') throw new ForbiddenException('가계부 소유자만 전환 예약을 취소할 수 있습니다.');
      await this.db.orm
        .update(subscriptionChanges)
        .set({ status: 'canceled' })
        .where(and(eq(subscriptionChanges.ledgerId, ledgerId), eq(subscriptionChanges.status, 'pending')));
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async chargeCredits(auth: AuthenticatedRequest['authenticated'], ledgerId: string, pack: CreditPackCode, secret: string) {
    const { row, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (row.role !== 'owner') throw new ForbiddenException('가계부 소유자만 크레딧을 충전할 수 있습니다.');
      const selectedPack = CREDIT_PACKS[pack];
      const now = new Date();

      await this.db.orm.transaction(async (tx) => {
        const [subscription] = await tx.select().from(ledgerSubscriptions).where(eq(ledgerSubscriptions.ledgerId, ledgerId)).for('update');
        if (!subscription || subscription.plan === 'free') {
          throw new ForbiddenException('유료 플랜 또는 무료 체험 중인 가계부에서만 크레딧을 충전할 수 있습니다.');
        }

        const paymentId = randomUUID();
        const idempotencyKey = randomUUID();
        const amountCipher = this.crypto.encrypt(key, String(selectedPack.price), `ledger:${ledgerId}:payments:${paymentId}:amount:${nameVersion}`, nameVersion);
        const requestHash = createHmac('sha256', key).update(`${ledgerId}:credit_purchase:${pack}:${idempotencyKey}`).digest();

        await tx.insert(payments).values({
          id: paymentId,
          ledgerId,
          payerUserId: auth.user.id,
          kind: 'credit_purchase',
          targetPlan: null,
          amountCipher,
          status: 'succeeded',
          provider: 'internal_bypass',
          providerReference: `internal-${paymentId}`,
          idempotencyKey,
          billingPeriodId: null,
          previousPaymentId: null,
          requestHash,
          requestHashKeyVersion: nameVersion,
          createdAt: now,
          succeededAt: now
        });

        await tx.insert(creditGrants).values({
          id: randomUUID(),
          ledgerId,
          kind: 'purchased',
          granted: BigInt(selectedPack.credits),
          remaining: BigInt(selectedPack.credits),
          paymentId,
          sourceKind: 'purchase',
          issuanceKey: randomUUID(),
          createdAt: now
        });
      });

      return { ok: true, credits: selectedPack.credits, price: selectedPack.price };
    } finally {
      key.fill(0);
    }
  }
}
