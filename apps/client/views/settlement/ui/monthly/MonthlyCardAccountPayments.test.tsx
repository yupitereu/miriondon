import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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
        accountPayments={[{ accountId, accountName: '테스트 통장', ownerMemberId: 'member-1', totalDue: 20_000, entries: [], previousMonthUnpaid: 0, previousMonthEntries: [] }]}
        period={{ year: 2026, month: 12 }}
        selectedOwnerMemberIds={null}
      />
    </QueryClientProvider>
  );
  expect(screen.queryByText('납부 예정 총액')).toBeNull();
  expect(screen.queryByText('전월 미납액')).toBeNull();
  expect(screen.getByText('12월 계좌별 납부 예정 금액')).toBeTruthy();
  expect(screen.getByText('12월 납부 예정액')).toBeTruthy();
  expect(screen.getByText('10,000원 부족')).toBeTruthy();

  await act(async () => updateAssetState(queryClient, ledgerId, { id: accountId, balance: '25000', version: '2' }));

  expect(await screen.findByText('25,000원')).toBeTruthy();
  expect(screen.getByText('충분')).toBeTruthy();
  expect(screen.queryByText('10,000원 부족')).toBeNull();
  expect(get).not.toHaveBeenCalled();
});

it('전월 미납액은 따로 표시하고 이번 달 예정액과 합산한 금액으로 부족액을 계산한다', () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
  client.setQueryData(assetStatesQueryKey('ledger-1'), { bank: { id: 'bank', balance: '500000', version: '1' } });
  render(
    <QueryClientProvider client={client}>
      <MonthlyCardAccountPayments
        ledgerId="ledger-1"
        period={{ year: 2027, month: 1 }}
        selectedOwnerMemberIds={null}
        accountPayments={[
          {
            accountId: 'bank',
            accountName: '통장',
            ownerMemberId: 'member-1',
            totalDue: 450000,
            entries: [{ id: 'rent', name: '월세', kind: 'transfer', date: '01.14', amount: 450000 }],
            previousMonthUnpaid: 100000,
            previousMonthEntries: [{ id: 'prev', name: '테스트카드', kind: 'card', date: '12.25', amount: 100000 }]
          }
        ]}
      />
    </QueryClientProvider>
  );
  expect(screen.getByText('납부 예정 총액').nextElementSibling?.textContent).toBe('550,000원');
  expect(screen.getByText('전월 미납액').nextElementSibling?.textContent).toBe('100,000원');
  expect(screen.getByText('1월 납부 예정액').nextElementSibling?.textContent).toBe('450,000원');
  expect(screen.getByText('50,000원 부족')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /통장/ }));
  expect(screen.getByText('월세')).toBeTruthy();
  expect(screen.getByText('01.14 · 자동이체')).toBeTruthy();
  expect(screen.getByText('전월 미납 · 12.25 · 카드')).toBeTruthy();
});

it('선택한 구성원이 소유한 계좌만 표시하고 출금 기준을 안내한다', () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(assetStatesQueryKey('ledger'), {});
  const view = (ids: string[]) => (
    <QueryClientProvider client={client}>
      <MonthlyCardAccountPayments
        ledgerId="ledger"
        period={{ year: 2026, month: 12 }}
        selectedOwnerMemberIds={new Set(ids)}
        accountPayments={['A', 'B'].map((id) => ({ accountId: id, accountName: id + ' 통장', ownerMemberId: id, totalDue: 100, entries: [], previousMonthUnpaid: 0, previousMonthEntries: [] }))}
      />
    </QueryClientProvider>
  );
  const { rerender } = render(view(['B']));
  expect(screen.getByText('선택한 구성원 소유의 계좌에서 출금될 금액이에요.')).toBeTruthy();
  expect(screen.queryByText('A 통장')).toBeNull();
  expect(screen.getByText('B 통장')).toBeTruthy();
  rerender(view(['A', 'B']));
  expect(screen.getByText('A 통장')).toBeTruthy();
  rerender(view(['C']));
  expect(screen.queryByText('12월 계좌별 납부 예정 금액')).toBeNull();
});
