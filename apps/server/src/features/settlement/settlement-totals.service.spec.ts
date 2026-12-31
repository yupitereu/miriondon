import { SettlementTotalsService } from './settlement-totals.service';

const makeIncomeTotalsService = (cacheRows: unknown[]) => {
  const query = {
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    then: (resolve: (rows: unknown[]) => unknown) => Promise.resolve(resolve(cacheRows))
  };
  const db = { orm: { select: jest.fn().mockReturnValue(query) } };
  const crypto = {
    keyVersion: jest.fn().mockReturnValue(1),
    decrypt: jest.fn().mockReturnValue(JSON.stringify({ member: { payments: 100, deductions: 10, net: 90, paymentCount: 1, deductionCount: 1 } }))
  };
  return { service: new SettlementTotalsService(db as never, crypto as never), crypto };
};

it('최신 월 분류 캐시는 잠금 트랜잭션 없이 반환한다', async () => {
  const cacheRows = [
    {
      row: {
        monthId: 'month-1',
        sourceVersion: BigInt(3),
        calculationVersion: 2,
        budgetCipher: Buffer.from('budget'),
        expenseCipher: Buffer.from('expense'),
        expenseByMemberCipher: Buffer.from('members'),
        expenseStructureCipher: Buffer.from('structure')
      },
      totalsVersion: BigInt(3)
    }
  ];
  const query = {
    from: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    then: (resolve: (rows: typeof cacheRows) => unknown) => Promise.resolve(resolve(cacheRows))
  };
  const db = {
    orm: {
      select: jest.fn().mockReturnValue(query),
      transaction: jest.fn()
    }
  };
  const crypto = { keyVersion: jest.fn().mockReturnValue(1) };
  const service = new SettlementTotalsService(db as never, crypto as never);

  await service.ensureMonthlyTotals('ledger-1', [{ id: 'month-1', month: '2026-01-01', totalsVersion: BigInt(3) }], Buffer.alloc(32), 1);

  expect(db.orm.transaction).not.toHaveBeenCalled();
});

it('최신 월 수입 캐시는 잠금 재생성 없이 반환한다', async () => {
  const { service, crypto } = makeIncomeTotalsService([
    {
      id: 'cache-1',
      budgetMonth: '2026-01-01',
      totalsCipher: Buffer.from('totals'),
      sourceVersion: BigInt(2),
      calculatedVersion: BigInt(2),
      calculationVersion: 1
    }
  ]);
  const refresh = jest.spyOn(service as never, 'refreshIncomeMonth' as never);

  const result = await service.ensureMonthlyIncomeTotals('ledger-1', ['2026-01-01'], Buffer.alloc(32), 1);

  expect(result[0]).toMatchObject({ month: '2026-01-01', byMemberId: { member: { net: 90 } } });
  expect(refresh).not.toHaveBeenCalled();
  expect(crypto.decrypt).toHaveBeenCalledTimes(1);
});

it.each([
  ['누락된', []],
  [
    '오래된',
    [
      {
        id: 'cache-1',
        budgetMonth: '2026-01-01',
        totalsCipher: Buffer.from('totals'),
        sourceVersion: BigInt(3),
        calculatedVersion: BigInt(2),
        calculationVersion: 1
      }
    ]
  ]
])('%s 월 수입 캐시는 잠금 재검증 경로로 보낸다', async (_label, cacheRows) => {
  const { service } = makeIncomeTotalsService(cacheRows as unknown[]);
  const refresh = jest.spyOn(service as never, 'refreshIncomeMonth' as never).mockResolvedValue({ month: '2026-01-01', byMemberId: {} } as never);

  await service.ensureMonthlyIncomeTotals('ledger-1', ['2026-01-01'], Buffer.alloc(32), 1);

  expect(refresh).toHaveBeenCalledWith('ledger-1', '2026-01-01', expect.any(Buffer), 1);
});
