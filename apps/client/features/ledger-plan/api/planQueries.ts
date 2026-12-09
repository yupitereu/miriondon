import type { LedgerPlanDto } from '../model/types';

import { apiClient } from '@/shared/api';

export const ledgerPlanQueryKey = (ledgerId: string) => ['ledger-plan', ledgerId] as const;

export const fetchLedgerPlan = async (ledgerId: string) => (await apiClient.get<LedgerPlanDto>(`/ledgers/${ledgerId}/plan`)).data;
