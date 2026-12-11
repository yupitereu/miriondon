import { ConflictException } from '@nestjs/common';

import { AssetsService } from './assets.service';

const account = { id: 'account-1', ownerMemberId: 'member-1', valuationMode: 'manual', quantityUnit: null, version: 4n, balanceCipher: Buffer.from('12500') };
const auth = { userId: 'user-1' } as never;
const crypto = {
  encrypt: jest.fn((_key: Buffer, value: string) => Buffer.from(value)),
  decrypt: jest.fn((_key: Buffer, cipher: Buffer) => cipher.toString())
};
const access = {
  resolve: jest.fn(async () => ({ row: { role: 'owner', memberId: 'member-1' }, key: Buffer.alloc(32), nameVersion: 1 }))
};

describe('AssetsService shared asset states', () => {
  it('returns raw balances only for manual assets and keeps market quantities separate', async () => {
    const foreign = { ...account, id: 'account-2', valuationMode: 'market', quantityCipher: Buffer.from('12.3456'), quantityUnit: 'USD' };
    const db = { orm: { select: () => ({ from: () => ({ where: async () => [account, foreign] }) }) } };
    const service = new AssetsService(db as never, crypto as never, access as never, {} as never);

    await expect(service.getAssetStates(auth, 'ledger-1', 'secret')).resolves.toEqual([
      { id: account.id, balance: '12500', quantity: null, quantityUnit: null, version: '4' },
      { id: foreign.id, balance: null, quantity: '12.3456', quantityUnit: 'USD', version: '4' }
    ]);
  });

  it.each([true, false])('only returns a new balance and records an event when the versioned write succeeds (%s)', async (success) => {
    const insert = jest.fn().mockReturnValue({ values: jest.fn().mockResolvedValue(undefined) });
    const tx = { update: () => ({ set: () => ({ where: () => ({ returning: async () => (success ? [{ id: account.id }] : []) }) }) }), insert };
    const db = {
      orm: {
        select: () => ({ from: () => ({ where: () => ({ limit: async () => [account] }) }) }),
        transaction: async (run: (transaction: typeof tx) => Promise<unknown>) => run(tx)
      }
    };
    const service = new AssetsService(db as never, crypto as never, access as never, {} as never);
    const save = service.updateAssetBalance(auth, 'ledger-1', account.id, { balance: '25000', version: '4' }, 'secret');

    if (success) {
      await expect(save).resolves.toMatchObject({ id: account.id, balance: '25000', quantity: null, quantityUnit: null, version: '5' });
      expect(insert).toHaveBeenCalledTimes(1);
    } else {
      await expect(save).rejects.toThrow(ConflictException);
      expect(insert).not.toHaveBeenCalled();
    }
  });
});
