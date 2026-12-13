import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/shared/api';
import type { CreateExpenseRequest, ExpenseDeleteResponseDto, ExpenseMutationResponseDto, ExpensesMonthlyResponseDto, UpdateExpenseRequest } from '@/shared/types';

export const ledgerExpensesQueryKey = (ledgerId: string) => ['ledgers', ledgerId, 'expenses'] as const;
export const monthlyExpensesQueryKey = (ledgerId: string, year: number, month: number) => [...ledgerExpensesQueryKey(ledgerId), year, month] as const;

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
  return data;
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
