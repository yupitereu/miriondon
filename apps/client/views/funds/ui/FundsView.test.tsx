import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FundsView } from './FundsView';

import type { FundsMonthlyResponseDto } from '@/shared/types';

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

const makeFundsData = (): FundsMonthlyResponseDto => ({
  year: 2026,
  month: 11,
  paymentMethodOptions: ['국민카드 탄탄대로', '신한카드 Deep Dream', '신한 쏠편한 입출금', '현금'],
  accounts: [
    {
      id: 'acc-shinhan',
      name: '신한 주거래 통장',
      isCash: false,
      sameAsLivingBudget: false,
      balance: '120000',
      version: '1',
      adjustment: '0'
    },
    {
      id: 'acc-kb',
      name: 'KB 국민ONE 통장',
      isCash: false,
      sameAsLivingBudget: false,
      balance: '85000',
      version: '2',
      adjustment: '-15000'
    },
    {
      id: 'acc-living',
      name: '신한 쏠편한 입출금',
      isCash: false,
      sameAsLivingBudget: true,
      balance: '2400000',
      version: '3',
      adjustment: '0'
    },
    {
      id: 'acc-cash',
      name: '현금',
      isCash: true,
      sameAsLivingBudget: true,
      balance: '50000',
      version: '1',
      adjustment: '0'
    }
  ],
  sourceAccounts: [
    { id: 'acc-living', name: '신한 쏠편한 입출금', kind: 'cash_account', subtype: 'bank_account', isCash: false, balance: '2400000', version: '3' },
    { id: 'acc-shinhan', name: '신한 주거래 통장', kind: 'cash_account', subtype: 'bank_account', isCash: false, balance: '120000', version: '1' },
    { id: 'acc-kb', name: 'KB 국민ONE 통장', kind: 'cash_account', subtype: 'bank_account', isCash: false, balance: '85000', version: '2' },
    { id: 'acc-cash', name: '현금', kind: 'cash_account', subtype: 'cash', isCash: true, balance: '50000', version: '1' }
  ],
  adjustments: [{ assetId: 'acc-kb', sourceAssetId: 'acc-living', amount: '-15000' }],
  items: [
    {
      id: 'occ-1',
      expenseId: 'exp-1',
      version: '1',
      yearMonth: '2026.11',
      dateLabel: '11.04',
      transactionDate: '2026-11-04',
      merchant: '강남역 점심 회식',
      memo: '팀 회식',
      paymentMethod: '신한카드 Deep Dream',
      cardId: 'card-1',
      paymentAssetId: 'acc-shinhan',
      fundingAssetId: 'acc-living',
      amount: '96000',
      status: 'needs_preparation'
    },
    {
      id: 'occ-2',
      expenseId: 'exp-2',
      version: '1',
      yearMonth: '2026.11',
      dateLabel: '11.02',
      transactionDate: '2026-11-02',
      merchant: '가을 외투 (현대백화점)',
      installmentLabel: '1/3회차',
      memo: '의류 구매',
      paymentMethod: '국민카드 탄탄대로',
      cardId: 'card-2',
      paymentAssetId: 'acc-kb',
      fundingAssetId: 'acc-living',
      amount: '100000',
      status: 'needs_preparation'
    },
    {
      id: 'occ-3',
      expenseId: 'exp-3',
      version: '2',
      yearMonth: '2026.10',
      dateLabel: '10.29',
      transactionDate: '2026-10-29',
      merchant: '전통시장 장보기',
      memo: '지난달 미납',
      paymentMethod: '현금',
      cardId: null,
      paymentAssetId: 'acc-cash',
      fundingAssetId: 'acc-living',
      amount: '25000',
      status: 'needs_preparation'
    },
    {
      id: 'occ-4',
      expenseId: 'exp-4',
      version: '3',
      yearMonth: '2026.11',
      dateLabel: '11.03',
      transactionDate: '2026-11-03',
      merchant: '이마트 성수점',
      memo: '주말 장보기',
      paymentMethod: '국민카드 탄탄대로',
      cardId: 'card-2',
      paymentAssetId: 'acc-kb',
      fundingAssetId: 'acc-living',
      amount: '124000',
      status: 'pending'
    },
    {
      id: 'occ-5',
      expenseId: 'exp-5',
      version: '4',
      yearMonth: '2026.11',
      dateLabel: '11.01',
      transactionDate: '2026-11-01',
      merchant: '넷플릭스 정기구독',
      memo: '월간 구독료',
      paymentMethod: '신한카드 Deep Dream',
      cardId: 'card-1',
      paymentAssetId: 'acc-shinhan',
      fundingAssetId: 'acc-living',
      amount: '17000',
      status: 'paid'
    }
  ]
});

const baseProps = {
  periodMonth: { year: 2026, month: 11 },
  onChangePeriodMonth: vi.fn(),
  defaultPeriodScope: 'all-unpaid' as const,
  ledgers: [{ id: 'ledger-1', name: '우리집', iconKey: 'home' as const, role: '구성원' as const }],
  activeLedgerId: 'ledger-1',
  onLedgerChange: vi.fn(),
  backHref: '/expenses?month=2026-11',
  onSaveAdjustment: vi.fn().mockResolvedValue(undefined),
  onTransitionStatus: vi.fn().mockResolvedValue(undefined)
};

describe('FundsView', () => {
  it('renders hero preparation total with adjustments and switches between status tabs', () => {
    render(<FundsView {...baseProps} data={makeFundsData()} />);

    // 96,000 + (100,000 - 15,000) + 25,000 = 206,000원
    expect(screen.getAllByText('206,000원').length).toBeGreaterThan(0);
    expect(screen.getAllByText('강남역 점심 회식').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('tab', { name: /납부 대기/ }));
    expect(screen.getAllByText('이마트 성수점').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('tab', { name: /납부 완료/ }));
    expect(screen.getAllByText('넷플릭스 정기구독').length).toBeGreaterThan(0);
  });

  it('opens adjustment edit dialog and saves signed adjustment amount', async () => {
    const onSaveAdjustment = vi.fn().mockResolvedValue(undefined);
    render(<FundsView {...baseProps} data={makeFundsData()} onSaveAdjustment={onSaveAdjustment} />);

    const adjustButtons = screen.getAllByRole('button', { name: '신한 쏠편한 입출금 → KB 국민ONE 통장 상세 거래내역 및 조정 금액 수정' });
    fireEvent.click(adjustButtons[0]!);

    const dialogEl = screen.getByRole('dialog');
    const amountInput = within(dialogEl).getByLabelText('조정 금액');
    fireEvent.change(amountInput, { target: { value: '-20000' } });
    fireEvent.change(within(dialogEl).getByLabelText('메모 (선택)'), { target: { value: '취소 환급 반영' } });
    fireEvent.click(within(dialogEl).getByRole('button', { name: '저장' }));

    expect(onSaveAdjustment).toHaveBeenCalledWith('acc-kb', 'acc-living', -20000, '취소 환급 반영');
  });

  it('opens prepare confirm dialog and submits selected items with balance reflections', async () => {
    const onTransitionStatus = vi.fn().mockResolvedValue(undefined);
    render(<FundsView {...baseProps} data={makeFundsData()} onTransitionStatus={onTransitionStatus} />);

    fireEvent.click(screen.getByRole('button', { name: '납부 대기로 변경' }));

    const dialogEl = screen.getByRole('dialog');
    expect(within(dialogEl).getByText('동일 계좌 합산 예상 잔액')).toBeTruthy();

    fireEvent.click(within(dialogEl).getByRole('button', { name: '변경' }));

    expect(onTransitionStatus).toHaveBeenCalledTimes(1);
    const [targetStatus, items, balanceReflections] = onTransitionStatus.mock.calls[0]!;
    expect(targetStatus).toBe('pending');
    expect(items).toEqual([
      { occurrenceId: 'occ-1', version: '1' },
      { occurrenceId: 'occ-2', version: '1' },
      { occurrenceId: 'occ-3', version: '2' }
    ]);
    expect(balanceReflections.length).toBe(4);
  });

  it('filters past-only items and updates selection count badge when unchecking a transaction', () => {
    render(<FundsView {...baseProps} data={makeFundsData()} />);

    const occ1Checkboxes = screen.getAllByLabelText('강남역 점심 회식 선택');
    fireEvent.click(occ1Checkboxes[0]!);
    expect(screen.getByText('선택 2건 기준')).toBeTruthy();
  });
});
