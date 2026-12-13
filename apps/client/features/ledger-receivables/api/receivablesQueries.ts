import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/shared/api';
import type { BulkReceiveReceivablesRequest, BulkReceiveResponseDto, ReceivablesResponseDto } from '@/shared/types';

export const ledgerReceivablesQueryKey = (ledgerId: string) => ['ledgers', ledgerId, 'receivables'] as const;

export const fetchReceivables = async (ledgerId: string): Promise<ReceivablesResponseDto> => {
  const { data } = await apiClient.get<ReceivablesResponseDto>(`/ledgers/${ledgerId}/receivables`);
  return data;
};

export const receivablesQueryOptions = (ledgerId: string) =>
  queryOptions({
    queryKey: ledgerReceivablesQueryKey(ledgerId),
    queryFn: () => fetchReceivables(ledgerId)
  });

export const bulkReceiveRequest = async (ledgerId: string, payload: BulkReceiveReceivablesRequest): Promise<BulkReceiveResponseDto> => {
  const { data } = await apiClient.post<BulkReceiveResponseDto>(`/ledgers/${ledgerId}/receivables/bulk-receive`, payload);
  return data;
};
