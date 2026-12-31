import { ok } from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { getKstDateParts } from '@repo/domain';
import { and, eq } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import type { DataKeyCacheService } from '../../infra/crypto/data-key-cache.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assetEvents,
  expenses,
  expenseSplits,
  expenseOccurrences,
  installments,
  recurringRules,
  assets,
  cardConditions,
  cards,
  ledgerKeys,
  ledgerMembers,
  ledgerMonths,
  monthlyBudgets,
  categories,
  ledgers,
  marketPrices,
  operations,
  ledgerSubscriptions,
  userBusinesses,
  userKeys,
  users
} from '../../infra/database/schema';
import type { StorageService } from '../../infra/storage/storage.service';
import { AssetsService } from '../assets/assets.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerMonthsService } from '../ledger-months/ledger-months.service';
import { shiftMonth, toMonthDate } from '../ledger-months/month-date';
import { insertMonthSchedule } from '../ledger-months/month-schedule';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { LedgerAssetSettingsService } from '../ledger-settings/assets/ledger-asset-settings.service';
import { createAssetSchema } from '../ledger-settings/assets/ledger-assets.dto';
import { LedgerBudgetSettingsService } from '../ledger-settings/budget/ledger-budget-settings.service';
import { LedgerSettingsQueryService } from '../ledger-settings/ledger-settings-query.service';
import { SettlementTotalsService } from '../settlement/settlement-totals.service';
import { ProfileService } from '../users/profile.service';

import type { OnboardingInput } from './onboarding.dto';
import { OnboardingService } from './onboarding.service';

const url = process.env.ONBOARDING_TEST_DATABASE_URL;
const integration = url && new URL(url).pathname === '/miriondon_test' ? describe : describe.skip;

integration('onboarding PostgreSQL transaction', () => {
  const config = new ConfigService({ DATABASE_URL: url, SESSION_HMAC_KEY: Buffer.alloc(32, 5).toString('base64') });
  const db = new DatabaseService(config);
  const crypto = new CryptoService(config);
  const totals = new SettlementTotalsService(db, crypto);
  const months = new LedgerMonthsService(db, crypto, new LedgerAccessService(db, crypto, {} as DataKeyCacheService), totals);
  const service = new OnboardingService(db, crypto, {} as DataKeyCacheService, months);
  const profile = new ProfileService(db, crypto, {} as DataKeyCacheService, {} as StorageService);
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
    ok(user);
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
    ok(person);
    expect(person.status).toBe('unjoined');
    expect(person.userId).toBeNull();
    const legacyInput = { ...input, outsiders: input.outsiders.map(({ id: _id, ...item }) => item) };
    const legacyHash = crypto.hash('SESSION_HMAC_KEY', `onboarding:v1:${userId}:${JSON.stringify(legacyInput)}`);
    await db.orm.update(operations).set({ requestHash: legacyHash }).where(eq(operations.ledgerId, id));
    await expect(service.create(auth, input)).resolves.toEqual({ ledgerId: id });
    await expect(service.create(auth, { ...input, name: '다른 이름' })).rejects.toThrow();
    const [ledger] = await db.orm.select().from(ledgers).where(eq(ledgers.id, id));
    ok(ledger);
    expect(crypto.decrypt(key, ledger.nameCipher, `ledger:${id}:ledgers:${id}:name:1`)).toBe(input.name);
    expect(await db.orm.select().from(ledgerKeys).where(eq(ledgerKeys.ledgerId, id))).toHaveLength(1);
    expect(await db.orm.select().from(ledgerMembers).where(eq(ledgerMembers.ledgerId, id))).toHaveLength(2);
    const firstMonths = await db.orm.select().from(ledgerMonths).where(eq(ledgerMonths.ledgerId, id));
    expect(firstMonths).toHaveLength(1);
    const budgets = await db.orm.select().from(monthlyBudgets).where(eq(monthlyBudgets.monthId, firstMonths[0]!.id));
    const initialCategories = await db.orm.select().from(categories).where(eq(categories.ledgerId, id));
    expect(budgets.length).toBeGreaterThan(0);
    expect(budgets.map((row) => row.categoryId).sort()).toEqual(initialCategories.map((row) => row.id).sort());
    const actualAssets = await db.orm.select().from(assets).where(eq(assets.ledgerId, id));
    expect(actualAssets).toHaveLength(2);
    expect(actualAssets.find((asset) => asset.ownerMemberId === inputOwner)).toBeDefined();
    await db.orm
      .update(ledgerSubscriptions)
      .set({ plan: 'basic', status: 'paid', anchorDay: 1, periodStart: new Date('2026-01-01T00:00:00+09:00'), nextBillingDate: '2026-02-01' })
      .where(eq(ledgerSubscriptions.ledgerId, id));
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
    ok(owner);
    const cache = { getKey: jest.fn(async () => Buffer.from(key)) } as unknown as DataKeyCacheService;
    const settings = new LedgerAssetSettingsService(db, crypto, new LedgerAccessService(db, crypto, cache));
    const created = await settings.createAsset(
      auth,
      id,
      createAssetSchema.parse({
        name: '비상금',
        institution: '은행',
        ownerMemberId: owner.id,
        kind: 'savings_deposit',
        subtype: 'bank_account',
        balance: null,
        memo: '',
        currency: 'KRW'
      }),
      'secret'
    );
    let [asset] = await db.orm.select().from(assets).where(eq(assets.id, created.id));
    ok(asset);
    expect(asset.kind).toBe('savings_deposit');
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
    ok(asset);
    expect(asset.kind).toBe('cash_account');
    if (!asset.balanceCipher) throw new Error('초기 잔액이 없습니다.');
    expect(crypto.decrypt(key, asset.balanceCipher, `ledger:${id}:assets:${created.id}:balance:1`)).toBe('0');
  });

  it('고정 지출의 준비금은 계좌 사이에서 이동하고 실제 납부만 순자산에서 차감된다', async () => {
    const access = new LedgerAccessService(db, crypto, { getKey: async () => Buffer.from(key) } as unknown as DataKeyCacheService);
    const budget = new LedgerBudgetSettingsService(db, crypto, access, totals);
    const query = new LedgerSettingsQueryService(db, crypto, access);
    const overview = new AssetsService(db, crypto, access, totals);
    const settings = await query.get(auth, id, 'secret');
    const [payment, source] = settings.assets.filter((asset) => asset.subtype === 'bank_account');
    ok(payment && source && settings.categories[0]);
    const [month] = await db.orm.select().from(ledgerMonths).where(eq(ledgerMonths.ledgerId, id));
    ok(month);
    const input = {
      title: '12월 관리비',
      payer: '관리사무소',
      amount: '5000',
      ownerMemberId: payment.ownerMemberId,
      personId: null,
      assetId: payment.id,
      cardId: null,
      categoryId: settings.categories[0].id,
      day: 10,
      monthOffset: 0,
      incomeType: null
    };
    await expect(budget.createRecurringRule(auth, id, { ...input, kind: 'expense', fundingAssetId: randomUUID() }, 'secret')).rejects.toThrow('송금 계좌');
    const created = await budget.createRecurringRule(auth, id, { ...input, kind: 'expense', fundingAssetId: source.id }, 'secret');
    const saved = (await query.get(auth, id, 'secret')).recurringRules.find((rule) => rule.id === created.id)!;
    expect(saved.fundingAssetId).toBe(source.id);
    const rules = await db.orm.select().from(recurringRules).where(eq(recurringRules.id, created.id));
    await db.orm.transaction((tx) => insertMonthSchedule(tx, crypto, key, 1, id, month.month, new Date(), rules));
    await budget.updateRecurringRule(auth, id, created.id, { ...input, status: 'active', version: saved.version, fundingAssetId: null }, 'secret');
    expect((await query.get(auth, id, 'secret')).recurringRules.find((rule) => rule.id === created.id)?.fundingAssetId).toBeNull();

    const flows = async () => {
      const result = await overview.getAssetsOverview(auth, id, 'secret');
      return [source, payment].map((account) => result.assets.find((asset) => asset.id === account.id)!.expectedFlows);
    };
    const [outgoing, incoming] = await flows();
    ok(outgoing && incoming && incoming[0] && incoming[1]);
    const detail = { label: '관리사무소 · 12월 관리비', amount: 5000 };
    expect(outgoing).toMatchObject([{ ...detail, direction: 'outflow', subLabel: expect.stringContaining(payment.name) }]);
    expect(incoming).toMatchObject([
      { ...detail, direction: 'inflow', subLabel: expect.stringContaining(source.name) },
      { ...detail, direction: 'outflow' }
    ]);
    expect(incoming[0].id).not.toBe(incoming[1].id);
    await db.orm.update(expenseOccurrences).set({ status: 'pending' }).where(eq(expenseOccurrences.sourceRuleId, created.id));
    expect(await flows()).toEqual([[], [incoming[1]]]);
    await db.orm.update(expenseOccurrences).set({ status: 'needs_preparation', fundingAssetId: payment.id }).where(eq(expenseOccurrences.sourceRuleId, created.id));
    expect(await flows()).toEqual([[], [incoming[1]]]);
  });

  it('stores foreign cash quantity exactly and retrieves the latest rate in its original unit', async () => {
    const [owner] = await db.orm
      .select()
      .from(ledgerMembers)
      .where(and(eq(ledgerMembers.ledgerId, id), eq(ledgerMembers.userId, userId)));
    ok(owner);
    const cache = { getKey: jest.fn(async () => Buffer.from(key)) } as unknown as DataKeyCacheService;
    const settings = new LedgerAssetSettingsService(db, crypto, new LedgerAccessService(db, crypto, cache));
    const created = await settings.createAsset(
      auth,
      id,
      {
        name: '외화 현금',
        institution: '',
        ownerMemberId: owner.id,
        kind: 'other_asset',
        subtype: 'foreign_cash',
        balance: '0',
        memo: '',
        currency: 'JPY',
        quantity: '1234.567890'
      },
      'secret'
    );
    const [saved] = await db.orm.select().from(assets).where(eq(assets.id, created.id));
    ok(saved);
    expect(saved).toMatchObject({ currency: 'JPY', quantityUnit: 'JPY', valuationMode: 'market', balanceCipher: null });
    if (!saved.quantityCipher) throw new Error('외화 보유량이 없습니다.');
    expect(crypto.decrypt(key, saved.quantityCipher, `ledger:${id}:assets:${created.id}:quantity:1`)).toBe('1234.567890');
    const [event] = await db.orm.select().from(assetEvents).where(eq(assetEvents.assetId, created.id));
    ok(event);
    expect(event.valueKind).toBe('quantity');
    expect(crypto.decrypt(key, event.afterCipher, `ledger:${id}:asset_events:${event.id}:after:1`)).toBe('1234.567890');
    await db.orm.insert(marketPrices).values({
      id: randomUUID(),
      priceKind: 'exchange_rate',
      baseUnit: 'JPY(100)',
      quoteCurrency: 'KRW',
      price: '819.96',
      provider: 'test',
      priceType: 'reference',
      quotedAt: new Date('2099-01-01T00:00:00Z'),
      fetchedAt: new Date('2099-01-01T00:00:00Z')
    });
    await expect(settings.getExchangeRate(auth, id, 'JPY', 'secret')).resolves.toMatchObject({ baseUnit: 'JPY(100)', price: '819.96', provider: 'test' });
    await expect(settings.getExchangeRate(auth, id, 'ZZZ', 'secret')).rejects.toThrow('환율');
  });

  it('stores gold quantities and their units exactly and retrieves the latest gold price', async () => {
    const [owner] = await db.orm
      .select()
      .from(ledgerMembers)
      .where(and(eq(ledgerMembers.ledgerId, id), eq(ledgerMembers.userId, userId)));
    ok(owner);
    const cache = { getKey: jest.fn(async () => Buffer.from(key)) } as unknown as DataKeyCacheService;
    const settings = new LedgerAssetSettingsService(db, crypto, new LedgerAccessService(db, crypto, cache));
    for (const [kind, subtype, quantityUnit] of [
      ['other_asset', 'physical_gold', '돈'],
      ['investment', 'gold_account', 'g'],
      ['investment', 'silver_account', '돈'],
      ['other_asset', 'physical_silver', 'kg']
    ] as const) {
      const created = await settings.createAsset(
        auth,
        id,
        { name: subtype, institution: '', ownerMemberId: owner.id, kind, subtype, balance: '0', memo: '', currency: 'KRW', quantity: '1.250000', quantityUnit },
        'secret'
      );
      const [saved] = await db.orm.select().from(assets).where(eq(assets.id, created.id));
      ok(saved);
      expect(saved).toMatchObject({ currency: 'KRW', quantityUnit, valuationMode: 'market', balanceCipher: null });
      if (!saved.quantityCipher) throw new Error('귀금속 보유량이 없습니다.');
      expect(crypto.decrypt(key, saved.quantityCipher, `ledger:${id}:assets:${created.id}:quantity:1`)).toBe('1.250000');
      const [event] = await db.orm.select().from(assetEvents).where(eq(assetEvents.assetId, created.id));
      ok(event);
      expect(event.valueKind).toBe('quantity');
      expect(crypto.decrypt(key, event.afterCipher, `ledger:${id}:asset_events:${event.id}:after:1`)).toBe('1.250000');
    }
    await db.orm.insert(marketPrices).values({
      id: randomUUID(),
      priceKind: 'gold',
      baseUnit: 'g',
      quoteCurrency: 'KRW',
      price: '160630',
      provider: 'test',
      priceType: 'spot',
      quotedAt: new Date('2099-01-01T00:00:00Z'),
      fetchedAt: new Date('2099-01-01T00:00:00Z')
    });
    await expect(settings.getMetalPrice(auth, id, 'secret', 'gold')).resolves.toMatchObject({ baseUnit: 'g', price: '160630', provider: 'test' });
  });

  it('returns stored exclusion text when reading card settings', async () => {
    const [owner] = await db.orm
      .select()
      .from(ledgerMembers)
      .where(and(eq(ledgerMembers.ledgerId, id), eq(ledgerMembers.userId, userId)));
    ok(owner);
    const [account] = await db.orm
      .select()
      .from(assets)
      .where(and(eq(assets.ledgerId, id), eq(assets.ownerMemberId, owner.id)));
    ok(account);
    const conditionId = randomUUID();
    const cardId = randomUUID();
    const enc = (table: string, recordId: string, field: string, value: string) => crypto.encrypt(key, value, `ledger:${id}:${table}:${recordId}:${field}:1`, 1);
    await db.orm.insert(cardConditions).values({
      id: conditionId,
      version: 1,
      performancePeriod: 'month',
      installmentRule: 'first_month_total',
      sourceUrl: 'https://example.test',
      reviewStatus: 'verified',
      createdAt: new Date(),
      exclusionText: '세금 제외\n단, 예외는 인정'
    });
    await db.orm.insert(cards).values({
      id: cardId,
      ledgerId: id,
      ownerMemberId: owner.id,
      createdBy: owner.id,
      conditionId,
      displayNameCipher: enc('cards', cardId, 'display_name', '카드'),
      issuerCipher: enc('cards', cardId, 'issuer', '카드사'),
      lastFourCipher: enc('cards', cardId, 'last_four', '0042'),
      paymentAssetId: account.id,
      fundingAssetId: account.id,
      paymentDay: 14,
      cardType: 'credit',
      status: 'active',
      version: 1n,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    const cache = { getKey: jest.fn(async () => Buffer.from(key)) } as unknown as DataKeyCacheService;
    const query = new LedgerSettingsQueryService(db, crypto, new LedgerAccessService(db, crypto, cache));
    const result = await query.get(auth, id, 'secret');
    expect(result.cards.find((item) => item.id === cardId)?.exclusionText).toBe('세금 제외\n단, 예외는 인정');
  });

  it('limits split decryption to recent months while preserving whole-history category flags', async () => {
    const [owner] = await db.orm
      .select()
      .from(ledgerMembers)
      .where(and(eq(ledgerMembers.ledgerId, id), eq(ledgerMembers.userId, userId)));
    const [asset] = await db.orm.select().from(assets).where(eq(assets.ledgerId, id));
    const [category] = await db.orm.select().from(categories).where(eq(categories.ledgerId, id));
    const cache = { getKey: jest.fn(async () => Buffer.from(key)) } as unknown as DataKeyCacheService;
    const query = new LedgerSettingsQueryService(db, crypto, new LedgerAccessService(db, crypto, cache));
    if (!asset || !owner || !category) throw new Error('Missing category fixture');
    const before = (await query.get(auth, id, 'secret')).categories.find((item) => item.id === category.id)!;
    const { year, monthDate } = getKstDateParts();
    const previousYearMonth = `${year - 1}-01-01`;
    const oldMonth = `${year - 3}-01-01`;
    const next = shiftMonth(year, Number(monthDate.slice(5, 7)), 1);
    const futureMonth = toMonthDate(next.year, next.month);
    const expenseId = randomUUID();
    const enc = (table: string, recordId: string, field: string, value: string) => crypto.encrypt(key, value, `ledger:${id}:${table}:${recordId}:${field}:1`, 1);
    await db.orm.insert(expenses).values({
      id: expenseId,
      ledgerId: id,
      assetId: asset.id,
      ownerMemberId: owner.id,
      userMemberId: owner.id,
      transactionDate: oldMonth,
      merchantCipher: enc('expenses', expenseId, 'merchant', '테스트 상점'),
      approvedAmountCipher: enc('expenses', expenseId, 'approved_amount', '385'),
      discountAmountCipher: enc('expenses', expenseId, 'discount_amount', '0'),
      sourceKind: 'manual',
      version: 1n,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    await db.orm
      .insert(installments)
      .values({ id: randomUUID(), ledgerId: id, expenseId, totalCount: 3, initialNo: 1, kind: 'interest_free', status: 'active', createdAt: new Date(), updatedAt: new Date() });

    const excluded: Buffer[] = [];
    for (const [budgetMonth, amount] of [
      [oldMonth, '385'],
      [previousYearMonth, '120'],
      [monthDate, '25'],
      [futureMonth, '70']
    ] as const) {
      const occurrenceId = randomUUID();
      await db.orm.insert(expenseOccurrences).values({
        id: occurrenceId,
        ledgerId: id,
        expenseId,
        budgetMonth,
        status: 'paid',
        paymentAssetId: asset.id,
        principalCipher: enc('expense_occurrences', occurrenceId, 'principal', amount),
        feeCipher: enc('expense_occurrences', occurrenceId, 'fee', '0'),
        payableCipher: enc('expense_occurrences', occurrenceId, 'payable', amount),
        version: 1n,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      const splitId = randomUUID();
      const grossCipher = enc('expense_splits', splitId, 'gross', amount);
      if (budgetMonth === oldMonth || budgetMonth === futureMonth) excluded.push(grossCipher);
      await db.orm.insert(expenseSplits).values({
        id: splitId,
        ledgerId: id,
        occurrenceId,
        categoryId: category.id,
        grossCipher,
        discountCipher: enc('expense_splits', splitId, 'discount', '0'),
        feeCipher: enc('expense_splits', splitId, 'fee', '0'),
        sortOrder: 0,
        allocationOrder: 0,
        receivableShareCipher: enc('expense_splits', splitId, 'receivable_share', '0')
      });
    }

    const decrypt = jest.spyOn(crypto, 'decrypt');
    const result = await query.get(auth, id, 'secret');
    const savedCategory = result.categories.find((item) => item.id === category.id)!;
    expect(savedCategory).toMatchObject({ hasTransactions: true, hasFutureTransactions: true, hasActiveInstallments: true, lastYearMonthlyAverageSpend: 120 });
    expect(savedCategory.currentMonthSpent).toBe(before.currentMonthSpent + 25);
    for (const cipher of excluded) expect(decrypt).not.toHaveBeenCalledWith(expect.anything(), cipher, expect.anything());
    decrypt.mockRestore();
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
    ok(updatedUser);
    const result = await profile.getTax({ ...auth, user: updatedUser });
    expect(result.profile?.businesses[0]?.name).toBe('사업체');
    const rows = await db.orm.select().from(userBusinesses).where(eq(userBusinesses.userId, userId));
    ok(rows[0]);
    expect(rows).toHaveLength(1);
    expect(crypto.decrypt(key, rows[0].nameCipher, `account:${userId}:user_businesses:${rows[0].id}:name:1`)).toBe('사업체');
    await db.orm
      .update(ledgerSubscriptions)
      .set({ plan: 'basic', status: 'paid', anchorDay: 1, periodStart: new Date('2026-01-01T00:00:00+09:00'), nextBillingDate: '2026-02-01' })
      .where(eq(ledgerSubscriptions.ledgerId, ledgerId));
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
