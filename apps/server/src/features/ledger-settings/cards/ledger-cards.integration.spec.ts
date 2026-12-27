import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ConfigService } from '@nestjs/config';
import { and, eq } from 'drizzle-orm';

import { CryptoService } from '../../../infra/crypto/crypto.service';
import type { DataKeyCacheService } from '../../../infra/crypto/data-key-cache.service';
import { DatabaseService } from '../../../infra/database/database.service';
import { assets, cardConditions, cardConditionTiers, cardPerformanceRules, cardProducts, cards, expenseOccurrences, expenses, ledgerMembers, userKeys, users } from '../../../infra/database/schema';
import type { RedisService } from '../../../infra/redis/redis.service';
import type { AuthenticatedRequest } from '../../auth/session.guard';
import { LedgerMonthsService } from '../../ledger-months/ledger-months.service';
import { OnboardingService } from '../../onboarding/onboarding.service';
import { SettlementMonthlyService } from '../../settlement/settlement-monthly.service';
import { SettlementTotalsService } from '../../settlement/settlement-totals.service';
import { LedgerAccessService } from '../access/ledger-access.service';
import { LedgerSettingsQueryService } from '../ledger-settings-query.service';

import type { CardDiscoveryService } from './card-discovery.service';
import { LedgerCardsService } from './ledger-cards.service';

const url = process.env.CARD_TEST_DATABASE_URL;
const integration = url && new URL(url).pathname === '/miriondon_card_test' ? describe : describe.skip;

integration('card catalog and registration PostgreSQL', () => {
  const config = new ConfigService({ DATABASE_URL: url, SESSION_HMAC_KEY: Buffer.alloc(32, 5).toString('base64') });
  const db = new DatabaseService(config);
  const crypto = new CryptoService(config);
  const key = Buffer.alloc(32, 7);
  const userId = randomUUID();
  const ledgerId = randomUUID();
  const cache = { getKey: jest.fn(async () => Buffer.from(key)) } as unknown as DataKeyCacheService;
  const reserveCardSearch = jest.fn(async () => 'ok' as const);
  const releaseCardSearch = jest.fn(async () => undefined);
  const searchContexts = new Map<string, unknown>();
  const redis = {
    reserveCardSearch,
    releaseCardSearch,
    setJson: async (key: string, value: unknown) => {
      searchContexts.set(key, value);
    },
    getJson: async (key: string) => searchContexts.get(key) ?? null
  } as unknown as RedisService;
  const productSuffix = randomUUID();
  const find = jest.fn<
    Promise<
      Array<{
        name: string;
        issuer: string;
        partner: string | null;
        edition: string | null;
        cardType: 'credit' | 'debit';
        sourceUrl: string;
        performanceDescription: string | null;
        exclusionText: string | null;
        benefitDescription: string | null;
      }>
    >,
    unknown[]
  >(async () => [
    {
      name: `테스트 드림 카드 ${productSuffix}`,
      issuer: '신한카드',
      partner: '예시증권',
      edition: null,
      cardType: 'credit' as const,
      sourceUrl: `https://www.shinhancard.com/product/${productSuffix}`,
      performanceDescription: '전월 30만원 이상',
      exclusionText: '세금 제외',
      benefitDescription: '일부 적립'
    }
  ]);
  const discovery = { find } as unknown as CardDiscoveryService;
  const totals = new SettlementTotalsService(db, crypto);
  const months = new LedgerMonthsService(db, crypto, new LedgerAccessService(db, crypto, cache), totals);
  const service = new LedgerCardsService(db, crypto, redis, new LedgerAccessService(db, crypto, cache), discovery);
  let auth: AuthenticatedRequest['authenticated'];
  let accountId: string;
  let productId: string;
  let logDirectory: string;
  const previousLogDirectory = process.env.CARD_SEARCH_LOG_DIR;

  beforeAll(async () => {
    logDirectory = await mkdtemp(join(tmpdir(), 'card-search-integration-'));
    process.env.CARD_SEARCH_LOG_DIR = logDirectory;
    jest.spyOn(crypto, 'createKey').mockImplementation(async () => ({ key: Buffer.from(key), wrapped: Buffer.from('wrapped'), name: 'test-kms' }));
    jest.spyOn(crypto, 'wrapRecoveryKey').mockReturnValue({ wrapped: Buffer.from('recovery'), fingerprint: 'a'.repeat(64) });
    const [user] = await db.orm
      .insert(users)
      .values({ id: userId, kakaoSubjectCipher: Buffer.from('x'), kakaoLookupHash: Buffer.from(randomUUID()), sessionUserRef: Buffer.from(randomUUID()) })
      .returning();
    await db.orm.insert(userKeys).values({ id: randomUUID(), userId, keyVersion: 1, kmsKeyRef: 'test', wrappedKey: Buffer.from('wrapped'), status: 'active' });
    auth = { id: 'test', key: 'test', user, userRef: 'test' } as AuthenticatedRequest['authenticated'];
    const onboarding = new OnboardingService(db, crypto, cache, months);
    await onboarding.create(auth, { ledgerId, name: '테스트', icon: 'home', taxEnabled: false, invitees: [], outsiders: [], assets: [{ kind: 'bank_account', name: '계좌', balance: 0 }] });
    const [account] = await db.orm.select().from(assets).where(eq(assets.ledgerId, ledgerId));
    accountId = account!.id;
  });
  afterAll(async () => {
    if (previousLogDirectory === undefined) delete process.env.CARD_SEARCH_LOG_DIR;
    else process.env.CARD_SEARCH_LOG_DIR = previousLogDirectory;
    await rm(logDirectory, { recursive: true, force: true });
    await db.onModuleDestroy();
  });

  it('blocks institution-only discovery while permitting catalog search', async () => {
    await expect(service.discover(auth, ledgerId, '미래에셋증권', 'secret')).rejects.toThrow('상품명');
    expect(find).not.toHaveBeenCalled();
    expect(await service.search(auth, ledgerId, '신한카드', 'secret')).toMatchObject({ institutionOnly: true });
  });

  it('stores AI results once and searches by product, issuer, and partner', async () => {
    const result = await service.discover(auth, ledgerId, '테스트 드림', 'secret');
    expect(result.products).toHaveLength(1);
    productId = result.products[0]!.id;
    const duplicate = await service.discover(auth, ledgerId, '테스트 드림', 'secret');
    expect(duplicate.products.some((product) => product.id === productId)).toBe(false);
    expect(find).toHaveBeenLastCalledWith('테스트 드림', expect.arrayContaining([expect.objectContaining({ name: `테스트 드림 카드 ${productSuffix}` })]), expect.any(Function), expect.any(Function));
    expect(await db.orm.select().from(cardProducts).where(eq(cardProducts.id, productId))).toHaveLength(1);
    expect(await db.orm.select().from(cardConditions).where(eq(cardConditions.productId, productId))).toHaveLength(1);
    expect((await service.search(auth, ledgerId, '드림', 'secret')).products.some((product) => product.id === productId)).toBe(true);
    expect((await service.search(auth, ledgerId, '신한카드 테스트 드림', 'secret')).products.some((product) => product.id === productId)).toBe(true);
    expect((await service.search(auth, ledgerId, '예시증권', 'secret')).products.some((product) => product.id === productId)).toBe(true);
    expect(releaseCardSearch).toHaveBeenCalledTimes(2);
  });

  it('registers a card atomically and retries without duplicate cards', async () => {
    const input = { productId, name: '내 카드', lastFour: '0042', paymentAssetId: accountId, fundingAssetId: accountId, paymentDay: 14, requestId: randomUUID() };
    const result = await service.create(auth, ledgerId, input, 'secret');
    await expect(service.create(auth, ledgerId, input, 'secret')).resolves.toEqual(result);
    await expect(service.create(auth, ledgerId, { ...input, name: '다른 이름' }, 'secret')).rejects.toThrow('이미 처리된 요청');
    const savedCards = await db.orm.select().from(cards).where(eq(cards.ledgerId, ledgerId));
    expect(savedCards).toHaveLength(1);
    const savedCard = savedCards[0]!;
    expect(savedCard.id).toBe(result.id);
    expect(crypto.decrypt(key, savedCard.lastFourCipher, `ledger:${ledgerId}:cards:${result.id}:last_four:1`)).toBe('0042');
    const [condition] = await db.orm.select().from(cardConditions).where(eq(cardConditions.id, savedCard.conditionId));
    expect(condition!.productId).toBe(productId);
    expect(condition!.exclusionText).toBe('세금 제외');
    expect(condition!.performanceDescription).toBe('전월 30만원 이상');
    const settlement = new SettlementMonthlyService(db, crypto, new LedgerAccessService(db, crypto, cache), totals, months);
    const report = await settlement.getMonthly(auth, ledgerId, { year: 2026, month: 12 }, 'secret');
    expect(report.cards.find((item) => item.id === result.id)).toMatchObject({ needsReview: true, rules: [] });
    expect(
      (
        await db.orm
          .select()
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, savedCard.ownerMemberId)))
      )[0]?.userId
    ).toBe(userId);
  });

  it('links catalog results and collection evidence even when AI refinement fails', async () => {
    const query = `로그 테스트 ${randomUUID()}`;
    const found = await service.search(auth, ledgerId, query, 'secret');
    if (!found.searchLogId) throw new Error('Missing search ID');
    expect(found.products).toEqual([]);
    const trace = { searches: [], attempts: [{ url: 'https://example.test/card', outcome: 'http_200' }], pages: [{ url: 'https://example.test/card', text: '수집 원문', selectedForAi: true }] };
    const failing = new LedgerCardsService(db, crypto, redis, new LedgerAccessService(db, crypto, cache), {
      find: async (
        _query: string,
        _existing: unknown,
        onCollected: (value: typeof trace, status: 'completed') => Promise<void>,
        onStage: (stage: string, status: 'failed', result: unknown) => Promise<void>
      ) => {
        await onCollected(trace, 'completed');
        await onStage('ai_request', 'failed', { reason: 'request_failed' });
        throw new Error('AI failure');
      }
    } as unknown as CardDiscoveryService);
    await expect(failing.discover(auth, ledgerId, query, 'secret', found.searchLogId)).rejects.toThrow('AI failure');
    const steps = (await readFile(join(logDirectory, `${found.searchLogId}.jsonl`), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(steps.find((step) => step.stage === 'catalog_search').result.products).toEqual([]);
    expect(steps.find((step) => step.stage === 'source_collection').result.trace).toEqual(trace);
    expect(steps.map((step) => [step.stage, step.status])).toEqual(
      expect.arrayContaining([
        ['database_before_discovery', 'completed'],
        ['ai_request', 'failed'],
        ['discovery', 'failed']
      ])
    );
    await expect(failing.discover(auth, ledgerId, `${query} 변경`, 'secret', found.searchLogId)).rejects.toThrow('검색 기록');
    const otherAuth = { ...auth, user: { ...auth.user, id: randomUUID() } };
    const accessible = { resolve: jest.fn(async () => ({ key: Buffer.from(key) })) } as unknown as LedgerAccessService;
    const otherService = new LedgerCardsService(db, crypto, redis, accessible, discovery);
    await expect(otherService.discover(otherAuth, ledgerId, query, 'secret', found.searchLogId)).rejects.toThrow('검색 기록');
  });

  it('does not insert duplicate products on concurrent discoveries', async () => {
    const suffix = randomUUID();
    const candidate = {
      name: `중복 확인 ${suffix}`,
      issuer: '신한카드',
      partner: '예시증권',
      edition: null,
      cardType: 'credit' as const,
      sourceUrl: `https://www.shinhancard.com/product/${suffix}`,
      performanceDescription: '전월 30만원 이상',
      exclusionText: '세금 제외',
      benefitDescription: '일부 적립'
    };
    find.mockResolvedValueOnce([candidate]).mockResolvedValueOnce([candidate]);
    const [first, second] = await Promise.all([service.discover(auth, ledgerId, `검색 ${suffix}`, 'secret'), service.discover(auth, ledgerId, `다른 검색 ${suffix}`, 'secret')]);
    expect([...first.products, ...second.products]).toHaveLength(1);
    expect(await db.orm.select().from(cardProducts).where(eq(cardProducts.productName, candidate.name))).toHaveLength(1);
  });

  it('deduplicates concurrent discoveries of the same Hyundai product code despite different names and event parameters', async () => {
    const suffix = randomUUID();
    const sourceUrl = `https://www.hyundaicard.com/cpc/cr/CPCCR0201_01.hc?cardWcd=${suffix}`;
    const candidate = {
      name: `테스트 프렌드 ${suffix}`,
      issuer: '현대카드',
      partner: null,
      edition: null,
      cardType: 'credit' as const,
      sourceUrl,
      performanceDescription: '전월 30만원 이상',
      exclusionText: null,
      benefitDescription: '일부 적립'
    };
    find.mockResolvedValueOnce([candidate]).mockResolvedValueOnce([{ ...candidate, name: `테스트 프랜드 ${suffix}`, sourceUrl: `${sourceUrl}&eventCode=TEST` }]);
    const results = await Promise.all([service.discover(auth, ledgerId, `검색 ${suffix}`, 'secret'), service.discover(auth, ledgerId, `다른 검색 ${suffix}`, 'secret')]);
    expect(results.flatMap((result) => result.products)).toHaveLength(1);
    const conditions = await db.orm.select().from(cardConditions).where(eq(cardConditions.sourceUrl, sourceUrl));
    const eventConditions = await db.orm
      .select()
      .from(cardConditions)
      .where(eq(cardConditions.sourceUrl, `${sourceUrl}&eventCode=TEST`));
    expect([...conditions, ...eventConditions]).toHaveLength(1);
  });

  it('finds matching credit and debit products without changing search terms', async () => {
    const suffix = randomUUID();
    const common = { issuer: '테스트카드', partner: null, edition: null, performanceDescription: '전월 30만원 이상', exclusionText: null, benefitDescription: '일부 적립' };
    const candidateService = new LedgerCardsService(db, crypto, redis, new LedgerAccessService(db, crypto, cache), {
      find: jest.fn(async () => [
        { ...common, name: `테스트 와우 신용 ${suffix}`, cardType: 'credit', sourceUrl: `https://example.test/credit/${suffix}` },
        { ...common, name: `테스트 와우 체크 ${suffix}`, cardType: 'debit', sourceUrl: `https://example.test/debit/${suffix}` }
      ])
    } as unknown as CardDiscoveryService);
    const discovered = await candidateService.discover(auth, ledgerId, `테스트 와우 ${suffix}`, 'secret');
    expect(discovered.products.map((product) => product.cardType).sort()).toEqual(['credit', 'debit']);
    const result = await candidateService.search(auth, ledgerId, `테스트 와우 ${suffix}`, 'secret');
    expect(result.products.map((product) => product.cardType).sort()).toEqual(['credit', 'debit']);
    expect((await candidateService.search(auth, ledgerId, `테스트 Wow ${suffix}`, 'secret')).products).toEqual([]);
  });

  it('stores and returns benefit-specific performance rules and tiers separately', async () => {
    const suffix = randomUUID();
    const candidate = {
      name: `혜택별 테스트 ${suffix}`,
      issuer: '테스트카드',
      partner: null,
      edition: null,
      cardType: 'credit' as const,
      sourceUrl: `https://example.test/grouped/${suffix}`,
      performanceDescription: '전월 실적',
      exclusionText: null,
      benefitDescription: '쇼핑 및 티타늄 서비스',
      quarterRules: [],
      monthlyRules: [
        { groupName: '쇼핑 서비스', threshold: 500000, evidence: '50만원 이상' },
        { groupName: '쇼핑 서비스', threshold: 1000000, evidence: '100만원 이상' },
        { groupName: '티타늄 서비스', threshold: 300000, evidence: '30만원 이상' }
      ]
    };
    const groupedService = new LedgerCardsService(db, crypto, redis, new LedgerAccessService(db, crypto, cache), { find: jest.fn(async () => [candidate]) } as unknown as CardDiscoveryService);
    const product = (await groupedService.discover(auth, ledgerId, `혜택별 ${suffix}`, 'secret')).products[0]!;
    const card = await groupedService.create(
      auth,
      ledgerId,
      { productId: product.id, name: '테스트 카드', lastFour: '1234', paymentAssetId: accountId, fundingAssetId: accountId, paymentDay: 14, requestId: randomUUID() },
      'secret'
    );
    const settings = await new LedgerSettingsQueryService(db, crypto, new LedgerAccessService(db, crypto, cache)).get(auth, ledgerId, 'secret');
    const saved = settings.cards.find((item) => item.id === card.id);
    expect(saved?.performanceRules.map((rule) => ({ name: rule.name, tiers: rule.tiers.map((tier) => ({ threshold: tier.threshold, benefitText: tier.benefitText })) }))).toEqual([
      {
        name: '월간 실적',
        tiers: [
          { threshold: '300000', benefitText: '티타늄 서비스' },
          { threshold: '500000', benefitText: '쇼핑 서비스' },
          { threshold: '1000000', benefitText: '쇼핑 서비스' }
        ]
      }
    ]);
  });

  it('stores discovered quarterly rules and sums the correct quarter across the year boundary', async () => {
    const suffix = randomUUID();
    const candidate = {
      name: `분기 ${suffix}`,
      issuer: '테스트카드',
      partner: null,
      edition: null,
      cardType: 'credit' as const,
      sourceUrl: `https://example.test/${suffix}`,
      performanceDescription: '분기 400만원',
      exclusionText: '세금 제외',
      benefitDescription: '분기 보너스',
      monthlyRules: [{ threshold: 500000, evidence: '전월 이용 금액 50만원' }],
      quarterRules: [{ threshold: 4000000, offset: -1 as const, evidence: '분기 실적 400만원' }]
    };
    const quarterService = new LedgerCardsService(db, crypto, redis, new LedgerAccessService(db, crypto, cache), { find: jest.fn(async () => [candidate]) } as unknown as CardDiscoveryService);
    const product = (await quarterService.discover(auth, ledgerId, `분기 ${suffix}`, 'secret')).products[0]!;
    const result = await quarterService.create(
      auth,
      ledgerId,
      { productId: product.id, name: '분기 테스트', lastFour: '0123', paymentAssetId: accountId, fundingAssetId: accountId, paymentDay: 14, requestId: randomUUID() },
      'secret'
    );
    const [cardRow] = await db.orm.select().from(cards).where(eq(cards.id, result.id));
    const card = cardRow!;
    const foundRules = await db.orm.select().from(cardPerformanceRules).where(eq(cardPerformanceRules.conditionId, card.conditionId));
    const rule = foundRules.find((item) => item.periodUnit === 'quarter')!;
    const monthlyRule = foundRules.find((item) => item.periodUnit === 'month')!;
    expect((await db.orm.select().from(cardConditionTiers).where(eq(cardConditionTiers.performanceRuleId, monthlyRule.id)))[0]?.threshold).toBe(500000n);
    expect(rule).toMatchObject({ periodUnit: 'quarter', anchorType: 'calendar_quarter', periodOffset: -1 });
    expect((await db.orm.select().from(cardConditionTiers).where(eq(cardConditionTiers.performanceRuleId, rule.id)))[0]?.threshold).toBe(4000000n);
    await expect(
      db.orm.insert(cardPerformanceRules).values({
        id: randomUUID(),
        conditionId: card.conditionId,
        sortOrder: 9,
        name: '잘못된 분기',
        periodType: 'rolling',
        periodUnit: 'quarter',
        periodLength: 1,
        anchorType: 'calendar_quarter',
        periodOffset: -1,
        aggregationType: 'sum'
      })
    ).rejects.toThrow();
    const ownerMemberId = card.ownerMemberId;
    for (const [month, amount] of [
      ['2025-10-01', '1000000'],
      ['2025-12-01', '2000000'],
      ['2026-01-01', '900000']
    ] as const) {
      const expenseId = randomUUID(),
        occurrenceId = randomUUID(),
        now = new Date();
      const enc = (table: string, id: string, field: string, value: string) => crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${id}:${field}:1`);
      await db.orm.insert(expenses).values({
        id: expenseId,
        ledgerId,
        cardId: card.id,
        ownerMemberId,
        userMemberId: ownerMemberId,
        transactionDate: month,
        merchantCipher: enc('expenses', expenseId, 'merchant', '테스트'),
        approvedAmountCipher: enc('expenses', expenseId, 'approved_amount', amount),
        discountAmountCipher: enc('expenses', expenseId, 'discount_amount', '0'),
        sourceKind: 'manual',
        version: 1n,
        createdAt: now,
        updatedAt: now
      });
      await db.orm.insert(expenseOccurrences).values({
        id: occurrenceId,
        ledgerId,
        expenseId,
        budgetMonth: month,
        paymentAssetId: accountId,
        status: 'paid',
        principalCipher: enc('expense_occurrences', occurrenceId, 'principal', amount),
        feeCipher: enc('expense_occurrences', occurrenceId, 'fee', '0'),
        payableCipher: enc('expense_occurrences', occurrenceId, 'payable', amount),
        performanceState: 'included',
        performanceAmountCipher: enc('expense_occurrences', occurrenceId, 'performance_amount', amount),
        version: 1n,
        createdAt: now,
        updatedAt: now
      });
    }
    const report = await new SettlementMonthlyService(db, crypto, new LedgerAccessService(db, crypto, cache), totals, months).getMonthly(auth, ledgerId, { year: 2026, month: 1 }, 'secret');
    expect(report.cards.find((item) => item.id === card.id)?.rules.find((item) => item.id === rule.id)).toMatchObject({
      currentAmount: 900000,
      applied: { amount: 3000000, basisLabel: '직전 분기 2025.10~2025.12' }
    });
  });
});
