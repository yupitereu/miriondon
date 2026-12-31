import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { assets, incomeDetails, incomeItems, incomes, ledgerMembers, recurringRules } from '../../infra/database/schema';

import { IncomesService } from './incomes.service';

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

describe('IncomesService', () => {
  it.each([
    ['pending', 'received', '25000'],
    ['received', 'pending', '15000']
  ] as const)('returns the saved account state when changing %s to %s', async (fromStatus, toStatus, balance) => {
    const income = { id: 'income-1', assetId: 'asset-1', version: 1n, budgetMonth: '2026-11-01', status: fromStatus, incomeType: 'other_receipt' };
    const account = { id: 'asset-1', subtype: 'bank_account', status: 'active', valuationMode: 'manual', version: 7n, balanceCipher: Buffer.from('20000') };
    const previousItem = { id: 'item-1', itemType: 'payment', amountCipher: Buffer.from('5000') };
    const assetSet = jest.fn().mockReturnValue({
      where: jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([{ id: 'asset-1', version: 8n }]) })
    });
    const tx = {
      update: jest.fn((table: unknown) =>
        table === assets ? { set: assetSet } : { set: jest.fn().mockReturnValue({ where: jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([{ id: income.id }]) }) }) }
      ),
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === assets || table === incomeDetails) return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue(table === assets ? [account] : []) }) };
          return { where: jest.fn().mockResolvedValue(table === incomeItems ? [previousItem] : []) };
        })
      }),
      insert: jest.fn().mockReturnValue({ values: jest.fn().mockResolvedValue(undefined) }),
      delete: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) })
    };
    const rows = new Map<unknown, unknown>([
      [incomes, income],
      [assets, account],
      [ledgerMembers, { id: 'member-1' }]
    ]);
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => ({
            where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([rows.get(table)]) })
          }))
        }),
        transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx))
      }
    };
    const service = new IncomesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    const result = await service.updateIncome(
      { userId: 'user-1', sessionId: 'session-1' } as never,
      'ledger-1',
      income.id,
      {
        ownerMemberId: 'member-1',
        assetId: account.id,
        incomeType: 'other_receipt',
        title: '테스트 입금',
        paymentDate: '2026-11-10',
        budgetMonth: '2026-11',
        attributionMonth: '2026-11',
        status: toStatus,
        version: '1',
        reflectAccountBalance: true,
        balanceAccountVersion: '7',
        items: [{ itemType: 'payment', label: '입금액', amount: '5000' }]
      },
      'secret'
    );

    expect(result.adjustedAccount).toEqual({ id: account.id, balance, version: '8' });
    expect(assetSet).toHaveBeenCalledWith(expect.objectContaining({ version: 8n, balanceCipher: Buffer.from(balance) }));
  });

  it('stores other-receipt payments as non-taxable and clears the tax class from deductions', async () => {
    const values = jest.fn().mockResolvedValue(undefined);
    const where = jest
      .fn()
      .mockReturnValueOnce({ limit: jest.fn().mockResolvedValue([]) })
      .mockResolvedValue([]);
    const tx = {
      insert: jest.fn().mockReturnValue({ values }),
      delete: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) }),
      select: jest.fn().mockReturnValue({ from: jest.fn().mockReturnValue({ where }) })
    };
    const references = new Map<unknown, unknown>([
      [ledgerMembers, { id: 'member-1' }],
      [assets, { id: 'asset-1', subtype: 'bank_account', status: 'active' }]
    ]);
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => ({
            where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([references.get(table)]) })
          }))
        }),
        transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx))
      }
    };
    const service = new IncomesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await service.createIncome(
      { userId: 'user-1', sessionId: 'sess-1' } as never,
      'ledger-1',
      {
        ownerMemberId: 'member-1',
        assetId: 'asset-1',
        incomeType: 'other_receipt',
        title: '테스트 입금',
        paymentDate: '2026-11-10',
        budgetMonth: '2026-11',
        attributionMonth: '2026-11',
        status: 'pending',
        items: [
          { itemType: 'payment', label: '입금액', amount: '10000', taxClass: 'taxable', templateCode: 'misc-deposit' },
          { itemType: 'payment', label: '추가 입금', amount: '1000' },
          { itemType: 'deduction', label: '수수료', amount: '100', taxClass: 'taxable' }
        ]
      },
      'secret'
    );

    const itemInsertCall = tx.insert.mock.calls.findIndex(([table]) => table === incomeItems);
    expect(values.mock.calls[itemInsertCall]?.[0]).toEqual([
      expect.objectContaining({ itemType: 'payment', taxClassCipher: Buffer.from('non_taxable') }),
      expect.objectContaining({ itemType: 'payment', taxClassCipher: Buffer.from('non_taxable') }),
      expect.objectContaining({ itemType: 'deduction', taxClassCipher: null })
    ]);
  });

  it('throws BadRequestException when no positive payment item exists on create', async () => {
    const db = { orm: {} };
    const service = new IncomesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await expect(
      service.createIncome(
        { userId: 'user-1', sessionId: 'sess-1' } as never,
        'ledger-1',
        {
          ownerMemberId: 'member-1',
          assetId: 'asset-1',
          incomeType: 'employment',
          title: '테스트 급여',
          payer: '테스트 회사',
          paymentDate: '2026-11-10',
          budgetMonth: '2026-11',
          attributionMonth: '2026-11',
          status: 'received',
          items: [{ itemType: 'payment', label: '기본급', amount: '0', taxClass: 'taxable', templateCode: 'base-pay' }]
        },
        'secret'
      )
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when updating a missing income record', async () => {
    const selectChain = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([])
    };
    const db = { orm: { select: jest.fn().mockReturnValue(selectChain) } };
    const service = new IncomesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await expect(
      service.updateIncome(
        { userId: 'user-1', sessionId: 'sess-1' } as never,
        'ledger-1',
        'income-missing',
        {
          ownerMemberId: 'member-1',
          assetId: 'asset-1',
          incomeType: 'employment',
          title: '테스트 급여',
          payer: '테스트 회사',
          paymentDate: '2026-11-10',
          budgetMonth: '2026-11',
          attributionMonth: '2026-11',
          status: 'received',
          version: '1',
          items: [{ itemType: 'payment', label: '기본급', amount: '1000000', taxClass: 'taxable', templateCode: 'base-pay' }]
        },
        'secret'
      )
    ).rejects.toThrow(NotFoundException);
  });

  it('throws ConflictException when version mismatches on update', async () => {
    const selectChain = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([{ id: 'income-1', version: BigInt(2), assetId: 'asset-1', status: 'pending', budgetMonth: '2026-11-01', incomeType: 'employment' }])
    };
    const db = { orm: { select: jest.fn().mockReturnValue(selectChain) } };
    const service = new IncomesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await expect(
      service.updateIncome(
        { userId: 'user-1', sessionId: 'sess-1' } as never,
        'ledger-1',
        'income-1',
        {
          ownerMemberId: 'member-1',
          assetId: 'asset-1',
          incomeType: 'employment',
          title: '테스트 급여',
          payer: '테스트 회사',
          paymentDate: '2026-11-10',
          budgetMonth: '2026-11',
          attributionMonth: '2026-11',
          status: 'received',
          version: '1',
          items: [{ itemType: 'payment', label: '기본급', amount: '1000000', taxClass: 'taxable', templateCode: 'base-pay' }]
        },
        'secret'
      )
    ).rejects.toThrow(ConflictException);
  });

  it('reflects account balance only when reflectAccountBalance is true on create (I3-2, I3-3)', async () => {
    const makeCreateService = (reflect: boolean) => {
      const assetSet = jest.fn().mockReturnValue({
        where: jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([{ id: 'asset-1', version: 4n }]) })
      });
      const tx = {
        insert: jest.fn().mockReturnValue({ values: jest.fn().mockResolvedValue(undefined) }),
        update: jest.fn().mockReturnValue({ set: assetSet }),
        delete: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) }),
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => {
            if (table === assets) {
              return {
                where: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue([{ id: 'asset-1', ownerMemberId: 'member-1', subtype: 'bank_account', status: 'active', valuationMode: 'manual', version: 3n, balanceCipher: Buffer.from('10000') }])
                })
              };
            }
            if (table === incomeDetails) {
              return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([]) }) };
            }
            return { where: jest.fn().mockResolvedValue([]) };
          })
        })
      };
      const references = new Map<unknown, unknown>([
        [ledgerMembers, { id: 'member-1' }],
        [assets, { id: 'asset-1', ownerMemberId: 'member-1', subtype: 'bank_account', status: 'active' }]
      ]);
      const db = {
        orm: {
          select: jest.fn().mockReturnValue({
            from: jest.fn((table: unknown) => ({
              where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([references.get(table)]) })
            }))
          }),
          transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx))
        }
      };
      const service = new IncomesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);
      return { service, assetSet, reflect };
    };

    const withReflect = makeCreateService(true);
    const res1 = await withReflect.service.createIncome(
      { userId: 'user-1', sessionId: 'sess-1' } as never,
      'ledger-1',
      {
        ownerMemberId: 'member-1',
        assetId: 'asset-1',
        incomeType: 'employment',
        title: '급여',
        paymentDate: '2026-12-10',
        budgetMonth: '2026-12',
        attributionMonth: '2026-12',
        status: 'received',
        reflectAccountBalance: true,
        balanceAccountVersion: '3',
        items: [
          { itemType: 'payment', label: '기본급', amount: '5000', taxClass: 'taxable' },
          { itemType: 'deduction', label: '세금', amount: '1000' }
        ]
      },
      'secret'
    );
    expect(res1.adjustedAccount).toEqual({ id: 'asset-1', balance: '14000', version: '4' });

    const withoutReflect = makeCreateService(false);
    const res2 = await withoutReflect.service.createIncome(
      { userId: 'user-1', sessionId: 'sess-1' } as never,
      'ledger-1',
      {
        ownerMemberId: 'member-1',
        assetId: 'asset-1',
        incomeType: 'employment',
        title: '급여',
        paymentDate: '2026-12-10',
        budgetMonth: '2026-12',
        attributionMonth: '2026-12',
        status: 'received',
        reflectAccountBalance: false,
        items: [{ itemType: 'payment', label: '기본급', amount: '5000', taxClass: 'taxable' }]
      },
      'secret'
    );
    expect(res2.adjustedAccount).toBeUndefined();
    expect(withoutReflect.assetSet).not.toHaveBeenCalled();
  });

  it('applies only net delta on received income update and marks both months dirty when budgetMonth changes (I7, I10)', async () => {
    const income = { id: 'income-1', assetId: 'asset-1', version: 1n, budgetMonth: '2026-12-01', status: 'received', incomeType: 'employment' };
    const account = { id: 'asset-1', ownerMemberId: 'member-1', subtype: 'bank_account', status: 'active', valuationMode: 'manual', version: 5n, balanceCipher: Buffer.from('20000') };
    const previousItem = { id: 'item-1', itemType: 'payment', amountCipher: Buffer.from('5000') };
    const assetSet = jest.fn().mockReturnValue({
      where: jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([{ id: 'asset-1', version: 6n }]) })
    });
    const tx = {
      update: jest.fn((table: unknown) =>
        table === assets ? { set: assetSet } : { set: jest.fn().mockReturnValue({ where: jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([{ id: income.id }]) }) }) }
      ),
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === assets || table === incomeDetails) return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue(table === assets ? [account] : []) }) };
          return { where: jest.fn().mockResolvedValue(table === incomeItems ? [previousItem] : []) };
        })
      }),
      insert: jest.fn().mockReturnValue({ values: jest.fn().mockResolvedValue(undefined) }),
      delete: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) })
    };
    const rows = new Map<unknown, unknown>([
      [incomes, income],
      [assets, account],
      [ledgerMembers, { id: 'member-1' }]
    ]);
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => ({
            where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([rows.get(table)]) })
          }))
        }),
        transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx))
      }
    };
    const totals = makeTotalsMock();
    const service = new IncomesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, totals as never);

    const res = await service.updateIncome(
      { userId: 'user-1', sessionId: 'sess-1' } as never,
      'ledger-1',
      income.id,
      {
        ownerMemberId: 'member-1',
        assetId: 'asset-1',
        incomeType: 'employment',
        title: '급여 수정',
        paymentDate: '2026-11-25',
        budgetMonth: '2026-11',
        attributionMonth: '2026-11',
        status: 'received',
        version: '1',
        reflectAccountBalance: true,
        balanceAccountVersion: '5',
        items: [
          { itemType: 'payment', label: '기본급', amount: '8000', taxClass: 'taxable' },
          { itemType: 'deduction', label: '공제', amount: '1000' }
        ]
      },
      'secret'
    );

    expect(res.adjustedAccount).toEqual({ id: 'asset-1', balance: '22000', version: '6' });
    expect(totals.markIncomeMonthsDirty).toHaveBeenCalledWith(tx, 'ledger-1', ['2026-12-01', '2026-11-01']);
  });

  it('moves balance from previous account to next account when received income assetId changes (I8)', async () => {
    const income = { id: 'income-1', assetId: 'asset-1', version: 1n, budgetMonth: '2026-12-01', status: 'received', incomeType: 'employment' };
    const account1 = { id: 'asset-1', ownerMemberId: 'member-1', subtype: 'bank_account', status: 'active', valuationMode: 'manual', version: 2n, balanceCipher: Buffer.from('50000') };
    const account2 = { id: 'asset-2', ownerMemberId: 'member-1', subtype: 'bank_account', status: 'active', valuationMode: 'manual', version: 4n, balanceCipher: Buffer.from('10000') };
    const previousItem = { id: 'item-1', itemType: 'payment', amountCipher: Buffer.from('15000') };
    const assetUpdates: Array<{ version: bigint; balance: string }> = [];
    const accountLimit = jest.fn().mockResolvedValueOnce([account1]).mockResolvedValueOnce([account2]);
    const tx = {
      update: jest.fn((table: unknown) =>
        table === assets
          ? {
              set: jest.fn((values: Record<string, unknown>) => ({
                where: jest.fn().mockReturnValue({
                  returning: jest.fn(async () => {
                    assetUpdates.push({ version: values.version as bigint, balance: Buffer.from(values.balanceCipher as Buffer).toString('utf8') });
                    return [{ id: assetUpdates.length === 1 ? 'asset-1' : 'asset-2', version: values.version }];
                  })
                })
              }))
            }
          : { set: jest.fn().mockReturnValue({ where: jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([{ id: income.id }]) }) }) }
      ),
      select: jest.fn().mockReturnValue({
        from: jest.fn((table: unknown) => {
          if (table === assets) {
            return {
              where: jest.fn().mockReturnValue({
                limit: accountLimit
              })
            };
          }
          if (table === incomeDetails) return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([]) }) };
          return { where: jest.fn().mockResolvedValue(table === incomeItems ? [previousItem] : []) };
        })
      }),
      insert: jest.fn().mockReturnValue({ values: jest.fn().mockResolvedValue(undefined) }),
      delete: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) })
    };
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => {
            if (table === incomes) return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([income]) }) };
            if (table === assets) return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([account2]) }) };
            if (table === ledgerMembers) return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'member-1' }]) }) };
            return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([]) }) };
          })
        }),
        transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx))
      }
    };
    const service = new IncomesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    const res = await service.updateIncome(
      { userId: 'user-1', sessionId: 'sess-1' } as never,
      'ledger-1',
      income.id,
      {
        ownerMemberId: 'member-1',
        assetId: 'asset-2',
        incomeType: 'employment',
        title: '계좌 이동',
        paymentDate: '2026-12-13',
        budgetMonth: '2026-12',
        attributionMonth: '2026-12',
        status: 'received',
        version: '1',
        reflectAccountBalance: true,
        previousBalanceAccountVersion: '2',
        balanceAccountVersion: '4',
        items: [{ itemType: 'payment', label: '기본급', amount: '15000', taxClass: 'taxable' }]
      },
      'secret'
    );

    expect(assetUpdates).toEqual([
      { version: 3n, balance: '35000' },
      { version: 5n, balance: '25000' }
    ]);
    expect(res.adjustedAccount).toEqual({ id: 'asset-2', balance: '25000', version: '5' });
  });

  it('handles deleteIncome balance reversion rules and pending balance-reversion guard (I12, I13-1, I13-2)', async () => {
    const setupDelete = (status: 'pending' | 'received') => {
      const account = { id: 'asset-1', ownerMemberId: 'member-1', subtype: 'bank_account', status: 'active', valuationMode: 'manual', version: 2n, balanceCipher: Buffer.from('20000') };
      const assetSet = jest.fn().mockReturnValue({
        where: jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([{ id: 'asset-1', version: 3n }]) })
      });
      const tx = {
        update: jest.fn((table: unknown) =>
          table === assets ? { set: assetSet } : { set: jest.fn().mockReturnValue({ where: jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([{ id: 'income-1' }]) }) }) }
        ),
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => {
            if (table === assets) return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([account]) }) };
            if (table === incomeItems) {
              return {
                where: jest.fn().mockResolvedValue([
                  { id: 'item-1', itemType: 'payment', amountCipher: Buffer.from('5000') },
                  { id: 'item-2', itemType: 'deduction', amountCipher: Buffer.from('1000') }
                ])
              };
            }
            if (table === incomeDetails) {
              return { where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([]) }) };
            }
            return { where: jest.fn().mockResolvedValue([]) };
          })
        }),
        insert: jest.fn().mockReturnValue({ values: jest.fn().mockResolvedValue(undefined) })
      };
      const db = {
        orm: {
          select: jest.fn().mockReturnValue({
            from: jest.fn(() => ({
              where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([{ id: 'income-1', assetId: 'asset-1', status, budgetMonth: '2026-12-01', version: 1n }]) })
            }))
          }),
          transaction: jest.fn(async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx))
        }
      };
      return { service: new IncomesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never), assetSet };
    };

    const pendingDelete = setupDelete('pending');
    await expect(
      pendingDelete.service.deleteIncome({ userId: 'user-1', sessionId: 'sess-1' } as never, 'ledger-1', 'income-1', { version: '1', reflectAccountBalance: true, balanceAccountVersion: '2' }, 'secret')
    ).rejects.toThrow(BadRequestException);

    const receivedRevert = setupDelete('received');
    const reverted = await receivedRevert.service.deleteIncome(
      { userId: 'user-1', sessionId: 'sess-1' } as never,
      'ledger-1',
      'income-1',
      { version: '1', reflectAccountBalance: true, balanceAccountVersion: '2' },
      'secret'
    );
    expect(reverted.adjustedAccount).toEqual({ id: 'asset-1', balance: '16000', version: '3' });

    const receivedKeep = setupDelete('received');
    const kept = await receivedKeep.service.deleteIncome(
      { userId: 'user-1', sessionId: 'sess-1' } as never,
      'ledger-1',
      'income-1',
      { version: '1', reflectAccountBalance: false },
      'secret'
    );
    expect(kept.adjustedAccount).toBeUndefined();
    expect(receivedKeep.assetSet).not.toHaveBeenCalled();
  });

  it('rejects recurring income creation when rule is not active', async () => {
    const references = new Map<unknown, unknown>([
      [ledgerMembers, { id: 'member-1' }],
      [assets, { id: 'asset-1', ownerMemberId: 'member-1', subtype: 'bank_account', status: 'active' }],
      [recurringRules, { id: 'rule-1', kind: 'income', status: 'paused', ownerMemberId: 'member-1', assetId: 'asset-1' }]
    ]);
    const db = {
      orm: {
        select: jest.fn().mockReturnValue({
          from: jest.fn((table: unknown) => ({
            where: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([references.get(table)]) })
          }))
        })
      }
    };
    const service = new IncomesService(db as never, makeCryptoMock() as never, makeAccessMock() as never, makeTotalsMock() as never);

    await expect(
      service.createIncome(
        { userId: 'user-1', sessionId: 'sess-1' } as never,
        'ledger-1',
        {
          ownerMemberId: 'member-1',
          assetId: 'asset-1',
          incomeType: 'employment',
          title: '고정 급여',
          paymentDate: '2026-11-10',
          budgetMonth: '2026-11',
          attributionMonth: '2026-11',
          status: 'pending',
          sourceRuleId: 'rule-1',
          items: [{ itemType: 'payment', label: '기본급', amount: '1000000', taxClass: 'taxable' }]
        },
        'secret'
      )
    ).rejects.toThrow(ConflictException);
  });
});
