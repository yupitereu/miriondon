import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/shared/api';
import type { FundAdjustmentResponseDto, FundsMonthlyResponseDto, FundTransitionResponseDto, SaveFundAdjustmentRequest, TransitionFundStatusRequest } from '@/shared/types';

export const ledgerFundsQueryKey = (ledgerId: string) => ['ledgers', ledgerId, 'funds'] as const;
export const monthlyFundsQueryKey = (ledgerId: string, year: number, month: number) => [...ledgerFundsQueryKey(ledgerId), year, month] as const;

export const fetchMonthlyFunds = async (ledgerId: string, year: number, month: number): Promise<FundsMonthlyResponseDto> => {
  const { data } = await apiClient.get<FundsMonthlyResponseDto>(`/ledgers/${ledgerId}/funds`, {
    params: { year, month }
  });
  return data;
};

export const monthlyFundsQueryOptions = (ledgerId: string, year: number, month: number) =>
  queryOptions({
    queryKey: monthlyFundsQueryKey(ledgerId, year, month),
    queryFn: () => fetchMonthlyFunds(ledgerId, year, month)
  });

export const saveFundAdjustmentRequest = async (ledgerId: string, payload: SaveFundAdjustmentRequest): Promise<FundAdjustmentResponseDto> => {
  const { data } = await apiClient.put<FundAdjustmentResponseDto>(`/ledgers/${ledgerId}/funds/adjustments`, payload);
  return data;
};

export const transitionFundStatusRequest = async (ledgerId: string, payload: TransitionFundStatusRequest): Promise<FundTransitionResponseDto> => {
  const { data } = await apiClient.post<FundTransitionResponseDto>(`/ledgers/${ledgerId}/funds/transition`, payload);
  return data;
};
