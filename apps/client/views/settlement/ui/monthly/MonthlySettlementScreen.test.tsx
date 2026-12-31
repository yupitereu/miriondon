import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { monthlySettlementQueryKey } from '../../model/monthly-settlement-data';

import { MonthlySettlementScreen } from './MonthlySettlementScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('@/widgets/app-shell', () => ({
  AppShell: ({ children, desktopActions }: { children: ReactNode; desktopActions: ReactNode }) => (
    <>
      {desktopActions}
      {children}
    </>
  )
}));
vi.mock('@/entities/ledger', () => ({ CategoryIcon: () => null, useLedgerMemberProfiles: () => ({ data: { profiles: ['A', 'B', 'C', 'D'].map((id) => ({ id, name: id })) } }) }));
vi.mock('@/features/settlement-budget', () => ({
  LedgerMonthPicker: () => null,
  useLedgerMonthPeriod: () => ({ periodMonth: { year: 2026, month: 12 }, ledgerMonthKeysQuery: { data: {} } })
}));
vi.mock('@/features/ledger-income', () => ({ monthlyIncomesQueryOptions: () => ({ queryKey: ['income'], queryFn: vi.fn() }), getIncomeKindLabel: () => '급여' }));
vi.mock('@/features/ledger-expense', () => ({ monthlyExpensesQueryOptions: () => ({ queryKey: ['expenses'], queryFn: vi.fn() }) }));
vi.mock('@/shared/lib', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/shared/lib')>()), useAssistantReview: () => undefined }));
vi.mock('../shared/SettlementShell', () => ({
  useSettlementLedgerShell: () => ({ profile: {}, activeLedgerId: 'ledger' }),
  SettlementModeTabs: () => null,
  getSettlementOwnerFilters: (_id: string, _options: string[], _selected: Set<string>, onChange: (ids: Set<string>) => void) => ({
    desktop: (
      <>
        {['A', 'B', 'C', 'D', 'AB', 'ABCD', ''].map((ids) => (
          <button key={ids} onClick={() => onChange(new Set(ids.split('')))}>
            {ids || '초기화'}
          </button>
        ))}
      </>
    )
  })
}));
vi.mock('../shared/SettlementOnboardingChecklist', () => ({ SettlementOnboardingChecklist: ({ hasCards }: { hasCards: boolean }) => <span>{hasCards ? '카드 등록 완료' : '카드 등록 필요'}</span> }));
vi.mock('./InitialCarryoverEditor', () => ({ InitialCarryoverEditor: () => <button>초기 이월금 수정</button> }));
vi.mock('./MonthlyCardStatusSection', () => ({ MonthlyCardStatusSection: () => null }));
vi.mock('./MonthlySpendingReviewModal', () => ({ MonthlySpendingReviewModal: () => null }));
vi.mock('./MonthlyIncomeSection', () => ({ MonthlyIncomeSection: () => null }));

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount(c = 300, referenceDay = 31) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const series = (consumptionAmount: number, savingAmount = 0) => Array.from({ length: 31 }, (_, i) => ({ day: i + 1, amount: consumptionAmount + savingAmount, consumptionAmount, savingAmount }));
  const bucket = (variableSpent: number, fixedSpent = 0) => ({ fixedSpent, variableSpent, installmentSpent: 0 });
  const category = { budget: 1000, carryOver: 0, defaultBudget: 1000 };
  client.setQueryData(monthlySettlementQueryKey('ledger', 2026, 12), {
    hasMonthBudgets: true,
    activeCategoryCount: 2,
    referenceDay,
    plannedSpent: 0,
    categories: [
      { ...category, id: 'food', name: '식비', nature: 'consumption', spent: 100 + c, spentByMemberId: { A: 100, C: c } },
      { ...category, id: 'save', name: '저축', nature: 'saving', spent: 200, spentByMemberId: { B: 200 } }
    ],
    initialCarryover: { monthId: 'month', categories: [{ id: 'food', name: '식비', amount: 0 }] },
    expenseStructure: { ...bucket(100 + c, 200), byMemberId: { A: bucket(100), B: bucket(0, 200), C: bucket(c) } },
    dailyCumulativeCurrent: series(100 + c, 200),
    dailyCumulativePrevious: series(100, 60),
    dailyCumulativeCurrentByMemberId: { A: series(100), B: series(0, 200).map((point) => (point.day < 24 ? { ...point, amount: 80, savingAmount: 80 } : point)), C: series(c) },
    dailyCumulativePreviousByMemberId: { A: series(30), B: series(0, 60), C: series(70) },
    incomeByMemberId: { A: { net: 1000 }, B: { net: 500 } },
    previousMonthIncomeByMemberId: {},
    previousMonthExpenseByCategoryAndMember: {},
    accountPayments: [],
    cards: [{ ownerMemberId: 'A', issuer: '카드사' }]
  });
  client.setQueryData(['income'], {
    incomes: ['A', 'B'].map((ownerMemberId, i) => ({ id: ownerMemberId, ownerMemberId, sourceRuleId: i ? null : 'rule', payments: [{ amount: i ? '500' : '1000', label: '급여' }], deductions: [] }))
  });
  render(
    <QueryClientProvider client={client}>
      <MonthlySettlementScreen />
    </QueryClientProvider>
  );
  return client;
}
const choose = (id: string) => fireEvent.click(screen.getByText(id));
const chart = () => within(screen.getByRole('img', { name: /누적 지출/ }));

it('전체·개별·복수·전원·해제 시 월 지출, 전월 비교, 이월금과 카드 안내를 함께 전환한다', () => {
  const client = mount();
  expect(chart().getByText('600원')).toBeTruthy();
  expect(screen.getByText('초기 이월금 수정')).toBeTruthy();
  choose('B');
  expect(chart().getByText('200원')).toBeTruthy();
  expect(chart().getByText('60원')).toBeTruthy();
  expect(screen.getByText('+140원')).toBeTruthy();
  expect(screen.getByText('고정 지출 200원')).toBeTruthy();
  expect(screen.getByText('변동 수입 500원')).toBeTruthy();
  expect(screen.queryByText('고정 수입 1,000원')).toBeNull();
  expect(screen.queryByText('초기 이월금 수정')).toBeNull();
  expect(screen.getByText('카드 등록 완료')).toBeTruthy();
  expect(screen.getByText('선택한 구성원의 카드가 없어요.')).toBeTruthy();
  choose('A');
  expect(chart().getByText('100원')).toBeTruthy();
  expect(screen.getByText('고정 수입 1,000원')).toBeTruthy();
  choose('C');
  expect(chart().getByText('300원')).toBeTruthy();
  choose('D');
  expect(screen.queryByRole('img', { name: /누적 지출/ })).toBeNull();
  choose('AB');
  expect(chart().getByText('300원')).toBeTruthy();
  expect(chart().getByText('90원')).toBeTruthy();
  expect(screen.getByText('가계부 전체 지출의 50%를 차지해요.')).toBeTruthy();
  choose('ABCD');
  expect(chart().getByText('600원')).toBeTruthy();
  expect(screen.getByText('초기 이월금 수정')).toBeTruthy();
  choose('A');
  choose('초기화');
  expect(chart().getByText('600원')).toBeTruthy();
  expect(client.isFetching()).toBe(0);
});
it('구성원 복수 선택과 소비성·저축성 필터를 누적선과 전월 비교에 함께 적용한다', () => {
  mount();
  choose('AB');
  for (const [tab, current, prev] of [
    ['소비성', '100원', '30원'],
    ['저축성', '200원', '60원'],
    ['전체', '300원', '90원']
  ] as const) {
    const button = screen.getByRole('tab', { name: tab });
    fireEvent.mouseDown(button, { button: 0 });
    fireEvent.click(button);
    expect(chart().getByText(current)).toBeTruthy();
    expect(chart().getByText(prev)).toBeTruthy();
  }
});
it('음수 순지출이 있으면 양수인 다른 구성원을 선택해도 지출 비중을 표시하지 않는다', () => {
  mount(-20);
  for (const id of ['A', 'C', 'AB']) {
    choose(id);
    if (id === 'C') expect(screen.getByText('변동 지출 −20원')).toBeTruthy();
    expect(screen.queryByText(/가계부 전체 지출의/)).toBeNull();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  }
});

it('월 중에는 선택한 구성원의 기준일까지 확정액과 이후 예정액을 분리한다', () => {
  mount(300, 10);
  choose('B');
  expect(chart().getByText('80원')).toBeTruthy();
  expect(chart().getByText('200원')).toBeTruthy();
  expect(screen.getByText('+20원')).toBeTruthy();
  expect(screen.getByText(/예정 포함.*24일/)).toBeTruthy();
  choose('A');
  expect(chart().queryByText('200원')).toBeNull();
  expect(screen.queryByText(/예정 포함.*24일/)).toBeNull();
});
