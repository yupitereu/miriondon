import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InstallmentsView } from './InstallmentsView';

import type { InstallmentsResponseDto } from '@/shared/types';

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  )
}));

vi.mock('@/widgets/app-shell', () => ({
  AppShell: ({ title, children, overlays }: { title: string; children: ReactNode; overlays?: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      <main>{children}</main>
      {overlays}
    </div>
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

afterEach(cleanup);

const makeRoundRecord = (id: string, status: 'needs_preparation' | 'pending' | 'paid', amount: string, installmentTotalCount: number | null) => ({
  id,
  expenseId: 'exp-1',
  version: '1',
  expenseVersion: '1',
  transactionDate: '2026-11-02',
  budgetMonth: '2026-11',
  scheduledOn: '2026-11-02',
  merchant: '가을 외투',
  memo: '의류 구매',
  approvedAmount: '300000',
  cardDiscount: '0',
  cardPoints: null,
  cardId: 'card-1',
  assetId: null,
  ownerMemberId: 'm-1',
  userMemberId: 'm-1',
  paymentAssetId: 'acc-1',
  fundingAssetId: 'acc-2',
  status,
  sourceKind: 'manual' as const,
  sourceRuleId: null,
  installmentNo: 1,
  installmentTotalCount,
  installmentKind: 'interest_free' as const,
  installmentInitialNo: 1,
  installmentPrincipal: amount,
  installmentFee: '0',
  payableAmount: amount,
  installmentFixedPrincipalSum: '0',
  installmentRemainingEditableCount: 3,
  hasLockedSiblingRounds: false,
  performanceState: 'included',
  splits: [{ id: 's-1', categoryId: 'cat-1', grossAmount: amount, discountAmount: '0', feeAmount: '0', receivableShare: '0', taxFacts: null }],
  recoveries: []
});

const makeInstallmentsData = (): InstallmentsResponseDto => ({
  cardOptions: ['현대카드 ZERO', '국민카드 탄탄대로'],
  plans: [
    {
      id: 'inst-1',
      expenseId: 'exp-1',
      merchant: '가을 외투',
      memo: '겨울 아우터',
      categoryName: '쇼핑',
      paymentMethod: '현대카드 ZERO',
      cardId: 'card-1',
      userMemberId: 'm-1',
      approvalDate: '2026-11-02',
      approvedAmount: '300000',
      cardDiscount: '0',
      installmentKind: 'interest_free',
      totalMonths: 3,
      includeInCardPerformance: true,
      status: 'active',
      isEarlyPaid: false,
      rounds: [
        {
          id: 'occ-1',
          version: '1',
          roundNumber: 1,
          totalMonths: 3,
          isPayoffRound: false,
          yearMonth: '2026.11',
          dateLabel: '11.02',
          dueDate: '2026-11-02',
          basePrincipal: '100000',
          amount: '100000',
          status: 'needs_preparation',
          hasRecovery: false,
          recoveryAmount: '0',
          occurrenceRecord: makeRoundRecord('occ-1', 'needs_preparation', '100000', 3)
        },
        {
          id: 'occ-2',
          version: '1',
          roundNumber: 2,
          totalMonths: 3,
          isPayoffRound: false,
          yearMonth: '2026.12',
          dateLabel: '12.02',
          dueDate: '2026-12-02',
          basePrincipal: '100000',
          amount: '100000',
          status: 'needs_preparation',
          hasRecovery: false,
          recoveryAmount: '0',
          occurrenceRecord: makeRoundRecord('occ-2', 'needs_preparation', '100000', 3)
        },
        {
          id: 'occ-3',
          version: '1',
          roundNumber: 3,
          totalMonths: 3,
          isPayoffRound: false,
          yearMonth: '2027.01',
          dateLabel: '01.02',
          dueDate: '2027-01-02',
          basePrincipal: '100000',
          amount: '100000',
          status: 'needs_preparation',
          hasRecovery: false,
          recoveryAmount: '0',
          occurrenceRecord: makeRoundRecord('occ-3', 'needs_preparation', '100000', 3)
        }
      ]
    },
    {
      id: 'inst-2',
      expenseId: 'exp-2',
      merchant: '스탠딩 데스크',
      memo: '선결제 완료',
      categoryName: '생활',
      paymentMethod: '국민카드 탄탄대로',
      cardId: 'card-2',
      userMemberId: 'm-1',
      approvalDate: '2026-08-10',
      approvedAmount: '450000',
      cardDiscount: '0',
      installmentKind: 'interest_free',
      totalMonths: 3,
      includeInCardPerformance: true,
      status: 'completed',
      isEarlyPaid: true,
      settledNote: '2026.10 선결제 · 300,000원',
      completedDate: '2026-10-12',
      rounds: [
        {
          id: 'occ-p',
          version: '1',
          roundNumber: 2,
          totalMonths: 3,
          roundLabel: '2~3회차 선결제',
          isPayoffRound: true,
          yearMonth: '2026.10',
          dateLabel: '10.12',
          dueDate: '2026-10-12',
          basePrincipal: '300000',
          amount: '300000',
          status: 'paid',
          hasRecovery: false,
          recoveryAmount: '0',
          occurrenceRecord: makeRoundRecord('occ-p', 'paid', '300000', null)
        }
      ]
    }
  ]
});

const baseProps = {
  currentPeriod: { year: 2026, month: 11 },
  ledgers: [{ id: 'ledger-1', name: '우리집', iconKey: 'home' as const, role: '구성원' as const }],
  activeLedgerId: 'ledger-1',
  onLedgerChange: vi.fn(),
  onAddExpense: vi.fn(),
  onEditRound: vi.fn(),
  onConfirmPrepay: vi.fn().mockResolvedValue(undefined),
  onDeletePlan: vi.fn().mockResolvedValue(undefined)
};

describe('InstallmentsView', () => {
  it('renders hero summary, timeline, and switches between active and completed tabs', () => {
    render(<InstallmentsView {...baseProps} data={makeInstallmentsData()} />);

    expect(screen.getAllByText('300,000원').length).toBeGreaterThan(0);
    expect(screen.getAllByText('가을 외투').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('tab', { name: /완료 · 선결제/ }));
    expect(screen.getByText('스탠딩 데스크')).toBeTruthy();
    expect(screen.getAllByText('선결제 완료').length).toBeGreaterThan(0);
  });

  it('expands active plan card and submits partial and full prepay dialog', () => {
    const onConfirmPrepay = vi.fn().mockResolvedValue(undefined);
    render(<InstallmentsView {...baseProps} data={makeInstallmentsData()} onConfirmPrepay={onConfirmPrepay} />);

    const activeList = screen.getByRole('region', { name: '진행 중인 할부 목록' });
    fireEvent.click(within(activeList).getByRole('button', { name: /가을 외투/ }));
    fireEvent.click(within(activeList).getByRole('button', { name: '선결제' }));

    const dialogEl = screen.getByRole('dialog');
    // Uncheck 3rd round to test partial prepayment
    const checkboxes = within(dialogEl).getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(3);
    fireEvent.click(checkboxes[2]!);
    expect(within(dialogEl).getByText(/부분 선결제/)).toBeTruthy();

    fireEvent.click(within(dialogEl).getByRole('button', { name: '선결제' }));

    expect(onConfirmPrepay).toHaveBeenCalledTimes(1);
    expect(onConfirmPrepay.mock.calls[0]?.[0]).toMatchObject({
      installmentId: 'inst-1',
      occurrenceIds: ['occ-1', 'occ-2'],
      payoffAmount: 200000,
      budgetMonth: '2026-11',
      status: 'paid'
    });
  });

  it('calls onEditRound when clicking a round in monthly timeline', () => {
    const onEditRound = vi.fn();
    render(<InstallmentsView {...baseProps} data={makeInstallmentsData()} onEditRound={onEditRound} />);

    const roundBtn = screen.getAllByRole('button', { name: /가을 외투.*1\/3회차/ })[0]!;
    fireEvent.click(roundBtn);
    expect(onEditRound).toHaveBeenCalledTimes(1);
  });
});
