import { BadRequestException, ConflictException } from '@nestjs/common';

import {
  assets,
  cardConditions,
  cardPerformanceRules,
  cards,
  categories,
  expenseOccurrences,
  expenseSplits,
  expenses,
  fundAdjustments,
  installments,
  ledgerMembers,
  receivableReceipts,
  receivables
} from '../../infra/database/schema';

import { computeRoundPerformanceAmount, resolvePaymentMethod } from './expense-payment';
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
  const makeCardExpenseCase = async () => {
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => {
            if (table === cards) return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'card-1', status: 'active', conditionId: 'cond-1', cardType: 'credit' }]) }) };
            if (table === cardConditions) return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ performancePeriod: 'none', performanceDescription: null }]) }) };
            if (table === cardPerformanceRules) return { where: jest.fn().mockResolvedValue([]) };
            if (table === categories) return { where: jest.fn().mockResolvedValue([{ id: 'cat-1' }]) };
            if (table === ledgerMembers) return { where: jest.fn().mockResolvedValue([{ id: 'member-1' }]) };
            return { where: jest.fn().mockResolvedValue([]) };
          })
        })
      }
    };
    const service = new ExpensesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);
    const method = await resolvePaymentMethod(db.orm as never, 'ledger-1', 'card-1', null);
    const input = {
      cardId: 'card-1',
      userMemberId: 'member-1',
      transactionDate: '2026-11-04',
      budgetMonth: '2026-11',
      merchant: '테스트',
      approvedAmount: '10000',
      cardDiscount: '1000',
      paymentPlan: 'lump_sum' as const,
      status: 'needs_preparation' as const,
      includeInCardPerformance: true,
      splits: [{ categoryId: 'cat-1', grossAmount: '10000', discountAmount: '1000', feeAmount: '0' }],
      recoveries: []
    };
    if (method.kind !== 'card') throw new Error('카드 결제수단이 아닙니다.');
    const zeroInput = {
      ...input,
      approvedAmount: '0',
      cardDiscount: '0',
      splits: [{ categoryId: 'cat-1', grossAmount: '0', discountAmount: '0', feeAmount: '0' }]
    };
    return { service, input, zeroInput, method: { ...method, paymentAssetId: 'asset-pay', defaultFundingAssetId: 'asset-fund' } };
  };

  it('할인 실적 기준은 실적 조건이 있는 카드에만 요구한다', async () => {
    const { service, input, method } = await makeCardExpenseCase();
    await expect(service['assertValidExpenseInput']('ledger-1', input, method)).resolves.toBeUndefined();
    await expect(service['assertValidExpenseInput']('ledger-1', input, { ...method, hasPerformanceCondition: true })).rejects.toThrow('할인 거래의 카드 실적 반영 방식을 선택해 주세요.');
    await expect(service['assertValidExpenseInput']('ledger-1', { ...input, sourceKind: 'recurring', sourceRuleId: 'rule-1' }, { ...method, hasPerformanceCondition: true })).resolves.toBeUndefined();
    await expect(service['assertValidExpenseInput']('ledger-1', { ...input, discountPerformanceRule: 'actual_paid' }, { ...method, hasPerformanceCondition: true })).resolves.toBeUndefined();
  });

  it.each([
    ['approved_amount', 'included', 10000],
    ['actual_paid', 'included', 9000],
    ['excluded', 'excluded', 0]
  ] as const)('일시불 10,000원에서 1,000원 할인 시 %s 기준으로 실적을 계산한다', (discountPerformanceRule, performanceState, performanceAmount) => {
    expect(
      computeRoundPerformanceAmount({
        includeInCardPerformance: true,
        performanceRuleConfirmed: true,
        discountPerformanceRule,
        installmentRule: null,
        isInstallment: false,
        installmentNo: 1,
        installmentCount: 1,
        installmentPrincipal: 10000,
        approvedAmount: 10000,
        discountAmount: 1000,
        payableAmount: 9000
      })
    ).toEqual({ performanceState, performanceAmount });
  });

  it('납부 준비 상태에서는 일반 지출과 고정 지출 모두 0원 등록을 허용한다', async () => {
    const { service, zeroInput, method } = await makeCardExpenseCase();
    await expect(service['assertValidExpenseInput']('ledger-1', zeroInput, method)).resolves.toBeUndefined();
    await expect(service['assertValidExpenseInput']('ledger-1', { ...zeroInput, sourceKind: 'recurring', sourceRuleId: 'rule-1' }, method)).resolves.toBeUndefined();
  });

  it.each(['pending', 'paid'] as const)('실결제액 0원인 신규 지출은 출금계좌와 결제계좌가 같을 때만 %s 상태를 허용한다', async (status) => {
    const { service, zeroInput, method } = await makeCardExpenseCase();
    await expect(service['assertValidExpenseInput']('ledger-1', { ...zeroInput, status }, method)).rejects.toThrow('출금계좌와 결제계좌가 다른 0원 지출은 납부 준비 상태로 등록해 주세요.');
    await expect(service['assertValidExpenseInput']('ledger-1', { ...zeroInput, status, fundingAssetId: method.paymentAssetId }, method)).resolves.toBeUndefined();
  });

  it('creates an installment expense with occurrences across months and marks dirty months', async () => {
    const insertedTables: Array<{ table: unknown; values: unknown }> = [];
    const tx = {
      insert: jest.fn((table: unknown) => ({
        values: jest.fn((values: unknown) => {
          for (const row of Array.isArray(values) ? values : [values]) insertedTables.push({ table, values: row });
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
                  limit: jest.fn().mockResolvedValue([{ id: 'cond-1', installmentRule: 'first_month_total', performancePeriod: 'month' }])
                })
              };
            }
            if (table === cardPerformanceRules) {
              return { where: jest.fn().mockResolvedValue([{ periodType: 'month' }]) };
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
              if (table === installments) {
                return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ initialNo: 1 }]) }) };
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

  it('allows deleting initialNo > 1 first registered round when sibling rounds are needs_preparation', async () => {
    const tx = {
      update: jest.fn().mockReturnValue({
        set: jest.fn().mockReturnValue({
          where: jest.fn(() => Object.assign(Promise.resolve(undefined), { returning: jest.fn().mockResolvedValue([{ id: 'occ-2' }]) }))
        })
      }),
      delete: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) }),
      insert: jest.fn().mockReturnValue({ values: jest.fn().mockResolvedValue(undefined) })
    };
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => {
            if (table === expenseOccurrences) {
              return {
                where: jest.fn(() =>
                  Object.assign(
                    Promise.resolve([
                      { id: 'occ-2', status: 'needs_preparation', installmentNo: 2, budgetMonth: '2026-12-01', version: 1n },
                      { id: 'occ-3', status: 'needs_preparation', installmentNo: 3, budgetMonth: '2027-01-01', version: 1n }
                    ]),
                    {
                      limit: jest.fn().mockResolvedValue([{ id: 'occ-2', expenseId: 'exp-1', version: 1n, status: 'needs_preparation', installmentNo: 2, budgetMonth: '2026-12-01' }])
                    }
                  )
                )
              };
            }
            if (table === expenses) return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'exp-1', version: 1n }]) }) };
            if (table === installments) return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ initialNo: 2 }]) }) };
            return { where: jest.fn().mockResolvedValue([]) };
          })
        }),
        transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx))
      }
    };
    const service = new ExpensesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);
    const res = await service.deleteExpense(auth, 'ledger-1', 'occ-2', {}, 'secret');
    expect(res.ok).toBe(true);
    expect(tx.delete).not.toHaveBeenCalledWith(fundAdjustments);
    expect(tx.insert).not.toHaveBeenCalledWith(fundAdjustments);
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

  it('distributes odd remainder to first round and supports custom first principal (S1, S2)', async () => {
    const createFor = async (approvedAmount: string, firstPrincipal: string) => {
      const insertedTables: Array<{ table: unknown; values: Record<string, unknown> }> = [];
      const tx = {
        insert: jest.fn((table: unknown) => ({
          values: jest.fn((values: Record<string, unknown>) => {
            for (const row of Array.isArray(values) ? values : [values]) insertedTables.push({ table, values: row });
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
                    limit: jest
                      .fn()
                      .mockResolvedValue([
                        { id: 'card-1', ownerMemberId: 'member-1', paymentAssetId: 'asset-pay', fundingAssetId: 'asset-fund', cardType: 'credit', conditionId: 'cond-1', status: 'active' }
                      ])
                  })
                };
              }
              if (table === cardConditions) {
                return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'cond-1', installmentRule: 'first_month_total', performancePeriod: 'month' }]) }) };
              }
              if (table === cardPerformanceRules) return { where: jest.fn().mockResolvedValue([{ periodType: 'month' }]) };
              if (table === categories) return { where: jest.fn().mockResolvedValue([{ id: 'cat-1' }]) };
              if (table === ledgerMembers) return { where: jest.fn().mockResolvedValue([{ id: 'member-1' }]) };
              return { where: jest.fn().mockResolvedValue([]) };
            })
          }),
          transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx))
        }
      };
      const service = new ExpensesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);
      await service.createExpense(
        auth,
        'ledger-1',
        {
          cardId: 'card-1',
          assetId: null,
          userMemberId: 'member-1',
          transactionDate: '2026-12-13',
          budgetMonth: '2026-12',
          merchant: '할부 테스트',
          approvedAmount,
          cardDiscount: '0',
          paymentPlan: 'installment',
          installmentKind: 'interest_free',
          installmentMonths: 3,
          installmentRound: 1,
          installmentPrincipal: firstPrincipal,
          installmentFee: '0',
          status: 'needs_preparation',
          includeInCardPerformance: true,
          splits: [{ categoryId: 'cat-1', grossAmount: firstPrincipal, discountAmount: '0', feeAmount: '0' }],
          recoveries: []
        },
        'secret'
      );
      return insertedTables.filter((e) => e.table === expenseOccurrences).map((e) => ({ no: e.values.installmentNo, principal: Buffer.from(e.values.principalCipher as Buffer).toString('utf8') }));
    };

    expect(await createFor('100000', '33334')).toEqual([
      { no: 1, principal: '33334' },
      { no: 2, principal: '33333' },
      { no: 3, principal: '33333' }
    ]);
    expect(await createFor('300000', '120000')).toEqual([
      { no: 1, principal: '120000' },
      { no: 2, principal: '90000' },
      { no: 3, principal: '90000' }
    ]);
  });

  it('starts from mid-round (2/4), completes on last-round paid, and rejects mismatched last-round create (S3-1, S3-2)', async () => {
    const setupCreate = () => {
      const insertedTables: Array<{ table: unknown; values: Record<string, unknown> }> = [];
      const tx = {
        insert: jest.fn((table: unknown) => ({
          values: jest.fn((values: Record<string, unknown>) => {
            for (const row of Array.isArray(values) ? values : [values]) insertedTables.push({ table, values: row });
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
                    limit: jest
                      .fn()
                      .mockResolvedValue([
                        { id: 'card-1', ownerMemberId: 'member-1', paymentAssetId: 'asset-pay', fundingAssetId: 'asset-fund', cardType: 'credit', conditionId: 'cond-1', status: 'active' }
                      ])
                  })
                };
              }
              if (table === cardConditions)
                return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'cond-1', installmentRule: 'first_month_total', performancePeriod: 'month' }]) }) };
              if (table === cardPerformanceRules) return { where: jest.fn().mockResolvedValue([{ periodType: 'month' }]) };
              if (table === categories) return { where: jest.fn().mockResolvedValue([{ id: 'cat-1' }]) };
              if (table === ledgerMembers) return { where: jest.fn().mockResolvedValue([{ id: 'member-1' }]) };
              return { where: jest.fn().mockResolvedValue([]) };
            })
          }),
          transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx))
        }
      };
      return { insertedTables, service: new ExpensesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never) };
    };

    const s31 = setupCreate();
    await s31.service.createExpense(
      auth,
      'ledger-1',
      {
        cardId: 'card-1',
        assetId: null,
        userMemberId: 'member-1',
        transactionDate: '2026-12-13',
        budgetMonth: '2026-12',
        merchant: '중간 시작 할부',
        approvedAmount: '400000',
        cardDiscount: '0',
        paymentPlan: 'installment',
        installmentKind: 'interest_free',
        installmentMonths: 4,
        installmentRound: 2,
        installmentPrincipal: '100000',
        installmentFee: '0',
        status: 'needs_preparation',
        includeInCardPerformance: true,
        splits: [{ categoryId: 'cat-1', grossAmount: '100000', discountAmount: '0', feeAmount: '0' }],
        recoveries: []
      },
      'secret'
    );
    const s31Occs = s31.insertedTables.filter((e) => e.table === expenseOccurrences);
    expect(s31Occs.map((e) => e.values.installmentNo)).toEqual([2, 3, 4]);
    expect(s31Occs.map((e) => e.values.budgetMonth)).toEqual(['2027-01-01', '2027-02-01', '2027-03-01']);

    const s32Bad = setupCreate();
    await expect(
      s32Bad.service.createExpense(
        auth,
        'ledger-1',
        {
          cardId: 'card-1',
          assetId: null,
          userMemberId: 'member-1',
          transactionDate: '2026-12-13',
          budgetMonth: '2026-12',
          merchant: '마지막 회차 오류',
          approvedAmount: '300000',
          cardDiscount: '0',
          paymentPlan: 'installment',
          installmentKind: 'interest_free',
          installmentMonths: 3,
          installmentRound: 3,
          installmentPrincipal: '50000',
          installmentFee: '0',
          status: 'paid',
          includeInCardPerformance: true,
          splits: [{ categoryId: 'cat-1', grossAmount: '50000', discountAmount: '0', feeAmount: '0' }],
          recoveries: []
        },
        'secret'
      )
    ).rejects.toThrow(BadRequestException);

    const s32Ok = setupCreate();
    await s32Ok.service.createExpense(
      auth,
      'ledger-1',
      {
        cardId: 'card-1',
        assetId: null,
        userMemberId: 'member-1',
        transactionDate: '2026-12-13',
        budgetMonth: '2026-12',
        merchant: '마지막 회차 완납',
        approvedAmount: '300000',
        cardDiscount: '0',
        paymentPlan: 'installment',
        installmentKind: 'interest_free',
        installmentMonths: 3,
        installmentRound: 3,
        installmentPrincipal: '100000',
        installmentFee: '0',
        status: 'paid',
        includeInCardPerformance: true,
        splits: [{ categoryId: 'cat-1', grossAmount: '100000', discountAmount: '0', feeAmount: '0' }],
        recoveries: []
      },
      'secret'
    );
    const instInsert = s32Ok.insertedTables.find((e) => e.table === installments);
    expect(instInsert?.values.status).toBe('completed');
  });

  const setupUpdate = (initialNo: number, totalCount: number, currentNo: number, siblings: Array<{ id: string; installmentNo: number; status: string; principal: string; budgetMonth: string }>) => {
    const updatedMonths: string[] = [];
    const updatedPrincipals: Array<{ id: string; principal: string }> = [];
    const currentOcc = siblings.find((s) => s.installmentNo === currentNo)!;
    const tx = {
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === expenseSplits) {
            return { where: jest.fn().mockResolvedValue([{ id: 'split-1', categoryId: 'cat-1', grossCipher: Buffer.from(currentOcc.principal) }]) };
          }
          if (table === installments) {
            return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ totalCount, initialNo, kind: 'interest_free' }]) }) };
          }
          if (table === expenseOccurrences) {
            return {
              where: jest.fn().mockReturnValue({
                orderBy: jest.fn().mockReturnValue({
                  for: jest.fn().mockResolvedValue(
                    siblings.map((s) => ({
                      id: s.id,
                      installmentNo: s.installmentNo,
                      status: s.status,
                      budgetMonth: s.budgetMonth,
                      principalCipher: Buffer.from(s.principal),
                      feeCipher: Buffer.from('0'),
                      version: 1n
                    }))
                  )
                })
              })
            };
          }
          return { where: jest.fn().mockResolvedValue([]) };
        })
      }),
      update: jest.fn((table: unknown) => ({
        set: jest.fn((values: Record<string, unknown>) => ({
          where: jest.fn(() => {
            if (table === expenseOccurrences && values.budgetMonth) updatedMonths.push(String(values.budgetMonth));
            if (table === expenseOccurrences && values.principalCipher) {
              const raw = Buffer.from(values.principalCipher as Buffer).toString('utf8');
              updatedPrincipals.push({ id: values.id ? String(values.id) : 'target', principal: raw });
            }
            return Object.assign(Promise.resolve(undefined), { returning: jest.fn().mockResolvedValue([{ id: currentOcc.id }]) });
          })
        }))
      })),
      delete: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) }),
      insert: jest.fn().mockReturnValue({ values: jest.fn().mockResolvedValue(undefined) })
    };
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => {
            if (table === expenseOccurrences) {
              return {
                where: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue([
                    {
                      id: currentOcc.id,
                      principalCipher: Buffer.from(currentOcc.principal),
                      expenseId: 'exp-1',
                      installmentNo: currentNo,
                      status: currentOcc.status,
                      budgetMonth: currentOcc.budgetMonth,
                      scheduledOn: '2026-12-13',
                      performanceState: 'included',
                      version: 1n
                    }
                  ])
                })
              };
            }
            if (table === expenses)
              return {
                where: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue([
                    {
                      id: 'exp-1',
                      transactionDate: '2026-12-13',
                      version: 1n,
                      cardId: 'card-1',
                      approvedAmountCipher: Buffer.from(String(totalCount * 100000)),
                      discountAmountCipher: Buffer.from('0')
                    }
                  ])
                })
              };
            if (table === cards) {
              return {
                where: jest.fn().mockReturnValue({
                  limit: jest
                    .fn()
                    .mockResolvedValue([
                      { id: 'card-1', ownerMemberId: 'member-1', paymentAssetId: 'asset-pay', fundingAssetId: 'asset-fund', cardType: 'credit', conditionId: 'cond-1', status: 'active' }
                    ])
                })
              };
            }
            if (table === cardConditions)
              return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'cond-1', installmentRule: 'first_month_total', performancePeriod: 'month' }]) }) };
            if (table === cardPerformanceRules) return { where: jest.fn().mockResolvedValue([{ periodType: 'month' }]) };
            if (table === categories) return { where: jest.fn().mockResolvedValue([{ id: 'cat-1' }]) };
            if (table === ledgerMembers) return { where: jest.fn().mockResolvedValue([{ id: 'member-1' }]) };
            return { where: jest.fn().mockResolvedValue([]) };
          })
        }),
        transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx))
      }
    };
    const totals = makeTotalsMock();
    return { tx, updatedMonths, totals, updatedPrincipals, service: new ExpensesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, totals as never) };
  };

  it('납부 완료된 중간 회차에서 거래일을 바꾸면 앞뒤 모든 회차가 이동하고 원금은 유지된다', async () => {
    const test = setupUpdate(
      1,
      4,
      2,
      ['paid', 'paid', 'pending', 'needs_preparation'].map((status, i) => ({
        id: 'occ-' + (i + 1),
        installmentNo: i + 1,
        status,
        principal: ['100000', '100000', '80000', '120000'][i]!,
        budgetMonth: ['2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01'][i]!
      }))
    );
    await test.service.updateExpense(
      auth,
      'ledger-1',
      'occ-2',
      {
        cardId: 'card-1',
        assetId: null,
        userMemberId: 'member-1',
        transactionDate: '2026-11-30',
        budgetMonth: '2027-01',
        merchant: '할부',
        approvedAmount: '400000',
        cardDiscount: '0',
        paymentPlan: 'installment',
        installmentKind: 'interest_free',
        installmentMonths: 4,
        installmentRound: 2,
        installmentPrincipal: '100000',
        installmentFee: '0',
        status: 'paid',
        includeInCardPerformance: true,
        splits: [{ categoryId: 'cat-1', grossAmount: '100000', discountAmount: '0', feeAmount: '0' }],
        recoveries: [],
        version: '1'
      },
      'secret'
    );
    expect(test.updatedMonths.sort()).toEqual(['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01']);
    expect(test.updatedPrincipals.map((row) => row.principal)).toEqual(['100000']);
    expect(test.totals.markExpenseMonthsDirty).toHaveBeenCalledWith(test.tx, 'ledger-1', expect.arrayContaining(['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01']));
  });

  it('메모만 수정하면 개별 조정한 후속 할부 회차의 원금과 분류를 다시 저장하지 않는다', async () => {
    const test = setupUpdate(1, 3, 1, [
      { id: 'occ-1', installmentNo: 1, status: 'needs_preparation', principal: '100000', budgetMonth: '2026-12-01' },
      { id: 'occ-2', installmentNo: 2, status: 'needs_preparation', principal: '80000', budgetMonth: '2027-01-01' },
      { id: 'occ-3', installmentNo: 3, status: 'needs_preparation', principal: '120000', budgetMonth: '2027-02-01' }
    ]);

    await test.service.updateExpense(
      auth,
      'ledger-1',
      'occ-1',
      {
        cardId: 'card-1',
        assetId: null,
        userMemberId: 'member-1',
        transactionDate: '2026-12-13',
        budgetMonth: '2026-12',
        merchant: '할부 거래',
        memo: '메모 수정',
        approvedAmount: '300000',
        cardDiscount: '0',
        paymentPlan: 'installment',
        installmentKind: 'interest_free',
        installmentMonths: 3,
        installmentRound: 1,
        installmentPrincipal: '100000',
        installmentFee: '0',
        status: 'needs_preparation',
        includeInCardPerformance: true,
        splits: [{ categoryId: 'cat-1', grossAmount: '100000', discountAmount: '0', feeAmount: '0' }],
        recoveries: [],
        version: '1'
      },
      'secret'
    );

    expect(test.updatedPrincipals.map((row) => row.principal)).toEqual(['100000']);
    expect(test.tx.delete.mock.calls.filter(([table]) => table === expenseSplits)).toHaveLength(1);
  });

  it('converts a plan to one payment, extends it and rejects a locked sibling (S22, S31)', async () => {
    const rows = [1, 2, 3].map((n) => ({ id: 'occ-' + n, installmentNo: n, status: 'needs_preparation', principal: '20000', budgetMonth: ['2026-12-01', '2027-01-01', '2027-02-01'][n - 1]! }));
    const input = {
      cardId: 'card-1',
      assetId: null,
      userMemberId: 'member-1',
      transactionDate: '2026-12-13',
      budgetMonth: '2026-12',
      merchant: 'QA-S31',
      approvedAmount: '60000',
      cardDiscount: '0',
      paymentPlan: 'lump_sum' as const,
      status: 'needs_preparation' as const,
      includeInCardPerformance: true,
      splits: [{ categoryId: 'cat-1', grossAmount: '60000', discountAmount: '0', feeAmount: '0' }],
      recoveries: [],
      version: '1'
    };
    const lump = setupUpdate(1, 3, 1, rows);
    await lump.service.updateExpense(auth, 'ledger-1', 'occ-1', input, 'secret');
    expect(lump.updatedPrincipals.map((p) => p.principal)).toEqual(['60000']);
    expect(lump.tx.delete).toHaveBeenCalledWith(installments);
    const extended = setupUpdate(1, 3, 1, rows);
    await extended.service.updateExpense(
      auth,
      'ledger-1',
      'occ-1',
      {
        ...input,
        paymentPlan: 'installment',
        installmentMonths: 4,
        installmentRound: 1,
        installmentKind: 'interest_free',
        installmentPrincipal: '15000',
        installmentFee: '0',
        splits: [{ ...input.splits[0]!, grossAmount: '15000' }]
      },
      'secret'
    );
    expect(extended.updatedPrincipals.map((p) => p.principal)).toEqual(['15000', '15000', '15000']);
    expect(extended.tx.insert).toHaveBeenCalledWith(expenseOccurrences);
    rows[1]!.status = 'pending';
    const locked = setupUpdate(1, 3, 1, rows);
    await expect(locked.service.updateExpense(auth, 'ledger-1', 'occ-1', input, 'secret')).rejects.toThrow(ConflictException);
    expect(locked.tx.update).not.toHaveBeenCalled();
  });

  it('preserves prior unregistered principal when updating initial round > 1 and rejects mismatched final round update (S8-2, S9)', async () => {
    // S8-2: 400,000원 4개월 할부를 2/4회차부터 시작 후 2회차 원금을 120,000원으로 수정 -> 미등록 1회차(100,000원) 제외 후 3,4회차에 90,000원씩 배분
    const s82 = setupUpdate(2, 4, 2, [
      { id: 'occ-2', installmentNo: 2, status: 'needs_preparation', principal: '100000', budgetMonth: '2026-12-01' },
      { id: 'occ-3', installmentNo: 3, status: 'needs_preparation', principal: '100000', budgetMonth: '2027-01-01' },
      { id: 'occ-4', installmentNo: 4, status: 'needs_preparation', principal: '100000', budgetMonth: '2027-02-01' }
    ]);
    await s82.service.updateExpense(
      auth,
      'ledger-1',
      'occ-2',
      {
        cardId: 'card-1',
        assetId: null,
        userMemberId: 'member-1',
        transactionDate: '2026-12-13',
        budgetMonth: '2026-12',
        merchant: '중간 회차 수정',
        approvedAmount: '400000',
        cardDiscount: '0',
        paymentPlan: 'installment',
        installmentKind: 'interest_free',
        installmentMonths: 4,
        installmentRound: 2,
        installmentPrincipal: '120000',
        installmentFee: '0',
        status: 'needs_preparation',
        includeInCardPerformance: true,
        splits: [{ categoryId: 'cat-1', grossAmount: '120000', discountAmount: '0', feeAmount: '0' }],
        recoveries: [],
        version: '1'
      },
      'secret'
    );
    expect(s82.updatedMonths).toEqual(['2026-12-01', '2027-01-01', '2027-02-01']);
    expect(s82.updatedPrincipals.map((p) => p.principal)).toEqual(['120000', '90000', '90000']);

    // S9: 마지막 회차(3/3) 수정 시 남은 잔액(100,000원)과 다르면 차단
    const s9 = setupUpdate(1, 3, 3, [
      { id: 'occ-1', installmentNo: 1, status: 'paid', principal: '100000', budgetMonth: '2026-12-01' },
      { id: 'occ-2', installmentNo: 2, status: 'paid', principal: '100000', budgetMonth: '2027-01-01' },
      { id: 'occ-3', installmentNo: 3, status: 'needs_preparation', principal: '100000', budgetMonth: '2027-02-01' }
    ]);
    await expect(
      s9.service.updateExpense(
        auth,
        'ledger-1',
        'occ-3',
        {
          cardId: 'card-1',
          assetId: null,
          userMemberId: 'member-1',
          transactionDate: '2026-12-13',
          budgetMonth: '2027-02',
          merchant: '마지막 회차 불일치',
          approvedAmount: '300000',
          cardDiscount: '0',
          paymentPlan: 'installment',
          installmentKind: 'interest_free',
          installmentMonths: 3,
          installmentRound: 3,
          installmentPrincipal: '80000',
          installmentFee: '0',
          status: 'needs_preparation',
          includeInCardPerformance: true,
          splits: [{ categoryId: 'cat-1', grossAmount: '80000', discountAmount: '0', feeAmount: '0' }],
          recoveries: [],
          version: '1'
        },
        'secret'
      )
    ).rejects.toThrow(BadRequestException);
  });

  it('inserts fundAdjustments when adjustmentReflections are passed on createExpense', async () => {
    const insertedAdjustmentValues: Array<Record<string, unknown>> = [];
    const tx = {
      insert: jest.fn((table: unknown) => ({
        values: jest.fn((values: Record<string, unknown>) => {
          if (table === fundAdjustments) insertedAdjustmentValues.push(values);
          return Promise.resolve(undefined);
        })
      })),
      update: jest.fn().mockReturnValue({ set: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) }) }),
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === assets) {
            return {
              where: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue([{ id: 'asset-pay' }])
              })
            };
          }
          return { where: jest.fn().mockResolvedValue([]) };
        })
      })
    };
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => {
            if (table === assets) {
              return {
                where: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue([{ id: 'asset-pay', ownerMemberId: 'member-1', subtype: 'bank_account', status: 'active' }])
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

    await service.createExpense(
      auth,
      'ledger-1',
      {
        cardId: null,
        assetId: 'asset-pay',
        userMemberId: 'member-1',
        transactionDate: '2026-12-13',
        budgetMonth: '2026-12',
        merchant: '조정 테스트',
        approvedAmount: '50000',
        cardDiscount: '0',
        paymentPlan: 'lump_sum',
        status: 'needs_preparation',
        includeInCardPerformance: false,
        splits: [{ categoryId: 'cat-1', grossAmount: '50000', discountAmount: '0', feeAmount: '0' }],
        recoveries: [],
        adjustmentReflections: [{ assetId: 'asset-pay', sourceAssetId: 'asset-fund', delta: '-50000' }]
      },
      'secret'
    );

    expect(insertedAdjustmentValues).toHaveLength(1);
    expect(insertedAdjustmentValues[0]).toMatchObject({
      assetId: 'asset-pay',
      sourceAssetId: 'asset-fund',
      occurrenceId: null
    });
    expect((insertedAdjustmentValues[0]?.amountCipher as Buffer).toString('utf8')).toBe('-50000');
  });
});
