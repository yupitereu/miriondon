import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ExpenseFormDraft, ResolvedPaymentMethod } from '../model/types';

import { ExpenseFormFields } from './ExpenseFormFields';

import type { ExpenseAccountOptionDto, ExpenseCategoryOptionDto, ExpenseMemberOptionDto } from '@/shared/types';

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

const methods: ResolvedPaymentMethod[] = [
  {
    key: 'card:card-1',
    kind: 'card',
    cardType: 'credit',
    cardId: 'card-1',
    assetId: null,
    ownerMemberId: 'member-1',
    paymentAssetId: 'asset-pay',
    defaultFundingAssetId: 'asset-fund',
    label: '테스트 카드',
    performanceRuleConfirmed: true,
    installmentRule: 'first_month_total'
  }
];

const accounts: ExpenseAccountOptionDto[] = [
  { id: 'asset-fund', name: '생활비 통장', kind: 'asset', subtype: 'bank_account', status: 'active', valuationMode: 'manual', ownerMemberId: 'member-1' },
  { id: 'asset-pay', name: '카드 결제 계좌', kind: 'asset', subtype: 'bank_account', status: 'active', valuationMode: 'manual', ownerMemberId: 'member-1' }
];

const categories: ExpenseCategoryOptionDto[] = [
  { id: 'cat-1', name: '식비', iconKey: 'utensils', color: 1, status: 'active', isSavings: false },
  { id: 'cat-2', name: '생활', iconKey: 'home', color: 2, status: 'active', isSavings: false },
  { id: 'cat-3', name: '쇼핑', iconKey: 'shopping_bag', color: 3, status: 'active', isSavings: false }
];

const members: ExpenseMemberOptionDto[] = [{ id: 'member-1', taxProfile: null }];
const memberNamesById = new Map([['member-1', '한민구']]);

const makeDraft = (overrides: Partial<ExpenseFormDraft> = {}): ExpenseFormDraft => ({
  mode: 'edit',
  id: 'occ-1',
  expenseId: 'exp-1',
  version: '1',
  sourceKind: 'manual',
  sourceRuleId: null,
  viewedMonth: { year: 2026, month: 12 },
  approvedAmount: 300000,
  cardDiscount: 0,
  discountPerformanceRule: null,
  cardPoints: 0,
  splits: [
    { id: 's-1', categoryId: 'cat-1', amount: 50000, discount: 0, installmentFee: 0 },
    { id: 's-2', categoryId: 'cat-2', amount: 30000, discount: 0, installmentFee: 0 },
    { id: 's-3', categoryId: 'cat-3', amount: 20000, discount: 0, installmentFee: 0 }
  ],
  merchant: '할부 테스트',
  memo: '',
  paymentMethodKey: 'card:card-1',
  transactionDate: new Date(2026, 11, 13),
  paymentPlan: 'installment',
  installmentType: 'interest-free',
  installmentMonths: 3,
  installmentRound: 1,
  installmentPrincipal: 100000,
  installmentFee: 0,
  userMemberId: 'member-1',
  paymentStatus: '납부 대기',
  fundingAssetId: 'asset-fund',
  includeInCardPerformance: true,
  recoveries: [],
  ...overrides
});

describe('ExpenseFormFields', () => {
  it('does not render equal-split reset button on installment principal and distributes split amounts evenly on click', () => {
    const onChange = vi.fn();

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={queryClient}>
        <ExpenseFormFields
          ledgerId="ledger-1"
          draft={makeDraft({ installmentPrincipal: 100000 })}
          methods={methods}
          accounts={accounts}
          categories={categories}
          members={members}
          memberNamesById={memberNamesById}
          taxRecordingEnabled={false}
          onChange={onChange}
        />
      </QueryClientProvider>
    );

    expect(screen.queryByRole('button', { name: /균등 분할 \(/ })).toBeNull();

    const distributeBtn = screen.getByRole('button', { name: '금액 균등 분할' });
    fireEvent.click(distributeBtn);

    expect(onChange).toHaveBeenCalledTimes(1);
    const updatedDraft = onChange.mock.calls[0]?.[0] as ExpenseFormDraft;
    expect(updatedDraft.installmentPrincipal).toBe(100000);
    expect(updatedDraft.splits.map((s) => s.amount)).toEqual([33334, 33333, 33333]);
  });
});
