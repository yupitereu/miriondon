import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';

import { invalidateExpenseRelatedQueries } from './expenseQueries';

import { assetsOverviewQueryKey, assetStatesQueryKey } from '@/entities/asset';

vi.mock('@/shared/api', () => ({ apiClient: {} }));

it('removes stale inactive ledger pages, refetches active data and preserves other ledgers', async () => {
  const client = new QueryClient();
  const active = ['ledgers', 'a', 'funds', 2026, 12];
  const activeAssetStates = assetStatesQueryKey('a');
  const other = ['ledgers', 'b', 'funds', 2026, 12];
  const inactive = [assetsOverviewQueryKey('a'), ...['installments', 'expenses', 'settlement', 'receivables'].map((scope) => ['ledgers', 'a', scope, 2027, 1])];
  for (const key of [...inactive, active, activeAssetStates, other]) client.setQueryData(key, 1);
  const observer = new QueryObserver(client, { queryKey: active, queryFn: async () => 2, staleTime: Infinity });
  const assetObserver = new QueryObserver(client, { queryKey: activeAssetStates, queryFn: async () => 3, staleTime: Infinity });
  const unsubscribe = observer.subscribe(() => {});
  const unsubscribeAssets = assetObserver.subscribe(() => {});
  await invalidateExpenseRelatedQueries(client, 'a');
  expect(client.getQueryData(active)).toBe(2);
  expect(client.getQueryData(activeAssetStates)).toBe(3);
  expect(client.getQueryData(other)).toBe(1);
  for (const key of inactive) expect(client.getQueryData(key)).toBeUndefined();
  unsubscribe();
  unsubscribeAssets();
  client.clear();
});
