import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { HttpException, HttpStatus, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { getKstDateParts } from '@repo/domain';
import { and, count, eq, exists, gt, isNull } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { cardConditions, cardProducts, creditGrants, ledgerMembers, ledgerMonths, ledgers, ledgerSubscriptions, monthlyBudgets, userKeys, userPasses, users } from '../../infra/database/schema';
import { RedisService } from '../../infra/redis/redis.service';
import { AuthService, CURRENT_TERMS_VERSION, DEMO_SESSION_SECONDS } from '../auth/auth.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { ExpensesService } from '../expenses/expenses.service';
import { IncomesService } from '../incomes/incomes.service';
import { PurgeService } from '../jobs/purge.service';
import { shiftMonth } from '../ledger-months/month-date';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { LedgerAssetSettingsService } from '../ledger-settings/assets/ledger-asset-settings.service';
import { LedgerBudgetSettingsService } from '../ledger-settings/budget/ledger-budget-settings.service';
import { LedgerCardsService } from '../ledger-settings/cards/ledger-cards.service';
import { LedgerSettingsQueryService } from '../ledger-settings/ledger-settings-query.service';
import { OnboardingService } from '../onboarding/onboarding.service';

import type { DemoSessionResponseDto } from './demo.dto';

const DEMO_START_RATE_LIMIT_MAX = process.env.NODE_ENV === 'production' ? 8 : 100;
const DEMO_RESET_RATE_LIMIT_MAX = process.env.NODE_ENV === 'production' ? 30 : 200;
const DEMO_RATE_LIMIT_WINDOW_SECONDS = 3600;
const MAX_ACTIVE_DEMO_USERS = 200;
const DEMO_AI_CREDITS = BigInt(20);

const pad2 = (value: number) => String(value).padStart(2, '0');

const clampDay = (year: number, month: number, day: number) => {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad2(month)}-${pad2(Math.min(day, lastDay))}`;
};

const formatYearMonth = ({ year, month }: { year: number; month: number }) => `${year}-${pad2(month)}`;

@Injectable()
export class DemoService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly crypto: CryptoService,
    private readonly auth: AuthService,
    private readonly purge: PurgeService,
    private readonly onboarding: OnboardingService,
    private readonly access: LedgerAccessService,
    private readonly settingsQuery: LedgerSettingsQueryService,
    private readonly assetSettings: LedgerAssetSettingsService,
    private readonly cardSettings: LedgerCardsService,
    private readonly budgetSettings: LedgerBudgetSettingsService,
    private readonly incomes: IncomesService,
    private readonly expenses: ExpensesService
  ) {}

  private async findPublicCardProductId(issuer: string, productName: string): Promise<string | null> {
    const [existing] = await this.db.orm
      .select({ id: cardProducts.id })
      .from(cardProducts)
      .where(
        and(
          isNull(cardProducts.submittedLedgerId),
          eq(cardProducts.issuer, issuer),
          eq(cardProducts.productName, productName),
          eq(cardProducts.cardType, 'credit'),
          exists(this.db.orm.select({ id: cardConditions.id }).from(cardConditions).where(eq(cardConditions.productId, cardProducts.id)))
        )
      )
      .limit(1);
    return existing?.id ?? null;
  }

  private async readRemainingDemoCredits(sessionId: string): Promise<bigint | null> {
    try {
      const authenticated = await this.auth.authenticate(sessionId);
      if (!authenticated.isDemo) return null;
      const memberRows = await this.db.orm.select({ ledgerId: ledgerMembers.ledgerId }).from(ledgerMembers).where(eq(ledgerMembers.userId, authenticated.user.id)).limit(1);
      const ledgerId = memberRows[0]?.ledgerId;
      if (!ledgerId) return null;
      const grants = await this.db.orm
        .select({ remaining: creditGrants.remaining })
        .from(creditGrants)
        .where(and(eq(creditGrants.ledgerId, ledgerId), gt(creditGrants.expiresAt, new Date())));
      const total = grants.reduce((sum, row) => sum + BigInt(row.remaining), BigInt(0));
      return total > DEMO_AI_CREDITS ? DEMO_AI_CREDITS : total < BigInt(0) ? BigInt(0) : total;
    } catch {
      return null;
    }
  }

  async cleanupDemoSession(sessionId: string | undefined) {
    if (sessionId) {
      try {
        const authenticated = await this.auth.authenticate(sessionId);
        if (authenticated.isDemo) {
          await this.expireAuthenticatedDemo(authenticated);
          return;
        }
      } catch {
        // 만료된 세션이면 아래에서 만료 데모 정리를 바로 수행한다.
      }
    }
    await this.purge.purgeExpiredDemos(20);
  }

  async expireSessionByToken(sessionId: string | undefined) {
    if (!sessionId) return;
    try {
      const authenticated = await this.auth.authenticate(sessionId);
      if (!authenticated.isDemo) return;
      await this.expireAuthenticatedDemo(authenticated);
    } catch {
      // 이미 만료되었거나 유효하지 않은 데모 세션은 무시한다.
    }
  }

  async expireAuthenticatedDemo(authenticated: AuthenticatedRequest['authenticated']) {
    if (!authenticated.isDemo) return;
    const now = new Date();
    await this.auth.revokeAllSessions(authenticated.userRef, authenticated.id);
    const deleted = await this.purge.purgeDemoUserById(authenticated.user.id);
    if (!deleted) {
      await this.db.orm
        .update(users)
        .set({ demoExpiresAt: now, updatedAt: now })
        .where(and(eq(users.id, authenticated.user.id), eq(users.isDemo, true)));
    }
  }

  async createSession(clientIp: string, previousSessionId?: string): Promise<DemoSessionResponseDto> {
    let remainingCredits = DEMO_AI_CREDITS;
    let isValidReset = false;
    if (previousSessionId) {
      const carried = await this.readRemainingDemoCredits(previousSessionId);
      if (carried !== null) {
        remainingCredits = carried;
        isValidReset = true;
      }
    }

    const ipHash = createHash('sha256')
      .update(clientIp || 'unknown')
      .digest('hex')
      .slice(0, 32);
    const rateKey = isValidReset ? `ratelimit:demo-reset:${ipHash}` : `ratelimit:demo-start:${ipHash}`;
    const rateLimit = isValidReset ? DEMO_RESET_RATE_LIMIT_MAX : DEMO_START_RATE_LIMIT_MAX;
    const rate = await this.redis.consumeRateLimit(rateKey, rateLimit, DEMO_RATE_LIMIT_WINDOW_SECONDS);
    if (!rate.allowed) {
      throw new HttpException('체험 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.', HttpStatus.TOO_MANY_REQUESTS);
    }

    if (previousSessionId) {
      await this.expireSessionByToken(previousSessionId);
    }

    const now = new Date();
    const [activeCountRow] = await this.db.orm
      .select({ total: count() })
      .from(users)
      .where(and(eq(users.isDemo, true), gt(users.demoExpiresAt, now)));

    if ((activeCountRow?.total ?? 0) >= MAX_ACTIVE_DEMO_USERS) {
      await this.purge.purgeOldestDemo();
      const [recheckRow] = await this.db.orm
        .select({ total: count() })
        .from(users)
        .where(and(eq(users.isDemo, true), gt(users.demoExpiresAt, new Date())));
      if ((recheckRow?.total ?? 0) >= MAX_ACTIVE_DEMO_USERS) {
        throw new ServiceUnavailableException('현재 체험 사용자가 많아요. 잠시 후 다시 시도해 주세요.');
      }
    }

    const userId = randomUUID();
    const syntheticSub = `demo:${userId}:${randomBytes(8).toString('hex')}`;
    const lookupHash = this.crypto.hash('KAKAO_LOOKUP_HMAC_KEY', syntheticSub);
    const sessionUserRef = this.crypto.hash('USER_REF_HMAC_KEY', userId);
    const expiresAt = new Date(Date.now() + DEMO_SESSION_SECONDS * 1000);

    const material = await this.crypto.createKey({ kind: 'account', id: userId });
    try {
      const aad = (field: string) => `account:${userId}:users:${userId}:${field}:1`;
      const recovery = this.crypto.wrapRecoveryKey(material.key, { kind: 'account', id: userId }, 1);
      const subjectCipher = this.crypto.encrypt(material.key, syntheticSub, aad('kakao_subject'));
      const nameCipher = this.crypto.encrypt(material.key, '체험 사용자', aad('display_name'));

      await this.db.orm.transaction(async (tx) => {
        await tx.insert(users).values({
          id: userId,
          kakaoSubjectCipher: subjectCipher,
          kakaoLookupHash: lookupHash,
          displayNameCipher: nameCipher,
          emailCipher: null,
          sessionUserRef,
          accountStatus: 'active',
          termsAgreedAt: now,
          privacyAgreedAt: now,
          termsVersion: CURRENT_TERMS_VERSION,
          isDemo: true,
          demoExpiresAt: expiresAt
        });
        await tx.insert(userKeys).values({
          id: randomUUID(),
          userId,
          keyVersion: 1,
          kmsKeyRef: material.name,
          wrappedKey: material.wrapped,
          recoveryWrappedKey: recovery.wrapped,
          recoveryKeyFingerprint: recovery.fingerprint,
          status: 'active'
        });
        await tx.delete(userPasses).where(eq(userPasses.userId, userId));
      });
    } finally {
      material.key.fill(0);
    }

    const [createdUser] = await this.db.orm.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!createdUser) throw new ServiceUnavailableException('체험 세션을 준비하지 못했어요.');

    const demoSession = await this.auth.createDemoSession(createdUser);
    const keyDetails = this.auth.keySecretDetails(demoSession.id, demoSession.keySecret);
    if (!keyDetails) throw new ServiceUnavailableException('체험 키를 준비하지 못했어요.');

    const authenticated: AuthenticatedRequest['authenticated'] = {
      id: demoSession.id,
      key: demoSession.sessionKey,
      user: createdUser,
      userRef: createdUser.sessionUserRef.toString('hex'),
      newAccount: true,
      isDemo: true
    };

    try {
      const ledgerId = await this.seedSampleLedger(authenticated, keyDetails.raw, expiresAt, remainingCredits);
      return {
        sessionId: demoSession.id,
        keySecret: demoSession.keySecret,
        ledgerId,
        expiresAt: expiresAt.toISOString()
      };
    } catch (error) {
      await this.expireAuthenticatedDemo(authenticated);
      throw error;
    }
  }

  private async seedSampleLedger(auth: AuthenticatedRequest['authenticated'], secret: string, expiresAt: Date, remainingCredits: bigint): Promise<string> {
    const ledgerId = randomUUID();
    const familyMemberId = randomUUID();
    const { year, month, yearMonth } = getKstDateParts();
    const now = new Date();
    const startYearMonth = formatYearMonth(shiftMonth(year, month, -13));
    const nextBillingMonth = shiftMonth(year, month, 1);
    const nextBillingDate = clampDay(nextBillingMonth.year, nextBillingMonth.month, 1);

    await this.onboarding.create(auth, {
      ledgerId,
      name: '우리집 체험 가계부',
      icon: 'home',
      taxEnabled: false,
      invitees: [],
      outsiders: [{ id: familyMemberId, name: '가족' }],
      assets: [
        { kind: 'bank_account', ownerId: 'me', name: 'KB국민ONE 통장', institution: 'KB국민은행', memo: '카드 결제 계좌', balance: 1100000 },
        { kind: 'bank_account', ownerId: 'me', name: '신한 주거래 통장', institution: '신한은행', memo: '생활비 통장', balance: 620000 }
      ]
    });

    await this.db.orm
      .update(ledgers)
      .set({
        onboardingCheckedSteps: ['members', 'cards', 'fixed', 'budget'],
        onboardingDismissedAt: now,
        updatedAt: now
      })
      .where(eq(ledgers.id, ledgerId));

    await this.db.orm
      .update(ledgerSubscriptions)
      .set({
        plan: 'plus',
        status: 'paid',
        anchorDay: 1,
        periodStart: now,
        nextBillingDate,
        updatedAt: now
      })
      .where(eq(ledgerSubscriptions.ledgerId, ledgerId));

    await this.db.orm.insert(creditGrants).values({
      id: randomUUID(),
      ledgerId,
      kind: 'event',
      granted: DEMO_AI_CREDITS,
      remaining: remainingCredits,
      refundReserved: BigInt(0),
      expiresAt,
      sourceKind: 'demo_grant',
      issuanceKey: randomUUID(),
      createdAt: now
    });

    const pastMonths = Array.from({ length: 13 }, (_, idx) => {
      const target = shiftMonth(year, month, -(13 - idx));
      return {
        id: randomUUID(),
        ledgerId,
        month: `${formatYearMonth(target)}-01`,
        budgetState: 'ready',
        scheduledState: 'ready',
        generation: 1,
        createdAt: now,
        updatedAt: now,
        totalsVersion: BigInt(0)
      };
    });
    await this.db.orm.insert(ledgerMonths).values(pastMonths);
    const pastMonthIdByDate = new Map(pastMonths.map((row) => [row.month, row.id]));

    const settings = await this.settingsQuery.get(auth, ledgerId, secret);
    const ownerMember = settings.members.find((m) => m.role === '소유자' || m.role === 'owner');
    const kbAccount = settings.assets.find((a) => a.name === 'KB국민ONE 통장');
    const shinhanAccount = settings.assets.find((a) => a.name === '신한 주거래 통장');
    if (!ownerMember || !kbAccount || !shinhanAccount) {
      throw new ServiceUnavailableException('샘플 가계부 초기 구성을 불러오지 못했어요.');
    }

    await this.assetSettings.createAsset(
      auth,
      ledgerId,
      {
        name: '비상금 예적금',
        institution: '카카오뱅크',
        ownerMemberId: ownerMember.id,
        kind: 'savings_deposit',
        subtype: 'savings',
        balance: '5000000',
        principal: '4800000',
        memo: '비상 자금',
        currency: 'KRW'
      },
      secret
    );

    await this.assetSettings.createAsset(
      auth,
      ledgerId,
      {
        name: '개인 투자 계좌',
        institution: '토스증권',
        ownerMemberId: ownerMember.id,
        kind: 'investment',
        subtype: 'stock_bond_fund',
        balance: '3200000',
        principal: '2900000',
        memo: '본인만 열람하는 비공개 자산 예시',
        isPrivate: true,
        currency: 'KRW'
      },
      secret
    );

    const shinhanPublicId = await this.findPublicCardProductId('신한카드', '신한카드 Mr.Life');
    const shinhanProduct = shinhanPublicId
      ? { id: shinhanPublicId }
      : await this.cardSettings.createManualProduct(
          auth,
          ledgerId,
          {
            name: '신한 Mr.Life (체험)',
            issuer: '신한카드',
            cardType: 'credit',
            installmentRule: 'first_month_total',
            performanceRules: [
              {
                period: '전월 1일~말일',
                tiers: [
                  { threshold: 300000, benefit: '공과금·통신·마트 10% 할인 (월 최대 10,000원)' },
                  { threshold: 500000, benefit: '월 할인 한도 20,000원' },
                  { threshold: 1000000, benefit: '월 할인 한도 30,000원' }
                ]
              },
              {
                period: '달력 연간 누적',
                tiers: [{ threshold: 6000000, benefit: '연회비 캐시백 15,000원' }]
              }
            ],
            exclusionText: '세금, 공과금 일부, 상품권, 무이자 할부',
            benefitDescription: '생활비·통신·주유·마트 할인 특화 카드'
          },
          secret
        );

    const hyundaiPublicId = await this.findPublicCardProductId('현대카드', '현대카드 M');
    const hyundaiProduct = hyundaiPublicId
      ? { id: hyundaiPublicId }
      : await this.cardSettings.createManualProduct(
          auth,
          ledgerId,
          {
            name: '현대카드 M (체험)',
            issuer: '현대카드',
            cardType: 'credit',
            installmentRule: 'first_month_total',
            performanceRules: [
              {
                period: '전월 1일~말일',
                tiers: [
                  { threshold: 500000, benefit: '국내외 가맹점 1.5% M포인트 적립' },
                  { threshold: 1000000, benefit: '온라인·외식 5% M포인트 적립' }
                ]
              }
            ],
            exclusionText: '세금, 상품권, 선불카드 충전',
            benefitDescription: '기본 적립 및 할부 결제용 카드'
          },
          secret
        );

    const shinhanCard = await this.cardSettings.create(
      auth,
      ledgerId,
      {
        productId: shinhanProduct.id,
        ownerMemberId: ownerMember.id,
        name: '신한 Mr.Life',
        lastFour: '4821',
        paymentAssetId: kbAccount.id,
        fundingAssetId: shinhanAccount.id,
        paymentDay: 14,
        requestId: randomUUID()
      },
      secret
    );

    const hyundaiCard = await this.cardSettings.create(
      auth,
      ledgerId,
      {
        productId: hyundaiProduct.id,
        ownerMemberId: ownerMember.id,
        name: '현대카드 M',
        lastFour: '9921',
        paymentAssetId: kbAccount.id,
        fundingAssetId: shinhanAccount.id,
        paymentDay: 25,
        requestId: randomUUID()
      },
      secret
    );

    const categoryByName = (candidates: string[]) => {
      for (const name of candidates) {
        const match = settings.categories.find((c) => c.name.includes(name));
        if (match) return match.id;
      }
      return settings.categories[0]!.id;
    };

    const foodCat = categoryByName(['식비', '외식']);
    const housingCat = categoryByName(['주거', '통신', '공과금']);
    const transportCat = categoryByName(['교통', '차량']);
    const healthCat = categoryByName(['의료', '건강']);
    const shoppingCat = categoryByName(['쇼핑', '의류', '문화', '생활']);

    const defaultBudgetMap: Record<string, string> = {
      [foodCat]: '600000',
      [housingCat]: '600000',
      [transportCat]: '200000',
      [healthCat]: '150000',
      [shoppingCat]: '450000'
    };

    await this.budgetSettings.saveDefaultBudgets(
      auth,
      ledgerId,
      {
        budgets: settings.categories.map((cat) => ({
          categoryId: cat.id,
          defaultBudget: defaultBudgetMap[cat.id] ?? '150000'
        }))
      },
      secret
    );

    const salaryRule = await this.budgetSettings.createRecurringRule(
      auth,
      ledgerId,
      {
        kind: 'income',
        title: '월급',
        payer: '미리온돈 주식회사',
        amount: null,
        ownerMemberId: ownerMember.id,
        personId: null,
        cardId: null,
        assetId: shinhanAccount.id,
        categoryId: null,
        startMonth: startYearMonth,
        day: 10,
        monthOffset: 0,
        incomeType: 'employment',
        items: [
          { itemType: 'payment', label: '기본급', amount: '4200000', taxClass: 'taxable' },
          { itemType: 'payment', label: '식대', amount: '200000', taxClass: 'non_taxable' },
          { itemType: 'deduction', label: '4대보험·소득세', amount: '600000' }
        ],
        applyToExistingMonths: false
      },
      secret
    );

    const rentRule = await this.budgetSettings.createRecurringRule(
      auth,
      ledgerId,
      {
        kind: 'expense',
        title: '월세 자동이체',
        payer: null,
        amount: '420000',
        ownerMemberId: ownerMember.id,
        personId: ownerMember.id,
        cardId: null,
        assetId: kbAccount.id,
        fundingAssetId: shinhanAccount.id,
        categoryId: housingCat,
        startMonth: startYearMonth,
        day: 25,
        monthOffset: 0,
        incomeType: null,
        applyToExistingMonths: false
      },
      secret
    );

    const telecomRule = await this.budgetSettings.createRecurringRule(
      auth,
      ledgerId,
      {
        kind: 'expense',
        title: '통신요금',
        payer: null,
        amount: '55000',
        ownerMemberId: ownerMember.id,
        personId: ownerMember.id,
        cardId: shinhanCard.id,
        assetId: null,
        categoryId: housingCat,
        startMonth: startYearMonth,
        day: 5,
        monthOffset: 0,
        incomeType: null,
        discountAmount: '5000',
        performanceIncluded: true,
        discountPerformanceRule: 'actual_paid',
        applyToExistingMonths: false
      },
      secret
    );

    const ottRule = await this.budgetSettings.createRecurringRule(
      auth,
      ledgerId,
      {
        kind: 'expense',
        title: '구독·OTT',
        payer: null,
        amount: '17000',
        ownerMemberId: ownerMember.id,
        personId: ownerMember.id,
        cardId: hyundaiCard.id,
        assetId: null,
        categoryId: shoppingCat,
        startMonth: startYearMonth,
        day: 18,
        monthOffset: 0,
        incomeType: null,
        performanceIncluded: true,
        applyToExistingMonths: false
      },
      secret
    );

    const historicalMonths = [
      { offset: -12, shinhanAmount: '620000', shinhanDiscount: '10000', shinhanPoints: '2400', hyundaiAmount: '410000', hyundaiPoints: '3200', label: '생활비·외식 정산' },
      { offset: -6, shinhanAmount: '1450000', shinhanDiscount: '20000', shinhanPoints: '4800', hyundaiAmount: '820000', hyundaiPoints: '6500', label: '휴가·생활비 결제' },
      { offset: -2, shinhanAmount: '680000', shinhanDiscount: '12000', shinhanPoints: '2900', hyundaiAmount: '510000', hyundaiPoints: '4100', label: '마트·외식·교통' },
      { offset: -1, shinhanAmount: '580000', shinhanDiscount: '14000', shinhanPoints: '3100', hyundaiAmount: '540000', hyundaiPoints: '4500', label: '전월 생활비 결제' }
    ];

    const resolvedAccess = await this.access.resolve(auth, ledgerId, secret);
    try {
      const budgetRows: (typeof monthlyBudgets.$inferInsert)[] = [];
      const [currentMonthRow] = await this.db.orm
        .select({ id: ledgerMonths.id })
        .from(ledgerMonths)
        .where(and(eq(ledgerMonths.ledgerId, ledgerId), eq(ledgerMonths.month, `${yearMonth}-01`)))
        .limit(1);
      if (currentMonthRow) {
        await this.db.orm.delete(monthlyBudgets).where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, currentMonthRow.id)));
        for (const cat of settings.categories) {
          const id = randomUUID();
          const amount = defaultBudgetMap[cat.id] ?? '200000';
          budgetRows.push({
            id,
            ledgerId,
            monthId: currentMonthRow.id,
            categoryId: cat.id,
            budgetCipher: this.crypto.encrypt(resolvedAccess.key, amount, `ledger:${ledgerId}:monthly_budgets:${id}:budget:${resolvedAccess.nameVersion}`, resolvedAccess.nameVersion),
            version: BigInt(1),
            createdAt: now,
            updatedAt: now
          });
        }
      }
      for (const item of historicalMonths) {
        const target = shiftMonth(year, month, item.offset);
        const monthId = pastMonthIdByDate.get(`${formatYearMonth(target)}-01`);
        if (!monthId) continue;
        const foodBudget = String(Number(item.shinhanAmount) - Number(item.shinhanDiscount) + 30000);
        const shoppingBudget = String(Number(item.hyundaiAmount) + 20000);
        const monthCategoryBudgets: [string, string][] = [
          [housingCat, '420000'],
          [foodCat, foodBudget],
          [shoppingCat, shoppingBudget]
        ];
        for (const [categoryId, amount] of monthCategoryBudgets) {
          const id = randomUUID();
          budgetRows.push({
            id,
            ledgerId,
            monthId,
            categoryId,
            budgetCipher: this.crypto.encrypt(resolvedAccess.key, amount, `ledger:${ledgerId}:monthly_budgets:${id}:budget:${resolvedAccess.nameVersion}`, resolvedAccess.nameVersion),
            version: BigInt(1),
            createdAt: now,
            updatedAt: now
          });
        }
      }
      if (budgetRows.length) {
        await this.db.orm.insert(monthlyBudgets).values(budgetRows).onConflictDoNothing();
      }
    } finally {
      resolvedAccess.key.fill(0);
    }

    for (const item of historicalMonths) {
      const target = shiftMonth(year, month, item.offset);
      const targetYm = formatYearMonth(target);
      await this.incomes.createIncome(
        auth,
        ledgerId,
        {
          ownerMemberId: ownerMember.id,
          assetId: shinhanAccount.id,
          incomeType: 'employment',
          title: '월급',
          payer: '미리온돈 주식회사',
          paymentDate: clampDay(target.year, target.month, 10),
          budgetMonth: targetYm,
          attributionMonth: targetYm,
          status: 'received',
          sourceRuleId: salaryRule.id,
          items: [
            { itemType: 'payment', label: '기본급', amount: '4200000', taxClass: 'taxable' },
            { itemType: 'payment', label: '식대', amount: '200000', taxClass: 'non_taxable' },
            { itemType: 'deduction', label: '4대보험·소득세', amount: '600000' }
          ]
        },
        secret
      );
      await this.expenses.createExpense(
        auth,
        ledgerId,
        {
          assetId: shinhanAccount.id,
          userMemberId: ownerMember.id,
          transactionDate: clampDay(target.year, target.month, 25),
          budgetMonth: targetYm,
          merchant: '월세 자동이체',
          approvedAmount: '420000',
          cardDiscount: '0',
          paymentPlan: 'lump_sum',
          status: 'paid',
          includeInCardPerformance: false,
          sourceKind: 'recurring',
          sourceRuleId: rentRule.id,
          splits: [{ categoryId: housingCat, grossAmount: '420000', discountAmount: '0', feeAmount: '0' }],
          recoveries: []
        },
        secret
      );
      await this.expenses.createExpense(
        auth,
        ledgerId,
        {
          cardId: shinhanCard.id,
          userMemberId: ownerMember.id,
          transactionDate: clampDay(target.year, target.month, 14),
          budgetMonth: targetYm,
          merchant: item.label,
          approvedAmount: item.shinhanAmount,
          cardDiscount: item.shinhanDiscount,
          discountPerformanceRule: 'actual_paid',
          cardPoints: item.shinhanPoints,
          paymentPlan: 'lump_sum',
          status: 'paid',
          fundingAssetId: shinhanAccount.id,
          includeInCardPerformance: true,
          sourceKind: 'manual',
          splits: [{ categoryId: foodCat, grossAmount: item.shinhanAmount, discountAmount: item.shinhanDiscount, feeAmount: '0' }],
          recoveries: []
        },
        secret
      );
      await this.expenses.createExpense(
        auth,
        ledgerId,
        {
          cardId: hyundaiCard.id,
          userMemberId: ownerMember.id,
          transactionDate: clampDay(target.year, target.month, 19),
          budgetMonth: targetYm,
          merchant: '온라인 쇼핑·구독',
          approvedAmount: item.hyundaiAmount,
          cardDiscount: '0',
          cardPoints: item.hyundaiPoints,
          paymentPlan: 'lump_sum',
          status: 'paid',
          fundingAssetId: shinhanAccount.id,
          includeInCardPerformance: true,
          sourceKind: 'manual',
          splits: [{ categoryId: shoppingCat, grossAmount: item.hyundaiAmount, discountAmount: '0', feeAmount: '0' }],
          recoveries: []
        },
        secret
      );
    }

    await this.incomes.createIncome(
      auth,
      ledgerId,
      {
        ownerMemberId: ownerMember.id,
        assetId: shinhanAccount.id,
        incomeType: 'employment',
        title: '월급',
        payer: '미리온돈 주식회사',
        paymentDate: clampDay(year, month, 10),
        budgetMonth: yearMonth,
        attributionMonth: yearMonth,
        status: 'received',
        sourceRuleId: salaryRule.id,
        items: [
          { itemType: 'payment', label: '기본급', amount: '4200000', taxClass: 'taxable' },
          { itemType: 'payment', label: '식대', amount: '200000', taxClass: 'non_taxable' },
          { itemType: 'deduction', label: '4대보험·소득세', amount: '600000' }
        ]
      },
      secret
    );

    await this.expenses.createExpense(
      auth,
      ledgerId,
      {
        assetId: shinhanAccount.id,
        userMemberId: ownerMember.id,
        transactionDate: clampDay(year, month, 25),
        budgetMonth: yearMonth,
        merchant: '월세 자동이체',
        memo: '고정 주거비',
        approvedAmount: '420000',
        cardDiscount: '0',
        paymentPlan: 'lump_sum',
        status: 'pending',
        includeInCardPerformance: false,
        sourceKind: 'recurring',
        sourceRuleId: rentRule.id,
        splits: [{ categoryId: housingCat, grossAmount: '420000', discountAmount: '0', feeAmount: '0' }],
        recoveries: []
      },
      secret
    );

    await this.expenses.createExpense(
      auth,
      ledgerId,
      {
        cardId: shinhanCard.id,
        userMemberId: ownerMember.id,
        transactionDate: clampDay(year, month, 5),
        budgetMonth: yearMonth,
        merchant: '통신요금',
        memo: '고정 지출 · 카드 할인 5,000원 적용',
        approvedAmount: '55000',
        cardDiscount: '5000',
        discountPerformanceRule: 'actual_paid',
        paymentPlan: 'lump_sum',
        status: 'pending',
        fundingAssetId: shinhanAccount.id,
        includeInCardPerformance: true,
        sourceKind: 'recurring',
        sourceRuleId: telecomRule.id,
        splits: [{ categoryId: housingCat, grossAmount: '55000', discountAmount: '5000', feeAmount: '0' }],
        recoveries: []
      },
      secret
    );

    await this.expenses.createExpense(
      auth,
      ledgerId,
      {
        cardId: hyundaiCard.id,
        userMemberId: ownerMember.id,
        transactionDate: clampDay(year, month, 18),
        budgetMonth: yearMonth,
        merchant: '구독·OTT',
        memo: '매월 정기 구독',
        approvedAmount: '17000',
        cardDiscount: '0',
        paymentPlan: 'lump_sum',
        status: 'pending',
        fundingAssetId: shinhanAccount.id,
        includeInCardPerformance: true,
        sourceKind: 'recurring',
        sourceRuleId: ottRule.id,
        splits: [{ categoryId: shoppingCat, grossAmount: '17000', discountAmount: '0', feeAmount: '0' }],
        recoveries: []
      },
      secret
    );

    await this.expenses.createExpense(
      auth,
      ledgerId,
      {
        cardId: shinhanCard.id,
        userMemberId: ownerMember.id,
        transactionDate: clampDay(year, month, 8),
        budgetMonth: yearMonth,
        merchant: '병원 진료',
        approvedAmount: '64000',
        cardDiscount: '0',
        paymentPlan: 'lump_sum',
        status: 'pending',
        fundingAssetId: shinhanAccount.id,
        includeInCardPerformance: true,
        sourceKind: 'manual',
        splits: [{ categoryId: healthCat, grossAmount: '64000', discountAmount: '0', feeAmount: '0' }],
        recoveries: []
      },
      secret
    );

    await this.expenses.createExpense(
      auth,
      ledgerId,
      {
        cardId: shinhanCard.id,
        userMemberId: ownerMember.id,
        transactionDate: clampDay(year, month, 12),
        budgetMonth: yearMonth,
        merchant: '마트 장보기',
        memo: '납부 관리에서 납부 대기로 옮겨 보세요',
        approvedAmount: '32000',
        cardDiscount: '3200',
        discountPerformanceRule: 'actual_paid',
        cardPoints: '1200',
        paymentPlan: 'lump_sum',
        status: 'needs_preparation',
        fundingAssetId: shinhanAccount.id,
        includeInCardPerformance: true,
        sourceKind: 'manual',
        splits: [{ categoryId: foodCat, grossAmount: '32000', discountAmount: '3200', feeAmount: '0' }],
        recoveries: []
      },
      secret
    );

    await this.expenses.createExpense(
      auth,
      ledgerId,
      {
        cardId: shinhanCard.id,
        userMemberId: familyMemberId,
        transactionDate: clampDay(year, month, 13),
        budgetMonth: yearMonth,
        merchant: '주유',
        memo: '납부 준비 합계 50,000원 체험 항목',
        approvedAmount: '18000',
        cardDiscount: '3800',
        discountPerformanceRule: 'actual_paid',
        cardPoints: '2000',
        paymentPlan: 'lump_sum',
        status: 'needs_preparation',
        fundingAssetId: shinhanAccount.id,
        includeInCardPerformance: true,
        sourceKind: 'manual',
        splits: [{ categoryId: transportCat, grossAmount: '18000', discountAmount: '3800', feeAmount: '0' }],
        recoveries: []
      },
      secret
    );

    await this.expenses.createExpense(
      auth,
      ledgerId,
      {
        cardId: hyundaiCard.id,
        userMemberId: ownerMember.id,
        transactionDate: clampDay(year, month, 3),
        budgetMonth: yearMonth,
        merchant: '노트북 구매',
        memo: '할부 현황에서 카드사별 선결제를 체험해 보세요',
        approvedAmount: '600000',
        cardDiscount: '0',
        cardPoints: '4100',
        paymentPlan: 'installment',
        installmentKind: 'interest_free',
        installmentMonths: 3,
        installmentRound: 2,
        installmentPrincipal: '200000',
        installmentFee: '0',
        status: 'pending',
        fundingAssetId: shinhanAccount.id,
        includeInCardPerformance: true,
        sourceKind: 'manual',
        splits: [{ categoryId: shoppingCat, grossAmount: '200000', discountAmount: '0', feeAmount: '0' }],
        recoveries: []
      },
      secret
    );

    await this.expenses.createExpense(
      auth,
      ledgerId,
      {
        cardId: shinhanCard.id,
        userMemberId: ownerMember.id,
        transactionDate: clampDay(year, month, 15),
        budgetMonth: yearMonth,
        merchant: '모임 저녁 결제',
        memo: '1/N 정산에서 미회수 80,000원 회수를 체험해 보세요',
        approvedAmount: '120000',
        cardDiscount: '0',
        paymentPlan: 'lump_sum',
        status: 'pending',
        fundingAssetId: shinhanAccount.id,
        includeInCardPerformance: true,
        sourceKind: 'manual',
        splits: [{ categoryId: foodCat, grossAmount: '120000', discountAmount: '0', feeAmount: '0' }],
        recoveries: [
          { counterpartyName: '민지', targetAmount: '40000', receivedAmount: '0' },
          { counterpartyName: '준호', targetAmount: '40000', receivedAmount: '0' }
        ]
      },
      secret
    );

    return ledgerId;
  }
}
