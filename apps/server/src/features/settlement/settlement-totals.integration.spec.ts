import { randomUUID } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { categories, ledgers, ledgerMonths, monthlyBudgets, monthlyIncomeTotals } from '../../infra/database/schema';

import { SettlementTotalsService } from './settlement-totals.service';

const url = process.env.ONBOARDING_TEST_DATABASE_URL;
const integration = url && new URL(url).pathname === '/miriondon_test' ? describe : describe.skip;

integration('결산 캐시 PostgreSQL', () => {
  const config = new ConfigService({ DATABASE_URL: url });
  const db = new DatabaseService(config);
  const crypto = new CryptoService(config);
  const totals = new SettlementTotalsService(db, crypto);
  afterAll(() => db.onModuleDestroy());

  it('여러 연도의 이월액은 캐시 적중 시 같고, 과거 예산을 수정하면 해당 연도만 다시 계산한다', async () => {
    const ledgerId = randomUUID(),
      categoryId = randomUUID(),
      key = Buffer.alloc(32, 7);
    const dates = { createdAt: new Date(), updatedAt: new Date() };
    await db.orm.insert(ledgers).values({ id: ledgerId, nameCipher: Buffer.from('fixture'), icon: 'home' });
    await db.orm.insert(categories).values({ id: categoryId, ledgerId, name: '식비', sortOrder: 0, status: 'active', defaultBudgetCipher: Buffer.from('fixture'), ...dates });
    const months = ['2023-12-01', '2024-01-01', '2024-12-01', '2025-01-01'].map((month) => ({
      ledgerId,
      id: randomUUID(),
      month,
      generation: 1,
      budgetState: 'ready',
      scheduledState: 'ready',
      totalsVersion: 1n,
      ...dates
    }));
    await db.orm.insert(ledgerMonths).values(months);
    const budget = (id: string, value: string) => crypto.encrypt(key, value, `ledger:${ledgerId}:monthly_budgets:${id}:budget:1`, 1);
    const budgets = months.map(({ id: monthId }, i) => {
      const id = randomUUID();
      return { ledgerId, monthId, categoryId, id, budgetCipher: budget(id, String((i + 1) * 100)), version: 1n, ...dates };
    });
    await db.orm.insert(monthlyBudgets).values(budgets);
    const read = async () => (await totals.readCarryOver(ledgerId, 2025, 2, key, 1)).carry.get(categoryId);
    expect(await read()).toBe(1000);
    const annual = jest.spyOn(totals, 'ensureAnnualTotals');
    expect(await read()).toBe(1000);
    expect(annual).not.toHaveBeenCalled();
    const changed = budgets[1]!;
    await db.orm.transaction(async (tx) => {
      await tx
        .update(monthlyBudgets)
        .set({ budgetCipher: budget(changed.id, '250') })
        .where(eq(monthlyBudgets.id, changed.id));
      await totals.markExpenseMonthsDirty(tx, ledgerId, ['2024-01-01']);
      await totals.markIncomeMonthsDirty(tx, ledgerId, ['2024-01-01', '2024-12-01', '2024-01-01']);
    });
    expect(await read()).toBe(1050);
    expect(annual.mock.calls.map(([, year]) => year)).toEqual([2024]);
    const first = await totals.ensureMonthlyIncomeTotalsForYear(ledgerId, 2024, [], key, 1);
    expect(first).toEqual([
      { month: '2024-01-01', byMemberId: {} },
      { month: '2024-12-01', byMemberId: {} }
    ]);
    expect(await totals.ensureMonthlyIncomeTotalsForYear(ledgerId, 2024, [], key, 1)).toEqual(first);
    annual.mockRestore();
    await db.orm
      .update(monthlyIncomeTotals)
      .set({ totalsCipher: Buffer.from('invalid') })
      .where(eq(monthlyIncomeTotals.ledgerId, ledgerId));
    const repairs = await Promise.all([1, 2].map(() => totals.ensureMonthlyIncomeTotalsForYear(ledgerId, 2024, [], key, 1)));
    expect(repairs).toEqual([first, first]);
    const repaired = await db.orm.select().from(monthlyIncomeTotals).where(eq(monthlyIncomeTotals.ledgerId, ledgerId));
    expect(repaired.map((row) => crypto.keyVersion(row.totalsCipher!))).toEqual([1, 1]);
  });
});
