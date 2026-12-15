import { ConflictException } from '@nestjs/common';

import { deletionOutbox, ledgerMembers, ledgers, users } from '../../infra/database/schema';

import { ProfileService } from './profile.service';

describe('ProfileService.withdraw', () => {
  it('blocks withdrawal when user owns an active ledger with other joined members', async () => {
    const tx = {
      select: jest
        .fn()
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          for: jest.fn().mockResolvedValue([{ id: 'user-1', authVersion: BigInt(1) }])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockResolvedValue([{ memberId: 'member-1', ledgerId: 'ledger-1', role: 'owner', status: 'joined' }])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          for: jest.fn().mockResolvedValue([{ id: 'ledger-1', deletedAt: null, version: BigInt(1) }])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          limit: jest.fn().mockResolvedValue([{ id: 'member-2' }])
        })
    };
    const db = { orm: { transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)) } };
    const service = new ProfileService(db as never, {} as never, {} as never, {} as never);

    await expect(service.withdraw({ user: { id: 'user-1', profileSettingsCipher: null } } as never, 'secret')).rejects.toThrow(ConflictException);
  });

  it('withdraws user with solo ledger, detaches member ledger, writes outbox, and deletes avatar', async () => {
    const key = Buffer.alloc(32, 4);
    const crypto = {
      keyVersion: jest.fn().mockReturnValue(1),
      decrypt: jest.fn().mockReturnValue(JSON.stringify({ avatarObjectKey: 'avatars/user-1.png' }))
    };
    const keyCache = { getKey: jest.fn().mockResolvedValue(key) };
    const storage = { deleteObject: jest.fn().mockResolvedValue(undefined) };

    const updates: Array<{ table: unknown; values: unknown }> = [];
    const inserts: Array<{ table: unknown; values: unknown }> = [];
    const tx = {
      select: jest
        .fn()
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          limit: jest.fn().mockResolvedValue([{ userId: 'user-1', keyVersion: 1, kmsKeyRef: 'kms', wrappedKey: Buffer.from('w') }])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          for: jest.fn().mockResolvedValue([{ id: 'user-1', authVersion: BigInt(2) }])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          orderBy: jest.fn().mockResolvedValue([
            { memberId: 'member-1', ledgerId: 'ledger-solo', role: 'owner', status: 'joined' },
            { memberId: 'member-2', ledgerId: 'ledger-shared', role: 'member', status: 'joined' }
          ])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          for: jest.fn().mockResolvedValue([{ id: 'ledger-solo', deletedAt: null, version: BigInt(1) }])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          for: jest.fn().mockResolvedValue([{ id: 'ledger-shared', deletedAt: null, version: BigInt(1) }])
        })
        .mockReturnValueOnce({
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          limit: jest.fn().mockResolvedValue([])
        }),
      update: jest.fn((table: unknown) => ({
        set: jest.fn((values: unknown) => {
          updates.push({ table, values });
          return { where: jest.fn().mockResolvedValue(undefined) };
        })
      })),
      delete: jest.fn(() => ({ where: jest.fn().mockResolvedValue(undefined) })),
      insert: jest.fn((table: unknown) => ({
        values: jest.fn((values: unknown) => {
          inserts.push({ table, values });
          return Promise.resolve(undefined);
        })
      }))
    };

    const db = {
      orm: {
        select: tx.select,
        transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx))
      }
    };
    const service = new ProfileService(db as never, crypto as never, keyCache as never, storage as never);

    await expect(
      service.withdraw({ id: 'sess-1', key: 'sess-key', userRef: 'ref', user: { id: 'user-1', profileSettingsCipher: Buffer.from('cipher') } } as never, 'secret')
    ).resolves.toEqual({ ok: true });

    expect(updates.some((u) => u.table === ledgers && (u.values as { recoveryAllowed?: boolean }).recoveryAllowed === false)).toBe(true);
    expect(updates.filter((u) => u.table === ledgerMembers)).toHaveLength(2);
    expect(updates.find((u) => u.table === users)?.values).toMatchObject({
      accountStatus: 'withdrawn',
      authVersion: BigInt(3),
      displayNameCipher: null,
      emailCipher: null,
      taxProfileCipher: null,
      profileSettingsCipher: null
    });
    expect(inserts).toContainEqual({
      table: deletionOutbox,
      values: expect.objectContaining({ targetKind: 'account', targetId: 'user-1', eventKind: 'account_withdrawal' })
    });
    expect(storage.deleteObject).toHaveBeenCalledWith('avatars/user-1.png');
  });
});
