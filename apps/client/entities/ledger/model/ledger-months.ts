'use client';

import { queryOptions, useQuery } from '@tanstack/react-query';

import { apiClient } from '@/shared/api';
import type { LedgerMonthKeysDto } from '@/shared/types';

export const ledgerMonthKeysQueryKey = (ledgerId: string) => ['ledgers', ledgerId, 'months'] as const;

export const ledgerMonthKeysQueryOptions = (ledgerId: string) =>
  queryOptions({
    queryKey: ledgerMonthKeysQueryKey(ledgerId),
    enabled: Boolean(ledgerId),
    queryFn: async () => (await apiClient.get<LedgerMonthKeysDto>(`/ledgers/${ledgerId}/settlement/months`)).data
  });

/** 가계부의 생성월 목록을 공유 캐시에서 읽는다. */
export const useLedgerMonthKeys = (ledgerId: string) => useQuery(ledgerMonthKeysQueryOptions(ledgerId));
