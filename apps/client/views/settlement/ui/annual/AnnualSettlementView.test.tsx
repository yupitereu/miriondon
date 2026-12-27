import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { annualSettlementQueryKey, type AnnualSettlementData } from '../../model/annual-settlement-data';

import { AnnualSettlementNotice } from './AnnualSettlementNotice';
import { AnnualSettlementScreen } from './AnnualSettlementScreen';
import { AnnualSettlementView } from './AnnualSettlementView';

const { get } = vi.hoisted(() => ({ get: vi.fn(async () => ({ data: { rules: [] } })) }));
vi.mock('@/shared/api', () => ({ apiClient: { get } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('@/entities/ledger', () => ({
  CategoryIcon: () => null,
  ledgerSettingsQueryKey: (id: string) => ['ledger-settings', id],
  useLedgerMemberProfiles: () => ({ data: { profiles: ['m-1', 'm-2', 'm-3'].map((id) => ({ id })) } }),
  useLedgerSelection: { getState: () => ({}) }
}));
vi.mock('../shared/SettlementOnboardingChecklist', () => ({ SettlementOnboardingChecklist: () => null }));
vi.mock('../shared/SettlementShell', () => ({
  useSettlementLedgerShell: () => ({ profile: {}, activeLedgerId: 'test' }),
  SettlementModeTabs: () => null,
  getSettlementOwnerFilters: (_id: string, options: string[], _selected: Set<string>, onChange: (ids: Set<string>) => void) => ({
    desktop: options.map((id, index) => (
      <button key={id} onClick={() => onChange(new Set(options.slice(0, index + 1)))}>
        {id}
      </button>
    ))
  })
}));
vi.mock('@/widgets/app-shell', () => ({
  AppShell: ({ children, desktopActions, topNotice }: { children: ReactNode; desktopActions: ReactNode; topNotice: ReactNode }) => (
    <>
      {desktopActions}
      {topNotice}
      {children}
    </>
  )
}));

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
  previousYearIncomes: [{ month: 1, kind: '근로소득', ownerMemberId: 'm-1', net: 1650000 }],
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

  it('shows shared budget details for all owners and includes transactions from months without a settlement record', () => {
    const data = makeAnnualData();
    data.expenses.push({ month: 3, categoryId: 'cat-1', ownerMemberId: 'm-2', amount: 123000 });

    render(<AnnualSettlementView data={data} selectedOwnerMemberIds={null} />);

    expect(screen.getByText('월별 수입 · 예산 · 지출')).toBeTruthy();
    expect(screen.getByText('예산 (이월 포함)')).toBeTruthy();
    fireEvent.click(screen.getByText('월별 금액 자세히 보기'));
    expect(screen.getAllByText('3월').length).toBeGreaterThan(0);
    expect(screen.getByText('123,000')).toBeTruthy();
  });

  it('limits a single owner to their transactions and removes shared budget presentation', () => {
    const data = makeAnnualData();
    data.expenses.push({ month: 3, categoryId: 'cat-1', ownerMemberId: 'm-2', amount: 123000 });

    render(<AnnualSettlementView data={data} selectedOwnerMemberIds={new Set(['m-2'])} />);

    expect(screen.getByText('월별 수입 · 지출')).toBeTruthy();
    expect(screen.queryByText('예산 (이월 포함)')).toBeNull();
    expect(screen.getByText('연간 지출 비율 (검색 결과)')).toBeTruthy();
    fireEvent.click(screen.getByText('월별 금액 자세히 보기'));
    expect(screen.getAllByText('3월').length).toBeGreaterThan(0);
    expect(screen.getByText('123,000')).toBeTruthy();
    expect(screen.queryByText('800,000')).toBeNull();
  });

  it('keeps prior-year-only categories and compares prior income and expense records independently for multiple owners', () => {
    const data = makeAnnualData();
    data.categories.push({ id: 'cat-3', name: '교통', nature: 'consumption' });
    data.previousYearExpenses.push({ month: 1, categoryId: 'cat-3', ownerMemberId: 'm-2', amount: 240000 });
    data.previousYearIncomes.push({ month: 1, kind: '부수입', ownerMemberId: 'm-2', net: 300000 });

    render(<AnnualSettlementView data={data} selectedOwnerMemberIds={new Set(['m-1', 'm-2'])} />);

    expect(screen.getByText('연간 지출 비율 (검색 결과)')).toBeTruthy();
    expect(screen.getByRole('img', { name: '전년 대비 누적 지출 추이 그래프' })).toBeTruthy();
    expect(screen.getAllByText(/2025년 1~2월 대비/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText('분류별 내역'));
    expect(screen.getAllByText('교통').length).toBeGreaterThan(0);
  });

  it('does not calculate a balance when no cutoff month is recorded and shows an owner-specific empty state', () => {
    const data = makeAnnualData();
    data.remainingAsOfMonth = null;

    render(<AnnualSettlementView data={data} selectedOwnerMemberIds={new Set(['m-3'])} />);

    expect(screen.getAllByText('선택한 구성원의 연간 지출 내역이 없어요.').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '연간 잔액 계산 기준 안내' }));
    expect(screen.getByText('기록된 내역 없음')).toBeTruthy();
  });

  it.each([
    [null, '675,000원'],
    [['m-1'], '600,000원'],
    [['m-2'], '100,000원'],
    [['m-3'], '−25,000원'],
    [['m-1', 'm-2'], '700,000원']
  ] as const)('선택한 구성원 %j 의 수입·공제와 지출만 잔액에 반영한다', (ids, expected) => {
    const data = makeAnnualData();
    data.incomes.push({ ...data.incomes[0]!, id: 'i-2', ownerMemberId: 'm-2', payments: [{ name: '급여', amount: 180000 }], deductions: [{ name: '세금', amount: 30000 }] });
    data.monthlyIncomeTotals[0]!.byMemberId['m-2'] = { payments: 180000, deductions: 30000, net: 150000, paymentCount: 1, deductionCount: 1 };
    data.expenses.push({ month: 1, ownerMemberId: 'm-2', categoryId: 'cat-1', amount: 50000 }, { month: 1, ownerMemberId: 'm-3', categoryId: 'cat-1', amount: 25000 });
    render(<AnnualSettlementView data={data} selectedOwnerMemberIds={ids ? new Set<string>(ids) : null} />);
    const summary = within(screen.getByRole('region', { name: '연간 요약' }));
    expect(summary.getAllByText(expected).length).toBeGreaterThan(0);
    if (ids) expect(summary.queryByText('연간 예산')).toBeNull();
  });

  it('기준월 이후 예정 수입만 있으면 잔액은 미기록이고 미생성 월의 수입은 상세에 남는다', () => {
    const data = makeAnnualData();
    data.createdMonths = [];
    data.budgets = [];
    data.expenses = [];
    data.incomes[0]!.month = 12;
    data.incomes[0]!.status = 'pending';
    data.monthlyIncomeTotals[0]!.month = 12;
    render(<AnnualSettlementView data={data} selectedOwnerMemberIds={new Set(['m-1'])} />);
    fireEvent.click(screen.getByText('월별 금액 자세히 보기'));
    expect(screen.getAllByText('1,800,000').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '연간 잔액 계산 기준 안내' }));
    expect(screen.getByText('기록된 내역 없음')).toBeTruthy();
  });

  it('기준월까지 수입과 지출이 같으면 잔액 0원을 표시한다', () => {
    const data = makeAnnualData();
    data.expenses[0]!.amount = 1400000;
    render(<AnnualSettlementView data={data} selectedOwnerMemberIds={new Set(['m-1'])} />);
    expect(within(screen.getByRole('region', { name: '연간 요약' })).getAllByText('0원').length).toBeGreaterThan(0);
  });

  it.each(['income', 'expense'] as const)('전년 %s 내역만 있으면 해당 카드에만 비교 문구를 표시한다', (kind) => {
    const data = makeAnnualData();
    if (kind === 'income') data.previousYearExpenses = [];
    else data.previousYearIncomes = [];
    render(<AnnualSettlementView data={data} selectedOwnerMemberIds={new Set(['m-1'])} />);
    const income = screen.getByText('연간 수입 · 공제').parentElement;
    const expense = screen.getAllByText('연간 지출').find((node) => node.parentElement?.querySelector('span')?.textContent?.includes('대비'));
    expect(income?.textContent?.includes('대비')).toBe(kind === 'income');
    expect(Boolean(expense)).toBe(kind === 'expense');
  });

  it('전체 → 단독 → 복수 → 전체 전환 시 공동 예산 알림과 고정 지출 조회를 함께 제어한다', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    const data = makeAnnualData();
    data.year = 2100;
    client.setQueryData(annualSettlementQueryKey('test', 2100), data);
    client.setQueryData(['ledger-settings', 'test'], { recurringRules: [] });
    render(
      <QueryClientProvider client={client}>
        <AnnualSettlementScreen initialYear={2100} />
      </QueryClientProvider>
    );
    const notice = /수입과 예산이 일치하지 않는 월/;
    expect(screen.getByText(notice)).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
    for (const member of ['m-1', 'm-2']) {
      fireEvent.click(screen.getByText(member));
      expect(screen.queryByText(notice)).toBeNull();
      await act(() => client.invalidateQueries({ queryKey: ['ledger-settings', 'test'] }));
      expect(get).not.toHaveBeenCalled();
    }
    fireEvent.click(screen.getByText('m-3'));
    expect(screen.getByText(notice)).toBeTruthy();
    expect(get).toHaveBeenCalledExactlyOnceWith('/ledgers/test/settlement/annual/fixed-expenses');
    client.clear();
  });
});
