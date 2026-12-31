import { ok } from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { and, eq } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DataKeyCacheService } from '../../infra/crypto/data-key-cache.service';
import { DatabaseService } from '../../infra/database/database.service';
import { ledgerMembers, userBusinesses, userKeys, users } from '../../infra/database/schema';
import type { RedisService } from '../../infra/redis/redis.service';
import { StorageService } from '../../infra/storage/storage.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerMonthsService } from '../ledger-months/ledger-months.service';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { OnboardingService } from '../onboarding/onboarding.service';
import { SettlementTotalsService } from '../settlement/settlement-totals.service';

import { ProfileService } from './profile.service';

const url = process.env.ONBOARDING_TEST_DATABASE_URL;
const integration = url && new URL(url).pathname === '/miriondon_test' ? describe : describe.skip;
integration('profile account settings', () => {
  const config = new ConfigService({ DATABASE_URL: url, SESSION_HMAC_KEY: Buffer.alloc(32, 5).toString('base64'), USER_REF_HMAC_KEY: Buffer.alloc(32, 6).toString('base64') });
  const db = new DatabaseService(config);
  const crypto = new CryptoService(config);
  const cached = new Map<string, string>();
  const redis = {
    getJson: async (key: string) => cached.get(key) ?? null,
    cacheSessionKey: async (_session: string, key: string, value: string) => {
      cached.set(key, value);
      return true;
    }
  } as unknown as RedisService;
  const keyCache = new DataKeyCacheService(redis, crypto);
  const totals = new SettlementTotalsService(db, crypto);
  const months = new LedgerMonthsService(db, crypto, new LedgerAccessService(db, crypto, keyCache), totals);
  const onboarding = new OnboardingService(db, crypto, keyCache, months);
  const storage = { uploadProfileImage: jest.fn(), signedReadUrl: jest.fn(), deleteObject: jest.fn() } as unknown as StorageService;
  const profile = new ProfileService(db, crypto, keyCache, storage);
  const userId = randomUUID();
  const ledgerId = randomUUID();
  const key = Buffer.alloc(32, 7);
  let auth: AuthenticatedRequest['authenticated'];
  beforeAll(async () => {
    jest.spyOn(crypto, 'createKey').mockImplementation(async () => ({ key: Buffer.from(key), wrapped: Buffer.from('wrapped'), name: 'test-kms' }));
    jest.spyOn(crypto, 'wrapRecoveryKey').mockReturnValue({ wrapped: Buffer.from('recovery'), fingerprint: 'a'.repeat(64) });
    jest.spyOn(crypto, 'unwrap').mockImplementation(async () => Buffer.from(key));
    const [user] = await db.orm
      .insert(users)
      .values({ id: userId, kakaoSubjectCipher: Buffer.from('x'), kakaoLookupHash: Buffer.from(randomUUID()), sessionUserRef: Buffer.from(randomUUID()) })
      .returning();
    ok(user);
    await db.orm.insert(userKeys).values({ id: randomUUID(), userId, keyVersion: 1, kmsKeyRef: 'test', wrappedKey: Buffer.from('wrapped'), status: 'active' });
    auth = { id: 'test', key: 'test', user, userRef: 'test' } as AuthenticatedRequest['authenticated'];
    await onboarding.create(auth, { ledgerId, name: '테스트 가계부', icon: 'home', taxEnabled: false, invitees: [], outsiders: [], assets: [{ kind: 'cash', name: '현금', balance: 0 }] });
  });
  afterAll(async () => {
    await db.onModuleDestroy();
  });
  const refreshedAuth = async () => {
    const [user] = await db.orm.select().from(users).where(eq(users.id, userId));
    ok(user);
    return { ...auth, user };
  };
  it('encrypts the profile and updates the linked member display name', async () => {
    await profile.saveProfile(auth, { name: '새 이름', email: 'new@example.com', avatarColor: 'mint', avatarMode: 'color' });
    const [user] = await db.orm.select().from(users).where(eq(users.id, userId));
    ok(user);
    expect(crypto.decrypt(key, user.displayNameCipher!, `account:${userId}:users:${userId}:display_name:1`)).toBe('새 이름');
    const [member] = await db.orm
      .select()
      .from(ledgerMembers)
      .where(and(eq(ledgerMembers.userId, userId), eq(ledgerMembers.ledgerId, ledgerId)));
    ok(member);
    expect(crypto.decrypt(key, member.displayNameCipher, `ledger:${ledgerId}:ledger_members:${member.id}:display_name:1`)).toBe('새 이름');
    expect((await profile.get(await refreshedAuth())).avatarColor).toBe('mint');
  });
  it('accepts only a ledger the user participates in', async () => {
    await profile.saveDefault(auth, { defaultLedgerId: ledgerId });
    expect((await profile.get(await refreshedAuth())).defaultLedgerId).toBe(ledgerId);
    await expect(profile.saveDefault(auth, { defaultLedgerId: randomUUID() })).rejects.toThrow();
    expect((await profile.get(await refreshedAuth())).defaultLedgerId).toBe(ledgerId);
  });
  it('persists encrypted tax and business data without overwriting other settings', async () => {
    const id = randomUUID();
    await profile.saveTax(auth, { taxStatus: '근로자', businesses: [{ id, name: '사업장', businessNumber: '123', vatType: '일반과세자', active: true }] });
    const [user] = await db.orm.select().from(users).where(eq(users.id, userId));
    ok(user);
    const result = await profile.getTax({ ...auth, user });
    expect(result.profile?.businesses[0]?.name).toBe('사업장');
    expect((await db.orm.select().from(userBusinesses).where(eq(userBusinesses.id, id)))[0]?.userId).toBe(userId);
    expect((await profile.get(await refreshedAuth())).defaultLedgerId).toBe(ledgerId);
  });
  it('reuses the session account key across tax saves and reads', async () => {
    const context = { ...auth, key: `session:${'a'.repeat(64)}`, userRef: crypto.hash('USER_REF_HMAC_KEY', userId).toString('hex') };
    const secret = Buffer.alloc(32, 3).toString('base64url');
    const unwrap = jest.mocked(crypto.unwrap);
    unwrap.mockClear();
    await profile.saveTax(context, { taxStatus: '해당 없음', businesses: [] }, secret);
    await profile.saveTax(context, { taxStatus: '근로자', businesses: [] }, secret);
    const [user] = await db.orm.select().from(users).where(eq(users.id, userId));
    ok(user);
    const result = await profile.getTax({ ...context, user }, secret);
    expect(result.profile?.taxStatus).toBe('근로자');
    expect(unwrap).toHaveBeenCalledTimes(2);
    expect(unwrap.mock.calls.filter((call) => call[2].kind === 'account')).toHaveLength(1);
    expect(unwrap.mock.calls.filter((call) => call[2].kind === 'ledger')).toHaveLength(1);
    const [member] = await db.orm
      .select()
      .from(ledgerMembers)
      .where(and(eq(ledgerMembers.userId, userId), eq(ledgerMembers.ledgerId, ledgerId)));
    ok(member);
    if (!member.taxProfileCipher) throw new Error('Missing ledger tax profile');
    expect(JSON.parse(crypto.decrypt(key, member.taxProfileCipher, `ledger:${ledgerId}:ledger_members:${member.id}:tax_profile:1`)).taxStatus).toBe('근로자');
  });
});
