import { randomUUID } from 'node:crypto';

import { type INestApplication, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';

import { AuthService } from '../src/features/auth/auth.service';
import { SessionGuard, type AuthenticatedRequest } from '../src/features/auth/session.guard';
import { FundsController } from '../src/features/funds/funds.controller';
import type { FundConfirmationsDto } from '../src/features/funds/funds.dto';
import { FundsService } from '../src/features/funds/funds.service';
import { LedgerMonthsService } from '../src/features/ledger-months/ledger-months.service';
import { LedgerAccessService } from '../src/features/ledger-settings/access/ledger-access.service';
import { OnboardingService } from '../src/features/onboarding/onboarding.service';
import { SettlementTotalsService } from '../src/features/settlement/settlement-totals.service';
import { CryptoService } from '../src/infra/crypto/crypto.service';
import type { DataKeyCacheService } from '../src/infra/crypto/data-key-cache.service';
import { DatabaseService } from '../src/infra/database/database.service';
import { assets, expenses, expenseOccurrences, incomes, incomeItems, ledgerMembers, users, userKeys } from '../src/infra/database/schema';

const url = process.env.CONFIRM_TEST_DATABASE_URL;
const integration = url && new URL(url).pathname === '/miriondon_confirm_test' ? describe : describe.skip;
integration('입출금 확인 HTTP 및 PostgreSQL', () => {
  const config = new ConfigService({ DATABASE_URL: url, SESSION_HMAC_KEY: Buffer.alloc(32, 5).toString('base64') });
  const db = new DatabaseService(config);
  const crypto = new CryptoService(config);
  const key = Buffer.alloc(32, 7);
  const cache = { getKey: jest.fn(async () => Buffer.from(key)) } as unknown as DataKeyCacheService;
  const ledgerId = randomUUID();
  const path = `/ledgers/${ledgerId}/funds/confirmations`;
  const userId = randomUUID();
  let app: INestApplication;
  beforeAll(async () => {
    const access = new LedgerAccessService(db, crypto, cache);
    const totals = new SettlementTotalsService(db, crypto);
    const service = new FundsService(db, crypto, access, totals);
    jest.spyOn(crypto, 'createKey').mockImplementation(async () => ({ key: Buffer.from(key), wrapped: Buffer.from('wrapped'), name: 'test-kms' }));
    jest.spyOn(crypto, 'wrapRecoveryKey').mockReturnValue({ wrapped: Buffer.from('recovery'), fingerprint: 'a'.repeat(64) });
    const [user] = await db.orm
      .insert(users)
      .values({ id: userId, kakaoSubjectCipher: Buffer.from('x'), kakaoLookupHash: Buffer.from(randomUUID()), sessionUserRef: Buffer.from(randomUUID()) })
      .returning();
    await db.orm.insert(userKeys).values({ id: randomUUID(), userId, keyVersion: 1, kmsKeyRef: 'test', wrappedKey: Buffer.from('wrapped'), status: 'active' });
    const auth = { id: 'test', key: 'test', user, userRef: 'test' } as AuthenticatedRequest['authenticated'];
    const onboarding = new OnboardingService(db, crypto, cache, new LedgerMonthsService(db, crypto, access, totals));
    await onboarding.create(auth, { ledgerId, name: '테스트', icon: 'home', taxEnabled: false, invitees: [], outsiders: [], assets: [{ kind: 'bank_account', name: '계좌', balance: 0 }] });
    const [account] = await db.orm.select().from(assets).where(eq(assets.ledgerId, ledgerId));
    const [member] = await db.orm.select().from(ledgerMembers).where(eq(ledgerMembers.ledgerId, ledgerId));
    const enc = (table: string, id: string, field: string, value: string) => crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${id}:${field}:1`, 1);
    const expenseId = randomUUID(),
      occ = randomUUID(),
      incomeId = randomUUID();
    const now = new Date(),
      month = '2025-01-01';
    const base = { ledgerId, version: BigInt(1), createdAt: now, updatedAt: now };
    const owner = { ownerMemberId: member!.id, assetId: account!.id };
    await db.orm
      .insert(expenses)
      .values({
        ...base,
        ...owner,
        id: expenseId,
        userMemberId: member!.id,
        transactionDate: month,
        merchantCipher: enc('expenses', expenseId, 'merchant', '보험료'),
        approvedAmountCipher: enc('expenses', expenseId, 'approved_amount', '400'),
        discountAmountCipher: enc('expenses', expenseId, 'discount_amount', '0'),
        sourceKind: 'manual'
      });
    await db.orm
      .insert(expenseOccurrences)
      .values({
        ...base,
        id: occ,
        expenseId,
        budgetMonth: month,
        paymentAssetId: account!.id,
        status: 'needs_preparation',
        principalCipher: enc('expense_occurrences', occ, 'principal', '400'),
        feeCipher: enc('expense_occurrences', occ, 'fee', '0'),
        payableCipher: enc('expense_occurrences', occ, 'payable', '400')
      });
    await db.orm
      .insert(incomes)
      .values({
        ...base,
        ...owner,
        id: incomeId,
        incomeType: 'employment',
        titleCipher: enc('incomes', incomeId, 'title', '급여'),
        paymentDate: month,
        budgetMonth: month,
        attributionMonth: month,
        status: 'pending'
      });
    for (const [index, amount] of ['1000', '100'].entries()) {
      const id = randomUUID();
      await db.orm
        .insert(incomeItems)
        .values({
          id,
          ledgerId,
          incomeId,
          itemType: index ? 'deduction' : 'payment',
          labelCipher: enc('income_items', id, 'label', '항목'),
          amountCipher: enc('income_items', id, 'amount', amount),
          sortOrder: index
        });
    }
    const module = await Test.createTestingModule({
      controllers: [FundsController],
      providers: [
        { provide: FundsService, useValue: service },
        { provide: APP_GUARD, useClass: SessionGuard },
        {
          provide: AuthService,
          useValue: {
            authenticate: (session?: string) => {
              if (!session) throw new UnauthorizedException();
              return auth;
            },
            cookieOptions: () => ({}),
            origin: () => 'https://client.example',
            ensureKeySecret: () => ({ raw: 'secret' })
          }
        }
      ]
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
    await db.onModuleDestroy();
  });
  it('인증 누락, 비회원 가계부와 빈 요청을 거부한다', async () => {
    const server = request(app.getHttpServer());
    await server.get(path).expect(401);
    await server.get(path.replace(ledgerId, randomUUID())).set('Cookie', 'session=test').expect(404);
    await server.put(path).set('Origin', 'https://client.example').set('Cookie', 'session=test').send({ tokens: [], accounts: [] }).expect(400);
  });
  it('계좌 버전 충돌 시 전체 롤백하고 지급·공제·납부 순액을 한 번만 반영한다', async () => {
    const server = request(app.getHttpServer());
    const get = async () => (await server.get(path).set('Cookie', 'session=test').expect(200)).body as FundConfirmationsDto;
    const { items, accounts } = await get();
    expect(items).toHaveLength(2);
    expect(items).toEqual(expect.arrayContaining([expect.objectContaining({ title: '보험료', preparationCount: 1 }), expect.objectContaining({ title: '급여', amount: '900' })]));
    const { id, version } = accounts[0]!;
    const put = (v: string) =>
      server
        .put(path)
        .set('Origin', 'https://client.example')
        .set('Cookie', 'session=test')
        .send({ tokens: items.map((item) => item.token), accounts: [{ id, version: v }] });
    await put('999').expect(409);
    expect((await get()).items).toHaveLength(2);
    const result = await put(version).expect(200);
    expect(result.body.adjustedAccounts).toMatchObject([{ id, balance: '500' }]);
    await put(version).expect(409);
    expect((await get()).items).toHaveLength(0);
  });
});
