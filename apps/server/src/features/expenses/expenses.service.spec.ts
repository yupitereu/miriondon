import { BadRequestException, ConflictException } from '@nestjs/common';

import {
  assets,
  cardConditions,
  cardPerformanceRules,
  cards,
  categories,
  expenseOccurrences,
  expenses,
  installments,
  ledgerMembers,
  receivableReceipts,
  receivables
} from '../../infra/database/schema';

import { ExpensesService } from './expenses.service';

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
  markExpenseMonthsDirty: jest.fn().mockResolvedValue(undefined)
});

const auth = { userId: 'user-1', sessionId: 'session-1' } as never;

describe('ExpensesService', () => {
  it('creates an installment expense with occurrences across months and marks dirty months', async () => {
    const insertedTables: Array<{ table: unknown; values: unknown }> = [];
    const tx = {
      insert: jest.fn((table: unknown) => ({
        values: jest.fn((values: unknown) => {
          insertedTables.push({ table, values });
          return Promise.resolve(undefined);
        })
      })),
      update: jest.fn().mockReturnValue({ set: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) }) }),
      delete: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) })
    };
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => {
            if (table === cards) {
              return {
                where: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue([
                    {
                      id: 'card-1',
                      ownerMemberId: 'member-1',
                      paymentAssetId: 'asset-pay',
                      fundingAssetId: 'asset-fund',
                      cardType: 'credit',
                      conditionId: 'cond-1',
                      status: 'active'
                    }
                  ])
                })
              };
            }
            if (table === cardConditions) {
              return {
                where: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue([{ id: 'cond-1', discountRule: 'exclude_discount', installmentRule: 'first_month_total', performancePeriod: 'month' }])
                })
              };
            }
            if (table === cardPerformanceRules) {
              return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'rule-1' }]) }) };
            }
            if (table === categories) {
              return { where: jest.fn().mockResolvedValue([{ id: 'cat-1' }]) };
            }
            if (table === ledgerMembers) {
              return { where: jest.fn().mockResolvedValue([{ id: 'member-1' }]) };
            }
            return { where: jest.fn().mockResolvedValue([]) };
          })
        }),
        transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx))
      }
    };
    const totals = makeTotalsMock();
    const service = new ExpensesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, totals as never);

    const result = await service.createExpense(
      auth,
      'ledger-1',
      {
        cardId: 'card-1',
        assetId: null,
        userMemberId: 'member-1',
        transactionDate: '2026-11-04',
        budgetMonth: '2026-11',
        merchant: '노트북 구매',
        memo: '3개월 할부',
        approvedAmount: '300000',
        cardDiscount: '0',
        cardPoints: '0',
        paymentPlan: 'installment',
        installmentKind: 'interest_free',
        installmentMonths: 3,
        installmentRound: 1,
        installmentPrincipal: '100000',
        installmentFee: '0',
        status: 'needs_preparation',
        includeInCardPerformance: true,
        splits: [{ categoryId: 'cat-1', grossAmount: '100000', discountAmount: '0', feeAmount: '0' }],
        recoveries: []
      },
      'secret'
    );

    expect(result.ok).toBe(true);
    const createdOccurrences = insertedTables.filter((entry) => entry.table === expenseOccurrences);
    expect(createdOccurrences).toHaveLength(3);
    expect(insertedTables.some((entry) => entry.table === installments)).toBe(true);
    expect(totals.markExpenseMonthsDirty).toHaveBeenCalledWith(tx, 'ledger-1', ['2026-11-01', '2026-12-01', '2027-01-01']);
  });

  it('rejects update when occurrence version conflicts (409)', async () => {
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn(() => ({
            where: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue([{ id: 'occ-1', expenseId: 'exp-1', version: 3n, status: 'needs_preparation' }])
            })
          }))
        })
      }
    };
    const service = new ExpensesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await expect(
      service.updateExpense(
        auth,
        'ledger-1',
        'occ-1',
        {
          cardId: null,
          assetId: 'asset-1',
          userMemberId: 'member-1',
          transactionDate: '2026-11-04',
          budgetMonth: '2026-11',
          merchant: '점심',
          approvedAmount: '10000',
          cardDiscount: '0',
          paymentPlan: 'lump_sum',
          status: 'needs_preparation',
          includeInCardPerformance: false,
          splits: [{ categoryId: 'cat-1', grossAmount: '10000', discountAmount: '0', feeAmount: '0' }],
          recoveries: [],
          version: '2'
        },
        'secret'
      )
    ).rejects.toThrow(ConflictException);
  });

  it('blocks deletion when status is not needs_preparation, round >= 2, or receivedAmount > 0', async () => {
    const makeServiceWith = (
      occ: Record<string, unknown>,
      siblings: Array<Record<string, unknown>>,
      recRows: Array<Record<string, unknown>> = [],
      receiptRows: Array<Record<string, unknown>> = []
    ) => {
      const db = {
        orm: {
          select: jest.fn().mockReturnValue({
            from: jest.fn((table: unknown) => {
              if (table === expenseOccurrences) {
                return {
                  where: jest.fn(() => Object.assign(Promise.resolve(siblings), { limit: jest.fn().mockResolvedValue([occ]) }))
                };
              }
              if (table === expenses) {
                return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'exp-1', version: 1n }]) }) };
              }
              if (table === receivables) {
                return { where: jest.fn().mockResolvedValue(recRows) };
              }
              if (table === receivableReceipts) {
                return { where: jest.fn().mockResolvedValue(receiptRows) };
              }
              return { where: jest.fn().mockResolvedValue([]) };
            })
          })
        }
      };
      return new ExpensesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);
    };

    const paidService = makeServiceWith({ id: 'occ-1', expenseId: 'exp-1', version: 1n, status: 'paid', installmentNo: null }, []);
    await expect(paidService.deleteExpense(auth, 'ledger-1', 'occ-1', {}, 'secret')).rejects.toThrow(BadRequestException);

    const round2Service = makeServiceWith({ id: 'occ-2', expenseId: 'exp-1', version: 1n, status: 'needs_preparation', installmentNo: 2 }, [
      { id: 'occ-2', status: 'needs_preparation', installmentNo: 2 }
    ]);
    await expect(round2Service.deleteExpense(auth, 'ledger-1', 'occ-2', {}, 'secret')).rejects.toThrow(BadRequestException);

    const receivedService = makeServiceWith(
      { id: 'occ-1', expenseId: 'exp-1', version: 1n, status: 'needs_preparation', installmentNo: null },
      [{ id: 'occ-1', status: 'needs_preparation', installmentNo: null }],
      [{ id: 'rec-1' }],
      [{ id: 'rcpt-1', amountCipher: Buffer.from('5000') }]
    );
    await expect(receivedService.deleteExpense(auth, 'ledger-1', 'occ-1', {}, 'secret')).rejects.toThrow(BadRequestException);
  });

  it('updates account balance when balanceReflections are passed on create', async () => {
    const assetSet = jest.fn().mockReturnValue({
      where: jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([{ id: 'asset-1', version: 4n }]) })
    });
    const tx = {
      insert: jest.fn().mockReturnValue({ values: jest.fn().mockResolvedValue(undefined) }),
      update: jest.fn((table: unknown) => (table === assets ? { set: assetSet } : { set: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) }) })),
      select: jest.fn().mockReturnValue({
        from: jest.fn(() => ({
          where: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue([{ id: 'asset-1', ownerMemberId: 'member-1', subtype: 'bank_account', valuationMode: 'manual', version: 3n, balanceCipher: Buffer.from('50000') }])
          })
        }))
      })
    };
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => {
            if (table === assets) {
              return {
                where: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue([{ id: 'asset-1', ownerMemberId: 'member-1', subtype: 'bank_account', status: 'active' }])
                })
              };
            }
            if (table === categories) return { where: jest.fn().mockResolvedValue([{ id: 'cat-1' }]) };
            if (table === ledgerMembers) return { where: jest.fn().mockResolvedValue([{ id: 'member-1' }]) };
            return { where: jest.fn().mockResolvedValue([]) };
          })
        }),
        transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx))
      }
    };
    const service = new ExpensesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    const result = await service.createExpense(
      auth,
      'ledger-1',
      {
        cardId: null,
        assetId: 'asset-1',
        userMemberId: 'member-1',
        transactionDate: '2026-11-04',
        budgetMonth: '2026-11',
        merchant: '커피',
        approvedAmount: '5000',
        cardDiscount: '0',
        paymentPlan: 'lump_sum',
        status: 'paid',
        includeInCardPerformance: false,
        splits: [{ categoryId: 'cat-1', grossAmount: '5000', discountAmount: '0', feeAmount: '0' }],
        recoveries: [],
        balanceReflections: [{ accountId: 'asset-1', delta: '-5000', accountVersion: '3' }]
      },
      'secret'
    );

    expect(result.adjustedAccounts).toEqual([{ id: 'asset-1', balance: '45000', version: '4' }]);
  });
});
