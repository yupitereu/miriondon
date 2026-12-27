import { getCardBillingCycles } from './card-billing-cycles';
import type { DatabaseService } from './database.service';

it('공통 결제 주기 조회를 공유하고 만료 후 실패한 조회는 다시 시도한다', async () => {
  jest.useFakeTimers();
  try {
    const execute = jest
      .fn()
      .mockResolvedValueOnce([{ paymentDay: 14 }])
      .mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValueOnce([{ paymentDay: 15 }]);
    const orm = { select: jest.fn().mockReturnThis(), from: jest.fn().mockReturnThis(), orderBy: jest.fn().mockReturnThis(), execute };
    const db = { orm } as unknown as DatabaseService;
    const [first, second] = await Promise.all([getCardBillingCycles(db), getCardBillingCycles(db)]);
    expect(first).toEqual([{ paymentDay: 14 }]);
    expect(second).toBe(first);
    expect(await getCardBillingCycles(db)).toBe(first);
    expect(execute).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(60_000);
    await expect(getCardBillingCycles(db)).rejects.toThrow('unavailable');
    expect(await getCardBillingCycles(db)).toEqual([{ paymentDay: 15 }]);
    expect(execute).toHaveBeenCalledTimes(3);
  } finally {
    jest.useRealTimers();
  }
});
