import { BadRequestException, ConflictException } from '@nestjs/common';
import { defaultPrepayMethod, prepayPrincipals, PREPAY_METHODS } from '@repo/domain';

import {
  assets,
  cardConditions,
  cardPerformanceRules,
  cards,
  categories,
  expenseOccurrences,
  expenseSplits,
  fundAdjustments,
  fundTransitions,
  installmentClosureItems,
  installmentClosures,
  installments,
  receivables
} from '../../infra/database/schema';

import { InstallmentsService } from './installments.service';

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

describe('InstallmentsService', () => {
  it('loads plans with early-paid closure labels and settled notes', async () => {
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => {
            if (table === installments) {
              return {
                innerJoin: jest.fn().mockReturnValue({
                  where: jest.fn().mockResolvedValue([
                    {
                      installment: {
                        id: 'inst-1',
                        expenseId: 'exp-1',
                        totalCount: 3,
                        initialNo: 1,
                        kind: 'interest_free',
                        status: 'early_paid'
                      },
                      expense: {
                        id: 'exp-1',
                        cardId: 'card-1',
                        assetId: null,
                        ownerMemberId: 'member-1',
                        userMemberId: 'member-1',
                        transactionDate: '2026-08-10',
                        merchantCipher: Buffer.from('스탠딩 데스크'),
                        memoCipher: Buffer.from('선결제 완료'),
                        approvedAmountCipher: Buffer.from('450000'),
                        discountAmountCipher: Buffer.from('0'),
                        cardPointsCipher: null,
                        sourceKind: 'manual',
                        version: BigInt(1)
                      }
                    }
                  ])
                })
              };
            }
            if (table === categories) {
              return { where: jest.fn().mockResolvedValue([{ id: 'cat-1', name: '생활' }]) };
            }
            if (table === cards) {
              return {
                where: jest.fn().mockReturnValue({
                  orderBy: jest.fn().mockResolvedValue([{ id: 'card-1', issuerCipher: Buffer.from('삼성카드'), displayNameCipher: Buffer.from('생활비'), status: 'active' }])
                })
              };
            }
            if (table === assets) {
              return { where: jest.fn().mockResolvedValue([]) };
            }
            if (table === installmentClosures) {
              return {
                where: jest.fn().mockResolvedValue([{ id: 'closure-1', installmentId: 'inst-1', payoffOccurrenceId: 'occ-payoff' }])
              };
            }
            if (table === expenseOccurrences) {
              return {
                where: jest.fn().mockReturnValue({
                  orderBy: jest.fn().mockResolvedValue([
                    {
                      id: 'occ-1',
                      expenseId: 'exp-1',
                      budgetMonth: '2026-08-01',
                      scheduledOn: '2026-08-10',
                      installmentNo: 1,
                      status: 'paid',
                      paymentAssetId: 'acc-pay',
                      fundingAssetId: 'acc-fund',
                      principalCipher: Buffer.from('150000'),
                      feeCipher: Buffer.from('0'),
                      payableCipher: Buffer.from('150000'),
                      sourceRuleId: null,
                      performanceState: 'included',
                      version: BigInt(1),
                      deletedAt: null
                    },
                    {
                      id: 'occ-2',
                      expenseId: 'exp-1',
                      budgetMonth: '2026-09-01',
                      scheduledOn: '2026-09-10',
                      installmentNo: 2,
                      status: 'needs_preparation',
                      paymentAssetId: 'acc-pay',
                      fundingAssetId: 'acc-fund',
                      principalCipher: Buffer.from('150000'),
                      feeCipher: Buffer.from('0'),
                      payableCipher: Buffer.from('150000'),
                      sourceRuleId: null,
                      performanceState: 'included',
                      version: BigInt(1),
                      deletedAt: new Date('2026-10-12')
                    },
                    {
                      id: 'occ-3',
                      expenseId: 'exp-1',
                      budgetMonth: '2026-10-01',
                      scheduledOn: '2026-10-10',
                      installmentNo: 3,
                      status: 'needs_preparation',
                      paymentAssetId: 'acc-pay',
                      fundingAssetId: 'acc-fund',
                      principalCipher: Buffer.from('150000'),
                      feeCipher: Buffer.from('0'),
                      payableCipher: Buffer.from('150000'),
                      sourceRuleId: null,
                      performanceState: 'included',
                      version: BigInt(1),
                      deletedAt: new Date('2026-10-12')
                    },
                    {
                      id: 'occ-payoff',
                      expenseId: 'exp-1',
                      budgetMonth: '2026-10-01',
                      scheduledOn: '2026-10-12',
                      installmentNo: null,
                      status: 'paid',
                      paymentAssetId: 'acc-pay',
                      fundingAssetId: 'acc-fund',
                      principalCipher: Buffer.from('300000'),
                      feeCipher: Buffer.from('0'),
                      payableCipher: Buffer.from('300000'),
                      sourceRuleId: null,
                      performanceState: 'excluded',
                      version: BigInt(1),
                      deletedAt: null
                    }
                  ])
                })
              };
            }
            if (table === installmentClosureItems) {
              return {
                where: jest.fn().mockResolvedValue([
                  { closureId: 'closure-1', occurrenceId: 'occ-2' },
                  { closureId: 'closure-1', occurrenceId: 'occ-3' }
                ])
              };
            }
            if (table === expenseSplits) {
              return {
                where: jest.fn().mockReturnValue({
                  orderBy: jest.fn().mockResolvedValue([
                    {
                      id: 'split-1',
                      occurrenceId: 'occ-1',
                      categoryId: 'cat-1',
                      grossCipher: Buffer.from('150000'),
                      discountCipher: Buffer.from('0'),
                      feeCipher: Buffer.from('0'),
                      receivableShareCipher: Buffer.from('0'),
                      taxFactsCipher: null
                    }
                  ])
                })
              };
            }
            if (table === receivables) {
              return { where: jest.fn().mockReturnValue({ orderBy: jest.fn().mockResolvedValue([]) }) };
            }
            return { where: jest.fn().mockResolvedValue([]) };
          })
        })
      }
    };

    const service = new InstallmentsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);
    const result = await service.getInstallments(auth, 'ledger-1', 'secret');

    expect(result.plans).toHaveLength(1);
    expect(result.plans[0]).toMatchObject({
      id: 'inst-1',
      status: 'completed',
      isEarlyPaid: true,
      defaultPrepayMethod: 'current_then_equal',
      settledNote: '2026.10 선결제 · 300,000원'
    });
    expect(result.plans[0]?.rounds).toHaveLength(2);
    expect(result.plans[0]?.rounds[1]).toMatchObject({
      id: 'occ-payoff',
      isPayoffRound: true,
      roundLabel: '2~3회차 선결제'
    });
  });

  it('creates early payoff closure without duplicate card performance and soft-deletes remaining rounds', async () => {
    const insertedTables: Array<{ table: unknown; values: unknown }> = [];
    const totalsMock = makeTotalsMock();

    const tx = {
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === installments) {
            return {
              innerJoin: jest.fn().mockReturnValue({
                where: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue([
                    {
                      installment: { id: 'inst-1', expenseId: 'exp-1', status: 'active' },
                      expense: { id: 'exp-1', cardId: 'card-1' }
                    }
                  ])
                })
              })
            };
          }
          if (table === expenseOccurrences) {
            return {
              where: jest.fn().mockReturnValue({
                orderBy: jest.fn().mockResolvedValue([
                  {
                    id: 'occ-1',
                    budgetMonth: '2026-11-01',
                    status: 'paid',
                    installmentNo: 1,
                    fundingAssetId: 'acc-fund',
                    paymentAssetId: 'acc-pay',
                    principalCipher: Buffer.from('100000'),
                    performanceState: 'included',
                    version: BigInt(1)
                  },
                  {
                    id: 'occ-2',
                    budgetMonth: '2026-12-01',
                    status: 'needs_preparation',
                    installmentNo: 2,
                    fundingAssetId: 'acc-fund',
                    paymentAssetId: 'acc-pay',
                    principalCipher: Buffer.from('100000'),
                    performanceState: 'included',
                    version: BigInt(1)
                  },
                  {
                    id: 'occ-3',
                    budgetMonth: '2027-01-01',
                    status: 'needs_preparation',
                    installmentNo: 3,
                    fundingAssetId: 'acc-fund',
                    paymentAssetId: 'acc-pay',
                    principalCipher: Buffer.from('100000'),
                    performanceState: 'included',
                    version: BigInt(1)
                  }
                ])
              })
            };
          }
          if (table === receivables) {
            return { where: jest.fn().mockResolvedValue([]) };
          }
          if (table === cards) {
            return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'card-1', conditionId: 'cond-1' }]) }) };
          }
          if (table === cardConditions) {
            return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'cond-1', performancePeriod: 'month', installmentRule: 'first_month_total' }]) }) };
          }
          if (table === cardPerformanceRules) {
            return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'rule-1' }]) }) };
          }
          if (table === expenseSplits) {
            return {
              where: jest.fn().mockReturnValue({
                orderBy: jest.fn().mockResolvedValue([
                  {
                    id: 'split-1',
                    categoryId: 'cat-1',
                    grossCipher: Buffer.from('100000'),
                    taxFactsCipher: null
                  }
                ])
              })
            };
          }
          return { where: jest.fn().mockResolvedValue([]) };
        })
      }),
      insert: jest.fn((table: unknown) => ({
        values: jest.fn((values: unknown) => {
          insertedTables.push({ table, values });
          return Promise.resolve(undefined);
        })
      })),
      update: jest.fn((table: unknown) => ({
        set: jest.fn().mockReturnValue({
          where: jest.fn().mockImplementation(() => {
            if (table === expenseOccurrences) {
              return { returning: jest.fn().mockResolvedValue([{ id: 'deleted-occ' }]) };
            }
            return Promise.resolve(undefined);
          })
        })
      }))
    };

    const db = { orm: { transaction: jest.fn(async (cb: (txArg: unknown) => Promise<unknown>) => cb(tx)) } };
    const service = new InstallmentsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, totalsMock as never);

    const result = await service.prepay(
      auth,
      'ledger-1',
      'inst-1',
      { rounds: ['occ-2', 'occ-3'].map((id) => ({ id, version: '1' })), method: 'equal', payoffFee: '0', payoffAmount: '200000', budgetMonth: '2026-11', payoffDate: '2026-11-20', status: 'paid' },
      'secret'
    );

    expect(result.ok).toBe(true);
    expect(result.isFullySettled).toBe(true);
    expect(result.closedOccurrenceIds).toEqual(['occ-2', 'occ-3']);
    const payoffInsert = insertedTables.find((e) => e.table === expenseOccurrences)?.values as Record<string, unknown>;
    expect(payoffInsert.installmentNo).toBeNull();
    expect(payoffInsert.performanceState).toBe('excluded');
    expect(insertedTables.filter((e) => e.table === installmentClosures)).toHaveLength(1);
    expect(insertedTables.filter((e) => e.table === installmentClosureItems)).toHaveLength(2);
    expect(insertedTables.filter((e) => e.table === fundTransitions)).toHaveLength(1);
    expect(totalsMock.markExpenseMonthsDirty).toHaveBeenCalledWith(tx, 'ledger-1', ['2026-11-01', '2026-12-01', '2027-01-01']);
  });

  it.each(['pending', 'needs_preparation'])('preserves approval performance and reconciles pending funds when round 1 is %s', async (firstStatus) => {
    const insertedTables: Array<{ table: unknown; values: unknown }> = [];
    const updates: Record<string, unknown>[] = [];
    const updatedInstallments: Array<Record<string, unknown>> = [];
    const totalsMock = makeTotalsMock();

    const tx = {
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === installments) {
            return {
              innerJoin: jest.fn().mockReturnValue({
                where: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue([
                    {
                      installment: { id: 'inst-1', expenseId: 'exp-1', status: 'active' },
                      expense: { id: 'exp-1', cardId: 'card-1' }
                    }
                  ])
                })
              })
            };
          }
          if (table === expenseOccurrences) {
            return {
              where: jest.fn().mockReturnValue({
                orderBy: jest.fn().mockResolvedValue([
                  {
                    id: 'occ-1',
                    budgetMonth: '2026-12-01',
                    status: firstStatus,
                    installmentNo: 1,
                    fundingAssetId: 'acc-fund',
                    paymentAssetId: 'acc-pay',
                    principalCipher: Buffer.from('80000'),
                    performanceState: 'included',
                    performanceAmountCipher: Buffer.from('240000'),
                    version: BigInt(1)
                  },
                  {
                    id: 'occ-2',
                    budgetMonth: '2027-01-01',
                    status: 'pending',
                    installmentNo: 2,
                    fundingAssetId: 'acc-fund',
                    paymentAssetId: 'acc-pay',
                    principalCipher: Buffer.from('80000'),
                    performanceState: 'excluded',
                    performanceAmountCipher: Buffer.from('0'),
                    version: BigInt(1)
                  },
                  {
                    id: 'occ-3',
                    budgetMonth: '2027-02-01',
                    status: 'needs_preparation',
                    installmentNo: 3,
                    fundingAssetId: 'acc-fund',
                    paymentAssetId: 'acc-pay',
                    principalCipher: Buffer.from('80000'),
                    performanceState: 'excluded',
                    performanceAmountCipher: Buffer.from('0'),
                    version: BigInt(1)
                  }
                ])
              })
            };
          }
          if (table === receivables) {
            return { where: jest.fn().mockResolvedValue([]) };
          }
          if (table === cards) {
            return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'card-1', conditionId: 'cond-1' }]) }) };
          }
          if (table === cardConditions) {
            return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'cond-1', performancePeriod: 'month', installmentRule: 'first_month_total' }]) }) };
          }
          if (table === cardPerformanceRules) {
            return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'rule-1' }]) }) };
          }
          if (table === expenseSplits) {
            return {
              where: jest.fn().mockReturnValue({
                orderBy: jest.fn().mockResolvedValue([{ id: 'split-1', occurrenceId: 'occ-1', categoryId: 'cat-1', grossCipher: Buffer.from('80000'), taxFactsCipher: null }])
              })
            };
          }
          return { where: jest.fn().mockResolvedValue([]) };
        })
      }),
      insert: jest.fn((table: unknown) => ({
        values: jest.fn((values: unknown) => {
          insertedTables.push({ table, values });
          return Promise.resolve(undefined);
        })
      })),
      update: jest.fn((table: unknown) => ({
        set: jest.fn((values: Record<string, unknown>) => {
          if (table === expenseOccurrences) updates.push(values);
          if (table === installments) {
            updatedInstallments.push(values);
          }
          return {
            where: jest.fn().mockImplementation(() => {
              if (table === expenseOccurrences) {
                return { returning: jest.fn().mockResolvedValue([{ id: 'deleted-occ' }]) };
              }
              return Promise.resolve(undefined);
            })
          };
        })
      }))
    };

    const db = { orm: { transaction: jest.fn(async (cb: (txArg: unknown) => Promise<unknown>) => cb(tx)) } };
    const service = new InstallmentsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, totalsMock as never);

    const stale = {
      rounds: ['occ-1', 'occ-2', 'occ-3'].map((id) => ({ id, version: '2' })),
      method: 'equal',
      payoffFee: '0',
      payoffAmount: '120000',
      budgetMonth: '2026-12',
      payoffDate: '2026-12-10',
      status: 'paid'
    } as const;
    await expect(service.prepay(auth, 'ledger-1', 'inst-1', stale, 'secret')).rejects.toThrow(ConflictException);
    await expect(service.prepay(auth, 'ledger-1', 'inst-1', { ...stale, rounds: stale.rounds.map((r) => ({ ...r, version: '1' })), payoffAmount: '240001' }, 'secret')).rejects.toThrow(
      BadRequestException
    );
    expect(insertedTables).toHaveLength(0);
    const result = await service.prepay(
      auth,
      'ledger-1',
      'inst-1',
      {
        rounds: ['occ-1', 'occ-2', 'occ-3'].map((id) => ({ id, version: '1' })),
        method: 'current_then_equal',
        payoffFee: '500',
        payoffAmount: '120500',
        budgetMonth: '2026-12',
        payoffDate: '2026-12-10',
        status: 'paid'
      },
      'secret'
    );

    expect(result.ok).toBe(true);
    expect(result.isFullySettled).toBe(false);
    expect(result.closedOccurrenceIds).toEqual(['occ-1']);
    const payoffSplit = insertedTables.find((e) => e.table === expenseSplits)?.values as { grossCipher: Buffer; feeCipher: Buffer }[];
    expect(payoffSplit[0]?.grossCipher.toString()).toBe('120000');
    expect(payoffSplit[0]?.feeCipher.toString()).toBe('500');
    expect(updates[1]?.status).toBe('needs_preparation');
    const credits = insertedTables.filter((row) => row.table === fundAdjustments).map((row) => String((row.values as { amountCipher: Buffer }).amountCipher));
    expect(credits).toEqual(firstStatus === 'pending' ? ['-39500'] : []);
    expect(insertedTables.filter((row) => row.table === fundTransitions)).toHaveLength(2);
    expect(updates.slice(1).map((row) => String(row.principalCipher))).toEqual(['60000', '60000']);
    expect(updatedInstallments[0]?.status).toBeUndefined();
    const payoffInsert = insertedTables.find((e) => e.table === expenseOccurrences)?.values as Record<string, unknown>;
    expect(payoffInsert.performanceState).toBe('included');
    expect((payoffInsert.performanceAmountCipher as Buffer).toString('utf8')).toBe('240000');
    expect(insertedTables.filter((e) => e.table === installmentClosureItems)).toHaveLength(1);
    expect(totalsMock.markExpenseMonthsDirty).toHaveBeenCalledWith(tx, 'ledger-1', ['2026-12-01', '2027-01-01', '2027-02-01']);
  });

  it('rejects a duplicate transfer for an already funded round', async () => {
    const tx = {
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === installments) {
            return {
              innerJoin: jest.fn().mockReturnValue({
                where: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue([{ installment: { id: 'inst-1', status: 'active' }, expense: { id: 'exp-1' } }])
                })
              })
            };
          }
          if (table === expenseOccurrences) {
            return {
              where: jest.fn().mockReturnValue({
                orderBy: jest
                  .fn()
                  .mockResolvedValue([{ id: 'occ-2', installmentNo: 2, status: 'pending', version: 1n, principalCipher: Buffer.from('100000'), paymentAssetId: 'pay', fundingAssetId: 'source' }])
              })
            };
          }
          return { where: jest.fn().mockResolvedValue([]) };
        })
      })
    };
    const db = { orm: { transaction: jest.fn(async (cb: (txArg: unknown) => Promise<unknown>) => cb(tx)) } };
    const service = new InstallmentsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await expect(
      service.prepay(
        auth,
        'ledger-1',
        'inst-1',
        {
          rounds: [{ id: 'occ-2', version: '1' }],
          method: 'equal',
          payoffFee: '0',
          payoffAmount: '100000',
          budgetMonth: '2026-11',
          payoffDate: '2026-11-20',
          status: 'pending',
          balanceReflections: [
            { accountId: 'pay', accountVersion: '1', delta: '100000' },
            { accountId: 'source', accountVersion: '1', delta: '-100000' }
          ]
        },
        'secret'
      )
    ).rejects.toThrow('확보한 금액과 추가 이체액');
  });

  it('deletes unlocked installment and rejects deletion when locked rounds exist', async () => {
    const totalsMock = makeTotalsMock();
    const txUnlocked = {
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === installments) {
            return {
              innerJoin: jest.fn().mockReturnValue({
                where: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue([{ installment: { id: 'inst-1' }, expense: { id: 'exp-1', version: BigInt(1) } }])
                })
              })
            };
          }
          if (table === expenseOccurrences) {
            return {
              where: jest.fn().mockResolvedValue([
                { id: 'occ-1', status: 'needs_preparation', budgetMonth: '2026-11-01', version: BigInt(1) },
                { id: 'occ-2', status: 'needs_preparation', budgetMonth: '2026-12-01', version: BigInt(1) }
              ])
            };
          }
          return { where: jest.fn().mockResolvedValue([]) };
        })
      }),
      update: jest.fn((table: unknown) => ({
        set: jest.fn().mockReturnValue({
          where: jest.fn().mockImplementation(() => {
            if (table === expenseOccurrences) {
              return { returning: jest.fn().mockResolvedValue([{ id: 'deleted-occ' }]) };
            }
            return Promise.resolve(undefined);
          })
        })
      })),
      insert: jest.fn().mockReturnValue({ values: jest.fn().mockResolvedValue(undefined) })
    };

    const dbUnlocked = { orm: { transaction: jest.fn(async (cb: (txArg: unknown) => Promise<unknown>) => cb(txUnlocked)) } };
    const serviceUnlocked = new InstallmentsService(dbUnlocked as never, makeCryptoMock() as never, makeAccessMock() as never, totalsMock as never);
    const delRes = await serviceUnlocked.deleteInstallment(auth, 'ledger-1', 'inst-1', 'secret');
    expect(delRes).toEqual({ ok: true, installmentId: 'inst-1', deletedOccurrenceIds: ['occ-1', 'occ-2'] });

    const txLocked = {
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === installments) {
            return {
              innerJoin: jest.fn().mockReturnValue({
                where: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue([{ installment: { id: 'inst-1' }, expense: { id: 'exp-1', version: BigInt(1) } }])
                })
              })
            };
          }
          return { where: jest.fn().mockResolvedValue([{ id: 'occ-1', status: 'paid', version: BigInt(1) }]) };
        })
      })
    };
    const dbLocked = { orm: { transaction: jest.fn(async (cb: (txArg: unknown) => Promise<unknown>) => cb(txLocked)) } };
    const serviceLocked = new InstallmentsService(dbLocked as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);
    await expect(serviceLocked.deleteInstallment(auth, 'ledger-1', 'inst-1', 'secret')).rejects.toThrow(BadRequestException);
  });

  const prepayCases = [...PREPAY_METHODS.map((method) => ({ method, count: 3, amount: 100000, payoff: 100000 })), { method: 'equal' as const, count: 2, amount: 200000, payoff: 250000 }];
  it.each(prepayCases)('preserves totals and remaining rounds after $payoff prepayment ($method)', async ({ method, count, amount, payoff }) => {
    const total = count * amount;
    const initialRounds = [
      { id: 'occ-1', installmentNo: 1, budgetMonth: '2026-10-01', scheduledOn: '2026-10-14' },
      { id: 'occ-2', installmentNo: 2, budgetMonth: '2026-11-01', scheduledOn: '2026-11-14' },
      { id: 'occ-3', installmentNo: 3, budgetMonth: '2026-12-01', scheduledOn: '2026-12-14' }
    ]
      .slice(0, count)
      .map((round) => ({
        ...round,
        ledgerId: 'ledger-1',
        expenseId: 'exp-1',
        status: 'needs_preparation',
        paymentAssetId: 'acc-pay',
        fundingAssetId: 'acc-fund',
        principalCipher: Buffer.from(String(amount)),
        feeCipher: Buffer.from('0'),
        payableCipher: Buffer.from(String(amount)),
        sourceRuleId: null,
        performanceState: 'included',
        performanceAmountCipher: Buffer.from(String(amount)),
        cardPointsCipher: null,
        version: BigInt(1),
        createdAt: new Date('2026-10-01'),
        updatedAt: new Date('2026-10-01'),
        deletedAt: null as Date | null
      }));

    const occurrenceStore: Record<string, unknown>[] = [...initialRounds];
    const closureStore: Record<string, unknown>[] = [];
    const closureItemStore: Record<string, unknown>[] = [];
    const splitStore: Record<string, unknown>[] = initialRounds.map((round, index) => ({
      id: `split-${index + 1}`,
      ledgerId: 'ledger-1',
      occurrenceId: round.id,
      categoryId: 'cat-1',
      grossCipher: Buffer.from(String(amount)),
      discountCipher: Buffer.from('0'),
      feeCipher: Buffer.from('0'),
      receivableShareCipher: Buffer.from('0'),
      taxFactsCipher: null,
      sortOrder: 0
    }));

    let updateRoundIndex = 0;
    const makeSelect = () =>
      jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === installments) {
            return {
              innerJoin: jest.fn().mockReturnValue({
                where: jest.fn().mockImplementation(() => {
                  const rows = [
                    {
                      installment: {
                        id: 'inst-1',
                        expenseId: 'exp-1',
                        totalCount: count,
                        initialNo: 1,
                        kind: 'interest_free',
                        status: 'active'
                      },
                      expense: {
                        id: 'exp-1',
                        cardId: 'card-1',
                        assetId: null,
                        ownerMemberId: 'member-1',
                        userMemberId: 'member-1',
                        transactionDate: '2026-10-01',
                        merchantCipher: Buffer.from('노트북'),
                        memoCipher: null,
                        approvedAmountCipher: Buffer.from(String(total)),
                        discountAmountCipher: Buffer.from('0'),
                        discountPerformanceRule: null,
                        prepaidDetailsCipher: null,
                        cardPointsCipher: null,
                        sourceKind: 'manual',
                        version: BigInt(1)
                      }
                    }
                  ];
                  return Object.assign(Promise.resolve(rows), {
                    limit: jest.fn().mockResolvedValue(rows)
                  });
                })
              })
            };
          }
          if (table === expenseOccurrences) {
            return {
              where: jest.fn().mockReturnValue({
                orderBy: jest.fn().mockImplementation(async () => occurrenceStore.filter((row) => row.deletedAt === null))
              })
            };
          }
          if (table === expenseSplits) {
            return {
              where: jest.fn().mockReturnValue({
                orderBy: jest.fn().mockImplementation(async () => splitStore)
              })
            };
          }
          if (table === cards) {
            return {
              where: jest.fn().mockImplementation(() => {
                const rows = [{ id: 'card-1', conditionId: 'cond-1', issuerCipher: Buffer.from('신한카드'), displayNameCipher: Buffer.from('생활카드'), status: 'active' }];
                return Object.assign(Promise.resolve(rows), {
                  limit: jest.fn().mockResolvedValue(rows),
                  orderBy: jest.fn().mockResolvedValue(rows)
                });
              })
            };
          }
          if (table === cardConditions) {
            return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'cond-1', performancePeriod: 'month', installmentRule: 'monthly_payment' }]) }) };
          }
          if (table === cardPerformanceRules) {
            return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'rule-1' }]) }) };
          }
          if (table === categories) {
            return { where: jest.fn().mockResolvedValue([{ id: 'cat-1', name: '전자기기' }]) };
          }
          if (table === assets) {
            return { where: jest.fn().mockResolvedValue([]) };
          }
          if (table === installmentClosures) {
            return { where: jest.fn().mockImplementation(async () => closureStore) };
          }
          if (table === installmentClosureItems) {
            return { where: jest.fn().mockImplementation(async () => closureItemStore) };
          }
          if (table === receivables) {
            return {
              where: jest.fn().mockImplementation(() => Object.assign(Promise.resolve([]), { orderBy: jest.fn().mockResolvedValue([]) }))
            };
          }
          if (table === fundAdjustments) {
            return { where: jest.fn().mockResolvedValue([]) };
          }
          return { where: jest.fn().mockResolvedValue([]) };
        })
      });

    const tx = {
      select: makeSelect(),
      insert: jest.fn((table: unknown) => ({
        values: jest.fn(async (values: Record<string, unknown> | Record<string, unknown>[]) => {
          const rows = Array.isArray(values) ? values : [values];
          if (table === expenseOccurrences) occurrenceStore.push(...rows);
          if (table === expenseSplits) splitStore.push(...rows);
          if (table === installmentClosures) closureStore.push(...rows);
          if (table === installmentClosureItems) closureItemStore.push(...rows);
        })
      })),
      update: jest.fn((table: unknown) => ({
        set: jest.fn((changes: Record<string, unknown>) => ({
          where: jest.fn(() => {
            if (table === expenseOccurrences) {
              const target = initialRounds[updateRoundIndex++]!;
              Object.assign(target, changes);
              return { returning: jest.fn().mockResolvedValue([{ id: target.id }]) };
            }
            return Promise.resolve(undefined);
          })
        }))
      }))
    };

    const db = {
      orm: {
        select: makeSelect(),
        transaction: jest.fn(async (cb: (txArg: unknown) => Promise<unknown>) => cb(tx))
      }
    };
    const service = new InstallmentsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    const prepayRes = await service.prepay(
      auth,
      'ledger-1',
      'inst-1',
      {
        rounds: initialRounds.map((round) => ({ id: round.id, version: '1' })),
        method,
        payoffFee: '0',
        payoffAmount: String(payoff),
        budgetMonth: '2026-10',
        payoffDate: '2026-10-10',
        status: 'paid'
      },
      'secret'
    );

    expect(prepayRes.isFullySettled).toBe(false);

    const reloaded = await service.getInstallments(auth, 'ledger-1', 'secret');
    expect(reloaded.plans).toHaveLength(1);
    const rounds = reloaded.plans[0]!.rounds;
    const remainingAmount = rounds.filter((round) => round.status !== 'paid').reduce((sum, round) => sum + Number(round.amount), 0);
    const totalAmount = rounds.reduce((sum, round) => sum + Number(round.amount), 0);
    const payoffRound = rounds.find((round) => round.isPayoffRound);

    expect(payoffRound).toBeDefined();
    expect(Number(payoffRound?.amount)).toBe(payoff);
    expect(remainingAmount).toBe(total - payoff);
    expect(totalAmount).toBe(total);
    if (count === 2) {
      expect(rounds.filter((round) => !round.isPayoffRound).map((round) => Number(round.amount))).toEqual([75000, 75000]);
      expect(initialRounds.map((round) => round.principalCipher.toString())).toEqual(['75000', '75000']);
      expect(initialRounds.map((round) => round.performanceAmountCipher.toString())).toEqual(['75000', '75000']);
      expect(tx.update.mock.calls.filter(([table]) => table === expenseSplits)).toHaveLength(2);
    }
  });
});

describe('할부 선결제 원금 배분', () => {
  it.each([
    ['KB국민카드', [70000, 70000, 70000, 70000, 70000]],
    ['우리카드', [0, 100000, 100000, 100000, 50000]],
    ['IBK기업은행', [50000, 100000, 100000, 100000, 0]],
    ['삼성카드', [0, 87500, 87500, 87500, 87500]],
    ['신한카드', [70000, 70000, 70000, 70000, 70000]]
  ] as const)('%s 기본 방식', (issuer, expected) => {
    expect(prepayPrincipals(Array(5).fill(100000), 150000, defaultPrepayMethod(issuer))).toEqual(expected);
  });
  it('삼성카드 당월 이하 차감 및 초과분 원 단위 배분', () => {
    const method = defaultPrepayMethod('삼성 카드');
    expect(prepayPrincipals([100, 100, 100], 70, method)).toEqual([30, 100, 100]);
    expect(prepayPrincipals([100, 100, 100], 100, method)).toEqual([0, 100, 100]);
    expect(prepayPrincipals([100, 100, 100], 101, method)).toEqual([0, 100, 99]);
  });
  it.each(PREPAY_METHODS)('%s 반복 및 전액 선결제 원금 보존', (method) => {
    const rest = prepayPrincipals([104, 102, 102], 113, method).filter(Boolean);
    expect(rest.reduce((a, b) => a + b, 0)).toBe(195);
    expect(prepayPrincipals(rest, 194, method).reduce((a, b) => a + b, 0)).toBe(1);
    expect(prepayPrincipals(rest, 195, method).every((value) => value === 0)).toBe(true);
    expect(() => prepayPrincipals(rest, 196, method)).toThrow();
  });
});
