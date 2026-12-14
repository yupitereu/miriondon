import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

import { extractMutatedLedgerId, invalidateLedgerQueriesAcrossTab, setupLedgerTabSync } from './ledgerTabSync';

describe('ledgerTabSync', () => {
  it('extracts ledgerId only for mutating requests under /ledgers/:ledgerId', () => {
    expect(extractMutatedLedgerId('post', '/ledgers/ledger-1/funds/transition', 'http://localhost:8000')).toBe('ledger-1');
    expect(extractMutatedLedgerId('patch', '/ledgers/ledger-2/expenses/occ-1', 'http://localhost:8000')).toBe('ledger-2');
    expect(extractMutatedLedgerId('delete', '/ledgers/ledger-3/installments/inst-1', 'http://localhost:8000')).toBe('ledger-3');
    expect(extractMutatedLedgerId('get', '/ledgers/ledger-1/funds', 'http://localhost:8000')).toBeNull();
    expect(extractMutatedLedgerId('post', '/auth/logout', 'http://localhost:8000')).toBeNull();
  });

  it('invalidates active and removes inactive queries for target ledger across all scopes without touching other ledgers', () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const assetsKey = ['assets', 'overview', 'ledger-1'];
    const fundsKey = ['ledgers', 'ledger-1', 'funds', 2026, 12];
    const otherLedgerKey = ['assets', 'overview', 'ledger-2'];

    const assetsFetcher = vi.fn().mockResolvedValue({ ok: true });
    client.setQueryData(assetsKey, { ok: false });
    client.setQueryData(fundsKey, { ok: false });
    client.setQueryData(otherLedgerKey, { ok: false });

    const observer = new QueryObserver(client, { queryKey: assetsKey, queryFn: assetsFetcher, staleTime: Infinity });
    const unsubscribe = observer.subscribe(() => {});

    invalidateLedgerQueriesAcrossTab(client, 'ledger-1');

    // Inactive ledger-1 query removed, other ledger untouched, active assets query refetched
    expect(client.getQueryData(fundsKey)).toBeUndefined();
    expect(client.getQueryData(otherLedgerKey)).toEqual({ ok: false });
    expect(assetsFetcher).toHaveBeenCalledTimes(1);

    unsubscribe();
    client.clear();
  });

  it('syncs changes between two tabs via BroadcastChannel', async () => {
    const tabA = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tabB = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const assetsFetcherB = vi.fn().mockResolvedValue({ balance: 10000 });
    tabB.setQueryData(['assets', 'overview', 'ledger-1'], { balance: 25000 });
    const observerB = new QueryObserver(tabB, { queryKey: ['assets', 'overview', 'ledger-1'], queryFn: assetsFetcherB, staleTime: Infinity });
    const unsubB = observerB.subscribe(() => {});

    const syncA = setupLedgerTabSync(tabA);
    const syncB = setupLedgerTabSync(tabB);

    syncA.notifyLedgerChanged('ledger-1');

    await vi.waitFor(() => {
      expect(assetsFetcherB).toHaveBeenCalledTimes(1);
    });

    syncA.cleanup();
    syncB.cleanup();
    unsubB();
    tabA.clear();
    tabB.clear();
  });
});
