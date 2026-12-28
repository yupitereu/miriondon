import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import type { AssetBalanceEditSubmitPayload } from './AssetsDialogs';
import { AssetsScreen } from './AssetsScreen';

import { assetStatesQueryKey, updateAssetState, useAssetStates } from '@/entities/asset';
import type { AssetOverviewItemDto } from '@/shared/types';

const { get, patch, done, openAssistant } = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), done: vi.fn(), openAssistant: vi.fn() }));

vi.mock('@/shared/api', () => ({ apiClient: { get, patch } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/widgets/app-shell', async () => {
  const { createContext, useContext } = await import('react');
  const AssistantContext = createContext<typeof openAssistant | null>(null);
  return {
    AppShell: ({ children, overlays }: { children?: ReactNode; overlays?: ReactNode }) => (
      <AssistantContext value={openAssistant}>
        {children}
        {overlays}
      </AssistantContext>
    ),
    AppShellSpinner: () => null,
    useOpenAssistant: () => useContext(AssistantContext)
  };
});
vi.mock('./AssetsView', async () => {
  const { AppShell } = await import('@/widgets/app-shell');
  return {
    AssetsView: ({
      data,
      onSaveBalance,
      onAddAsset,
      overlays
    }: {
      data: { assets: AssetOverviewItemDto[] };
      onSaveBalance: (payload: AssetBalanceEditSubmitPayload, onDone: () => void) => void;
      onAddAsset: () => void;
      overlays?: ReactNode;
    }) => {
      const account = data.assets[0];
      return (
        <AppShell activeNav="assets" title="자산 현황" overlays={overlays}>
          <button type="button" onClick={onAddAsset}>
            자산 추가
          </button>
          {account ? (
            <button type="button" onClick={() => onSaveBalance({ assetId: account.id, balance: '25000', version: account.version }, done)}>
              잔액 저장 {account.currentValuation}원
            </button>
          ) : null}
        </AppShell>
      );
    }
  };
});

const AccountSubscriber = () => {
  const { data } = useAssetStates('ledger-1');
  const account = data?.['account-1'];
  return <output>{account && `공통 계좌 ${account.balance}원 / 버전 ${account.version}`}</output>;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('잔액 저장 후 다른 구독 화면과 자산 현황을 한 번에 갱신한다', async () => {
  const account = { id: 'account-1', balance: '10000', quantity: null, quantityUnit: null, version: '1' };
  get.mockImplementation(async (path: string) => {
    if (path === '/profile') return { data: { ledgers: [{ id: 'ledger-1', name: '테스트 가계부', icon: 'home' }] } };
    if (path === '/ledgers/ledger-1/assets/state') return { data: [account] };
    if (path === '/ledgers/ledger-1/settings') return { data: { ledger: { id: 'ledger-1', role: 'owner', memberId: 'member-1' }, members: [], outsiders: [], assets: [], cards: [] } };
    return { data: { assets: [{ id: account.id, currentValuation: 1000, version: '0', marketQuote: null }] } };
  });
  patch.mockResolvedValue({ data: { ...account, ok: true, balance: '25000', version: '2' } });
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
  queryClient.setQueryData(assetStatesQueryKey('ledger-2'), { [account.id]: account });

  render(
    <QueryClientProvider client={queryClient}>
      <AssetsScreen />
      <AccountSubscriber />
    </QueryClientProvider>
  );
  fireEvent.click(await screen.findByRole('button', { name: '잔액 저장 10000원' }));

  expect(await screen.findByText('공통 계좌 25000원 / 버전 2')).toBeTruthy();
  expect(screen.getByRole('button', { name: '잔액 저장 25000원' })).toBeTruthy();
  expect(patch).toHaveBeenCalledWith('/ledgers/ledger-1/assets/account-1/balance', { balance: '25000', version: '1' });
  expect(queryClient.getQueryData(assetStatesQueryKey('ledger-2'))).toEqual({ [account.id]: account });
  expect(get.mock.calls.map(([path]) => path).sort()).toEqual([
    '/ledgers/ledger-1/assets',
    '/ledgers/ledger-1/assets/state',
    '/ledgers/ledger-1/member-profiles',
    '/ledgers/ledger-1/settings',
    '/profile'
  ]);
});

it('자산 현황에서 등록 모달을 열면 꿀이 배너를 표시하고 자산 입력 대화로 연결한다', async () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  );
  get.mockImplementation(async (path: string) => {
    if (path === '/profile') return { data: { ledgers: [{ id: 'ledger-1', name: '테스트 가계부', icon: 'home' }] } };
    if (path.endsWith('/assets/state')) return { data: [] };
    if (path.endsWith('/settings')) return { data: { ledger: { id: 'ledger-1', role: 'owner', memberId: 'member-1' }, members: [], outsiders: [], assets: [], cards: [] } };
    return { data: { assets: [], profiles: [] } };
  });

  render(
    <QueryClientProvider client={new QueryClient()}>
      <AssetsScreen />
    </QueryClientProvider>
  );
  fireEvent.click(await screen.findByRole('button', { name: '자산 추가' }));
  fireEvent.click(await screen.findByRole('button', { name: /은행 앱 계좌 목록 캡처나 채팅 한 줄로 자산을 채워요.*꿀이에게 요청/ }));

  expect(openAssistant).toHaveBeenCalledWith('asset');
  expect(screen.queryByRole('dialog', { name: '자산 등록' })).toBeNull();
});

it('이미 반영된 최신 버전을 늦게 도착한 저장 결과가 덮어쓰지 않는다', async () => {
  const queryClient = new QueryClient();
  const key = assetStatesQueryKey('ledger-1');
  const account = { id: 'account-1', balance: '25000', quantity: null, quantityUnit: null, version: '3' };
  queryClient.setQueryData(key, { [account.id]: account });

  await updateAssetState(queryClient, 'ledger-1', { id: account.id, balance: '10000', version: '2' });

  expect(queryClient.getQueryData(key)).toEqual({ [account.id]: account });
});
