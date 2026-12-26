import { queryOptions, type QueryClient } from '@tanstack/react-query';

import { assetsOverviewQueryKey, assetStatesQueryKey } from '@/entities/asset';
import { apiClient } from '@/shared/api';
import { trackEvent } from '@/shared/lib';
import type { CreateExpenseRequest, ExpenseDeleteResponseDto, ExpenseMutationResponseDto, ExpensesMonthlyResponseDto, UpdateExpenseRequest } from '@/shared/types';

export const ledgerExpensesQueryKey = (ledgerId: string) => ['ledgers', ledgerId, 'expenses'] as const;
export const monthlyExpensesQueryKey = (ledgerId: string, year: number, month: number) => [...ledgerExpensesQueryKey(ledgerId), year, month] as const;

/** 지출 변경 시 지출·납부·할부·1/N·결산·자산 현황 캐시를 일괄 무효화한다. */
export const invalidateExpenseRelatedQueries = async (queryClient: QueryClient, ledgerId: string) => {
  const keys = [
    ledgerExpensesQueryKey(ledgerId),
    ...['funds', 'installments', 'receivables', 'settlement'].map((scope) => ['ledgers', ledgerId, scope]),
    assetsOverviewQueryKey(ledgerId),
    assetStatesQueryKey(ledgerId)
  ];
  // 비활성 목록은 재진입 시 변경 전 합계를 그리지 않도록 제거하고, 현재 화면만 다시 조회한다.
  await Promise.all(
    keys.map(async (queryKey) => {
      queryClient.removeQueries({ queryKey, type: 'inactive' });
      await queryClient.invalidateQueries({ queryKey });
    })
  );
};

export const fetchMonthlyExpenses = async (ledgerId: string, year: number, month: number): Promise<ExpensesMonthlyResponseDto> => {
  const { data } = await apiClient.get<ExpensesMonthlyResponseDto>(`/ledgers/${ledgerId}/expenses`, {
    params: { year, month }
  });
  return data;
};

export const monthlyExpensesQueryOptions = (ledgerId: string, year: number, month: number) =>
  queryOptions({
    queryKey: monthlyExpensesQueryKey(ledgerId, year, month),
    queryFn: () => fetchMonthlyExpenses(ledgerId, year, month)
  });

export const createExpenseRequest = async (ledgerId: string, payload: CreateExpenseRequest): Promise<ExpenseMutationResponseDto> => {
  const { data } = await apiClient.post<ExpenseMutationResponseDto>(`/ledgers/${ledgerId}/expenses`, payload);
  trackEvent('record_saved', { record_type: 'expense', source: 'manual' });
  return data;
};

export const importExpensesRequest = async (ledgerId: string, items: { id: string; input: CreateExpenseRequest }[]) => {
  await apiClient.post(`/ledgers/${ledgerId}/expenses/import`, { items }, { errorNotice: 'handled' });
  trackEvent('record_saved', { record_type: 'expense', source: 'import', count: items.length });
};

export const updateExpenseRequest = async (ledgerId: string, occurrenceId: string, payload: UpdateExpenseRequest): Promise<ExpenseMutationResponseDto> => {
  const { data } = await apiClient.patch<ExpenseMutationResponseDto>(`/ledgers/${ledgerId}/expenses/${occurrenceId}`, payload);
  return data;
};

export const deleteExpenseRequest = async (ledgerId: string, occurrenceId: string, version: string): Promise<ExpenseDeleteResponseDto> => {
  const { data } = await apiClient.delete<ExpenseDeleteResponseDto>(`/ledgers/${ledgerId}/expenses/${occurrenceId}`, {
    params: { version }
  });
  return data;
};
