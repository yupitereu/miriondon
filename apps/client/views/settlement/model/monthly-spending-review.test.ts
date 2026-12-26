import { describe, expect, it } from 'vitest';

import { buildMonthlySpendingReviewCards, type MonthlySpendingReviewData } from './monthly-spending-review';

const makeResponse = (expenses: MonthlySpendingReviewData['expenses']): MonthlySpendingReviewData => ({
  categories: [
    { id: 'cat-food', name: '식비', isSavings: false },
    { id: 'cat-save', name: '저축', isSavings: true }
  ],
  expenses
});

const makeExpense = ({
  id,
  transactionDate,
  merchant,
  payableAmount,
  categoryId = 'cat-food',
  recoveryAmount = 0
}: {
  id: string;
  transactionDate: string;
  merchant: string;
  payableAmount: number;
  categoryId?: string;
  recoveryAmount?: number;
}): MonthlySpendingReviewData['expenses'][number] => ({
  id,
  transactionDate,
  merchant,
  payableAmount: String(payableAmount),
  splits: [{ categoryId, grossAmount: String(payableAmount), discountAmount: '0', feeAmount: '0' }],
  recoveries: recoveryAmount > 0 ? [{ targetAmount: String(recoveryAmount) }] : []
});

describe('buildMonthlySpendingReviewCards', () => {
  it('6개 발견형 인사이트 카드를 소비성·확정 순생활비 기준으로 계산한다', () => {
    const data = makeResponse([
      // 12월 5일(토): 50,000 + 8,000 = 58,000 (최다 지출일, 최대 단건 50,000)
      makeExpense({ id: 'e1', transactionDate: '2026-12-05', merchant: '아웃백', payableAmount: 50_000 }),
      makeExpense({ id: 'e2', transactionDate: '2026-12-05', merchant: '스타벅스', payableAmount: 8_000 }),
      // 12월 7일(월): 스타벅스 2회차 + 소액 2건째
      makeExpense({ id: 'e3', transactionDate: '2026-12-07', merchant: '스타벅스', payableAmount: 6_500 }),
      // 저축성 지출은 제외
      makeExpense({ id: 'e4', transactionDate: '2026-12-08', merchant: '적금', payableAmount: 300_000, categoryId: 'cat-save' }),
      // 미래 예정 지출은 제외
      makeExpense({ id: 'e5', transactionDate: '2026-12-20', merchant: '예정결제', payableAmount: 90_000 })
    ]);

    const cards = buildMonthlySpendingReviewCards({
      data,
      year: 2026,
      month: 12,
      todayKey: '2026-12-10',
      referenceDay: 10
    });

    expect(cards.map((c) => c.id)).toEqual(['peak-day', 'no-spend', 'top-merchant', 'largest-single', 'weekday-pattern', 'small-spends']);

    const peakDay = cards.find((c) => c.id === 'peak-day');
    expect(peakDay?.highlightValue).toBe('58,000원');

    const noSpend = cards.find((c) => c.id === 'no-spend');
    expect(noSpend?.highlightValue).toBe('8일');
    if (noSpend?.id === 'no-spend') {
      expect(noSpend.calendar.noSpendDayNumbers).toEqual([1, 2, 3, 4, 6, 8, 9, 10]);
      expect(noSpend.calendar.daysInMonth).toBe(31);
      expect(noSpend.calendar.elapsedDays).toBe(10);
    }

    const topMerchant = cards.find((c) => c.id === 'top-merchant');
    expect(topMerchant?.highlightValue).toBe('2번');
    expect(topMerchant?.headline).toContain('스타벅스');

    const smallSpends = cards.find((c) => c.id === 'small-spends');
    expect(smallSpends?.highlightValue).toBe('14,500원');
  });

  it('미래 월(referenceDay=0)이거나 소비성 지출이 없으면 빈 배열을 반환한다', () => {
    const data = makeResponse([makeExpense({ id: 'e1', transactionDate: '2026-12-05', merchant: '적금', payableAmount: 100_000, categoryId: 'cat-save' })]);

    expect(buildMonthlySpendingReviewCards({ data, year: 2026, month: 12, todayKey: '2026-12-10', referenceDay: 0 })).toEqual([]);
    expect(buildMonthlySpendingReviewCards({ data, year: 2026, month: 12, todayKey: '2026-12-10', referenceDay: 10 })).toEqual([]);
  });
});
