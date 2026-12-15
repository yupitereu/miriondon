import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { IncomeScreen } from './IncomeScreen';

import { assetStatesQueryKey, assetsOverviewQueryKey, type AssetStates } from '@/entities/asset';
import type { IncomeEditorProps } from '@/features/ledger-income';
import type { CreateIncomeRequest, IncomeRecordDto, IncomesMonthlyResponseDto } from '@/shared/types';

const { get, patch } = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));

vi.mock('@/shared/api', () => ({ apiClient: { get, patch } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/widgets/app-shell', () => ({ AppShell: () => null, AppShellSpinner: () => null, useOpenAssistant: () => null }));
vi.mock('@/features/settlement-budget', async (original) => ({ ...(await original<typeof import('@/features/settlement-budget')>()), BudgetEditOverlay: () => null }));
vi.mock('./IncomeView', () => ({
  IncomeView: ({ data, onEditIncome, overlays }: { data: IncomesMonthlyResponseDto; onEditIncome: (item: IncomeRecordDto) => void; overlays: React.ReactNode }) => (
    <>
      <button type="button" onClick={() => onEditIncome(data.incomes[0]!)}>
        수입 수정
      </button>
      {overlays}
    </>
  )
}));
vi.mock('@/features/ledger-income', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/ledger-income')>()),
  IncomeEditor: ({ initialDraft, assetStates, onSave }: IncomeEditorProps) => {
    const account = assetStates[initialDraft.accountId]!;
    const payload: CreateIncomeRequest = {
      ownerMemberId: initialDraft.ownerMemberId,
      assetId: account.id,
      incomeType: 'other_receipt',
      title: '테스트 입금',
      payer: '테스트 기관',
      paymentDate: initialDraft.date,
      budgetMonth: initialDraft.month,
      attributionMonth: initialDraft.attributionMonth,
      status: 'received',
      items: [{ itemType: 'payment', label: '입금액', amount: '5000' }]
    };
    return (
      <button
        type="button"
        onClick={() =>
          void onSave(payload, {
            existing: true,
            id: initialDraft.id,
            version: initialDraft.version,
            previousStatus: initialDraft.existingStatus,
            reflectAccountBalance: true,
            balanceAccountVersion: account.version
          })
        }
      >
        입금 반영 {account.balance}원
      </button>
    );
  }
}));

afterEach(cleanup);

it('입금 상태 저장 응답의 계좌 잔액을 공통 자산 캐시에 기록한다', async () => {
  const ledgerId = 'ledger-1';
  const account = { id: 'bank-1', balance: '20000', quantity: null, quantityUnit: null, version: '4' };
  const income: IncomeRecordDto = {
    id: 'income-1',
    ownerMemberId: 'member-1',
    assetId: account.id,
    incomeType: 'other_receipt',
    title: '테스트 입금',
    payer: '테스트 기관',
    paymentDate: '2026-12-01',
    budgetMonth: '2026-12',
    attributionMonth: '2026-12',
    status: 'pending',
    recurring: false,
    version: '1',
    payments: [{ id: 'line-1', itemType: 'payment', label: '입금액', amount: '5000', taxClass: 'non_taxable', templateCode: 'misc-deposit' }],
    deductions: [],
    details: null
  };
  const adjustedAccount = { id: account.id, balance: '25000', version: '5' };
  get.mockImplementation(async (path: string) => {
    if (path === '/profile') return { data: { ledgers: [{ id: ledgerId, name: '테스트 가계부', icon: 'home' }] } };
    if (path.endsWith('/assets/state')) return { data: [account] };
    return { data: { incomes: [income], members: [], depositAccounts: [], relatedAssets: [], recurringRules: [], role: 'owner' } };
  });
  patch.mockResolvedValue({ data: { ok: true, id: income.id, version: '2', affectedMonths: [], adjustedAccount } });

  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
  const overviewKey = assetsOverviewQueryKey(ledgerId);
  queryClient.setQueryData(overviewKey, { assets: [] });
  render(
    <QueryClientProvider client={queryClient}>
      <IncomeScreen />
    </QueryClientProvider>
  );
  fireEvent.click(await screen.findByRole('button', { name: '수입 수정' }));
  fireEvent.click(await screen.findByRole('button', { name: '입금 반영 20000원' }));

  await waitFor(() => {
    expect(queryClient.getQueryData<AssetStates>(assetStatesQueryKey(ledgerId))?.[account.id]).toEqual({ ...account, ...adjustedAccount });
    expect(queryClient.getQueryState(overviewKey)?.isInvalidated).toBe(true);
  });
  expect(patch).toHaveBeenCalledWith(`/ledgers/${ledgerId}/incomes/${income.id}`, expect.objectContaining({ reflectAccountBalance: true, balanceAccountVersion: '4' }));
  expect(get.mock.calls.filter(([path]) => path.endsWith('/assets/state'))).toHaveLength(1);
  expect(get.mock.calls.some(([path]) => path === `/ledgers/${ledgerId}/assets`)).toBe(false);
});
