import { BadRequestException, ConflictException } from '@nestjs/common';

import { assetEvents, assets, auditEvents, cards, expenseOccurrences, fundAdjustmentAllocations, fundAdjustments, fundTransitions, installments } from '../../infra/database/schema';

import { FundsService } from './funds.service';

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

describe('FundsService', () => {
  it('loads monthly funds items, net adjustments, sameAsLivingBudget flags, and source accounts', async () => {
    const db = {
      orm: {
        selectDistinctOn: jest.fn().mockReturnValue({
          from: jest.fn().mockReturnValue({
            where: jest.fn().mockReturnValue({ orderBy: jest.fn().mockResolvedValue([]) })
          })
        }),
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => {
            if (table === expenseOccurrences) {
              return {
                innerJoin: jest.fn().mockReturnValue({
                  where: jest.fn().mockReturnValue({
                    orderBy: jest.fn().mockResolvedValue([
                      {
                        occurrence: {
                          id: 'occ-1',
                          expenseId: 'exp-1',
                          budgetMonth: '2026-11-01',
                          scheduledOn: '2026-11-25',
                          installmentNo: 1,
                          status: 'needs_preparation',
                          fundingAssetId: 'asset-living',
                          paymentAssetId: 'asset-card-pay',
                          payableCipher: Buffer.from('100000'),
                          version: BigInt(1)
                        },
                        expense: {
                          id: 'exp-1',
                          cardId: 'card-1',
                          assetId: null,
                          transactionDate: '2026-11-04',
                          merchantCipher: Buffer.from('테스트 상점'),
                          memoCipher: Buffer.from('메모')
                        }
                      }
                    ])
                  })
                })
              };
            }
            if (table === cards) {
              return {
                where: jest.fn().mockReturnValue({
                  orderBy: jest.fn().mockResolvedValue([
                    {
                      id: 'card-1',
                      displayNameCipher: Buffer.from('신한카드 Deep Dream'),
                      paymentAssetId: 'asset-card-pay',
                      fundingAssetId: 'asset-living',
                      status: 'active'
                    }
                  ])
                })
              };
            }
            if (table === assets) {
              return {
                where: jest.fn().mockReturnValue({
                  orderBy: jest.fn().mockResolvedValue([
                    {
                      id: 'asset-living',
                      nameCipher: Buffer.from('생활비 통장'),
                      kind: 'cash_account',
                      subtype: 'bank_account',
                      currency: 'KRW',
                      valuationMode: 'manual',
                      balanceCipher: Buffer.from('2000000'),
                      status: 'active',
                      version: BigInt(3)
                    },
                    {
                      id: 'asset-card-pay',
                      nameCipher: Buffer.from('신한 주거래 통장'),
                      kind: 'cash_account',
                      subtype: 'bank_account',
                      currency: 'KRW',
                      valuationMode: 'manual',
                      balanceCipher: Buffer.from('100000'),
                      status: 'active',
                      version: BigInt(2)
                    },
                    {
                      id: 'asset-cash',
                      nameCipher: Buffer.from('현금'),
                      kind: 'cash_account',
                      subtype: 'cash',
                      currency: 'KRW',
                      valuationMode: 'manual',
                      balanceCipher: Buffer.from('50000'),
                      status: 'active',
                      version: BigInt(1)
                    }
                  ])
                })
              };
            }
            if (table === fundAdjustments) {
              return {
                where: jest.fn().mockResolvedValue([{ id: 'adj-1', assetId: 'asset-card-pay', amountCipher: Buffer.from('-20000') }])
              };
            }
            if (table === fundAdjustmentAllocations) {
              return {
                where: jest.fn().mockResolvedValue([{ id: 'alloc-1', adjustmentId: 'adj-1', amountCipher: Buffer.from('-5000') }])
              };
            }
            if (table === installments) {
              return {
                where: jest.fn().mockResolvedValue([{ expenseId: 'exp-1', totalCount: 3 }])
              };
            }
            if (table === auditEvents) {
              return { where: jest.fn().mockReturnValue({ orderBy: jest.fn().mockResolvedValue([]) }) };
            }
            return { where: jest.fn().mockResolvedValue([]) };
          })
        })
      }
    };

    const service = new FundsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);
    const result = await service.getFunds(auth, 'ledger-1', { year: 2026, month: 11 }, 'secret');

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: 'occ-1',
      yearMonth: '2026.11',
      dateLabel: '11.04',
      merchant: '테스트 상점',
      installmentLabel: '1/3회차',
      paymentMethod: '신한카드 Deep Dream',
      paymentAssetId: 'asset-card-pay',
      fundingAssetId: 'asset-living',
      amount: '100000',
      status: 'needs_preparation'
    });

    const cardAccount = result.accounts.find((a) => a.id === 'asset-card-pay');
    const livingAccount = result.accounts.find((a) => a.id === 'asset-living');
    const cashAccount = result.accounts.find((a) => a.id === 'asset-cash');

    expect(cardAccount).toMatchObject({ sameAsLivingBudget: false, isCash: false, adjustment: '-15000' });
    expect(livingAccount).toMatchObject({ sameAsLivingBudget: true, isCash: false, adjustment: '0' });
    expect(cashAccount).toMatchObject({ sameAsLivingBudget: true, isCash: true, adjustment: '0' });
    expect(result.sourceAccounts.map((a) => a.id)).toEqual(['asset-living', 'asset-card-pay', 'asset-cash']);
  });

  it('saves signed adjustment delta based on current net adjustment', async () => {
    const insertedTables: Array<{ table: unknown; values: Record<string, unknown> }> = [];
    const tx = {
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === assets) {
            return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'asset-card-pay' }]) }) };
          }
          if (table === fundAdjustments) {
            return { where: jest.fn().mockResolvedValue([{ id: 'adj-1', assetId: 'asset-card-pay', amountCipher: Buffer.from('-15000') }]) };
          }
          if (table === fundAdjustmentAllocations) {
            if (table === auditEvents) {
              return { where: jest.fn().mockReturnValue({ orderBy: jest.fn().mockResolvedValue([]) }) };
            }
            return { where: jest.fn().mockResolvedValue([]) };
          }
          if (table === auditEvents) {
            return { where: jest.fn().mockReturnValue({ orderBy: jest.fn().mockResolvedValue([]) }) };
          }
          return { where: jest.fn().mockResolvedValue([]) };
        })
      }),
      insert: jest.fn((table: unknown) => ({
        values: jest.fn((values: Record<string, unknown>) => {
          insertedTables.push({ table, values });
          return Promise.resolve(undefined);
        })
      }))
    };

    const db = {
      orm: {
        transaction: jest.fn(async (cb: (txArg: unknown) => Promise<unknown>) => cb(tx))
      }
    };

    const service = new FundsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);
    const res = await service.saveAdjustment(auth, 'ledger-1', { assetId: 'asset-card-pay', amount: '-5000', memo: '조정 수정' }, 'secret');

    expect(res).toEqual({ ok: true, assetId: 'asset-card-pay', sourceAssetId: null, adjustment: '-5000' });
    const adjInsert = insertedTables.find((entry) => entry.table === fundAdjustments);
    expect(adjInsert).toBeDefined();
    expect((adjInsert?.values.amountCipher as Buffer).toString('utf8')).toBe('10000');
  });

  it('transitions status, consumes adjustments, aggregates duplicate account balance reflections, and marks dirty months', async () => {
    const insertedTables: Array<{ table: unknown; values: Record<string, unknown> }> = [];
    const totalsMock = makeTotalsMock();
    let assetSelectCount = 0;

    const tx = {
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === expenseOccurrences) {
            return {
              innerJoin: jest.fn().mockReturnValue({
                where: jest.fn().mockResolvedValue([
                  {
                    occurrence: {
                      id: 'occ-1',
                      expenseId: 'exp-1',
                      budgetMonth: '2026-11-01',
                      status: 'needs_preparation',
                      paymentAssetId: 'asset-card-1',
                      fundingAssetId: 'asset-living',
                      payableCipher: Buffer.from('50000'),
                      version: BigInt(1)
                    },
                    expense: { id: 'exp-1', cardId: 'card-1' }
                  },
                  {
                    occurrence: {
                      id: 'occ-2',
                      expenseId: 'exp-2',
                      budgetMonth: '2026-10-01',
                      status: 'needs_preparation',
                      paymentAssetId: 'asset-card-2',
                      fundingAssetId: 'asset-living',
                      payableCipher: Buffer.from('30000'),
                      version: BigInt(2)
                    },
                    expense: { id: 'exp-2', cardId: 'card-2' }
                  }
                ])
              })
            };
          }
          if (table === cards) {
            return {
              where: jest.fn().mockResolvedValue([
                { id: 'card-1', paymentAssetId: 'asset-card-1', fundingAssetId: 'asset-living' },
                { id: 'card-2', paymentAssetId: 'asset-card-2', fundingAssetId: 'asset-living' }
              ])
            };
          }
          if (table === assets) {
            return {
              where: jest.fn((_cond?: unknown) => {
                assetSelectCount += 1;
                const targetAsset =
                  assetSelectCount === 1
                    ? { id: 'asset-card-1' }
                    : assetSelectCount === 2
                      ? { id: 'asset-living', ownerMemberId: 'member-1', subtype: 'bank_account', valuationMode: 'manual', balanceCipher: Buffer.from('500000'), version: BigInt(4) }
                      : assetSelectCount === 3
                        ? { id: 'asset-card-1', ownerMemberId: 'member-1', subtype: 'bank_account', valuationMode: 'manual', balanceCipher: Buffer.from('100000'), version: BigInt(1) }
                        : { id: 'asset-card-2', ownerMemberId: 'member-1', subtype: 'bank_account', valuationMode: 'manual', balanceCipher: Buffer.from('20000'), version: BigInt(2) };
                return { limit: jest.fn().mockResolvedValue([targetAsset]) };
              })
            };
          }
          if (table === fundAdjustments) {
            return {
              where: jest.fn().mockReturnValue({
                orderBy: jest.fn().mockResolvedValue([{ id: 'adj-card-1', assetId: 'asset-card-1', amountCipher: Buffer.from('-10000') }])
              })
            };
          }
          if (table === fundAdjustmentAllocations) {
            if (table === auditEvents) {
              return { where: jest.fn().mockReturnValue({ orderBy: jest.fn().mockResolvedValue([]) }) };
            }
            return { where: jest.fn().mockResolvedValue([]) };
          }
          return { where: jest.fn().mockResolvedValue([]) };
        })
      }),
      update: jest.fn((table: unknown) => ({
        set: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            returning: jest.fn().mockImplementation(() => {
              if (table === expenseOccurrences) return Promise.resolve([{ id: 'updated-occ' }]);
              if (table === assets) return Promise.resolve([{ id: 'updated-asset', version: BigInt(9) }]);
              return Promise.resolve([]);
            })
          })
        })
      })),
      insert: jest.fn((table: unknown) => ({
        values: jest.fn((values: Record<string, unknown>) => {
          insertedTables.push({ table, values });
          return Promise.resolve(undefined);
        })
      }))
    };

    const db = {
      orm: {
        transaction: jest.fn(async (cb: (txArg: unknown) => Promise<unknown>) => cb(tx))
      }
    };

    const service = new FundsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, totalsMock as never);
    const result = await service.transitionStatus(
      auth,
      'ledger-1',
      {
        targetStatus: 'pending',
        items: [
          { occurrenceId: 'occ-1', version: '1' },
          { occurrenceId: 'occ-2', version: '2' }
        ],
        balanceReflections: [
          { accountId: 'asset-living', accountVersion: '4', delta: '-40000' },
          { accountId: 'asset-card-1', accountVersion: '1', delta: '40000' },
          { accountId: 'asset-living', accountVersion: '4', delta: '-30000' },
          { accountId: 'asset-card-2', accountVersion: '2', delta: '30000' }
        ],
        adjustmentReflections: [{ assetId: 'asset-card-1', delta: '10000' }]
      },
      'secret'
    );

    expect(result.updatedIds).toEqual(['occ-1', 'occ-2']);
    // 2 items -> 2 transitions
    expect(insertedTables.filter((e) => e.table === fundTransitions)).toHaveLength(2);
    // Explicit adjustment reflection recorded in fundAdjustments (+10000)
    const adjInserts = insertedTables.filter((e) => e.table === fundAdjustments);
    expect(adjInserts).toHaveLength(1);
    expect((adjInserts[0]?.values.amountCipher as Buffer).toString('utf8')).toBe('10000');
    // 3 unique accounts touched (asset-living merged to -70000 once!)
    const assetEventInserts = insertedTables.filter((e) => e.table === assetEvents);
    expect(assetEventInserts).toHaveLength(3);
    expect((assetEventInserts[0]?.values.deltaCipher as Buffer).toString('utf8')).toBe('-70000');
    expect(totalsMock.markExpenseMonthsDirty).toHaveBeenCalledWith(tx, 'ledger-1', ['2026-11-01', '2026-10-01']);
  });

  it('links a reversal to the preceding payment and rejects duplicate refund attempts (F5-2, F8)', async () => {
    const occurrence = { id: 'occ-1', version: 1n, status: 'paid', budgetMonth: '2026-12-01', payableCipher: Buffer.from('10000') };
    const transitions: unknown[] = [];
    const tx = {
      select: () => ({
        from: (table: unknown) =>
          table === fundTransitions
            ? { where: () => ({ orderBy: () => ({ limit: async () => [{ id: 'original', toStatus: 'paid' }] }) }) }
            : { innerJoin: () => ({ where: async () => [{ occurrence: { ...occurrence }, expense: { cardId: null } }] }) }
      }),
      insert: (table: unknown) => ({
        values: async (value: unknown) => {
          if (table === fundTransitions) transitions.push(value);
        }
      }),
      update: () => ({
        set: (values: typeof occurrence) => ({
          where: () => ({
            returning: async () => {
              if (values.version !== occurrence.version + 1n) return [];
              Object.assign(occurrence, values);
              return [{ id: occurrence.id }];
            }
          })
        })
      })
    };
    const db = { orm: { transaction: (cb: (t: typeof tx) => unknown) => cb(tx) } };
    const service = new FundsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);
    const reverse = (version: string) =>
      service.transitionStatus(
        auth,
        'ledger-1',
        { targetStatus: 'pending', items: [{ occurrenceId: occurrence.id, version }], balanceReflections: version === '2' ? [{ accountId: 'asset-1', accountVersion: '1', delta: '10000' }] : [] },
        'secret'
      );
    const results = await Promise.allSettled([reverse('1'), reverse('1')]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((result) => result.status === 'rejected')?.reason).toBeInstanceOf(ConflictException);
    await expect(reverse('2')).rejects.toThrow(ConflictException);
    expect(transitions).toEqual([expect.objectContaining({ reversesId: 'original' })]);
  });

  it('throws ConflictException when occurrence version is stale', async () => {
    const tx = {
      select: jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          innerJoin: jest.fn().mockReturnValue({
            where: jest.fn().mockResolvedValue([
              {
                occurrence: { id: 'occ-1', version: BigInt(5), status: 'needs_preparation' },
                expense: { id: 'exp-1' }
              }
            ])
          })
        })
      })
    };
    const db = { orm: { transaction: jest.fn(async (cb: (txArg: unknown) => Promise<unknown>) => cb(tx)) } };
    const service = new FundsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await expect(service.transitionStatus(auth, 'ledger-1', { targetStatus: 'pending', items: [{ occurrenceId: 'occ-1', version: '4' }] }, 'secret')).rejects.toThrow(ConflictException);
  });

  it('throws BadRequestException when transitioning a future-dated transaction to paid', async () => {
    const tx = {
      select: jest.fn().mockReturnValue({
        from: jest.fn().mockReturnValue({
          innerJoin: jest.fn().mockReturnValue({
            where: jest.fn().mockResolvedValue([
              {
                occurrence: { id: 'occ-future', version: BigInt(1), status: 'pending' },
                expense: { id: 'exp-future', transactionDate: '2099-12-31' }
              }
            ])
          })
        })
      })
    };
    const db = { orm: { transaction: jest.fn(async (cb: (txArg: unknown) => Promise<unknown>) => cb(tx)) } };
    const service = new FundsService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await expect(service.transitionStatus(auth, 'ledger-1', { targetStatus: 'paid', items: [{ occurrenceId: 'occ-future', version: '1' }] }, 'secret')).rejects.toThrow(
      new BadRequestException('미래 거래일은 납부 완료로 변경할 수 없습니다.')
    );
  });
});
