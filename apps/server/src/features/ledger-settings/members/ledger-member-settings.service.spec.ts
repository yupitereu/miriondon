import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { ledgerInvitations, ledgerMembers, ledgers } from '../../../infra/database/schema';

import { LedgerMemberSettingsService } from './ledger-member-settings.service';

const makeTx = (target: Record<string, unknown> | undefined) => {
  const ledgerSelect = {
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    for: jest.fn().mockResolvedValue([{ id: 'ledger-1' }])
  };
  const memberSelect = {
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    for: jest.fn().mockResolvedValue(target ? [target] : [])
  };
  const updates: Array<{ table: unknown; values: unknown }> = [];
  const tx = {
    select: jest.fn().mockReturnValueOnce(ledgerSelect).mockReturnValueOnce(memberSelect),
    update: jest.fn((table: unknown) => ({
      set: jest.fn((values: unknown) => {
        updates.push({ table, values });
        return { where: jest.fn().mockResolvedValue(undefined) };
      })
    }))
  };
  return { tx, updates };
};

describe('LedgerMemberSettingsService.leaveLedger & removeMember', () => {
  it('blocks owner from leaving ledger and zeroes key', async () => {
    const key = Buffer.alloc(32, 7);
    const access = { resolve: jest.fn().mockResolvedValue({ row: { role: 'owner', memberId: 'member-1' }, key }) };
    const db = { orm: { transaction: jest.fn() } };
    const service = new LedgerMemberSettingsService(db as never, {} as never, access as never);

    await expect(service.leaveLedger({} as never, 'ledger-1', 'secret')).rejects.toThrow(ForbiddenException);
    expect(db.orm.transaction).not.toHaveBeenCalled();
    expect(key.every((byte) => byte === 0)).toBe(true);
  });

  it('detaches joined non-owner member and revokes invitations on leaveLedger', async () => {
    const key = Buffer.alloc(32, 9);
    const access = { resolve: jest.fn().mockResolvedValue({ row: { role: 'member', memberId: 'member-2' }, key }) };
    const { tx, updates } = makeTx({ id: 'member-2', role: 'member', status: 'joined' });
    const db = { orm: { transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)) } };
    const service = new LedgerMemberSettingsService(db as never, {} as never, access as never);

    await expect(service.leaveLedger({} as never, 'ledger-1', 'secret')).resolves.toEqual({ ok: true });
    expect(updates).toHaveLength(2);
    expect(updates[0]).toMatchObject({
      table: ledgerMembers,
      values: expect.objectContaining({ status: 'unjoined', userId: null, role: null })
    });
    expect(updates[1]).toMatchObject({
      table: ledgerInvitations,
      values: expect.objectContaining({ status: 'revoked', emailCipher: null, tokenHash: null })
    });
    expect(key.every((byte) => byte === 0)).toBe(true);
  });

  it('throws NotFoundException when joined member row is missing under lock', async () => {
    const key = Buffer.alloc(32, 5);
    const access = { resolve: jest.fn().mockResolvedValue({ row: { role: 'admin', memberId: 'member-2' }, key }) };
    const { tx } = makeTx(undefined);
    const db = { orm: { transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)) } };
    const service = new LedgerMemberSettingsService(db as never, {} as never, access as never);

    await expect(service.leaveLedger({} as never, 'ledger-1', 'secret')).rejects.toThrow(NotFoundException);
    expect(tx.select).toHaveBeenCalledTimes(2);
    expect(key.every((byte) => byte === 0)).toBe(true);
  });

  it('detaches joined member via removeMember when requested by owner', async () => {
    const key = Buffer.alloc(32, 3);
    const access = { resolve: jest.fn().mockResolvedValue({ row: { role: 'owner', memberId: 'member-1' }, key }) };
    const { tx, updates } = makeTx({ id: 'member-2', role: 'admin', status: 'joined' });
    const db = { orm: { transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)) } };
    const service = new LedgerMemberSettingsService(db as never, {} as never, access as never);

    await expect(service.removeMember({} as never, 'ledger-1', 'member-2', 'secret')).resolves.toEqual({ ok: true });
    expect(tx.select).toHaveBeenCalledTimes(2);
    expect(updates[0]?.table).toBe(ledgerMembers);
    expect(updates[1]?.table).toBe(ledgerInvitations);
    expect(key.every((byte) => byte === 0)).toBe(true);
  });
});
