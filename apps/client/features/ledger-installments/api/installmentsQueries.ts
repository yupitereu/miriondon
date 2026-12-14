import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/shared/api';
import type { DeleteInstallmentResponseDto, InstallmentsResponseDto, PrepayInstallmentRequest, PrepayInstallmentResponseDto } from '@/shared/types';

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

export const prepayInstallmentRequest = async (ledgerId: string, installmentId: string, payload: PrepayInstallmentRequest): Promise<PrepayInstallmentResponseDto> => {
  const { data } = await apiClient.post<PrepayInstallmentResponseDto>(`/ledgers/${ledgerId}/installments/${installmentId}/prepay`, payload);
  return data;
};

export const deleteInstallmentRequest = async (ledgerId: string, installmentId: string): Promise<DeleteInstallmentResponseDto> => {
  const { data } = await apiClient.delete<DeleteInstallmentResponseDto>(`/ledgers/${ledgerId}/installments/${installmentId}`);
  return data;
};
