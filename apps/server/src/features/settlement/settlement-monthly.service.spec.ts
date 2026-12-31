import { resolveCardBilling } from './card-billing.calculator';
import { groupAccountPayments, groupCardMerchantBenefits, hasIncompleteCardConditions, performanceThroughToday, quarterPerformance } from './settlement-monthly.service';

it('선택 월과 카드의 원거래를 중복 없이 거래처별로 합산한다', () => {
  const first = { expenseId: '1', cardId: 'card', transactionDate: '2026-12-01', merchant: '카페', discount: 1000, points: 20 };
  expect(
    groupCardMerchantBenefits(
      [
        first,
        { ...first },
        { ...first, expenseId: '2', merchant: ' 카페 ', discount: 500, points: 0 },
        { ...first, expenseId: '3', merchant: '', discount: 0, points: 30 },
        { ...first, expenseId: '4', transactionDate: '2027-01-01' },
        { ...first, expenseId: '5', cardId: 'other' },
        { ...first, expenseId: '6', discount: 0, points: 0 }
      ],
      'card',
      '2026-12-01',
      ({ merchant, discount, points }) => ({ merchant, discount, points })
    )
  ).toEqual([
    { merchant: '거래처 미입력', discount: 0, points: 30 },
    { merchant: '카페', discount: 1500, points: 20 }
  ]);
});

describe('card condition completeness', () => {
  const condition = { installmentRule: 'monthly', performancePeriod: 'month', performanceDescription: null };

  it('uses known rules rather than the internal review status', () => {
    const pending = { ...condition, reviewStatus: 'pending' };
    const verified = { ...condition, reviewStatus: 'verified' };
    expect(hasIncompleteCardConditions(pending, 'credit', true)).toBe(false);
    expect(hasIncompleteCardConditions(verified, 'credit', true)).toBe(false);
  });

  it('ignores an unreviewed installment rule when performance rules exist', () => {
    expect(hasIncompleteCardConditions(undefined, 'credit', false)).toBe(true);
    const unreviewed = { ...condition, installmentRule: null };
    expect(hasIncompleteCardConditions(unreviewed, 'credit', true)).toBe(false);
    expect(hasIncompleteCardConditions(unreviewed, 'debit', true)).toBe(false);
    expect(hasIncompleteCardConditions({ ...condition, performancePeriod: 'unknown' }, 'credit', false)).toBe(true);
    expect(hasIncompleteCardConditions({ ...condition, performancePeriod: 'unknown', performanceDescription: '전월 실적 조건 없음' }, 'credit', false)).toBe(false);
    expect(hasIncompleteCardConditions({ ...condition, performancePeriod: 'unknown' }, 'credit', true)).toBe(false);
  });
});

it('출금월별로 같은 카드와 계좌의 미납 거래만 합산하고 비신용 거래는 거래일별 원본을 유지한다', () => {
  const cycle = { startMonthOffset: -1, startDay: 1, endMonthOffset: -1, endDay: 0 };
  const purchase = (transactionDate: string) => ({
    transactionDate,
    billing: resolveCardBilling({ transactionDate, budgetMonth: '2026-11-01', installmentNo: null }, 15, cycle)
  });
  const base = { occurrenceId: 'dec', paymentAssetId: 'a', status: 'pending', cardId: 'card', amount: 100, ...purchase('2026-11-30') };
  const accounts = groupAccountPayments(
    [
      base,
      { ...base, occurrenceId: 'jan', ...purchase('2026-12-01'), amount: 450, status: 'needs_preparation' },
      { ...base, occurrenceId: 'jan2', ...purchase('2026-12-31') },
      { ...base, occurrenceId: 'other', cardId: 'other', ...purchase('2026-12-20') },
      { ...base, occurrenceId: 'other-account', paymentAssetId: 'b' },
      { ...base, occurrenceId: 'transfer', paymentAssetId: 'b', cardId: null, billing: undefined, transactionDate: '2026-12-20' },
      { ...base, occurrenceId: 'debit', cardId: 'debit', billing: undefined, transactionDate: '2027-01-02' },
      { ...base, occurrenceId: 'debit2', cardId: 'debit', billing: undefined, transactionDate: '2027-01-02' },
      { ...base, occurrenceId: 'paid', status: 'paid' },
      { ...base, occurrenceId: 'older', ...purchase('2026-10-01') },
      { ...base, occurrenceId: 'next', ...purchase('2027-01-01') }
    ],
    '2027-01-01',
    '2026-12-01',
    new Map(),
    new Map([
      ['card', { name: '카드' }],
      ['other', { name: '다른 카드' }],
      ['debit', { name: '체크카드' }]
    ]),
    (occ) => occ.amount,
    () => '실손보험료'
  );
  expect(accounts).toMatchObject([
    {
      accountId: 'a',
      totalDue: 850,
      previousMonthUnpaid: 100,
      entries: [
        { date: '01.02', id: 'debit' },
        { date: '01.02', id: 'debit2' },
        { date: '01.15', name: '카드', amount: 550 },
        { date: '01.15', name: '다른 카드', amount: 100 }
      ],
      previousMonthEntries: [{ date: '12.15' }]
    },
    { accountId: 'b', totalDue: 0, previousMonthUnpaid: 200, entries: [], previousMonthEntries: [{ date: '12.15' }, { date: '12.20', kind: 'transfer', name: '실손보험료' }] }
  ]);
});

it('예정 여부만 바뀌면 같은 거래를 한 번만 합산하고 예정만 있는 달도 구분한다', () => {
  const bill = { planned: true, performanceAmount: 55000 };
  const store = { planned: false, performanceAmount: 215000 };
  expect(performanceThroughToday([bill])).toEqual({ amountThroughToday: 0 });
  expect(performanceThroughToday([store, bill])).toEqual({ amountThroughToday: 215000 });
  expect(performanceThroughToday([store, { ...bill, planned: false }])).toEqual({});
});

it('분기 내 예정 거래만 빼고 이전 달 실적과 미확인 상태를 보존한다', () => {
  const prior = { month: '2026-04-01', state: 'included', amount: 200000, planned: false };
  const planned = { month: '2026-05-01', state: 'included', amount: 55000, planned: true };
  const range = ['2026-04-01', '2026-05-01'] as const;
  expect(quarterPerformance([prior, planned], ...range)).toEqual({ currentAmount: 255000, amountThroughToday: 200000 });
  expect(quarterPerformance([prior, { ...planned, amount: null }], ...range)).toEqual({ currentAmount: null, amountThroughToday: 200000 });
  expect(quarterPerformance([prior, { ...planned, state: 'excluded' }, { ...planned, month: '2026-06-01' }], ...range)).toEqual({ currentAmount: 200000 });
});
