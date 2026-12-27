import { randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import type { DataKeyCacheService } from '../../infra/crypto/data-key-cache.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assets,
  categories,
  expenseOccurrences,
  expenses,
  expenseSplits,
  incomes,
  incomeItems,
  monthlyCategoryTotals,
  ledgerMembers,
  ledgerMonths,
  receivables,
  recurringRules,
  users,
  userKeys
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerMonthsService } from '../ledger-months/ledger-months.service';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { OnboardingService } from '../onboarding/onboarding.service';

import { SettlementAnnualService } from './settlement-annual.service';
import { SettlementFixedExpensesService } from './settlement-fixed-expenses.service';
import { SettlementMonthlyService } from './settlement-monthly.service';
import { SettlementTotalsService } from './settlement-totals.service';

const url = process.env.ONBOARDING_TEST_DATABASE_URL;
const integration = url && new URL(url).pathname === '/miriondon_test' ? describe : describe.skip;

integration('월별·연간 결산 PostgreSQL', () => {
  const config = new ConfigService({ DATABASE_URL: url, SESSION_HMAC_KEY: Buffer.alloc(32, 5).toString('base64') });
  const db = new DatabaseService(config);
  const crypto = new CryptoService(config);
  const key = Buffer.alloc(32, 7);
  const cache = { getKey: jest.fn(async () => Buffer.from(key)) } as unknown as DataKeyCacheService;
  const totals = new SettlementTotalsService(db, crypto);
  const access = new LedgerAccessService(db, crypto, cache);
  const months = new LedgerMonthsService(db, crypto, access, totals);
  const service = new SettlementMonthlyService(db, crypto, access, totals, months);
  const userId = randomUUID();
  const ledgerId = randomUUID();
  const otherMemberId = randomUUID();
  const now = new Date();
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
    await new OnboardingService(db, crypto, cache, months).create(auth, {
      ledgerId,
      name: '월별 결산 테스트',
      icon: 'home',
      taxEnabled: false,
      invitees: [],
      outsiders: [{ id: otherMemberId, name: '가족' }],
      assets: [{ kind: 'bank_account', name: '결제 계좌', balance: 0 }]
    });
  });
  afterAll(async () => db.onModuleDestroy());

  it('구성원별 당월·전월 누적액과 저축성 고정 거래를 함께 집계한다', async () => {
    const members = await db.orm.select().from(ledgerMembers).where(eq(ledgerMembers.ledgerId, ledgerId));
    const ownerId = members.find((member) => member.userId === userId)!.id;
    const [asset] = await db.orm.select().from(assets).where(eq(assets.ledgerId, ledgerId));
    await db.orm.update(ledgerMonths).set({ month: '2026-12-01' }).where(eq(ledgerMonths.ledgerId, ledgerId));
    const rows = await db.orm.select().from(categories).where(eq(categories.ledgerId, ledgerId));
    const variableCategoryId = rows.find((row) => row.categoryType === 'consumption')!.id;
    const fixedSavingCategoryId = rows.find((row) => row.categoryType === 'saving_investment')!.id;
    const createExpense = async (input: { ownerMemberId: string; date: string; month: string; categoryId: string; amount: number; recurring: boolean; installmentNo?: number; splitWith?: string }) => {
      const expenseId = randomUUID();
      const occurrenceId = randomUUID();
      const encrypted = (table: string, id: string, column: string, value: string) => crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${id}:${column}:1`);
      await db.orm.insert(expenses).values({
        id: expenseId,
        ledgerId,
        cardId: null,
        assetId: asset!.id,
        ownerMemberId: input.ownerMemberId,
        userMemberId: input.ownerMemberId,
        transactionDate: input.date,
        merchantCipher: encrypted('expenses', expenseId, 'merchant', '테스트 거래'),
        approvedAmountCipher: encrypted('expenses', expenseId, 'approved_amount', String(input.amount)),
        discountAmountCipher: encrypted('expenses', expenseId, 'discount_amount', '0'),
        sourceKind: input.recurring ? 'recurring' : 'manual',
        conditionId: null,
        version: 1n,
        createdAt: now,
        updatedAt: now
      });
      await db.orm.insert(expenseOccurrences).values({
        id: occurrenceId,
        ledgerId,
        expenseId,
        budgetMonth: input.month,
        scheduledOn: input.date,
        installmentNo: input.installmentNo ?? null,
        status: 'paid',
        fundingAssetId: null,
        paymentAssetId: asset!.id,
        principalCipher: encrypted('expense_occurrences', occurrenceId, 'principal', String(input.amount)),
        feeCipher: encrypted('expense_occurrences', occurrenceId, 'fee', '0'),
        payableCipher: encrypted('expense_occurrences', occurrenceId, 'payable', String(input.amount)),
        sourceRuleId: null,
        generation: null,
        version: 1n,
        createdAt: now,
        updatedAt: now
      });
      const splitCategories = input.splitWith ? [input.categoryId, input.splitWith] : [input.categoryId];
      const rows = splitCategories.map((categoryId, i) => {
        const id = randomUUID();
        return {
          id,
          ledgerId,
          occurrenceId,
          categoryId,
          grossCipher: encrypted('expense_splits', id, 'gross', String(input.amount / splitCategories.length)),
          discountCipher: encrypted('expense_splits', id, 'discount', '0'),
          feeCipher: encrypted('expense_splits', id, 'fee', '0'),
          sortOrder: i,
          allocationOrder: splitCategories.length - 1 - i,
          receivableShareCipher: encrypted('expense_splits', id, 'receivable_share', '0')
        };
      });
      await db.orm.insert(expenseSplits).values(rows);
      if (input.splitWith) {
        const id = randomUUID();
        await db.orm.insert(receivables).values({
          id,
          ledgerId,
          occurrenceId,
          counterpartyMemberId: otherMemberId,
          targetCipher: encrypted('receivables', id, 'target', '1'),
          externalSource: true,
          state: 'active',
          version: 1n,
          createdAt: now,
          updatedAt: now
        });
      }
      return rows[0]!.id;
    };

    const cachedSplit = await createExpense({ ownerMemberId: ownerId, date: '2026-12-03', month: '2026-12-01', categoryId: variableCategoryId, amount: 120, recurring: false, installmentNo: 2 });
    await createExpense({ ownerMemberId: otherMemberId, date: '2026-12-03', month: '2026-12-01', categoryId: fixedSavingCategoryId, amount: 80, recurring: true });
    await createExpense({ ownerMemberId: ownerId, date: '2026-11-04', month: '2026-11-01', categoryId: variableCategoryId, amount: 50, recurring: false });
    const oldSplit = await createExpense({ ownerMemberId: otherMemberId, date: '2026-10-05', month: '2026-10-01', categoryId: variableCategoryId, amount: 900, recurring: false });

    // 1원씩 두 분류로 나누고 1원을 회수하면 배분 순서가 앞선 저축에 1원이 남는다.
    await createExpense({ ownerMemberId: ownerId, date: '2026-12-15', month: '2026-12-01', categoryId: variableCategoryId, splitWith: fixedSavingCategoryId, amount: 2, recurring: false });
    const decrypt = jest.spyOn(crypto, 'decrypt');
    const report = await service.getMonthly(auth, ledgerId, { year: 2026, month: 12 }, 'secret');
    expect(decrypt.mock.calls.some(([, , aad]) => aad.includes(oldSplit))).toBe(false);
    decrypt.mockRestore();
    expect(report.categories.find((row) => row.id === fixedSavingCategoryId)?.spentByMemberId[ownerId]).toBe(1);
    expect(report.dailyCumulativeCurrentByMemberId[ownerId]).toHaveLength(31);
    expect(report.dailyCumulativeCurrentByMemberId[ownerId]![2]).toMatchObject({ day: 3, amount: 120, consumptionAmount: 120, savingAmount: 0 });
    expect(report.dailyCumulativeCurrentByMemberId[otherMemberId]![2]).toMatchObject({ day: 3, amount: 80, consumptionAmount: 0, savingAmount: 80 });
    expect(report.dailyCumulativePreviousByMemberId[ownerId]![3]).toMatchObject({ day: 4, amount: 50, consumptionAmount: 50, savingAmount: 0 });
    expect(report.dailyCumulativePreviousByMemberId[otherMemberId]).toBeUndefined();
    expect(report.dailyCumulativeCurrent.at(-1)).toEqual({ day: 31, amount: 201, consumptionAmount: 120, savingAmount: 81 });
    expect(report.categories.reduce((sum, row) => sum + row.spent, 0)).toBe(201);
    expect(report.expenseStructure).toMatchObject({ fixedSpent: 80, variableSpent: 121, byMemberId: { [otherMemberId]: { fixedSpent: 80 }, [ownerId]: { variableSpent: 121 } } });
    expect(report.previousMonthExpenseByCategoryAndMember[variableCategoryId]).toEqual({ [ownerId]: 50 });

    // 같은 원본으로 미생성 월, 실제 1/N 배분 순서, 저축과 변경된 월의 재집계를 검증한다.
    const annual = new SettlementAnnualService(db, crypto, access, totals);
    const read = () => annual.getAnnual(auth, ledgerId, { year: 2026 }, 'secret');
    const priorIncomeId = randomUUID();
    await db.orm.insert(incomes).values({
      id: priorIncomeId,
      ledgerId,
      ownerMemberId: ownerId,
      assetId: asset!.id,
      incomeType: 'employment',
      titleCipher: Buffer.from('unused'),
      payerCipher: Buffer.from('unused'),
      budgetMonth: '2025-10-01',
      attributionMonth: '2025-10-01',
      status: 'received',
      version: 1n,
      createdAt: now,
      updatedAt: now
    });
    await db.orm.insert(incomeItems).values(
      ['payment', 'deduction'].map((itemType, sortOrder) => {
        const id = randomUUID();
        return {
          id,
          ledgerId,
          incomeId: priorIncomeId,
          itemType,
          labelCipher: Buffer.from('unused'),
          amountCipher: crypto.encrypt(key, sortOrder ? '10' : '100', `ledger:${ledgerId}:income_items:${id}:amount:1`),
          sortOrder
        };
      })
    );
    await db.orm.update(monthlyCategoryTotals).set({ expenseStructureCipher: null }).where(eq(monthlyCategoryTotals.ledgerId, ledgerId));
    const first = await read();
    expect(first.previousYearIncomes).toEqual([{ month: 10, ownerMemberId: ownerId, kind: '근로소득', net: 90 }]);
    expect(first.expenseStructure).toEqual({
      fixedSpent: 80,
      variableSpent: 1071,
      installmentSpent: 120,
      byMemberId: {
        [ownerId]: { fixedSpent: 0, variableSpent: 171, installmentSpent: 120 },
        [otherMemberId]: { fixedSpent: 80, variableSpent: 900, installmentSpent: 0 }
      }
    });
    expect(first.annualTotals.reduce((sum, row) => sum + row.expense, 0)).toBe(1151);
    expect(first.expenses).toContainEqual({ month: 10, categoryId: variableCategoryId, ownerMemberId: otherMemberId, amount: 900 });
    expect(first.createdMonths).not.toContain(10);
    const warmDecrypt = jest.spyOn(crypto, 'decrypt');
    expect(await read()).toEqual(first);
    expect(warmDecrypt.mock.calls.some(([, , aad]) => aad.includes(cachedSplit))).toBe(false);
    warmDecrypt.mockRestore();
    await db.orm.transaction(async (tx) => {
      await tx
        .update(expenseSplits)
        .set({ discountCipher: crypto.encrypt(key, '20', `ledger:${ledgerId}:expense_splits:${cachedSplit}:discount:1`) })
        .where(eq(expenseSplits.id, cachedSplit));
      await totals.markExpenseMonthsDirty(tx, ledgerId, ['2026-12-01']);
    });
    const updated = await read();
    expect(updated.expenseStructure.byMemberId[ownerId]).toMatchObject({ variableSpent: 151, installmentSpent: 100 });
    expect(updated.annualTotals.reduce((sum, row) => sum + row.expense, 0)).toBe(1131);
    expect(await read()).toEqual(updated);
  });

  it('연간 시뮬레이션은 활성 고정 지출만 할인 후 금액과 함께 반환한다', async () => {
    const id = randomUUID();
    const encrypted = (column: string, value: string) => crypto.encrypt(key, value, `ledger:${ledgerId}:recurring_rules:${id}:${column}:1`);
    const rule = {
      id,
      ledgerId,
      ownerMemberId: otherMemberId,
      kind: 'expense',
      startMonth: '2026-01-01',
      dayOfMonth: 8,
      titleCipher: encrypted('title', '통신비'),
      expenseAmountCipher: encrypted('expense_amount', '35000'),
      discountAmountCipher: encrypted('discount_amount', '5000'),
      status: 'active',
      version: 1n,
      createdAt: now,
      updatedAt: now
    };
    await db.orm.insert(recurringRules).values([rule, { ...rule, id: randomUUID(), status: 'paused' }]);
    const service = new SettlementFixedExpensesService(db, crypto, access);
    expect(await service.getRules(auth, ledgerId, 'secret')).toEqual({ rules: [{ id, title: '통신비', day: 8, amount: 35000, discountAmount: 5000, monthlyAmount: 30000 }] });
  });
});
