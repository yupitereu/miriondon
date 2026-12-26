import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useLedgerMonthPeriod } from './use-ledger-month-period';

import { useLedgerSelection } from '@/entities/ledger';

const { mockPush, mockReplace, get, post, toast, confirm, alert } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockReplace: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
  toast: vi.fn(),
  confirm: vi.fn(),
  alert: vi.fn()
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace })
}));
vi.mock('@/shared/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/api')>()),
  apiClient: { get, post }
}));
vi.mock('@repo/ui-composition', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@repo/ui-composition')>()),
  toast,
  dialog: { confirm, alert }
}));

const createWrapper = (queryClient: QueryClient) => {
  const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return Wrapper;
};

describe('useLedgerMonthPeriod', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    useLedgerSelection.setState({ selectedLedgerId: 'ledger-1', selectedPeriod: null });
    window.history.replaceState({}, '', '/expenses');
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it('생성된 월로 변경하면 전역 선택 월과 URL month 쿼리를 함께 갱신한다', async () => {
    get.mockResolvedValue({ data: { createdMonthKeys: ['2026-10', '2026-11'] } });
    window.history.replaceState({}, '', '/expenses?year=2026');

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useLedgerMonthPeriod({ ledgerId: 'ledger-1', initialPeriod: { year: 2026, month: 10 } }), {
      wrapper: createWrapper(queryClient)
    });

    await waitFor(() => expect(result.current.isPeriodPickerDisabled).toBe(false));
    expect(useLedgerSelection.getState().selectedPeriod).toEqual({ year: 2026, month: 10 });

    await act(async () => {
      await result.current.handlePeriodChange({ year: 2026, month: 11 });
    });

    expect(result.current.periodMonth).toEqual({ year: 2026, month: 11 });
    expect(useLedgerSelection.getState().selectedPeriod).toEqual({ year: 2026, month: 11 });
    expect(mockPush).toHaveBeenCalledWith('/expenses?month=2026-11', { scroll: false });
  });

  it('미생성 월로 직접 진입하면 접근 가능한 생성 월로 폴백하고 안내 토스트를 띄운다', async () => {
    get.mockResolvedValue({ data: { createdMonthKeys: ['2026-11'] } });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useLedgerMonthPeriod({ ledgerId: 'ledger-1', initialPeriod: { year: 2026, month: 8 } }), {
      wrapper: createWrapper(queryClient)
    });

    await waitFor(() => expect(result.current.periodMonth).toEqual({ year: 2026, month: 11 }));
    expect(toast).toHaveBeenCalledWith({
      title: '2026년 8월 장부가 아직 생성되지 않았어요',
      description: '2026년 11월로 이동했어요.'
    });
    expect(mockReplace).toHaveBeenCalledWith('/expenses?month=2026-11', { scroll: false });
  });

  it.each([
    { scenario: '인접 미생성 월', initialMonth: 11, existingKeys: ['2026-11'] },
    { scenario: '현재 보고 있는 첫 미생성 월', initialMonth: 12, existingKeys: [] }
  ])('$scenario 장부를 생성하고 월 목록을 갱신한다', async ({ initialMonth, existingKeys }) => {
    vi.useFakeTimers({ shouldAdvanceTime: true }).setSystemTime(new Date('2026-11-15T03:00:00Z'));
    let createdKeys = existingKeys;
    get.mockImplementation(async (path: string) => {
      if (path.endsWith('/settlement/months/preview')) {
        return { data: { previous: true, incomeCount: 1, expenseCount: 2, installmentCount: 0, previewToken: 'token-12' } };
      }
      return { data: { createdMonthKeys: createdKeys } };
    });
    post.mockImplementation(async () => {
      createdKeys = [...existingKeys, '2026-12'];
      return { data: { firstMonthChanged: false } };
    });
    confirm.mockResolvedValue(true);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useLedgerMonthPeriod({ ledgerId: 'ledger-1', initialPeriod: { year: 2026, month: initialMonth } }), {
      wrapper: createWrapper(queryClient)
    });

    await waitFor(() => expect(result.current.isPeriodPickerDisabled).toBe(false));

    await act(async () => {
      await result.current.handlePeriodChange({ year: 2026, month: 12 });
    });

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/expenses?month=2026-12', { scroll: false }));
    expect(result.current.periodMonth).toEqual({ year: 2026, month: 12 });
    expect(post).toHaveBeenCalledWith('/ledgers/ledger-1/settlement/months', { year: 2026, month: 12, previewToken: 'token-12' });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('confirmBeforeChange가 거부하면 월 전환을 중단한다', async () => {
    get.mockResolvedValue({ data: { createdMonthKeys: ['2026-10', '2026-11'] } });
    const confirmBeforeChange = vi.fn().mockResolvedValue(false);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () => useLedgerMonthPeriod({ ledgerId: 'ledger-1', initialPeriod: { year: 2026, month: 10 }, confirmBeforeChange }),
      { wrapper: createWrapper(queryClient) }
    );

    await waitFor(() => expect(result.current.isPeriodPickerDisabled).toBe(false));

    await act(async () => {
      await result.current.handlePeriodChange({ year: 2026, month: 11 });
    });

    expect(confirmBeforeChange).toHaveBeenCalledWith({ year: 2026, month: 11 });
    expect(result.current.periodMonth).toEqual({ year: 2026, month: 10 });
    expect(mockPush).not.toHaveBeenCalled();
  });
});
