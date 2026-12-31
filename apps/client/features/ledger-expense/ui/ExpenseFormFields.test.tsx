import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildPaymentMethodOptions, toExpenseMutationPayload } from '../model/calculations';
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
  paymentAmount: 300000,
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
  it('계좌 이체의 납부 준비 단계에서만 송금 계좌를 표시하고 결제 계좌와 구분해 저장한다', () => {
    const client = new QueryClient();
    const accountMethods = buildPaymentMethodOptions([], accounts);
    const draft = makeDraft({ mode: 'edit', paymentPlan: 'lump-sum', paymentMethodKey: 'asset:asset-pay', paymentStatus: '납부 준비' });
    const form = (value: ExpenseFormDraft) => (
      <QueryClientProvider client={client}>
        <ExpenseFormFields
          ledgerId="ledger-1"
          draft={value}
          methods={accountMethods}
          accounts={accounts}
          categories={categories}
          members={members}
          memberNamesById={memberNamesById}
          taxRecordingEnabled={false}
          onChange={vi.fn()}
        />
      </QueryClientProvider>
    );
    const { rerender } = render(form(draft));
    expect(screen.getByLabelText('송금 계좌').textContent).toContain('생활비 통장');
    expect(toExpenseMutationPayload(draft, accountMethods, [])).toMatchObject({ assetId: 'asset-pay', fundingAssetId: 'asset-fund', status: 'needs_preparation' });
    rerender(form({ ...draft, paymentStatus: '납부 대기' }));
    expect(screen.queryByLabelText('송금 계좌')).toBeNull();
  });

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

    expect(screen.queryByRole('button', { name: /균등 분할/ })).toBeNull();
  });
});

it('결제 총액을 유지하면서 선불금을 분류에서 제외하고 현금영수증은 세무 정보에서 입력한다', () => {
  const client = new QueryClient();
  const onChange = vi.fn();
  const draft = makeDraft({ paymentPlan: 'lump-sum', paymentAmount: 40680, splits: [{ id: 'food', categoryId: 'cat-1', amount: 40680, discount: 0, installmentFee: 0 }] });
  const form = (value: ExpenseFormDraft, formMembers: ExpenseMemberOptionDto[] = members) => (
    <QueryClientProvider client={client}>
      <ExpenseFormFields
        ledgerId="ledger-1"
        draft={value}
        methods={methods}
        accounts={accounts}
        categories={categories}
        members={formMembers}
        memberNamesById={memberNamesById}
        taxRecordingEnabled
        onChange={onChange}
      />
    </QueryClientProvider>
  );
  const workerMembers: ExpenseMemberOptionDto[] = [{ id: 'member-1', taxProfile: { isWorker: true, isBusiness: false, businesses: [] } }];
  const { rerender } = render(form(draft));
  fireEvent.click(screen.getByRole('button', { name: '선불금·포인트' }));
  const help = screen.getByRole('button', { name: '선불금·포인트 사용 안내' });
  fireEvent.click(help);
  expect(screen.getByText(/카드 승인 금액과 별도로 기록/)).toBeTruthy();
  fireEvent.click(help);
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('선불금·포인트 사용'), { target: { value: '3460' } });
  const next = onChange.mock.lastCall?.[0];
  expect(next).toMatchObject({ paymentAmount: 40680, prepaidAmount: 3460, splits: [{ amount: 40680 }] });
  rerender(form(next));
  expect(screen.getByLabelText('카드 승인 금액')).toBe(screen.getByDisplayValue('40,680'));
  // 결제수단 소유자가 세무 항목 해당없음이면 선불금 현금영수증(세무 정보)을 노출하지 않는다.
  expect(screen.queryByRole('button', { name: /세무 정보/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '할인' }));
  const discountHelp = screen.getByRole('button', { name: '할인 금액 안내' });
  fireEvent.click(discountHelp);
  expect(screen.getByText(/각 분류 금액 비율로 자동 배분/)).toBeTruthy();
  fireEvent.click(discountHelp);
  expect(screen.queryAllByText('실결제 금액')).toHaveLength(0);
  rerender(form({ ...next, cardDiscount: 1000 }));
  expect(screen.getAllByText('실결제 금액')).toHaveLength(1);
  rerender(form(next, workerMembers));
  expect(screen.queryByLabelText('선불금 발급 금액')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /세무 정보/ }));
  expect(screen.queryByLabelText('선불금 발급 금액')).toBeNull();
  rerender(form({ ...next, prepaidReceiptType: '소득공제용' }, workerMembers));
  expect(screen.getByLabelText('선불금 발급 금액')).toBeTruthy();
  fireEvent.click(screen.getAllByRole('button', { name: '닫기' })[0]!);
  expect(onChange.mock.lastCall?.[0]).toMatchObject({ paymentAmount: 40680, prepaidAmount: null, splits: [{ amount: 40680 }] });
});

it('결제 수단 옵션은 가계부 설정 그룹 순서(신용카드 → 체크카드 → 생활 자금 → 저축·투자)로 정렬하고 비활성은 각 그룹 뒤로 보낸다', () => {
  const baseCard = {
    ownerMemberId: 'member-1',
    paymentAssetId: 'asset-pay',
    fundingAssetId: 'asset-fund',
    installmentRule: 'first_month_total' as const,
    performanceRuleConfirmed: true,
    hasPerformanceCondition: false,
    exclusionText: null
  };
  const unorderedCards = [
    { ...baseCard, id: 'd1', displayName: '체크카드1', lastFour: '1111', cardType: 'debit' as const, status: 'active' },
    { ...baseCard, id: 'c-inactive', displayName: '비활성신용', lastFour: '2222', cardType: 'credit' as const, status: 'inactive' },
    { ...baseCard, id: 'c1', displayName: '신용카드1', lastFour: '3333', cardType: 'credit' as const, status: 'active' },
    { ...baseCard, id: 'c2', displayName: '신용카드2', lastFour: '4444', cardType: 'credit' as const, status: 'active' },
    { ...baseCard, id: 'd2', displayName: '체크카드2', lastFour: '5555', cardType: 'debit' as const, status: 'active' }
  ];
  const unorderedAccounts = [
    { id: 'a-sav', name: '파킹통장', ownerMemberId: 'member-1', kind: 'savings_deposit', subtype: 'bank_account', valuationMode: 'manual', status: 'active' },
    { id: 'a-cash-inactive', name: '비활성통장', ownerMemberId: 'member-1', kind: 'cash_account', subtype: 'bank_account', valuationMode: 'manual', status: 'inactive' },
    { id: 'a-cash-1', name: '생활비통장', ownerMemberId: 'member-1', kind: 'cash_account', subtype: 'bank_account', valuationMode: 'manual', status: 'active' },
    { id: 'a-cash-2', name: '현금', ownerMemberId: 'member-1', kind: 'cash_account', subtype: 'cash', valuationMode: 'manual', status: 'active' }
  ];

  const built = buildPaymentMethodOptions(unorderedCards, unorderedAccounts);
  expect(built.map((item) => item.key)).toEqual(['card:c1', 'card:c2', 'card:c-inactive', 'card:d1', 'card:d2', 'asset:a-cash-1', 'asset:a-cash-2', 'asset:a-cash-inactive', 'asset:a-sav']);
});

it('미확정 결제 수단은 일치하는 카드만 기존 순서대로 상단에 추천하고 직접 선택한다', async () => {
  const onChange = vi.fn();
  HTMLElement.prototype.scrollIntoView ??= vi.fn();
  const options = ['1', '2', '3', '4'].map((id) => ({ ...methods[0]!, key: 'card:' + id, cardId: id, label: '카드' + id, ownerMemberId: '' }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ExpenseFormFields
        ledgerId="ledger-1"
        draft={makeDraft({ mode: 'create', sourceKind: 'payment_assist', paymentMethodKey: '', recommendedCardIds: ['4', '2', 'missing'] })}
        methods={options}
        accounts={accounts}
        categories={categories}
        members={members}
        memberNamesById={memberNamesById}
        taxRecordingEnabled={false}
        onChange={onChange}
      />
    </QueryClientProvider>
  );
  const trigger = screen.getByRole('combobox', { name: '결제 수단' });
  expect(trigger.textContent).toContain('결제 수단 선택');
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  const items = await screen.findAllByRole('option');
  expect(items.map((item) => item.textContent)).toEqual(['카드2추천', '카드4추천', '카드1', '카드3']);
  fireEvent.keyDown(items[1]!, { key: 'Enter' });
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ paymentMethodKey: 'card:4' }));
});

it('단일 구성원이면 실사용자 필드를 숨기고, 다중 구성원이거나 과거 타 구성원 기록이면 표시한다', () => {
  const queryClient = new QueryClient();
  const { rerender } = render(
    <QueryClientProvider client={queryClient}>
      <ExpenseFormFields
        ledgerId="ledger-1"
        draft={makeDraft({ userMemberId: 'member-1' })}
        methods={methods}
        accounts={accounts}
        categories={categories}
        members={members}
        memberNamesById={memberNamesById}
        taxRecordingEnabled={false}
        onChange={vi.fn()}
      />
    </QueryClientProvider>
  );

  expect(screen.queryByRole('combobox', { name: '실사용자' })).toBeNull();

  rerender(
    <QueryClientProvider client={queryClient}>
      <ExpenseFormFields
        ledgerId="ledger-1"
        draft={makeDraft({ userMemberId: 'member-2' })}
        methods={methods}
        accounts={accounts}
        categories={categories}
        members={members}
        memberNamesById={memberNamesById}
        taxRecordingEnabled={false}
        onChange={vi.fn()}
      />
    </QueryClientProvider>
  );

  expect(screen.getByRole('combobox', { name: '실사용자' })).toBeTruthy();

  rerender(
    <QueryClientProvider client={queryClient}>
      <ExpenseFormFields
        ledgerId="ledger-1"
        draft={makeDraft({ userMemberId: 'member-1' })}
        methods={methods}
        accounts={accounts}
        categories={categories}
        members={[...members, { id: 'member-2', taxProfile: null }]}
        memberNamesById={new Map([...memberNamesById, ['member-2', '김영희']])}
        taxRecordingEnabled={false}
        onChange={vi.fn()}
      />
    </QueryClientProvider>
  );

  expect(screen.getByRole('combobox', { name: '실사용자' })).toBeTruthy();
});

it('일시불은 분류와 결제 금액을 한 행으로 통합하고, 분류 나누기 시 합계를 자동 계산한다', () => {
  const onChange = vi.fn();
  const queryClient = new QueryClient();
  const singleSplitDraft = makeDraft({
    paymentPlan: 'lump-sum',
    paymentAmount: 15000,
    splits: [{ id: 's-1', categoryId: 'cat-1', amount: 15000, discount: 0, installmentFee: 0 }]
  });

  const { rerender } = render(
    <QueryClientProvider client={queryClient}>
      <ExpenseFormFields
        ledgerId="ledger-1"
        draft={singleSplitDraft}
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

  expect(screen.getByRole('combobox', { name: '분류 1' })).toBeTruthy();
  expect(screen.getByLabelText('결제 금액')).toBe(screen.getByDisplayValue('15,000'));
  expect(screen.queryByText('결제 금액 합계')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: '분류 나누기' }));
  expect(onChange).toHaveBeenCalledTimes(1);
  const splitDraft = onChange.mock.calls[0]![0] as ExpenseFormDraft;
  expect(splitDraft.splits).toHaveLength(2);

  rerender(
    <QueryClientProvider client={queryClient}>
      <ExpenseFormFields
        ledgerId="ledger-1"
        draft={{ ...splitDraft, splits: [splitDraft.splits[0]!, { ...splitDraft.splits[1]!, amount: 5000 }] }}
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

  expect(screen.getByText('결제 금액 합계')).toBeTruthy();
  expect(screen.getAllByText('20,000원').length).toBeGreaterThan(0);
});

it.each(['lump-sum', 'installment'] as const)('할인이 있는 %s 거래에도 하단 반영 미리보기를 표시하지 않는다', (paymentPlan) => {
  const draft = makeDraft({ paymentPlan, cardDiscount: 1000 });

  render(
    <QueryClientProvider client={new QueryClient()}>
      <ExpenseFormFields
        ledgerId="ledger-1"
        draft={draft}
        methods={methods}
        accounts={accounts}
        categories={categories}
        members={members}
        memberNamesById={memberNamesById}
        taxRecordingEnabled={false}
        onChange={vi.fn()}
      />
    </QueryClientProvider>
  );

  expect(screen.queryByRole('heading', { name: '반영 미리보기' })).toBeNull();
});
