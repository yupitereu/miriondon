import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/shared/api';
import { trackEvent } from '@/shared/lib';
import type { CreateIncomeRequest, IncomeDeleteResponseDto, IncomeMutationResponseDto, IncomesMonthlyResponseDto, UpdateIncomeRequest } from '@/shared/types';

export const ledgerIncomesQueryKey = (ledgerId: string) => ['ledgers', ledgerId, 'incomes'] as const;
export const monthlyIncomesQueryKey = (ledgerId: string, year: number, month: number) => [...ledgerIncomesQueryKey(ledgerId), year, month] as const;

export const fetchMonthlyIncomes = async (ledgerId: string, year: number, month: number): Promise<IncomesMonthlyResponseDto> => {
  const { data } = await apiClient.get<IncomesMonthlyResponseDto>(`/ledgers/${ledgerId}/incomes`, {
    params: { year, month }
  });
  return data;
};

export const monthlyIncomesQueryOptions = (ledgerId: string, year: number, month: number) =>
  queryOptions({
    queryKey: monthlyIncomesQueryKey(ledgerId, year, month),
    queryFn: () => fetchMonthlyIncomes(ledgerId, year, month)
  });

export const createIncomeRequest = async (ledgerId: string, payload: CreateIncomeRequest): Promise<IncomeMutationResponseDto> => {
  const { data } = await apiClient.post<IncomeMutationResponseDto>(`/ledgers/${ledgerId}/incomes`, payload);
  trackEvent('record_saved', { record_type: 'income', source: 'manual' });
  return data;
};

export const updateIncomeRequest = async (ledgerId: string, incomeId: string, payload: UpdateIncomeRequest): Promise<IncomeMutationResponseDto> => {
  const { data } = await apiClient.patch<IncomeMutationResponseDto>(`/ledgers/${ledgerId}/incomes/${incomeId}`, payload);
  return data;
};

export const deleteIncomeRequest = async (
  ledgerId: string,
  incomeId: string,
  version: string,
  options?: { reflectAccountBalance?: boolean; balanceAccountVersion?: string }
): Promise<IncomeDeleteResponseDto> => {
  const { data } = await apiClient.delete<IncomeDeleteResponseDto>(`/ledgers/${ledgerId}/incomes/${incomeId}`, {
    params: {
      version,
      ...(options?.reflectAccountBalance ? { reflectAccountBalance: true, balanceAccountVersion: options.balanceAccountVersion } : {})
    }
  });
  return data;
};
