import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { MonthlyCardAccountPayments } from './MonthlyCardAccountPayments';

import { assetStatesQueryKey, updateAssetState } from '@/entities/asset';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/shared/api', () => ({ apiClient: { get } }));

afterEach(cleanup);

it('같은 계좌 캐시의 잔액이 바뀌면 월별 결산이 납부 부족액을 다시 계산한다', async () => {
  const ledgerId = 'ledger-1';
  const accountId = 'account-1';
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
  queryClient.setQueryData(assetStatesQueryKey(ledgerId), {
    [accountId]: { id: accountId, balance: '10000', quantity: null, quantityUnit: null, version: '1' }
  });

  render(
    <QueryClientProvider client={queryClient}>
      <MonthlyCardAccountPayments
        ledgerId={ledgerId}
        accountPayments={[{ accountId, accountName: '테스트 통장', ownerMemberId: 'member-1', totalDue: 20_000, entries: [] }]}
        period={{ year: 2026, month: 12 }}
        selectedOwnerMemberIds={null}
      />
    </QueryClientProvider>
  );
  expect(screen.getByText('10,000원 부족')).toBeTruthy();

  await act(async () => updateAssetState(queryClient, ledgerId, { id: accountId, balance: '25000', version: '2' }));

  expect(await screen.findByText('25,000원')).toBeTruthy();
  expect(screen.getByText('충분')).toBeTruthy();
  expect(screen.queryByText('10,000원 부족')).toBeNull();
  expect(get).not.toHaveBeenCalled();
});
