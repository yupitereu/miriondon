import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ReceivablesView } from './ReceivablesView';

import type { LedgerMemberProfileDto, ReceivablesResponseDto } from '@/shared/types';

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

const memberProfiles: LedgerMemberProfileDto[] = [
  { id: 'm-1', name: '영수', email: 'ys@example.com', avatarColor: null, avatarSrc: null, isNonMember: false },
  { id: 'm-2', name: '영숙', email: 'ysk@example.com', avatarColor: null, avatarSrc: null, isNonMember: false }
];

const makeOccurrenceRecord = (id: string, merchant: string, amount: string) => ({
  id,
  expenseId: 'exp-1',
  version: '1',
  expenseVersion: '1',
  transactionDate: '2026-11-02',
  budgetMonth: '2026-11',
  scheduledOn: '2026-11-02',
  merchant,
  memo: null,
  approvedAmount: amount,
  cardDiscount: '0',
  cardPoints: null,
  cardId: 'card-1',
  assetId: null,
  ownerMemberId: 'm-1',
  userMemberId: 'm-1',
  paymentAssetId: 'acc-1',
  fundingAssetId: 'acc-1',
  status: 'pending' as const,
  sourceKind: 'manual' as const,
  sourceRuleId: null,
  installmentNo: null,
  installmentTotalCount: null,
  installmentKind: null,
  installmentInitialNo: null,
  installmentPrincipal: amount,
  installmentFee: '0',
  payableAmount: amount,
  installmentFixedPrincipalSum: '0',
  installmentRemainingEditableCount: 1,
  hasLockedSiblingRounds: false,
  performanceState: 'included',
  splits: [{ id: 's-1', categoryId: 'cat-1', grossAmount: amount, discountAmount: '0', feeAmount: '0', receivableShare: '0', taxFacts: null }],
  recoveries: []
});

const makeReceivablesData = (): ReceivablesResponseDto => ({
  accounts: [
    { id: 'acc-1', name: '쏠편한 입출금', ownerMemberId: 'm-1', isCash: false, subtype: 'bank_account', balance: '1000000', version: '1' },
    { id: 'acc-2', name: 'KB 국민ONE 통장', ownerMemberId: 'm-2', isCash: false, subtype: 'bank_account', balance: '500000', version: '2' }
  ],
  records: [
    {
      id: 'occ-1',
      expenseId: 'exp-1',
      version: '1',
      yearMonth: '2026.11',
      dateLabel: '11.04',
      transactionDate: '2026-11-04',
      merchant: '점심 회식 정산',
      memo: '팀 회식',
      categoryLabel: '식비',
      paymentMethod: '신한카드',
      paymentStatus: 'needs_preparation',
      actualAmount: '96000',
      entries: [
        {
          id: 'rec-1',
          version: '1',
          counterpartyMemberId: null,
          counterpartyName: '광수',
          isMember: false,
          isNonMember: true,
          targetAmount: '48000',
          receivedAmount: '0',
          depositAccountId: 'acc-1',
          depositAccountName: '쏠편한 입출금',
          sourceAccountId: null,
          sourceAccountName: null
        }
      ],
      occurrenceRecord: makeOccurrenceRecord('occ-1', '점심 회식 정산', '96000')
    },
    {
      id: 'occ-2',
      expenseId: 'exp-2',
      version: '1',
      yearMonth: '2026.11',
      dateLabel: '11.02',
      transactionDate: '2026-11-02',
      merchant: '코스트코 장보기',
      memo: '생필품',
      categoryLabel: '생활',
      paymentMethod: '국민카드',
      paymentStatus: 'pending',
      actualAmount: '142000',
      entries: [
        {
          id: 'rec-2',
          version: '2',
          counterpartyMemberId: 'm-2',
          counterpartyName: null,
          isMember: true,
          isNonMember: false,
          targetAmount: '70000',
          receivedAmount: '30000',
          depositAccountId: 'acc-1',
          depositAccountName: '쏠편한 입출금',
          sourceAccountId: 'acc-2',
          sourceAccountName: 'KB 국민ONE 통장'
        }
      ],
      occurrenceRecord: makeOccurrenceRecord('occ-2', '코스트코 장보기', '142000')
    },
    {
      id: 'occ-3',
      expenseId: 'exp-3',
      version: '1',
      yearMonth: '2026.10',
      dateLabel: '10.14',
      transactionDate: '2026-10-14',
      merchant: '야구장 티켓',
      memo: '대리 예매',
      categoryLabel: '기타',
      paymentMethod: '국민카드',
      paymentStatus: 'paid',
      actualAmount: '90000',
      entries: [
        {
          id: 'rec-3',
          version: '1',
          counterpartyMemberId: null,
          counterpartyName: '옥순',
          isMember: false,
          isNonMember: true,
          targetAmount: '60000',
          receivedAmount: '60000',
          depositAccountId: 'acc-1',
          depositAccountName: '쏠편한 입출금',
          sourceAccountId: null,
          sourceAccountName: null
        }
      ],
      occurrenceRecord: makeOccurrenceRecord('occ-3', '야구장 티켓', '90000')
    }
  ]
});

const baseProps = {
  memberProfiles,
  currentPeriod: { year: 2026, month: 11 },
  ledgers: [{ id: 'ledger-1', name: '우리집', iconKey: 'home' as const, role: '구성원' as const }],
  activeLedgerId: 'ledger-1',
  onLedgerChange: vi.fn(),
  onAddExpense: vi.fn(),
  onEditRecord: vi.fn(),
  onConfirmBulkReceive: vi.fn().mockResolvedValue(undefined)
};

describe('ReceivablesView', () => {
  it('renders hero waiting total, partial settlement summary, and switches tabs', () => {
    render(<ReceivablesView {...baseProps} data={makeReceivablesData()} />);

    // 48,000 + (70,000 - 30,000) = 88,000원
    expect(screen.getAllByText('88,000원').length).toBeGreaterThan(0);
    expect(screen.getAllByText('30,000원').length).toBeGreaterThan(0);
    expect(screen.getAllByText('점심 회식 정산').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('tab', { name: /정산 완료/ }));
    expect(screen.getAllByText('야구장 티켓').length).toBeGreaterThan(0);
  });

  it('opens bulk receive dialog and submits grouped items with optional balance reflections', () => {
    const onConfirmBulkReceive = vi.fn().mockResolvedValue(undefined);
    render(<ReceivablesView {...baseProps} data={makeReceivablesData()} onConfirmBulkReceive={onConfirmBulkReceive} />);

    fireEvent.click(screen.getByRole('button', { name: '회수 완료' }));

    const dialogEl = screen.getByRole('dialog');
    fireEvent.click(within(dialogEl).getByRole('checkbox', { name: /실제 계좌 잔액에 반영하기/ }));
    fireEvent.click(within(dialogEl).getByRole('button', { name: '회수 완료' }));

    expect(onConfirmBulkReceive).toHaveBeenCalledTimes(1);
    const payload = onConfirmBulkReceive.mock.calls[0]?.[0];
    expect(payload.applyToBalance).toBe(true);
    expect(payload.items).toHaveLength(2);
    expect(payload.balanceReflections).toEqual([
      { accountId: 'acc-1', accountVersion: '1', delta: '88000' },
      { accountId: 'acc-2', accountVersion: '2', delta: '-40000' }
    ]);
  });

  it('shows selection count badge when unchecking a waiting record', () => {
    render(<ReceivablesView {...baseProps} data={makeReceivablesData()} />);

    const checkboxes = screen.getAllByLabelText('점심 회식 정산 선택');
    fireEvent.click(checkboxes[0]!);
    expect(screen.getByText('선택 1건 기준')).toBeTruthy();
  });
});
