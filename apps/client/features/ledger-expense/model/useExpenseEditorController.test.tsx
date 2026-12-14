import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ExpenseFormOverlayProps } from '../ui/ExpenseFormOverlay';

import { useExpenseEditorController } from './useExpenseEditorController';

import type { AssetStates } from '@/entities/asset';
import type {
  ExpenseAccountOptionDto,
  ExpenseCardOptionDto,
  ExpenseCategoryOptionDto,
  ExpenseMemberOptionDto,
  ExpenseOccurrenceRecordDto,
  ExpensesMonthlyResponseDto
} from '@/shared/types';

const mockUpdateExpense = vi.fn();
const mockCreateExpense = vi.fn();
const mockDeleteExpense = vi.fn();
const mockAlert = vi.fn();
const mockConfirm = vi.fn();
const mockToast = vi.fn();

vi.mock('../api/expenseQueries', () => ({
  updateExpenseRequest: (...args: unknown[]) => mockUpdateExpense(...args),
  createExpenseRequest: (...args: unknown[]) => mockCreateExpense(...args),
  deleteExpenseRequest: (...args: unknown[]) => mockDeleteExpense(...args)
}));

vi.mock('@repo/ui-composition', async () => {
  const actual = await vi.importActual<typeof import('@repo/ui-composition')>('@repo/ui-composition');
  return {
    ...actual,
    dialog: {
      alert: (...args: unknown[]) => mockAlert(...args),
      confirm: (...args: unknown[]) => mockConfirm(...args)
    },
    toast: (...args: unknown[]) => mockToast(...args)
  };
});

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
  mockUpdateExpense.mockReset();
  mockCreateExpense.mockReset();
  mockDeleteExpense.mockReset();
  mockAlert.mockReset();
  mockConfirm.mockReset();
  mockToast.mockReset();
});

const cards: ExpenseCardOptionDto[] = [
  {
    id: 'card-1',
    displayName: '테스트 카드',
    lastFour: '1234',
    cardType: 'credit',
    ownerMemberId: 'member-1',
    paymentAssetId: 'asset-pay',
    fundingAssetId: 'asset-fund',
    performanceRuleConfirmed: true,
    hasPerformanceCondition: true,
    exclusionText: null,
    installmentRule: 'first_month_total',
    status: 'active'
  }
];

const accounts: ExpenseAccountOptionDto[] = [
  { id: 'asset-fund', name: '생활비 통장', kind: 'asset', subtype: 'bank_account', status: 'active', valuationMode: 'manual', ownerMemberId: 'member-1' },
  { id: 'asset-pay', name: '카드 결제 계좌', kind: 'asset', subtype: 'bank_account', status: 'active', valuationMode: 'manual', ownerMemberId: 'member-1' }
];

const categories: ExpenseCategoryOptionDto[] = [{ id: 'cat-1', name: '생활', iconKey: 'home', color: 1, status: 'active', isSavings: false }];
const members: ExpenseMemberOptionDto[] = [{ id: 'member-1', taxProfile: null }];
const memberNamesById = new Map([['member-1', '한민구']]);
const expenseMeta: ExpensesMonthlyResponseDto = {
  ledgerId: 'ledger-1',
  year: 2026,
  month: 12,
  role: 'owner',
  myMemberId: 'member-1',
  taxRecordingEnabled: false,
  activeInstallmentCount: 1,
  categories,
  members,
  cards,
  accounts,
  expenses: []
};
const assetStates: AssetStates = {
  'asset-fund': { id: 'asset-fund', balance: '500000', quantity: null, quantityUnit: null, version: '1' },
  'asset-pay': { id: 'asset-pay', balance: '100000', quantity: null, quantityUnit: null, version: '2' }
};

const makeRecord = (overrides: Partial<ExpenseOccurrenceRecordDto> = {}): ExpenseOccurrenceRecordDto => ({
  id: 'occ-1',
  expenseId: 'exp-1',
  version: '1',
  expenseVersion: '1',
  sourceKind: 'manual',
  sourceRuleId: null,
  cardId: 'card-1',
  assetId: null,
  ownerMemberId: 'member-1',
  userMemberId: 'member-1',
  transactionDate: '2026-12-13',
  budgetMonth: '2026-12',
  scheduledOn: null,
  merchant: '노트북 할부',
  memo: null,
  approvedAmount: '300000',
  cardDiscount: '0',
  discountPerformanceRule: null,
  cardPoints: null,
  installmentKind: 'interest_free',
  installmentTotalCount: 3,
  installmentNo: 1,
  installmentInitialNo: 1,
  installmentPrincipal: '100000',
  installmentFee: '0',
  payableAmount: '100000',
  installmentFixedPrincipalSum: '0',
  installmentRemainingEditableCount: 3,
  hasLockedSiblingRounds: false,
  status: 'pending',
  fundingAssetId: 'asset-fund',
  paymentAssetId: 'asset-pay',
  performanceState: 'included',
  splits: [{ id: 's-1', categoryId: 'cat-1', grossAmount: '100000', discountAmount: '0', feeAmount: '0', receivableShare: '0', taxFacts: null }],
  recoveries: [],
  ...overrides
});

const MockFormOverlay = ({ open, draft, onSave, onDelete }: ExpenseFormOverlayProps) => {
  if (!open) return null;
  return (
    <div data-testid="mock-form">
      <button
        type="button"
        onClick={() =>
          void onSave({
            ...draft,
            installmentPrincipal: 120000,
            splits: [{ ...draft.splits[0]!, amount: 120000 }]
          }).catch(() => {})
        }
      >
        원금 12만원 저장
      </button>
      <button
        type="button"
        onClick={() =>
          void onSave({
            ...draft,
            paymentStatus: '납부 대기'
          }).catch(() => {})
        }
      >
        납부 대기로 저장
      </button>
      <button type="button" onClick={() => void onDelete?.(draft)}>
        삭제 시도
      </button>
    </div>
  );
};

const TestHarness = ({
  record,
  loadAdjustments = async () => [],
  invalidateAfterMutation = async () => {},
  onResetEditingContext
}: {
  record: ExpenseOccurrenceRecordDto;
  loadAdjustments?: () => Promise<Array<{ assetId: string; sourceAssetId?: string | null; amount: string }>>;
  invalidateAfterMutation?: (ledgerId: string) => Promise<void>;
  onResetEditingContext?: () => void;
}) => {
  const controller = useExpenseEditorController({
    activeLedgerId: 'ledger-1',
    periodMonth: { year: 2026, month: 12 },
    expenseMeta,
    memberNamesById,
    assetStates,
    fixedExpenseRules: [],
    appliedFixedExpenseRuleIds: [],
    findPrevRecord: () => record,
    loadAdjustments,
    invalidateAfterMutation,
    onResetEditingContext,
    FormOverlayComponent: MockFormOverlay
  });

  return (
    <div>
      <button type="button" onClick={() => controller.openEdit(record)}>
        수정 열기
      </button>
      {controller.overlays}
    </div>
  );
};

const renderWithQuery = (ui: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

describe('useExpenseEditorController', () => {
  it('opens BalanceReflectionDialog on pending installment principal edit and submits adjustment reflection (S28)', async () => {
    const invalidateAfterMutation = vi.fn().mockResolvedValue(undefined);
    mockUpdateExpense.mockResolvedValue({ adjustedAccounts: [] });

    renderWithQuery(<TestHarness record={makeRecord({ status: 'pending' })} invalidateAfterMutation={invalidateAfterMutation} />);

    fireEvent.click(screen.getByRole('button', { name: '수정 열기' }));
    fireEvent.click(screen.getByRole('button', { name: '원금 12만원 저장' }));

    expect(await screen.findByText('자산 현황에 어떻게 반영할까요?')).toBeTruthy();
    fireEvent.click(screen.getByText('추후 옮길 준비 금액만 조정'));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mockUpdateExpense).toHaveBeenCalledTimes(1));
    expect(mockUpdateExpense.mock.calls[0]?.[2]).toMatchObject({
      installmentPrincipal: '120000',
      adjustmentReflections: [{ assetId: 'asset-pay', sourceAssetId: 'asset-fund', delta: '20000' }]
    });
    expect(mockUpdateExpense.mock.calls[0]?.[2]?.balanceReflections).toBeUndefined();
    await waitFor(() => expect(invalidateAfterMutation).toHaveBeenCalledWith('ledger-1'));
  });

  it('offsets existing adjustments when transitioning needs_preparation to pending (S29)', async () => {
    mockUpdateExpense.mockResolvedValue({ adjustedAccounts: [] });

    renderWithQuery(
      <TestHarness
        record={makeRecord({ status: 'needs_preparation' })}
        loadAdjustments={async () => [{ assetId: 'asset-pay', sourceAssetId: 'asset-fund', amount: '-20000' }]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '수정 열기' }));
    fireEvent.click(screen.getByRole('button', { name: '납부 대기로 저장' }));

    expect(await screen.findByText('자산 현황에 어떻게 반영할까요?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mockUpdateExpense).toHaveBeenCalledTimes(1));
    expect(mockUpdateExpense.mock.calls[0]?.[2]).toMatchObject({
      status: 'pending',
      balanceReflections: [
        { accountId: 'asset-fund', delta: '-80000', accountVersion: '1' },
        { accountId: 'asset-pay', delta: '80000', accountVersion: '2' }
      ],
      adjustmentReflections: [{ assetId: 'asset-pay', sourceAssetId: 'asset-fund', delta: '20000' }]
    });
  });

  it('resets editing state and alerts on 409 conflict', async () => {
    const onResetEditingContext = vi.fn();
    const invalidateAfterMutation = vi.fn().mockResolvedValue(undefined);
    const conflictError = new AxiosError('Conflict', '409', undefined, undefined, { status: 409 } as never);
    mockUpdateExpense.mockRejectedValue(conflictError);

    renderWithQuery(
      <TestHarness
        record={makeRecord({ status: 'pending' })}
        invalidateAfterMutation={invalidateAfterMutation}
        onResetEditingContext={onResetEditingContext}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '수정 열기' }));
    fireEvent.click(screen.getByRole('button', { name: '원금 12만원 저장' }));

    expect(await screen.findByText('자산 현황에 어떻게 반영할까요?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(mockAlert).toHaveBeenCalledTimes(1));
    expect(onResetEditingContext).toHaveBeenCalled();
    expect(invalidateAfterMutation).toHaveBeenCalledWith('ledger-1');
  });

  it('blocks deletion when status is not needs_preparation', async () => {
    renderWithQuery(<TestHarness record={makeRecord({ status: 'pending' })} />);

    fireEvent.click(screen.getByRole('button', { name: '수정 열기' }));
    fireEvent.click(screen.getByRole('button', { name: '삭제 시도' }));

    await waitFor(() => expect(mockAlert).toHaveBeenCalledWith(expect.objectContaining({ title: '지출 삭제 불가' })));
    expect(mockDeleteExpense).not.toHaveBeenCalled();
  });
});
