import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IncomeView } from './IncomeView';

import type { LedgerSummary } from '@/entities/ledger';
import type { IncomesMonthlyResponseDto, LedgerMemberProfileDto } from '@/shared/types';

vi.mock('next/navigation', () => ({
  usePathname: () => '/income',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() })
}));

const renderWithQuery = (ui: ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['member-profiles', 'ledger-1'], { profiles: MEMBER_PROFILES });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

const SAMPLE_LEDGERS: readonly LedgerSummary[] = [{ id: 'ledger-1', name: '테스트 가계부', iconKey: 'home', role: '소유자' }];
const MEMBER_PROFILES: LedgerMemberProfileDto[] = [
  { id: 'member-1', name: '홍길동', email: '', avatarColor: 'emerald', avatarSrc: null, isNonMember: false },
  { id: 'member-2', name: '김영희', email: '', avatarColor: 'blue', avatarSrc: null, isNonMember: false }
];

const BASE_DATA: IncomesMonthlyResponseDto = {
  ledgerId: 'ledger-1',
  year: 2026,
  month: 11,
  role: 'owner',
  myMemberId: 'member-1',
  taxRecordingEnabled: true,
  members: [
    { id: 'member-1', taxProfile: null },
    { id: 'member-2', taxProfile: null }
  ],
  depositAccounts: [{ id: 'asset-1', name: '생활비 통장', ownerMemberId: 'member-1', subtype: 'bank_account', status: 'active' }],
  relatedAssets: [],
  incomes: [
    {
      id: 'income-1',
      ownerMemberId: 'member-1',
      assetId: 'asset-1',
      incomeType: 'employment',
      title: '11월 급여',
      payer: '(주)테스트컴퍼니',
      paymentDate: '2026-11-10',
      budgetMonth: '2026-11',
      attributionMonth: '2026-11',
      status: 'received',
      recurring: true,
      version: '1',
      payments: [{ id: 'item-1', itemType: 'payment', label: '기본급', amount: '3500000', taxClass: 'taxable', templateCode: 'base-pay' }],
      deductions: [{ id: 'item-2', itemType: 'deduction', label: '소득세', amount: '300000', taxClass: null, templateCode: 'income-tax' }],
      details: { employment: '상용근로' }
    },
    {
      id: 'income-2',
      ownerMemberId: 'member-2',
      assetId: 'asset-1',
      incomeType: 'dividend',
      title: '분기 배당금',
      payer: '테스트증권',
      paymentDate: '2026-11-25',
      budgetMonth: '2026-11',
      attributionMonth: '2026-11',
      status: 'pending',
      recurring: false,
      version: '1',
      payments: [{ id: 'item-3', itemType: 'payment', label: '배당금', amount: '200000', taxClass: 'taxable', templateCode: 'dividend-income' }],
      deductions: [],
      details: null
    }
  ]
};

describe('IncomeView', () => {
  beforeEach(() => {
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

  it('월별 수입 요약과 목록을 렌더링하고 검색 필터가 동작한다', () => {
    const onEditIncome = vi.fn();
    renderWithQuery(
      <IncomeView
        data={BASE_DATA}
        memberProfiles={MEMBER_PROFILES}
        periodMonth={{ year: 2026, month: 11 }}
        onChangePeriodMonth={vi.fn()}
        ledgers={SAMPLE_LEDGERS}
        activeLedgerId="ledger-1"
        onLedgerChange={vi.fn()}
        onAddIncome={vi.fn()}
        onEditIncome={onEditIncome}
        onOpenFixedSettings={vi.fn()}
      />
    );

    expect(screen.getByText('실수령액 합계')).toBeTruthy();
    expect(screen.getByText('3,400,000원')).toBeTruthy();
    expect(screen.getAllByText('11월 급여').length).toBeGreaterThan(0);
    expect(screen.getAllByText('분기 배당금').length).toBeGreaterThan(0);

    const searchInput = screen.getByLabelText('수입 내역 검색');
    fireEvent.change(searchInput, { target: { value: '배당' } });
    expect(screen.queryByText('11월 급여')).toBeNull();
    expect(screen.getAllByText('분기 배당금').length).toBeGreaterThan(0);
    expect(screen.getAllByText('200,000원').length).toBeGreaterThan(0);
  });

  it('고정 수입 아이콘과 지급·공제 요약 수치를 함께 표시한다 (I1, I14, I15)', () => {
    renderWithQuery(
      <IncomeView
        data={BASE_DATA}
        memberProfiles={MEMBER_PROFILES}
        periodMonth={{ year: 2026, month: 11 }}
        onChangePeriodMonth={vi.fn()}
        ledgers={SAMPLE_LEDGERS}
        activeLedgerId="ledger-1"
        onLedgerChange={vi.fn()}
        onAddIncome={vi.fn()}
        onEditIncome={vi.fn()}
        onOpenFixedSettings={vi.fn()}
      />
    );

    expect(screen.getAllByLabelText('고정 수입').length).toBeGreaterThan(0);
    expect(screen.getByText('3,700,000원')).toBeTruthy();
    expect(screen.getByText('300,000원')).toBeTruthy();
  });

  it('수입이 없으면 빈 상태를 표시하고 수입 추가 버튼을 호출한다', () => {
    const onAddIncome = vi.fn();
    renderWithQuery(
      <IncomeView
        data={{ ...BASE_DATA, incomes: [] }}
        memberProfiles={MEMBER_PROFILES}
        periodMonth={{ year: 2026, month: 11 }}
        onChangePeriodMonth={vi.fn()}
        ledgers={SAMPLE_LEDGERS}
        activeLedgerId="ledger-1"
        onLedgerChange={vi.fn()}
        onAddIncome={onAddIncome}
        onEditIncome={vi.fn()}
        onOpenFixedSettings={vi.fn()}
      />
    );

    expect(screen.getByLabelText('월별 수입 요약')).toBeTruthy();
    expect(screen.getByText('이 달에 등록된 수입이 없어요')).toBeTruthy();
    const emptySection = screen.getByLabelText('수입 목록');
    const addButton = emptySection.querySelector('button[class*="bg-income"]') ?? screen.getAllByRole('button', { name: '수입 추가' })[0]!;
    fireEvent.click(addButton);
    expect(onAddIncome).toHaveBeenCalled();
  });
});
