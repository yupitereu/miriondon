import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ExpensesView } from './ExpensesView';

import type { ExpensesMonthlyResponseDto, LedgerMemberProfileDto } from '@/shared/types';

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  )
}));

vi.mock('@/widgets/app-shell', () => ({
  AppShell: ({ title, periodControl, children, overlays }: { title: string; periodControl?: ReactNode; children: ReactNode; overlays?: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      <div>{periodControl}</div>
      <main>{children}</main>
      {overlays}
    </div>
  )
}));

vi.mock('@/entities/ledger', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/entities/ledger')>();
  return {
    ...actual,
    CategoryIcon: () => null,
    PaymentMethodIcon: () => null,
    MemberAvatar: ({ memberId }: { memberId: string }) => <span>{memberId === 'm-2' ? '영숙' : '영수'}</span>
  };
});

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

afterEach(cleanup);

const memberProfiles: LedgerMemberProfileDto[] = [
  { id: 'm-1', name: '영수', email: 'ys@example.com', avatarColor: null, avatarSrc: null, isNonMember: false },
  { id: 'm-2', name: '영숙', email: 'ysk@example.com', avatarColor: null, avatarSrc: null, isNonMember: false }
];

const makeData = (overrides?: Partial<ExpensesMonthlyResponseDto>): ExpensesMonthlyResponseDto => ({
  ledgerId: 'ledger-1',
  year: 2026,
  month: 11,
  role: 'owner',
  myMemberId: 'm-1',
  taxRecordingEnabled: false,
  activeInstallmentCount: 2,
  categories: [
    { id: 'cat-food', name: '식비', iconKey: 'utensils', color: 0, status: 'active', isSavings: false },
    { id: 'cat-shop', name: '쇼핑', iconKey: 'shopping-bag', color: 1, status: 'active', isSavings: false },
    { id: 'cat-save', name: '적금', iconKey: 'piggy-bank', color: 2, status: 'active', isSavings: true }
  ],
  members: [
    { id: 'm-1', taxProfile: null },
    { id: 'm-2', taxProfile: null }
  ],
  cards: [
    {
      id: 'card-1',
      displayName: '신한 Deep Dream',
      lastFour: '1234',
      cardType: 'credit',
      ownerMemberId: 'm-1',
      paymentAssetId: 'acc-pay',
      fundingAssetId: 'acc-fund',
      status: 'active',
      installmentRule: 'first_month_total',
      performanceRuleConfirmed: true,
      hasPerformanceCondition: true,
      exclusionText: null
    }
  ],
  accounts: [{ id: 'acc-fund', name: '생활비 통장', ownerMemberId: 'm-1', kind: 'asset', subtype: 'bank_account', valuationMode: 'manual', status: 'active' }],
  expenses: [
    {
      id: 'occ-1',
      expenseId: 'exp-1',
      version: '1',
      expenseVersion: '1',
      transactionDate: '2026-11-04',
      budgetMonth: '2026-11',
      scheduledOn: '2026-11-04',
      merchant: '점심 회식',
      memo: '팀 회식',
      approvedAmount: '96000',
      cardDiscount: '0',
      discountPerformanceRule: null,
      cardPoints: null,
      cardId: 'card-1',
      assetId: null,
      ownerMemberId: 'm-1',
      userMemberId: 'm-1',
      paymentAssetId: 'acc-pay',
      fundingAssetId: 'acc-fund',
      status: 'needs_preparation',
      sourceKind: 'manual',
      sourceRuleId: null,
      installmentNo: null,
      installmentTotalCount: null,
      installmentKind: null,
      installmentInitialNo: null,
      installmentPrincipal: '96000',
      installmentFee: '0',
      payableAmount: '96000',
      installmentFixedPrincipalSum: '0',
      installmentRemainingEditableCount: 1,
      hasLockedSiblingRounds: false,
      performanceState: 'included',
      splits: [{ id: 'sp-1', categoryId: 'cat-food', grossAmount: '96000', discountAmount: '0', feeAmount: '0', receivableShare: '48000', taxFacts: null }],
      recoveries: [{ id: 'rec-1', counterpartyMemberId: null, counterpartyName: '광수', targetAmount: '48000', receivedAmount: '0', depositAccountId: 'acc-fund', version: '1' }]
    },
    {
      id: 'occ-2',
      expenseId: 'exp-2',
      version: '1',
      expenseVersion: '1',
      transactionDate: '2026-11-02',
      budgetMonth: '2026-11',
      scheduledOn: '2026-11-02',
      merchant: '가을 외투',
      memo: null,
      approvedAmount: '300000',
      cardDiscount: '0',
      discountPerformanceRule: null,
      cardPoints: null,
      cardId: 'card-1',
      assetId: null,
      ownerMemberId: 'm-1',
      userMemberId: 'm-2',
      paymentAssetId: 'acc-pay',
      fundingAssetId: 'acc-fund',
      status: 'paid',
      sourceKind: 'manual',
      sourceRuleId: null,
      installmentNo: 1,
      installmentTotalCount: 3,
      installmentKind: 'interest_free',
      installmentInitialNo: 1,
      installmentPrincipal: '100000',
      installmentFee: '0',
      payableAmount: '100000',
      installmentFixedPrincipalSum: '0',
      installmentRemainingEditableCount: 3,
      hasLockedSiblingRounds: false,
      performanceState: 'included',
      splits: [{ id: 'sp-2', categoryId: 'cat-shop', grossAmount: '100000', discountAmount: '0', feeAmount: '0', receivableShare: '0', taxFacts: null }],
      recoveries: []
    },
    {
      id: 'occ-3',
      expenseId: 'exp-3',
      version: '1',
      expenseVersion: '1',
      transactionDate: '2026-11-01',
      budgetMonth: '2026-11',
      scheduledOn: '2026-11-01',
      merchant: '정기 적금',
      memo: '자동이체',
      approvedAmount: '50000',
      cardDiscount: '0',
      discountPerformanceRule: null,
      cardPoints: null,
      cardId: null,
      assetId: 'acc-fund',
      ownerMemberId: 'm-1',
      userMemberId: 'm-1',
      paymentAssetId: 'acc-fund',
      fundingAssetId: null,
      status: 'paid',
      sourceKind: 'recurring',
      sourceRuleId: 'rule-1',
      installmentNo: null,
      installmentTotalCount: null,
      installmentKind: null,
      installmentInitialNo: null,
      installmentPrincipal: '50000',
      installmentFee: '0',
      payableAmount: '50000',
      installmentFixedPrincipalSum: '0',
      installmentRemainingEditableCount: 1,
      hasLockedSiblingRounds: false,
      performanceState: null,
      splits: [{ id: 'sp-3', categoryId: 'cat-save', grossAmount: '50000', discountAmount: '0', feeAmount: '0', receivableShare: '0', taxFacts: null }],
      recoveries: []
    }
  ],
  ...overrides
});

describe('ExpensesView', () => {
  it('calculates hero totals, management card counters/links, and triggers edit/add callbacks', () => {
    const onAddExpense = vi.fn();
    const onEditExpense = vi.fn();

    render(
      <ExpensesView
        data={makeData()}
        memberProfiles={memberProfiles}
        periodMonth={{ year: 2026, month: 11 }}
        onChangePeriodMonth={vi.fn()}
        ledgers={[{ id: 'ledger-1', name: '우리 가계부', iconKey: 'home', role: '소유자' }]}
        activeLedgerId="ledger-1"
        onLedgerChange={vi.fn()}
        onAddExpense={onAddExpense}
        onEditExpense={onEditExpense}
      />
    );

    // 생활비 지출 합계: (96000 - 48000) + 100000 + 50000 = 198,000원 (소비 148,000원 · 저축 50,000원)
    expect(screen.getByText('198,000원')).toBeTruthy();
    expect(screen.getByText('소비성 148,000원 · 저축성 50,000원')).toBeTruthy();

    // 상단 관리 카드 링크 및 요약 수치 확인
    expect(screen.getByRole('link', { name: /납부 관리/ }).getAttribute('href')).toBe('/funds');
    expect(screen.getByRole('link', { name: /할부 현황/ }).getAttribute('href')).toBe('/installments');
    expect(screen.getByRole('link', { name: /1\/N 정산/ }).getAttribute('href')).toBe('/receivables');
    expect(screen.getByRole('link', { name: /고정 지출/ }).getAttribute('href')).toBe('/expenses/fixed');
    expect(screen.getAllByText('준비 필요 1건').length).toBeGreaterThan(0);
    expect(screen.getAllByText('진행중 2건').length).toBeGreaterThan(0);
    expect(screen.getAllByText('48,000원').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText('실결제 96,000원')).toBeNull();
    expect(screen.getAllByText('회수 48,000원')).toHaveLength(2);
    expect(screen.getAllByText('미회수 48,000원').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: '추가' }));
    expect(onAddExpense).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getAllByText('점심 회식')[0]!);
    expect(onEditExpense).toHaveBeenCalledWith(expect.objectContaining({ id: 'occ-1' }));
  });

  it('전액 회수한 일시불은 0원, 회수 대상이 회차 납부액보다 큰 할부는 음수로 표시한다', () => {
    const data = makeData();
    const [purchase, installment] = data.expenses;
    const recovery = purchase!.recoveries[0]!;
    purchase!.recoveries = [{ ...recovery, targetAmount: '96000', receivedAmount: '96000' }];
    installment!.recoveries = [{ ...recovery, id: 'rec-2', targetAmount: '130000', receivedAmount: '120000' }];
    render(
      <ExpensesView
        data={data}
        memberProfiles={memberProfiles}
        periodMonth={{ year: 2026, month: 11 }}
        onChangePeriodMonth={vi.fn()}
        ledgers={[{ id: 'ledger-1', name: '우리 가계부', iconKey: 'home', role: '소유자' }]}
        activeLedgerId="ledger-1"
        onLedgerChange={vi.fn()}
        onAddExpense={vi.fn()}
        onEditExpense={vi.fn()}
      />
    );

    expect(screen.getAllByText('0원').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('회수 96,000원')).toHaveLength(2);
    expect(screen.queryByText('실결제 100,000원')).toBeNull();
    expect(screen.getAllByText('−30,000원')).toHaveLength(2);
    expect(screen.getAllByText('회수 130,000원')).toHaveLength(2);
    expect(screen.getAllByText('미회수 10,000원')).toHaveLength(1);
    expect(screen.getByText('소비성 −30,000원 · 저축성 50,000원')).toBeTruthy();
    expect(screen.getByText('20,000원')).toBeTruthy();
  });

  it('할인과 포인트 적립이 있으면 지출 금액 아래에 바로 표시한다', () => {
    const data = makeData();
    const first = data.expenses[0]!;
    first.cardDiscount = '2000';
    first.cardPoints = '500';
    first.splits = first.splits.map((split, index) => (index === 0 ? { ...split, discountAmount: '2000' } : split));
    render(
      <ExpensesView
        data={data}
        memberProfiles={memberProfiles}
        periodMonth={{ year: 2026, month: 11 }}
        onChangePeriodMonth={vi.fn()}
        ledgers={[{ id: 'ledger-1', name: '우리 가계부', iconKey: 'home', role: '소유자' }]}
        activeLedgerId="ledger-1"
        onLedgerChange={vi.fn()}
        onAddExpense={vi.fn()}
        onEditExpense={vi.fn()}
      />
    );

    expect(screen.getAllByText('할인 2,000원 · 적립 500P')).toHaveLength(2);
  });

  it('filters expenses by search query and resets filters', () => {
    render(
      <ExpensesView
        data={makeData()}
        memberProfiles={memberProfiles}
        periodMonth={{ year: 2026, month: 11 }}
        onChangePeriodMonth={vi.fn()}
        ledgers={[{ id: 'ledger-1', name: '우리 가계부', iconKey: 'home', role: '소유자' }]}
        activeLedgerId="ledger-1"
        onLedgerChange={vi.fn()}
        onAddExpense={vi.fn()}
        onEditExpense={vi.fn()}
      />
    );

    const searchInput = screen.getByLabelText('내역 검색');
    fireEvent.change(searchInput, { target: { value: '외투' } });
    expect(screen.getByText('검색 결과')).toBeTruthy();
    expect(screen.getAllByText('가을 외투').length).toBeGreaterThan(0);
    expect(screen.queryByText('점심 회식')).toBeNull();

    fireEvent.change(searchInput, { target: { value: '없는가맹점' } });
    expect(screen.getByText('조건에 맞는 지출 내역이 없어요.')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: '필터 초기화' })[0]!);
    expect(screen.getAllByText('점심 회식').length).toBeGreaterThan(0);
  });

  it('shows empty state copy when month has no expenses', () => {
    render(
      <ExpensesView
        data={makeData({ expenses: [] })}
        memberProfiles={memberProfiles}
        periodMonth={{ year: 2026, month: 11 }}
        onChangePeriodMonth={vi.fn()}
        ledgers={[{ id: 'ledger-1', name: '우리 가계부', iconKey: 'home', role: '소유자' }]}
        activeLedgerId="ledger-1"
        onLedgerChange={vi.fn()}
        onAddExpense={vi.fn()}
        onEditExpense={vi.fn()}
      />
    );

    expect(screen.getByText('이번 달 지출 내역이 없어요. 지출을 추가하거나 꿀이에게 카드 내역을 첨부해 보세요.')).toBeTruthy();
  });

  it('hides member filter, column, and avatars for a single-member ledger unless a legacy other-member record exists', () => {
    const soleProfiles = [memberProfiles[0]!];
    const baseData = makeData();
    const soleExpense = { ...baseData.expenses[0]!, userMemberId: 'm-1' };

    const { rerender } = render(
      <ExpensesView
        data={makeData({ members: [{ id: 'm-1', taxProfile: null }], expenses: [soleExpense] })}
        memberProfiles={soleProfiles}
        periodMonth={{ year: 2026, month: 11 }}
        onChangePeriodMonth={vi.fn()}
        ledgers={[{ id: 'ledger-1', name: '혼자 가계부', iconKey: 'home', role: '소유자' }]}
        activeLedgerId="ledger-1"
        onLedgerChange={vi.fn()}
        onAddExpense={vi.fn()}
        onEditExpense={vi.fn()}
      />
    );

    expect(screen.queryByRole('columnheader', { name: '실사용자' })).toBeNull();
    expect(screen.queryByRole('button', { name: /실사용자/ })).toBeNull();
    expect(screen.queryByText('영수')).toBeNull();

    rerender(
      <ExpensesView
        data={makeData({ members: [{ id: 'm-1', taxProfile: null }], expenses: [{ ...soleExpense, userMemberId: 'm-2' }] })}
        memberProfiles={soleProfiles}
        periodMonth={{ year: 2026, month: 11 }}
        onChangePeriodMonth={vi.fn()}
        ledgers={[{ id: 'ledger-1', name: '혼자 가계부', iconKey: 'home', role: '소유자' }]}
        activeLedgerId="ledger-1"
        onLedgerChange={vi.fn()}
        onAddExpense={vi.fn()}
        onEditExpense={vi.fn()}
      />
    );

    expect(screen.getByRole('columnheader', { name: '실사용자' })).toBeTruthy();
    expect(screen.getAllByText('영숙').length).toBeGreaterThan(0);
  });
});
