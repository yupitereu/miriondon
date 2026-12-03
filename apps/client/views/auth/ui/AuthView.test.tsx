import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthView } from './AuthView';

const { get, replace } = vi.hoisted(() => ({ get: vi.fn(), replace: vi.fn() }));

vi.mock('@/shared/api', () => ({ apiClient: { get } }));
vi.mock('@/shared/ui', () => ({ BrandSymbol: () => null, BrandWordmark: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@repo/ui-composition', () => ({ dialog: { alert: vi.fn() } }));

describe('AuthView session check', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('redirects after the current session is verified', async () => {
    get.mockResolvedValue({ data: { id: 'user', displayName: null } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <AuthView />
      </QueryClientProvider>
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/onboarding'));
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
    expect(screen.getByRole('button', { name: /카카오 로그인/ })).toHaveProperty('disabled', true);
    expect(replace).not.toHaveBeenCalled();

    rejectRequest(new Error('session expired'));
    await waitFor(() => expect(screen.getByRole('button', { name: /카카오 로그인/ })).toHaveProperty('disabled', false));
    expect(replace).not.toHaveBeenCalled();
  });
});
