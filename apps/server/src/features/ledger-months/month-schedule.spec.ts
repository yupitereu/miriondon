import { getKstDateParts } from '@repo/domain';

import { assets, expenseOccurrences, expenses, expenseSplits, incomeItems, incomes, ledgerMonths, recurringIncomeItems, recurringRules } from '../../infra/database/schema';

import { LedgerMonthsService } from './ledger-months.service';
import { insertMonthSchedule, planMonth, scheduledDate } from './month-schedule';

const instant = new Date('2026-12-31T15:00:00.000Z');
const key = Buffer.alloc(32);
const month = '2027-01-01';
const base = { startMonth: '2026-12-01', dayOfMonth: 31, version: 1n, assetId: 'account', titleCipher: Buffer.from('정기'), payerCipher: null, ownerMemberId: 'owner' };
const salary = { ...base, id: 'salary', kind: 'income', incomeType: 'other_receipt', incomeMonthOffset: 1, incomeDetailsCipher: null };
const rent = { ...base, id: 'rent', kind: 'expense', categoryId: 'category', expenseAmountCipher: Buffer.from('5000'), expenseDetailsCipher: null, cardId: null };

const fixture = () => {
  const rows = new Map<unknown, unknown[]>([
    [
      expenseOccurrences,
      [
        { rule: null, installment: 2 },
        { rule: 'duplicate', installment: null }
      ]
    ],
    [incomes, []],
    [recurringRules, [salary, rent, { ...rent, id: 'duplicate' }, { ...salary, id: 'future', startMonth: month }]],
    [recurringIncomeItems, [{ id: 'line', ruleId: 'salary', itemType: 'payment', labelCipher: Buffer.from('급여'), amountCipher: Buffer.from('100'), taxClassCipher: null, sortOrder: 0 }]],
    [assets, [{ id: 'account', subtype: 'bank_account', status: 'active', ownerMemberId: 'owner' }]]
  ]);
  const saved = new Map<unknown, unknown>();
  const tx = {
    select: () => ({
      from: (table: unknown) => ({
        where: () => {
          const values = rows.get(table) ?? [];
          return Object.assign(Promise.resolve(values), { limit: () => values, orderBy: () => values, for: () => values });
        }
      })
    }),
    insert: (table: unknown) => ({ values: (value: unknown) => saved.set(table, value) })
  };
  return { rows, saved, tx: tx as never };
};

it('uses the Seoul year boundary without shifting the UTC instant', () => {
  expect(getKstDateParts(new Date(instant.getTime() - 1)).iso).toBe('2026-12-31');
  expect(getKstDateParts(instant).monthDate).toBe(month);
  expect(instant.toISOString()).toBe('2026-12-31T15:00:00.000Z');
});
it('clamps the payment day after shifting the budget month', () => {
  expect(scheduledDate('2028-03-01', 31, 1)).toBe('2028-02-29');
  expect(scheduledDate('2027-02-01', 31)).toBe('2027-02-28');
});
it('preserves existing installments and does not copy scheduled transactions into an earlier month', async () => {
  const { tx } = fixture();
  const result = await planMonth(tx, 'ledger', month, true, key);
  expect(result.rules).toEqual([]);
  expect(result.preview).toMatchObject({ incomeCount: 0, expenseCount: 0, installmentCount: 1 });
});
it('creates only previewed transactions with independent item and split rows', async () => {
  const { tx, saved, rows } = fixture();
  const plan = await planMonth(tx, 'ledger', month, false, key);
  expect(plan.preview).toMatchObject({ incomeCount: 1, expenseCount: 1, installmentCount: 1 });
  const crypto = { encrypt: (_: Buffer, value: string) => Buffer.from(value), decrypt: (_: Buffer, value: Buffer) => value.toString() };
  await insertMonthSchedule(tx, crypto as never, key, 1, 'ledger', month, instant, plan.rules);
  expect(saved.get(incomes)).toMatchObject([{ budgetMonth: month, paymentDate: '2026-12-31', sourceRuleId: 'salary', status: 'pending', createdAt: instant }]);
  expect(saved.get(incomeItems)).toMatchObject([{ amountCipher: Buffer.from('100') }]);
  expect(saved.get(expenses)).toMatchObject([{ sourceKind: 'recurring', transactionDate: '2027-01-31' }]);
  expect(saved.get(expenseOccurrences)).toMatchObject([{ sourceRuleId: 'rent', status: 'pending', budgetMonth: month, payableCipher: Buffer.from('5000') }]);
  expect(saved.get(expenseSplits)).toMatchObject([{ categoryId: 'category', grossCipher: Buffer.from('5000') }]);
  rows.set(recurringRules, [salary, { ...rent, version: 2n }]);
  expect((await planMonth(tx, 'ledger', month, false, key)).preview.previewToken).not.toBe(plan.preview.previewToken);
});
it('does not regenerate existing months when a user deleted a scheduled transaction', async () => {
  const { tx, rows, saved } = fixture();
  rows.set(ledgerMonths, [{ id: 'existing' }]);
  const db = { orm: { transaction: (fn: (trx: unknown) => unknown) => fn(tx) } };
  const access = { resolve: async () => ({ row: { role: 'owner' }, key: Buffer.alloc(32), nameVersion: 1 }) };
  const service = new LedgerMonthsService(db as never, {} as never, access as never, {} as never);
  await expect(service.previewMonth({} as never, 'ledger', { year: 2027, month: 1 }, 'secret')).rejects.toThrow('이미 생성된 장부');
  await expect(service.createMonth({} as never, 'ledger', { year: 2027, month: 1 }, 'secret')).resolves.toEqual({ ok: true, firstMonthChanged: false });
  expect(saved.size).toBe(0);
});

it('미생성월을 건너뛰면 미리보기와 저장 모두 차단한다', async () => {
  const tx = {
    select: () => ({
      from: () => ({
        where: () => ({ for: () => [], limit: () => [], orderBy: () => ({ limit: () => [{ month: '2025-12-01' }] }) })
      })
    }),
    insert: jest.fn()
  };
  const db = { orm: { transaction: (fn: (trx: unknown) => unknown) => fn(tx) } };
  const access = { resolve: async () => ({ row: { role: 'owner' }, key: Buffer.alloc(32), nameVersion: 1 }) };
  const service = new LedgerMonthsService(db as never, {} as never, access as never, {} as never);
  for (const action of ['previewMonth', 'createMonth'] as const) {
    await expect(service[action]({} as never, 'ledger', { year: 2026, month: 2 }, 'secret')).rejects.toThrow('기존 월에 이어서');
  }
  expect(tx.insert).not.toHaveBeenCalled();
});
