import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AnnualSettlementData } from '../../model/annual-settlement-data';

import { AnnualSettlementNotice } from './AnnualSettlementNotice';
import { AnnualSettlementView } from './AnnualSettlementView';

beforeEach(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn()
    }))
  });
});

afterEach(() => {
  cleanup();
});

const makeAnnualData = (): AnnualSettlementData => ({
  year: 2026,
  availableYears: [2025, 2026],
  createdMonths: [1, 2],
  remainingAsOfMonth: 2,
  hasCards: true,
  hasMonthBudgets: true,
  onboarding: { checkedSteps: [], dismissedAt: null },
  previousYearTotals: [],
  categories: [
    { id: 'cat-1', name: '식비', nature: 'consumption' },
    { id: 'cat-2', name: '저축', nature: 'saving' }
  ],
  budgets: [
    { month: 1, categoryId: 'cat-1', amount: 1000000, initialCarry: 0 },
    { month: 1, categoryId: 'cat-2', amount: 500000, initialCarry: 0 },
    { month: 2, categoryId: 'cat-1', amount: 1000000, initialCarry: 0 },
    { month: 2, categoryId: 'cat-2', amount: 500000, initialCarry: 0 }
  ],
  expenses: [
    { month: 1, categoryId: 'cat-1', ownerMemberId: 'm-1', amount: 800000 },
    { month: 2, categoryId: 'cat-2', ownerMemberId: 'm-1', amount: 400000 }
  ],
  expenseStructure: {
    fixedSpent: 400000,
    variableSpent: 800000,
    installmentSpent: 200000,
    byMemberId: { 'm-1': { fixedSpent: 400000, variableSpent: 800000, installmentSpent: 200000 } }
  },
  incomes: [
    {
      id: 'i-1',
      month: 1,
      kind: '근로소득',
      status: 'received',
      isFixed: true,
      ownerMemberId: 'm-1',
      payments: [{ name: '급여', amount: 2000000 }],
      deductions: [{ name: '세금', amount: 200000 }]
    }
  ],
  monthlyIncomeTotals: [
    {
      month: 1,
      byMemberId: { 'm-1': { payments: 2000000, deductions: 200000, net: 1800000, paymentCount: 1, deductionCount: 1 } }
    }
  ],
  annualTotals: [
    { categoryId: 'cat-1', budget: 2000000, expense: 800000, expenseByMemberId: { 'm-1': 800000 } },
    { categoryId: 'cat-2', budget: 1000000, expense: 400000, expenseByMemberId: { 'm-1': 400000 } }
  ],
  previousYearExpenses: [{ month: 1, categoryId: 'cat-1', ownerMemberId: 'm-1', amount: 700000 }],
  previousYearIncomes: [
    {
      id: 'pi-1',
      month: 1,
      kind: '근로소득',
      status: 'received',
      isFixed: true,
      ownerMemberId: 'm-1',
      payments: [{ name: '급여', amount: 1800000 }],
      deductions: [{ name: '세금', amount: 150000 }]
    }
  ],
  previousYearMonthlyIncomeTotals: [
    {
      month: 1,
      byMemberId: { 'm-1': { payments: 1800000, deductions: 150000, net: 1650000, paymentCount: 1, deductionCount: 1 } }
    }
  ]
});

describe('AnnualSettlementView', () => {
  it('renders notice, cumulative expense comparison chart, and income kind breakdown matching design app', () => {
    const data = makeAnnualData();
    render(
      <>
        <AnnualSettlementNotice data={data} />
        <AnnualSettlementView data={data} selectedOwnerMemberIds={null} />
      </>
    );

    expect(screen.getByText(/수입과 예산이 일치하지 않는 월이 있습니다\. \(1월 · \+300,000원\)/)).toBeTruthy();
    expect(screen.getByRole('img', { name: '전년 대비 누적 지출 추이 그래프' })).toBeTruthy();
    expect(screen.getByText('연간 예산 대비 소진율')).toBeTruthy();
    expect(screen.getByText('분류별 내역')).toBeTruthy();
    expect(screen.getByText('연간 수입 · 공제')).toBeTruthy();
    expect(screen.getAllByText('근로소득').length).toBeGreaterThan(0);
  });
});
