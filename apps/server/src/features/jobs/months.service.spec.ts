import { ConflictException, Logger } from '@nestjs/common';

import { ledgerKeys, ledgers } from '../../infra/database/schema';
import { LedgerMonthsService } from '../ledger-months/ledger-months.service';

import { MonthsService } from './months.service';

const makeHarness = (candidatePages: string[][], changeKeyAfterUnwrap = false) => {
  let pageIndex = 0;
  let transactionStarted = false;
  let remainsUncreated = false;
  const plainKeys: Buffer[] = [];
  const wrappedKey = Buffer.from('wrapped');
  const originalRecord = { keyVersion: 1, kmsKeyRef: 'kms/key/1', wrappedKey };
  const crypto = {
    keyVersion: jest.fn(() => 1),
    unwrap: jest.fn(async () => {
      expect(transactionStarted).toBe(false);
      const key = Buffer.alloc(32, 7);
      plainKeys.push(key);
      return key;
    })
  };
  const makeQuery = (table?: unknown, ordered = false, transactionSelectIndex?: { value: number }) => {
    let isOrdered = ordered;
    const response = () => {
      if (transactionSelectIndex) {
        transactionSelectIndex!.value += 1;
        if (transactionSelectIndex!.value === 1) return [{ cipher: Buffer.from('ledger cipher') }];
        if (changeKeyAfterUnwrap) remainsUncreated = true;
        return [changeKeyAfterUnwrap ? { ...originalRecord, wrappedKey: Buffer.from('changed') } : originalRecord];
      }
      if (table === ledgerKeys) return [originalRecord];
      if (table === ledgers && isOrdered) return (candidatePages[pageIndex++] ?? []).map((id) => ({ id, cipher: Buffer.from('ledger cipher') }));
      if (table === ledgers && !isOrdered && remainsUncreated) return [{ id: 'ledger-001' }];
      return [];
    };
    const query = {
      from: (selectedTable: unknown) => {
        table = selectedTable;
        return query;
      },
      where: () => query,
      orderBy: () => {
        isOrdered = true;
        return query;
      },
      limit: async () => response(),
      for: async () => response(),
      then: <TResult1 = unknown, TResult2 = never>(
        onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
      ) => Promise.resolve(response()).then(onfulfilled, onrejected)
    };
    return query;
  };
  const db = {
    orm: {
      select: () => makeQuery(),
      transaction: async (callback: (transaction: { select: () => ReturnType<typeof makeQuery> }) => Promise<boolean>) => {
        transactionStarted = true;
        const txSelectIndex = { value: 0 };
        try {
          return await callback({ select: () => makeQuery(undefined, false, txSelectIndex) });
        } finally {
          transactionStarted = false;
        }
      }
    }
  };
  const prepareMonth = jest.fn(async () => ({ created: true }));
  const service = new MonthsService(db as never, crypto as never, { prepareMonth } as unknown as LedgerMonthsService);
  return { service, crypto, prepareMonth, plainKeys };
};

it('unwraps before locking and processes candidates across keyset batches', async () => {
  const ids = Array.from({ length: 101 }, (_, index) => `ledger-${String(index).padStart(3, '0')}`);
  const { service, crypto, prepareMonth, plainKeys } = makeHarness([ids.slice(0, 100), ids.slice(100)]);

  await expect(service.run('2027-01')).resolves.toEqual({ created: 101 });

  expect(crypto.unwrap).toHaveBeenCalledTimes(101);
  expect(prepareMonth).toHaveBeenCalledTimes(101);
  expect(plainKeys.every((key) => key.every((byte) => byte === 0))).toBe(true);
});

it('stops when the active key changes after unwrap and clears the plaintext key', async () => {
  const warn = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
  const { service, prepareMonth, plainKeys } = makeHarness([['ledger-001']], true);

  await expect(service.run('2027-01')).rejects.toThrow('미생성 가계부 있음');

  expect(warn).toHaveBeenCalledWith(
    expect.objectContaining({ event: 'month_generation_skipped', ledgerId: 'ledger-001', month: '2027-01', stage: 'recheck_key', reason: 'active_key_changed' }),
    MonthsService.name
  );
  expect(prepareMonth).not.toHaveBeenCalled();
  expect(plainKeys).toHaveLength(1);
  expect(plainKeys[0]!.every((byte) => byte === 0)).toBe(true);
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('한 가계부가 실패해도 다른 장부를 생성하고 SQL과 매개변수 없이 원인 코드를 기록한다', async () => {
  const log = jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
  const warn = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
  const { service, prepareMonth, plainKeys } = makeHarness([['ledger-a', 'ledger-b']]);
  prepareMonth.mockRejectedValueOnce(Object.assign(new Error('SQL params: private-value'), { cause: { code: '42703', detail: 'private-value' } }));
  await expect(service.run('2027-01')).rejects.toThrow('미생성 가계부 있음');
  expect(log).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith({ event: 'month_generation_failed', ledgerId: 'ledger-a', month: '2027-01', trigger: 'replay', stage: 'prepare_month', reason: '42703' }, MonthsService.name);
  expect(warn).toHaveBeenCalledWith({ day: '2027-01-01', created: 1, failed: 1 }, MonthsService.name);
  expect(plainKeys.every((key) => key.every((byte) => byte === 0))).toBe(true);
});

it('키 복호화 실패 시 예외 메시지와 키 참조를 노출하지 않는다', async () => {
  const log = jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
  jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
  const { service, crypto, prepareMonth } = makeHarness([['ledger-c']]);
  crypto.unwrap.mockRejectedValueOnce(new Error('kms/key/1 private-value'));
  await expect(service.run('2027-01')).rejects.toThrow('미생성 가계부 있음');
  expect(log).toHaveBeenCalledWith(
    { event: 'month_generation_failed', ledgerId: 'ledger-c', month: '2027-01', trigger: 'replay', stage: 'unwrap_key', reason: 'unexpected_error' },
    MonthsService.name
  );
  expect(prepareMonth).not.toHaveBeenCalled();
});

it('고정 지출 검증 실패 시 안전한 원인 문구를 기록한다', async () => {
  const log = jest.spyOn(Logger, 'error').mockImplementation(() => undefined);
  jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
  const { service, prepareMonth } = makeHarness([['ledger-d']]);
  const reason = '고정 지출의 분류와 금액을 확인해 주세요.';
  prepareMonth.mockRejectedValueOnce(new ConflictException(reason));
  await expect(service.run('2027-01')).rejects.toThrow('미생성 가계부 있음');
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ ledgerId: 'ledger-d', reason }), MonthsService.name);
});
