import { ok } from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import type { DataKeyCacheService } from '../../infra/crypto/data-key-cache.service';
import { DatabaseService } from '../../infra/database/database.service';
import { assets, ledgerInvitations, ledgerMembers, ledgerSubscriptions, userKeys, users } from '../../infra/database/schema';
import { MailService } from '../../infra/mail/mail.service';
import { RedisService } from '../../infra/redis/redis.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerMonthsService } from '../ledger-months/ledger-months.service';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { OnboardingService } from '../onboarding/onboarding.service';
import { SettlementTotalsService } from '../settlement/settlement-totals.service';

import { InvitationsService } from './invitations.service';

const url = process.env.ONBOARDING_TEST_DATABASE_URL;
const integration = url && new URL(url).pathname === '/miriondon_test' ? describe : describe.skip;

integration('invitation lifecycle in PostgreSQL', () => {
  const config = new ConfigService({ DATABASE_URL: url, CLIENT_ORIGIN: 'https://example.test', SESSION_HMAC_KEY: Buffer.alloc(32, 5).toString('base64') });
  const db = new DatabaseService(config);
  const crypto = new CryptoService(config);
  const mail = new MailService(config);
  const totals = new SettlementTotalsService(db, crypto);
  const months = new LedgerMonthsService(db, crypto, new LedgerAccessService(db, crypto, {} as DataKeyCacheService), totals);
  const onboarding = new OnboardingService(db, crypto, {} as DataKeyCacheService, months);
  const redis = {
    consumeRateLimit: jest.fn().mockResolvedValue({ allowed: true }),
    reserveInvitationDelivery: jest.fn().mockResolvedValue(true)
  } as unknown as RedisService;
  const service = new InvitationsService(db, crypto, mail, config, redis);
  const ledgerId = randomUUID();
  const ownerId = randomUUID();
  const outsiderId = randomUUID();
  const key = Buffer.alloc(32, 7);
  let auth: AuthenticatedRequest['authenticated'];
  let token = '';

  beforeAll(async () => {
    jest.spyOn(crypto, 'createKey').mockImplementation(async () => ({ key: Buffer.from(key), wrapped: Buffer.from('wrapped'), name: 'test-kms' }));
    jest.spyOn(crypto, 'wrapRecoveryKey').mockReturnValue({ wrapped: Buffer.from('recovery'), fingerprint: 'a'.repeat(64) });
    jest.spyOn(crypto, 'unwrap').mockImplementation(async () => Buffer.from(key));
    jest.spyOn(mail, 'sendInvitation').mockImplementation(async (_email, link) => {
      token = new URLSearchParams(new URL(link).hash.slice(1)).get('invite') ?? '';
    });
    const [user] = await db.orm
      .insert(users)
      .values({ id: ownerId, kakaoSubjectCipher: Buffer.from('x'), kakaoLookupHash: Buffer.from(randomUUID()), sessionUserRef: Buffer.from(randomUUID()) })
      .returning();
    ok(user);
    await db.orm.insert(userKeys).values({ id: randomUUID(), userId: ownerId, keyVersion: 1, kmsKeyRef: 'test', wrappedKey: Buffer.from('wrapped'), status: 'active' });
    auth = { id: 'test', key: 'test', user, userRef: 'test', newAccount: false } as AuthenticatedRequest['authenticated'];
    await onboarding.create(auth, {
      ledgerId,
      name: '테스트',
      icon: 'home',
      taxEnabled: false,
      invitees: [],
      outsiders: [{ id: outsiderId, name: '가족' }],
      assets: [{ kind: 'cash', name: '현금', balance: 0, ownerId: outsiderId }]
    });
    await db.orm
      .update(ledgerSubscriptions)
      .set({ plan: 'plus', status: 'paid', anchorDay: 1, periodStart: new Date('2026-01-01T00:00:00+09:00'), nextBillingDate: '2026-02-01' })
      .where(eq(ledgerSubscriptions.ledgerId, ledgerId));
  });
  afterAll(async () => {
    await db.onModuleDestroy();
  });

  const prepareInvitation = async () => {
    const invitationId = randomUUID();
    const raw = createHmac('sha256', key).update(`invite:v2:${ledgerId}:${outsiderId}:${invitationId}`).digest('base64url');
    const [owner] = await db.orm.select().from(ledgerMembers).where(eq(ledgerMembers.userId, ownerId));
    ok(owner);
    await db.orm.insert(ledgerInvitations).values({
      id: invitationId,
      ledgerId,
      memberId: outsiderId,
      invitedRole: 'member',
      createdBy: owner.id,
      tokenHash: createHash('sha256').update(raw).digest(),
      emailCipher: crypto.encrypt(key, 'example@example.test', `ledger:${ledgerId}:ledger_invitations:${invitationId}:email:1`, 1),
      status: 'pending'
    });
    await service.send(auth, ledgerId, invitationId);
    return invitationId;
  };

  it('cancels a duplicate member invitation without merging assets', async () => {
    const invitationId = await prepareInvitation();
    await expect(service.accept(auth, token)).rejects.toThrow('이미 참여 중인 구성원');
    const [target] = await db.orm.select().from(ledgerMembers).where(eq(ledgerMembers.id, outsiderId));
    const [asset] = await db.orm.select().from(assets).where(eq(assets.ledgerId, ledgerId));
    const [invitation] = await db.orm.select().from(ledgerInvitations).where(eq(ledgerInvitations.id, invitationId));
    ok(target && asset && invitation);
    expect(target.status).toBe('unjoined');
    expect(asset.ownerMemberId).toBe(outsiderId);
    expect(invitation.status).toBe('revoked');
    expect(invitation.emailCipher).toBeNull();
  });

  it('excludes a member with an unexpired invitation from expired invitations', async () => {
    const pendingId = await prepareInvitation();
    const [owner] = await db.orm.select().from(ledgerMembers).where(eq(ledgerMembers.userId, ownerId));
    if (!owner) throw new Error('Missing invitation owner');
    await db.orm.insert(ledgerInvitations).values({
      id: randomUUID(),
      ledgerId,
      memberId: outsiderId,
      invitedRole: 'member',
      createdBy: owner.id,
      status: 'expired'
    });

    await expect(service.listExpired(auth)).resolves.toEqual([]);
    await db.orm.update(ledgerInvitations).set({ status: 'expired' }).where(eq(ledgerInvitations.id, pendingId));
    await expect(service.listExpired(auth)).resolves.toEqual([{ ledgerId, memberId: outsiderId, ledgerName: '테스트' }]);
  });

  it('connects a different account to the same member and retains ownership', async () => {
    const invitationId = await prepareInvitation();
    const nextId = randomUUID();
    const [user] = await db.orm
      .insert(users)
      .values({ id: nextId, kakaoSubjectCipher: Buffer.from('x'), kakaoLookupHash: Buffer.from(randomUUID()), sessionUserRef: Buffer.from(randomUUID()) })
      .returning();
    ok(user);
    await db.orm.insert(userKeys).values({ id: randomUUID(), userId: nextId, keyVersion: 1, kmsKeyRef: 'test', wrappedKey: Buffer.from('wrapped'), status: 'active' });
    await expect(service.accept({ ...auth, user }, token)).resolves.toEqual({ ledgerId });
    const [target] = await db.orm.select().from(ledgerMembers).where(eq(ledgerMembers.id, outsiderId));
    const [asset] = await db.orm.select().from(assets).where(eq(assets.ledgerId, ledgerId));
    const [invitation] = await db.orm.select().from(ledgerInvitations).where(eq(ledgerInvitations.id, invitationId));
    ok(target && asset && invitation);
    expect(target.status).toBe('joined');
    expect(target.userId).toBe(nextId);
    expect(asset.ownerMemberId).toBe(outsiderId);
    expect(invitation.status).toBe('accepted');
    expect(invitation.tokenHash).toBeNull();
  });
});
