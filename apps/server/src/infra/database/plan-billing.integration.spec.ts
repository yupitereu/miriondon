import { randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';

import { DatabaseService } from './database.service';
import { billingPeriods, creditEvents, creditGrants, ledgerSubscriptions, ledgers, paymentAttempts, paymentRefunds, payments, trialUses } from './schema';

const url = process.env.ONBOARDING_TEST_DATABASE_URL;
const integration = url && new URL(url).pathname === '/miriondon_test' ? describe : describe.skip;

integration('plan billing PostgreSQL constraints', () => {
  const db = new DatabaseService(new ConfigService({ DATABASE_URL: url }));
  const fixture = Buffer.from('test');
  const startedAt = new Date('2026-04-01T00:00:00+09:00');
  let ledgerId: string;
  let billingPeriodId: string;

  beforeEach(async () => {
    ledgerId = randomUUID();
    billingPeriodId = randomUUID();
    await db.orm.insert(ledgers).values({ id: ledgerId, nameCipher: fixture, icon: 'home' });
    await db.orm.insert(billingPeriods).values({ id: billingPeriodId, ledgerId, anchorDate: '2026-04-01', nextAnchorDate: '2026-05-01', startedAt });
  });

  afterAll(async () => {
    await db.onModuleDestroy();
  });

  const makePayment = (overrides: Partial<typeof payments.$inferInsert> = {}) => ({
    id: randomUUID(),
    ledgerId,
    billingPeriodId,
    kind: 'subscription',
    targetPlan: 'basic',
    status: 'pending',
    amountCipher: fixture,
    idempotencyKey: randomUUID(),
    provider: 'fixture',
    requestHash: fixture,
    requestHashKeyVersion: 1,
    ...overrides
  });

  const purchaseCredits = async () => {
    const payment = makePayment({ kind: 'credit_purchase', targetPlan: null, billingPeriodId: null, status: 'succeeded', succeededAt: startedAt });
    const grant = { id: randomUUID(), ledgerId, paymentId: payment.id, kind: 'purchased', granted: 500n, remaining: 400n, sourceKind: 'purchase', issuanceKey: randomUUID() };
    await db.orm.insert(payments).values(payment);
    await db.orm.insert(creditGrants).values(grant);
    return grant;
  };

  const makeRefund = (grant: Awaited<ReturnType<typeof purchaseCredits>>) => ({
    id: randomUUID(),
    ledgerId,
    paymentId: grant.paymentId,
    creditGrantId: grant.id,
    kind: 'credit_refund',
    status: 'pending',
    idempotencyKey: randomUUID(),
    reservedCredits: grant.remaining,
    amountCipher: fixture
  });

  it('admits one base charge when a renewal and full Plus upgrade race', async () => {
    const results = await Promise.allSettled([db.orm.insert(payments).values(makePayment()), db.orm.insert(payments).values(makePayment({ kind: 'upgrade', targetPlan: 'plus' }))]);
    expect(results).toContainEqual({ status: 'rejected', reason: expect.objectContaining({ cause: expect.objectContaining({ constraint: 'payments_period_base_live_unique' }) }) });
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
  });

  it('admits one upgrade difference only against a successful Basic charge from the same period', async () => {
    const base = makePayment();
    await db.orm.insert(payments).values(base);
    const delta = () => makePayment({ kind: 'upgrade', targetPlan: 'plus', previousPaymentId: base.id });
    await expect(db.orm.insert(payments).values(delta())).rejects.toMatchObject({ cause: { constraint: 'payments_confirmed_basic_fk' } });

    await db.orm.update(payments).set({ status: 'succeeded', succeededAt: startedAt }).where(eq(payments.id, base.id));
    const otherPeriod = randomUUID();
    await db.orm.insert(billingPeriods).values({ id: otherPeriod, ledgerId, anchorDate: '2026-05-01', nextAnchorDate: '2026-06-01', startedAt: new Date('2026-05-01T00:00:00+09:00') });
    await expect(db.orm.insert(payments).values({ ...delta(), billingPeriodId: otherPeriod })).rejects.toMatchObject({ cause: { constraint: 'payments_confirmed_basic_fk' } });
    await db.orm.insert(payments).values(delta());
    await expect(db.orm.insert(payments).values(delta())).rejects.toMatchObject({ cause: { constraint: 'payments_upgrade_delta_live_unique' } });
  });

  it('keeps a refunded charge in its closed period and accepts a new subscription on the same calendar day', async () => {
    const base = makePayment({ status: 'succeeded', succeededAt: startedAt });
    await db.orm.insert(payments).values(base);
    const canceledAt = new Date('2026-04-01T12:00:00+09:00');
    const newPeriod = { id: randomUUID(), ledgerId, anchorDate: '2026-04-01', nextAnchorDate: '2026-05-01', startedAt: canceledAt };
    await expect(db.orm.insert(billingPeriods).values(newPeriod)).rejects.toMatchObject({ cause: { constraint: 'billing_periods_open_anchor_unique' } });

    const refund = { id: randomUUID(), ledgerId, paymentId: base.id, kind: 'subscription_cancel', status: 'pending', idempotencyKey: randomUUID() };
    await db.orm.insert(paymentRefunds).values(refund);
    await db.orm.transaction(async (tx) => {
      await tx.update(paymentRefunds).set({ status: 'succeeded' }).where(eq(paymentRefunds.id, refund.id));
      await tx.update(billingPeriods).set({ endedAt: canceledAt }).where(eq(billingPeriods.id, billingPeriodId));
    });
    await db.orm.insert(billingPeriods).values(newPeriod);
    await db.orm.insert(payments).values(makePayment({ billingPeriodId: newPeriod.id }));
    const [historicalCharge] = await db.orm.select().from(payments).where(eq(payments.id, base.id));
    expect(historicalCharge?.status).toBe('succeeded');
  });

  it('allows a retry after a failed attempt and blocks retries while uncertain or successful', async () => {
    const payment = makePayment();
    await db.orm.insert(payments).values(payment);
    const attempt = (attemptNo: number, status: string) => ({ id: randomUUID(), ledgerId, paymentId: payment.id, attemptNo, status, attemptedAt: startedAt, providerIdempotencyKey: randomUUID() });
    const first = attempt(1, 'uncertain');
    await db.orm.insert(paymentAttempts).values(first);
    await expect(db.orm.insert(paymentAttempts).values(attempt(2, 'pending'))).rejects.toMatchObject({ cause: { constraint: 'payment_attempts_live_unique' } });
    await db.orm.update(paymentAttempts).set({ status: 'failed' }).where(eq(paymentAttempts.id, first.id));
    await db.orm.insert(paymentAttempts).values(attempt(2, 'succeeded'));
    await expect(db.orm.insert(paymentAttempts).values(attempt(3, 'pending'))).rejects.toMatchObject({ cause: { constraint: 'payment_attempts_live_unique' } });
  });

  it('holds purchased credits until resolution, releases on failure and revokes only once on success', async () => {
    const grant = await purchaseCredits();
    const otherPurchase = await purchaseCredits();
    await expect(db.orm.insert(paymentRefunds).values({ ...makeRefund(grant), creditGrantId: otherPurchase.id })).rejects.toMatchObject({ cause: { code: '23503' } });
    await expect(db.orm.insert(paymentRefunds).values({ ...makeRefund(grant), reservedCredits: 500n })).rejects.toMatchObject({ cause: { constraint: 'payment_refunds_reservation_check' } });
    await expect(db.orm.insert(paymentRefunds).values({ ...makeRefund(grant), status: 'succeeded' })).rejects.toMatchObject({ cause: { constraint: 'payment_refunds_transition_check' } });

    const failedRefund = makeRefund(grant);
    await db.orm.insert(paymentRefunds).values(failedRefund);
    await db.orm.update(paymentRefunds).set({ status: 'uncertain' }).where(eq(paymentRefunds.id, failedRefund.id));
    await expect(db.orm.update(creditGrants).set({ remaining: 399n }).where(eq(creditGrants.id, grant.id))).rejects.toMatchObject({ cause: { constraint: 'credit_grants_refund_reserved_check' } });
    await expect(db.orm.insert(paymentRefunds).values(makeRefund(grant))).rejects.toMatchObject({ cause: { constraint: 'payment_refunds_one_live_or_succeeded' } });
    await db.orm.update(paymentRefunds).set({ status: 'failed' }).where(eq(paymentRefunds.id, failedRefund.id));
    await db.orm.update(creditGrants).set({ remaining: 399n }).where(eq(creditGrants.id, grant.id));

    const refund = makeRefund({ ...grant, remaining: 399n });
    await db.orm.insert(paymentRefunds).values(refund);
    await db.orm.update(paymentRefunds).set({ status: 'succeeded' }).where(eq(paymentRefunds.id, refund.id));
    await db.orm.update(paymentRefunds).set({ status: 'succeeded' }).where(eq(paymentRefunds.id, refund.id));
    await expect(db.orm.insert(paymentRefunds).values(makeRefund(grant))).rejects.toMatchObject({ cause: { constraint: 'payment_refunds_one_live_or_succeeded' } });
    const [balance] = await db.orm.select().from(creditGrants).where(eq(creditGrants.id, grant.id));
    expect(balance).toMatchObject({ remaining: 0n, refundReserved: 0n });
    const events = await db.orm.select().from(creditEvents).where(eq(creditEvents.grantId, grant.id));
    expect(events).toEqual([expect.objectContaining({ kind: 'revoke', amount: 399n, operationId: refund.id })]);
  });

  it('allows either a refund reservation or a debit to commit against the same credit balance', async () => {
    const grant = await purchaseCredits();
    const [refund, debit] = await Promise.allSettled([
      db.orm.insert(paymentRefunds).values(makeRefund(grant)),
      db.orm.update(creditGrants).set({ remaining: 399n }).where(eq(creditGrants.id, grant.id))
    ]);
    if (refund.status === 'fulfilled') {
      expect(debit).toMatchObject({ status: 'rejected', reason: { cause: { constraint: 'credit_grants_refund_reserved_check' } } });
    } else {
      expect(refund).toMatchObject({ reason: { cause: { constraint: 'payment_refunds_reservation_check' } } });
      expect(debit.status).toBe('fulfilled');
    }
  });

  it('blocks a second monthly grant for the same paid charge or trial even with new request keys', async () => {
    const payment = makePayment({ status: 'succeeded', succeededAt: startedAt });
    const trialUseId = randomUUID();
    await db.orm.insert(payments).values(payment);
    await db.orm.insert(trialUses).values({ id: trialUseId, ledgerId });
    const monthly = (sourceKind: string) => ({ id: randomUUID(), ledgerId, kind: 'monthly', granted: 1500n, remaining: 1500n, sourceKind, issuanceKey: randomUUID() });

    await db.orm.insert(creditGrants).values({ ...monthly('renewal'), paymentId: payment.id });
    await expect(db.orm.insert(creditGrants).values({ ...monthly('renewal'), paymentId: payment.id })).rejects.toMatchObject({ cause: { constraint: 'credit_grants_monthly_payment_unique' } });
    await db.orm.insert(creditGrants).values({ ...monthly('trial'), trialUseId });
    await expect(db.orm.insert(creditGrants).values({ ...monthly('trial'), trialUseId })).rejects.toMatchObject({ cause: { constraint: 'credit_grants_monthly_trial_unique' } });
    await expect(db.orm.insert(creditGrants).values(monthly('trial'))).rejects.toMatchObject({ cause: { constraint: 'credit_grants_monthly_origin_check' } });
  });

  it('checks the plan, subscription status and billing dates as a single state', async () => {
    const state = { ledgerId, plan: 'plus', status: 'trial', periodStart: startedAt, anchorDay: 1, nextBillingDate: '2026-05-01' };
    for (const invalid of [
      { ...state, plan: 'basic' },
      { ...state, status: 'paid', nextBillingDate: null },
      { ...state, nextBillingDate: '2026-04-01' }
    ]) {
      await expect(db.orm.insert(ledgerSubscriptions).values(invalid)).rejects.toMatchObject({ cause: { constraint: 'ledger_subscriptions_state_check' } });
    }
    await db.orm.insert(ledgerSubscriptions).values(state);
    await db.orm.update(ledgerSubscriptions).set({ plan: 'plus', status: 'paid' }).where(eq(ledgerSubscriptions.ledgerId, ledgerId));
    await db.orm.update(ledgerSubscriptions).set({ plan: 'free', status: 'free', nextBillingDate: null, anchorDay: null, periodStart: null }).where(eq(ledgerSubscriptions.ledgerId, ledgerId));
  });
});
