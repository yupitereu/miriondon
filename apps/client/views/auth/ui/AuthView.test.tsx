import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthView } from './AuthView';

const { get, replace, setSessionTransition } = vi.hoisted(() => ({ get: vi.fn(), replace: vi.fn(), setSessionTransition: vi.fn() }));

vi.mock('@/shared/api', () => ({ apiClient: { get }, setSessionTransition }));
vi.mock('@/shared/ui', () => ({ BrandSymbol: () => null, BrandWordmark: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@repo/ui-composition', () => ({ dialog: { alert: vi.fn() } }));

describe('AuthView session check', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('redirects after the current session is verified', async () => {
    get.mockImplementation(async (path: string) => (path === '/profile' ? { data: { ledgers: [] } } : { data: { id: 'user', displayName: null } }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AuthView />
      </QueryClientProvider>
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/onboarding'));
  });

  it('redirects to monthly settlement when the user has an active ledger', async () => {
    get.mockImplementation(async (path: string) => (path === '/profile' ? { data: { ledgers: [{ id: 'ledger' }] } } : { data: { id: 'user', displayName: null } }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AuthView />
      </QueryClientProvider>
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/settlement/monthly'));
  });

  it('does not redirect when ledger information cannot be loaded', async () => {
    get.mockImplementation(async (path: string) => {
      if (path === '/profile') throw new Error('service unavailable');
      return { data: { id: 'user', displayName: null } };
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AuthView />
      </QueryClientProvider>
    );
    expect(await screen.findByRole('button', { name: '가계부 정보 다시 확인' })).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('does not redirect with a cached profile while checking an expired session', async () => {
    let rejectRequest: (error: Error) => void = () => {};
    get.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectRequest = reject;
      })
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['auth', 'me'], { id: 'old-user', displayName: '이전 사용자' });
    render(
      <QueryClientProvider client={client}>
        <AuthView />
      </QueryClientProvider>
    );

    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: /카카오 로그인/ })).toHaveProperty('disabled', false);
    expect(replace).not.toHaveBeenCalled();

    rejectRequest(new Error('session expired'));
    await waitFor(() => expect(screen.getByRole('button', { name: /카카오 로그인/ })).toHaveProperty('disabled', false));
    expect(replace).not.toHaveBeenCalled();
  });

  it('warms up the API server when session check is skipped and shows loading feedback on click', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const assignMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, assign: assignMock }
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AuthView shouldCheckSession={false} />
      </QueryClientProvider>
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/$/), expect.objectContaining({ method: 'GET', credentials: 'omit' })));

    const loginButton = screen.getByRole('button', { name: /카카오 로그인/ });
    fireEvent.click(loginButton);
    expect(screen.getByRole('button', { name: /카카오로 이동 중/ })).toHaveProperty('disabled', true);
    expect(assignMock).toHaveBeenCalledWith(expect.stringContaining('/auth/kakao/start'));

    vi.unstubAllGlobals();
  });
});
