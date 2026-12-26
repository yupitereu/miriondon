import { BadRequestException, ConflictException } from '@nestjs/common';

import {
  annualCategoryTotals,
  categories,
  categoryBudgetRevisions,
  incomeItems,
  monthlyBudgets,
  monthlyCategoryTotals,
  recurringIncomeItems,
  recurringRuleRevisions
} from '../../../infra/database/schema';

import { LedgerBudgetSettingsService } from './ledger-budget-settings.service';

const makeCryptoMock = () => ({
  encrypt: jest.fn((_key: Buffer, value: string) => Buffer.from(value, 'utf8')),
  decrypt: jest.fn((_key: Buffer, cipher: Buffer) => cipher.toString('utf8'))
});

const makeAccessMock = () => ({
  resolve: jest.fn().mockResolvedValue({
    row: { role: 'owner', memberId: 'member-1' },
    key: Buffer.alloc(32, 1),
    nameVersion: 1
  })
});

const makeTotalsMock = () => ({
  markIncomeMonthsDirty: jest.fn().mockResolvedValue(undefined)
});

describe('LedgerBudgetSettingsService.createRecurringRule', () => {
  afterEach(() => jest.restoreAllMocks());

  it('throws BadRequestException when kind is income and assetId is missing', async () => {
    const ownerSelect = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([{ id: 'member-1' }])
    };
    const startMonthSelect = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([{ month: '2026-10-01' }])
    };
    const db = {
      orm: {
        select: jest.fn().mockReturnValueOnce(ownerSelect).mockReturnValueOnce(startMonthSelect)
      }
    };
    const service = new LedgerBudgetSettingsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await expect(
      service.createRecurringRule(
        { userId: 'user-1', sessionId: 'sess-1' } as never,
        'ledger-1',
        {
          kind: 'income',
          title: '테스트 급여',
          payer: '테스트 회사',
          amount: '3000000',
          ownerMemberId: 'member-1',
          personId: null,
          cardId: null,
          assetId: null,
          categoryId: null,
          startMonth: '2026-10',
          day: 25,
          monthOffset: 0,
          incomeType: '근로소득',
          items: [{ itemType: 'payment', label: '기본급', amount: '3000000', taxClass: 'taxable', templateCode: 'base-pay' }]
        },
        'secret'
      )
    ).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when applyToExistingMonths is true and a month is missing', async () => {
    const ownerSelect = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([{ id: 'member-1' }])
    };
    const startMonthSelect = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([{ month: '2026-10-01' }])
    };
    const assetSelect = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([{ id: 'asset-1', subtype: 'bank_account', status: 'active' }])
    };
    const monthSelect = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockResolvedValue([{ month: '2026-10-01' }, { month: '2026-12-01' }])
    };
    const db = {
      orm: {
        select: jest.fn().mockReturnValueOnce(ownerSelect).mockReturnValueOnce(startMonthSelect).mockReturnValueOnce(assetSelect).mockReturnValueOnce(monthSelect)
      }
    };
    const service = new LedgerBudgetSettingsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await expect(
      service.createRecurringRule(
        { userId: 'user-1', sessionId: 'sess-1' } as never,
        'ledger-1',
        {
          kind: 'income',
          title: '테스트 급여',
          payer: '테스트 회사',
          amount: '3000000',
          ownerMemberId: 'member-1',
          personId: null,
          cardId: null,
          assetId: 'asset-1',
          categoryId: null,
          startMonth: '2026-10',
          day: 25,
          monthOffset: 0,
          incomeType: '근로소득',
          items: [{ itemType: 'payment', label: '기본급', amount: '3000000', taxClass: 'taxable', templateCode: 'base-pay' }],
          applyToExistingMonths: true
        },
        'secret'
      )
    ).rejects.toThrow(BadRequestException);
  });

  it.each([
    ['근로소득', 'taxable'],
    ['기타 입금', 'non_taxable']
  ])('copies %s into created months with the correct payment tax class', async (incomeType, expectedTaxClass) => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-11T12:00:00+09:00'));
    const ownerSelect = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([{ id: 'member-1' }])
    };
    const startMonthSelect = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([{ month: '2026-11-01' }])
    };
    const assetSelect = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([{ id: 'asset-1', subtype: 'bank_account', status: 'active' }])
    };
    const monthSelect = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockResolvedValue([{ month: '2026-11-01' }, { month: '2026-12-01' }])
    };
    const insertedValues: Array<{ table: unknown; values: unknown }> = [];
    const tx = {
      insert: jest.fn((table: unknown) => ({
        values: jest.fn((values: unknown) => {
          insertedValues.push({ table, values });
          return Promise.resolve();
        })
      })),
      delete: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) })
    };
    const db = {
      orm: {
        select: jest.fn().mockReturnValueOnce(ownerSelect).mockReturnValueOnce(startMonthSelect).mockReturnValueOnce(assetSelect).mockReturnValueOnce(monthSelect),
        transaction: jest.fn(async (cb: (t: typeof tx) => Promise<void>) => cb(tx))
      }
    };
    const totalsMock = makeTotalsMock();
    const service = new LedgerBudgetSettingsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, totalsMock as never);

    const result = await service.createRecurringRule(
      { userId: 'user-1', sessionId: 'sess-1' } as never,
      'ledger-1',
      {
        kind: 'income',
        title: '테스트 급여',
        payer: '테스트 회사',
        amount: '3000000',
        ownerMemberId: 'member-1',
        personId: null,
        cardId: null,
        assetId: 'asset-1',
        categoryId: null,
        startMonth: '2026-11',
        day: 31,
        monthOffset: 1,
        incomeType,
        incomeDetails: { employment: '상용근로', attributionMonthRule: 'previous' },
        items: [{ itemType: 'payment', label: '기본급', amount: '3000000', taxClass: 'taxable', templateCode: 'base-pay' }],
        applyToExistingMonths: true
      },
      'secret'
    );

    expect(result.ok).toBe(true);
    const incomeInserts = insertedValues.map((entry) => entry.values as Record<string, unknown>).filter((v) => !Array.isArray(v) && 'budgetMonth' in v && 'attributionMonth' in v);

    expect(incomeInserts).toHaveLength(2);
    // 2026-11 budgetMonth with monthOffset=1 -> paymentMonth=2026-10 (31 days), attribution=2026-09
    expect(incomeInserts[0]).toMatchObject({
      budgetMonth: '2026-11-01',
      paymentDate: '2026-10-31',
      attributionMonth: '2026-09-01',
      status: 'received'
    });
    // 2026-12 budgetMonth with monthOffset=1 -> paymentMonth=2026-11 (clamped to 30), attribution=2026-10
    expect(incomeInserts[1]).toMatchObject({
      budgetMonth: '2026-12-01',
      paymentDate: '2026-11-30',
      attributionMonth: '2026-10-01',
      status: 'received'
    });
    const itemInserts = insertedValues.filter(({ table }) => table === recurringIncomeItems || table === incomeItems);
    expect(itemInserts).toHaveLength(3);
    for (const { values } of itemInserts) {
      expect(values).toEqual([expect.objectContaining({ taxClassCipher: Buffer.from(expectedTaxClass) })]);
    }
    const revision = insertedValues.find(({ table }) => table === recurringRuleRevisions)?.values as { snapshotCipher: Buffer };
    expect(JSON.parse(revision.snapshotCipher.toString()).items).toEqual([expect.objectContaining({ taxClass: expectedTaxClass })]);
    expect(totalsMock.markIncomeMonthsDirty).toHaveBeenCalledWith(tx, 'ledger-1', ['2026-11-01', '2026-12-01']);
  });
});

describe('LedgerBudgetSettingsService.deleteCategory', () => {
  it('deletes monthly/annual settlement total caches before deleting an unused category', async () => {
    const deletedTables: unknown[] = [];
    const tx = {
      select: jest
        .fn()
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          limit: jest.fn().mockResolvedValue([{ id: 'cat-1' }])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockResolvedValue([])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          innerJoin: jest.fn().mockReturnThis(),
          where: jest.fn().mockResolvedValue([])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          limit: jest.fn().mockResolvedValue([])
        }),
      delete: jest.fn((table: unknown) => ({
        where: jest.fn().mockImplementation(async () => {
          deletedTables.push(table);
        })
      }))
    };
    const db = { orm: { transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)) } };
    const service = new LedgerBudgetSettingsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    const result = await service.deleteCategory({ userId: 'user-1', sessionId: 'sess-1' } as never, 'ledger-1', 'cat-1', 'secret');

    expect(result).toEqual({ ok: true });
    expect(deletedTables).toEqual([monthlyCategoryTotals, annualCategoryTotals, monthlyBudgets, categoryBudgetRevisions, categories]);
  });

  it('rejects deletion with ConflictException when soft-deleted recurring rules reference the category', async () => {
    const tx = {
      select: jest
        .fn()
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          limit: jest.fn().mockResolvedValue([{ id: 'cat-1' }])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockResolvedValue([{ id: 'rule-1', status: 'deleted' }])
        }),
      delete: jest.fn()
    };
    const db = { orm: { transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)) } };
    const service = new LedgerBudgetSettingsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await expect(service.deleteCategory({ userId: 'user-1', sessionId: 'sess-1' } as never, 'ledger-1', 'cat-1', 'secret')).rejects.toThrow(ConflictException);
    expect(tx.delete).not.toHaveBeenCalled();
  });

  it('rejects deletion with ConflictException when soft-deleted expense splits reference the category', async () => {
    const tx = {
      select: jest
        .fn()
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          limit: jest.fn().mockResolvedValue([{ id: 'cat-1' }])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockResolvedValue([])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          innerJoin: jest.fn().mockReturnThis(),
          where: jest.fn().mockResolvedValue([{ id: 'split-1', deletedAt: new Date() }])
        }),
      delete: jest.fn()
    };
    const db = { orm: { transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)) } };
    const service = new LedgerBudgetSettingsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await expect(service.deleteCategory({ userId: 'user-1', sessionId: 'sess-1' } as never, 'ledger-1', 'cat-1', 'secret')).rejects.toThrow(ConflictException);
    expect(tx.delete).not.toHaveBeenCalled();
  });
});
