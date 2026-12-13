import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/shared/api';
import type { DeleteInstallmentResponseDto, EarlyPayoffInstallmentRequest, EarlyPayoffResponseDto, InstallmentsResponseDto } from '@/shared/types';

export const ledgerInstallmentsQueryKey = (ledgerId: string) => ['ledgers', ledgerId, 'installments'] as const;

export const fetchInstallments = async (ledgerId: string): Promise<InstallmentsResponseDto> => {
  const { data } = await apiClient.get<InstallmentsResponseDto>(`/ledgers/${ledgerId}/installments`);
  return data;
};

export const installmentsQueryOptions = (ledgerId: string) =>
  queryOptions({
    queryKey: ledgerInstallmentsQueryKey(ledgerId),
    queryFn: () => fetchInstallments(ledgerId)
  });

export const earlyPayoffInstallmentRequest = async (ledgerId: string, installmentId: string, payload: EarlyPayoffInstallmentRequest): Promise<EarlyPayoffResponseDto> => {
  const { data } = await apiClient.post<EarlyPayoffResponseDto>(`/ledgers/${ledgerId}/installments/${installmentId}/early-payoff`, payload);
  return data;
};

export const deleteInstallmentRequest = async (ledgerId: string, installmentId: string): Promise<DeleteInstallmentResponseDto> => {
  const { data } = await apiClient.delete<DeleteInstallmentResponseDto>(`/ledgers/${ledgerId}/installments/${installmentId}`);
  return data;
};
