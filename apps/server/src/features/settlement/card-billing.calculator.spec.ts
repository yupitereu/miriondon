import { cycleKey, resolveCardBilling } from './card-billing.calculator';

const aligned = { startMonthOffset: -1, startDay: 1, endMonthOffset: -1, endDay: 0 };
const usage = (transactionDate: string, installmentNo: number | null = null) => ({ transactionDate, installmentNo, budgetMonth: '2026-12-01' });

it('결제일에 따라 같은 거래를 당월, 익월 또는 익익월 청구로 구분한다', () => {
  const late = { startMonthOffset: -1, startDay: 4, endMonthOffset: 0, endDay: 3 };
  const early = { startMonthOffset: -2, startDay: 20, endMonthOffset: -1, endDay: 19 };
  expect(resolveCardBilling(usage('2026-12-03'), 15, late)).toEqual({
    scheduledMonth: '2026-12-01',
    withdrawalMonth: '2026-12-01',
    withdrawalIso: '2026-12-15',
    withdrawalDate: '12.15',
    usagePeriod: '11.04–12.03'
  });
  expect(resolveCardBilling(usage('2026-12-04'), 15, late).withdrawalDate).toBe('01.15');
  expect(resolveCardBilling(usage('2026-12-19'), 1, early).withdrawalDate).toBe('01.04');
  expect(resolveCardBilling(usage('2026-12-20'), 1, early).withdrawalMonth).toBe('2027-02-01');
  expect(cycleKey('KB국민카드', 14)).toBe(cycleKey('국민', 14));
});

it('원거래의 첫 청구월에서 회차를 더하고 설 연휴와 주말을 건너뛴다', () => {
  expect(resolveCardBilling(usage('2025-12-31', 2), 15, aligned)).toEqual({
    scheduledMonth: '2026-02-01',
    withdrawalMonth: '2026-02-01',
    withdrawalIso: '2026-02-19',
    withdrawalDate: '02.19',
    usagePeriod: '01.01–01.31'
  });
  expect(resolveCardBilling(usage('2026-11-30'), 12, aligned).withdrawalDate).toBe('12.14');
});

it('카드 청구월은 2월로 유지하고 결제일과 계좌 출금월은 3월 첫 영업일을 따른다', () => {
  expect(resolveCardBilling(usage('2026-01-31'), 31, aligned)).toEqual({
    scheduledMonth: '2026-02-01',
    withdrawalMonth: '2026-03-01',
    withdrawalIso: '2026-03-03',
    withdrawalDate: '03.03',
    usagePeriod: '01.01–01.31'
  });
  expect(resolveCardBilling(usage('2024-02-29'), 14, aligned).usagePeriod).toBe('02.01–02.29');
});
