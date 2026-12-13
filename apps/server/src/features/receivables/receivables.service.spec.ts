import { BadRequestException, ConflictException } from '@nestjs/common';

import { assetEvents, assets, cards, categories, expenseOccurrences, expenseSplits, installments, ledgerMembers, receivableReceipts, receivables } from '../../infra/database/schema';

import { ReceivablesService } from './receivables.service';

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

const auth = { userId: 'user-1', sessionId: 'session-1' } as never;

describe('ReceivablesService', () => {
  it('loads active receivables grouped by occurrence with receipt sums and member/non-member classification', async () => {
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => {
            if (table === receivables) {
              return {
                innerJoin: jest.fn().mockReturnValue({
                  innerJoin: jest.fn().mockReturnValue({
                    where: jest.fn().mockReturnValue({
                      orderBy: jest.fn().mockResolvedValue([
                        {
                          receivable: {
                            id: 'rec-1',
                            occurrenceId: 'occ-1',
                            counterpartyMemberId: 'member-2',
                            counterpartyNameCipher: null,
                            targetCipher: Buffer.from('70000'),
                            sourceAssetId: 'acc-1',
                            version: BigInt(1)
                          },
                          occurrence: {
                            id: 'occ-1',
                            expenseId: 'exp-1',
                            budgetMonth: '2026-11-01',
                            scheduledOn: '2026-11-02',
                            installmentNo: null,
                            status: 'pending',
                            paymentAssetId: 'acc-pay',
                            fundingAssetId: 'acc-1',
                            principalCipher: Buffer.from('142000'),
                            feeCipher: Buffer.from('0'),
                            payableCipher: Buffer.from('142000'),
                            sourceRuleId: null,
                            performanceState: 'included',
                            version: BigInt(2)
                          },
                          expense: {
                            id: 'exp-1',
                            cardId: 'card-1',
                            assetId: null,
                            ownerMemberId: 'member-1',
                            userMemberId: 'member-1',
                            transactionDate: '2026-11-02',
                            merchantCipher: Buffer.from('코스트코 장보기'),
                            memoCipher: Buffer.from('생필품'),
                            approvedAmountCipher: Buffer.from('142000'),
                            discountAmountCipher: Buffer.from('0'),
                            cardPointsCipher: null,
                            sourceKind: 'manual',
                            version: BigInt(1)
                          }
                        }
                      ])
                    })
                  })
                })
              };
            }
            if (table === categories) {
              return { where: jest.fn().mockResolvedValue([{ id: 'cat-1', name: '생활' }]) };
            }
            if (table === cards) {
              return { where: jest.fn().mockResolvedValue([{ id: 'card-1', displayNameCipher: Buffer.from('국민카드') }]) };
            }
            if (table === assets) {
              return {
                where: jest.fn().mockReturnValue({
                  orderBy: jest.fn().mockResolvedValue([
                    {
                      id: 'acc-1',
                      nameCipher: Buffer.from('쏠편한 입출금'),
                      ownerMemberId: 'member-1',
                      subtype: 'bank_account',
                      valuationMode: 'manual',
                      currency: 'KRW',
                      balanceCipher: Buffer.from('1000000'),
                      version: BigInt(3)
                    },
                    {
                      id: 'acc-2',
                      nameCipher: Buffer.from('영숙 통장'),
                      ownerMemberId: 'member-2',
                      subtype: 'bank_account',
                      valuationMode: 'manual',
                      currency: 'KRW',
                      balanceCipher: Buffer.from('500000'),
                      version: BigInt(2)
                    }
                  ])
                })
              };
            }
            if (table === ledgerMembers) {
              return {
                where: jest.fn().mockResolvedValue([
                  { id: 'member-1', userId: 'user-1' },
                  { id: 'member-2', userId: 'user-2' }
                ])
              };
            }
            if (table === receivableReceipts) {
              return {
                where: jest.fn().mockReturnValue({
                  orderBy: jest.fn().mockResolvedValue([{ id: 'rcpt-1', receivableId: 'rec-1', toAssetId: 'acc-1', fromAssetId: 'acc-2', amountCipher: Buffer.from('30000') }])
                })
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
                      grossCipher: Buffer.from('142000'),
                      discountCipher: Buffer.from('0'),
                      feeCipher: Buffer.from('0'),
                      receivableShareCipher: Buffer.from('70000'),
                      taxFactsCipher: null
                    }
                  ])
                })
              };
            }
            if (table === installments || table === expenseOccurrences) {
              return { where: jest.fn().mockResolvedValue([]) };
            }
            return { where: jest.fn().mockResolvedValue([]) };
          })
        })
      }
    };

    const service = new ReceivablesService(db as never, makeCryptoMock() as never, makeAccessMock() as never);
    const res = await service.getReceivables(auth, 'ledger-1', 'secret');

    expect(res.records).toHaveLength(1);
    expect(res.records[0]).toMatchObject({
      id: 'occ-1',
      merchant: '코스트코 장보기',
      categoryLabel: '생활',
      paymentMethod: '국민카드'
    });
    expect(res.records[0]?.entries[0]).toMatchObject({
      id: 'rec-1',
      isMember: true,
      isNonMember: false,
      targetAmount: '70000',
      receivedAmount: '30000',
      depositAccountName: '쏠편한 입출금',
      sourceAccountName: '영숙 통장'
    });
    expect(res.accounts).toHaveLength(2);
  });

  it('bulk-receives remaining amounts, inserts receipts, and aggregates account balance reflections', async () => {
    const insertedTables: Array<{ table: unknown; values: Record<string, unknown> }> = [];
    let assetSelectCount = 0;

    const tx = {
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === receivables) {
            return {
              where: jest.fn().mockResolvedValue([
                { id: 'rec-1', targetCipher: Buffer.from('48000'), version: BigInt(1) },
                { id: 'rec-2', targetCipher: Buffer.from('70000'), version: BigInt(2) }
              ])
            };
          }
          if (table === receivableReceipts) {
            return {
              where: jest.fn().mockResolvedValue([{ id: 'rcpt-old', receivableId: 'rec-2', amountCipher: Buffer.from('30000') }])
            };
          }
          if (table === assets) {
            return {
              where: jest.fn().mockReturnValue({
                limit: jest.fn().mockImplementation(() => {
                  assetSelectCount += 1;
                  if (assetSelectCount === 1) {
                    return Promise.resolve([{ id: 'acc-1', ownerMemberId: 'member-1', subtype: 'bank_account', valuationMode: 'manual', balanceCipher: Buffer.from('100000'), version: BigInt(1) }]);
                  }
                  return Promise.resolve([{ id: 'acc-2', ownerMemberId: 'member-2', subtype: 'bank_account', valuationMode: 'manual', balanceCipher: Buffer.from('200000'), version: BigInt(2) }]);
                })
              })
            };
          }
          return { where: jest.fn().mockResolvedValue([]) };
        })
      }),
      insert: jest.fn((table: unknown) => ({
        values: jest.fn((values: Record<string, unknown>) => {
          insertedTables.push({ table, values });
          return Promise.resolve(undefined);
        })
      })),
      update: jest.fn((table: unknown) => ({
        set: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            returning: jest.fn().mockImplementation(() => {
              if (table === receivables) return Promise.resolve([{ id: 'rec-updated' }]);
              if (table === assets) return Promise.resolve([{ id: 'acc-updated', version: BigInt(9) }]);
              return Promise.resolve([]);
            })
          })
        })
      }))
    };

    const db = { orm: { transaction: jest.fn(async (cb: (txArg: unknown) => Promise<unknown>) => cb(tx)) } };
    const service = new ReceivablesService(db as never, makeCryptoMock() as never, makeAccessMock() as never);

    const res = await service.bulkReceive(
      auth,
      'ledger-1',
      {
        items: [
          { receivableId: 'rec-1', version: '1', depositAccountId: 'acc-1', sourceAccountId: null },
          { receivableId: 'rec-2', version: '2', depositAccountId: 'acc-1', sourceAccountId: 'acc-2' }
        ],
        applyToBalance: true,
        balanceReflections: [
          { accountId: 'acc-1', accountVersion: '1', delta: '48000' },
          { accountId: 'acc-1', accountVersion: '1', delta: '40000' },
          { accountId: 'acc-2', accountVersion: '2', delta: '-40000' }
        ]
      },
      'secret'
    );

    expect(res.updatedReceivableIds).toEqual(['rec-1', 'rec-2']);
    const receiptInserts = insertedTables.filter((e) => e.table === receivableReceipts);
    expect(receiptInserts).toHaveLength(2);
    expect(receiptInserts.map((r) => (r.values.amountCipher as Buffer).toString('utf8'))).toEqual(['48000', '40000']);

    const assetEventInserts = insertedTables.filter((e) => e.table === assetEvents);
    expect(assetEventInserts).toHaveLength(2);
    expect((assetEventInserts[0]?.values.deltaCipher as Buffer).toString('utf8')).toBe('88000');
  });

  it('rejects same source and deposit account, and throws ConflictException on version mismatch', async () => {
    const db = { orm: { transaction: jest.fn() } };
    const service = new ReceivablesService(db as never, makeCryptoMock() as never, makeAccessMock() as never);

    await expect(
      service.bulkReceive(
        auth,
        'ledger-1',
        {
          items: [{ receivableId: 'rec-1', version: '1', depositAccountId: 'acc-1', sourceAccountId: 'acc-1' }],
          applyToBalance: false
        },
        'secret'
      )
    ).rejects.toThrow(BadRequestException);

    const txConflict = {
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === receivables) {
            return { where: jest.fn().mockResolvedValue([{ id: 'rec-1', version: BigInt(3) }]) };
          }
          return { where: jest.fn().mockResolvedValue([]) };
        })
      })
    };
    const dbConflict = { orm: { transaction: jest.fn(async (cb: (txArg: unknown) => Promise<unknown>) => cb(txConflict)) } };
    const serviceConflict = new ReceivablesService(dbConflict as never, makeCryptoMock() as never, makeAccessMock() as never);

    await expect(
      serviceConflict.bulkReceive(
        auth,
        'ledger-1',
        {
          items: [{ receivableId: 'rec-1', version: '2', depositAccountId: 'acc-1', sourceAccountId: null }],
          applyToBalance: false
        },
        'secret'
      )
    ).rejects.toThrow(ConflictException);
  });
});
