import { randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { and, eq } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import type { DataKeyCacheService } from '../../infra/crypto/data-key-cache.service';
import { DatabaseService } from '../../infra/database/database.service';
import { assetEvents, assets, ledgerKeys, ledgerMembers, ledgers, operations, ledgerSubscriptions, userBusinesses, userKeys, users } from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerSettingsService } from '../ledger-settings/ledger-settings.service';

import type { OnboardingInput } from './onboarding.dto';
import { OnboardingService } from './onboarding.service';

const url = process.env.ONBOARDING_TEST_DATABASE_URL;
const integration = url && new URL(url).pathname === '/miriondon_test' ? describe : describe.skip;

integration('onboarding PostgreSQL transaction', () => {
  const config = new ConfigService({ DATABASE_URL: url, SESSION_HMAC_KEY: Buffer.alloc(32, 5).toString('base64') });
  const db = new DatabaseService(config);
  const crypto = new CryptoService(config);
  const service = new OnboardingService(db, crypto, {} as DataKeyCacheService);
  const userId = randomUUID();
  const id = randomUUID();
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
    await db.orm.insert(userKeys).values({ id: randomUUID(), userId, keyVersion: 1, kmsKeyRef: 'test', wrappedKey: Buffer.from('wrapped'), status: 'active' });
    auth = { id: 'test', key: 'test', user, userRef: 'test' } as AuthenticatedRequest['authenticated'];
  });
  afterAll(async () => {
    await db.onModuleDestroy();
  });

  it('saves encrypted values atomically, distinguishes zero from unknown and prevents duplicate writes', async () => {
    const inputOwner = randomUUID();
    const input: OnboardingInput = {
      ledgerId: id,
      name: '테스트 가계부',
      icon: 'home',
      taxEnabled: false,
      invitees: [],
      outsiders: [{ id: inputOwner, name: '가족' }],
      assets: [
        { kind: 'cash', name: '현금', balance: 0 },
        { kind: 'bank_account', name: '계좌', balance: 0, ownerId: inputOwner }
      ]
    };
    await expect(service.create(auth, input)).resolves.toEqual({ ledgerId: id });
    await expect(service.create(auth, input)).resolves.toEqual({ ledgerId: id });
    const [person] = await db.orm.select().from(ledgerMembers).where(eq(ledgerMembers.id, inputOwner));
    expect(person.status).toBe('inactive');
    expect(person.userId).toBeNull();
    const legacyInput = { ...input, outsiders: input.outsiders.map(({ id: _id, ...item }) => item) };
    const legacyHash = crypto.hash('SESSION_HMAC_KEY', `onboarding:v1:${userId}:${JSON.stringify(legacyInput)}`);
    await db.orm.update(operations).set({ requestHash: legacyHash }).where(eq(operations.ledgerId, id));
    await expect(service.create(auth, input)).resolves.toEqual({ ledgerId: id });
    await expect(service.create(auth, { ...input, name: '다른 이름' })).rejects.toThrow();
    const [ledger] = await db.orm.select().from(ledgers).where(eq(ledgers.id, id));
    expect(crypto.decrypt(key, ledger.nameCipher, `ledger:${id}:ledgers:${id}:name:1`)).toBe(input.name);
    expect(await db.orm.select().from(ledgerKeys).where(eq(ledgerKeys.ledgerId, id))).toHaveLength(1);
    expect(await db.orm.select().from(ledgerMembers).where(eq(ledgerMembers.ledgerId, id))).toHaveLength(2);
    const actualAssets = await db.orm.select().from(assets).where(eq(assets.ledgerId, id));
    expect(actualAssets).toHaveLength(2);
    expect(actualAssets.find((asset) => asset.ownerMemberId === inputOwner)).toBeDefined();
    await db.orm.update(ledgerSubscriptions).set({ plan: 'basic', status: 'paid' }).where(eq(ledgerSubscriptions.ledgerId, id));
    expect(actualAssets.every((asset) => asset.balanceCipher !== null)).toBe(true);
    expect(await db.orm.select().from(assetEvents).where(eq(assetEvents.ledgerId, id))).toHaveLength(2);
    expect(
      await db.orm
        .select()
        .from(assets)
        .where(and(eq(assets.ledgerId, id), eq(assets.ownerMemberId, randomUUID())))
    ).toHaveLength(0);
  });

  it('creates a savings bank account and moves it between asset categories without changing its balance', async () => {
    const [owner] = await db.orm
      .select()
      .from(ledgerMembers)
      .where(and(eq(ledgerMembers.ledgerId, id), eq(ledgerMembers.userId, userId)));
    const cache = { getKey: jest.fn(async () => Buffer.from(key)) } as unknown as DataKeyCacheService;
    const settings = new LedgerSettingsService(db, crypto, cache);
    const created = await settings.createAsset(
      auth,
      id,
      {
        name: '비상금',
        institution: '은행',
        ownerMemberId: owner.id,
        kind: 'savings_investment',
        subtype: 'bank_account',
        balance: null,
        memo: '',
        currency: 'KRW'
      },
      'secret'
    );
    let [asset] = await db.orm.select().from(assets).where(eq(assets.id, created.id));
    expect(asset.kind).toBe('savings_investment');
    if (!asset.balanceCipher) throw new Error('초기 잔액이 없습니다.');
    expect(crypto.decrypt(key, asset.balanceCipher, `ledger:${id}:assets:${created.id}:balance:1`)).toBe('0');
    await settings.updateAsset(
      auth,
      id,
      created.id,
      {
        name: '비상금',
        institution: '은행',
        ownerMemberId: owner.id,
        kind: 'cash_account',
        subtype: 'bank_account',
        inactive: false,
        memo: '',
        version: '1'
      },
      'secret'
    );
    [asset] = await db.orm.select().from(assets).where(eq(assets.id, created.id));
    expect(asset.kind).toBe('cash_account');
    if (!asset.balanceCipher) throw new Error('초기 잔액이 없습니다.');
    expect(crypto.decrypt(key, asset.balanceCipher, `ledger:${id}:assets:${created.id}:balance:1`)).toBe('0');
  });

  it('persists the account tax profile and businesses with the account key', async () => {
    const ledgerId = randomUUID();
    await service.create(auth, {
      ledgerId,
      name: '사업 가계부',
      icon: 'home',
      taxEnabled: true,
      invitees: [],
      ownerTaxProfile: { taxStatus: '해당 없음', businesses: [{ id: 'local-business', name: '사업체', businessNumber: '123', vatType: '일반과세자', active: true }] },
      outsiders: [],
      assets: [{ kind: 'cash', name: '현금', balance: 0 }]
    });
    const [updatedUser] = await db.orm.select().from(users).where(eq(users.id, userId));
    const { profile } = await service.getTaxProfile({ ...auth, user: updatedUser });
    expect(profile?.businesses[0]?.name).toBe('사업체');
    const rows = await db.orm.select().from(userBusinesses).where(eq(userBusinesses.userId, userId));
    expect(rows).toHaveLength(1);
    expect(crypto.decrypt(key, rows[0].nameCipher, `account:${userId}:user_businesses:${rows[0].id}:name:1`)).toBe('사업체');
    await db.orm.update(ledgerSubscriptions).set({ plan: 'basic', status: 'paid' }).where(eq(ledgerSubscriptions.ledgerId, ledgerId));
  });

  it('rolls back a partially completed creation', async () => {
    const ledgerId = randomUUID();
    const original = crypto.encrypt.bind(crypto);
    const spy = jest.spyOn(crypto, 'encrypt').mockImplementation((keyValue, value, aad, version) => {
      if (aad.includes(':ledger_members:')) throw new Error('simulated failure');
      return original(keyValue, value, aad, version);
    });
    await expect(service.create(auth, { ledgerId, name: '실패', icon: 'home', taxEnabled: false, invitees: [], outsiders: [], assets: [{ kind: 'cash', name: '현금', balance: 0 }] })).rejects.toThrow(
      'simulated failure'
    );
    expect(await db.orm.select().from(ledgers).where(eq(ledgers.id, ledgerId))).toHaveLength(0);
    spy.mockRestore();
  });
});
