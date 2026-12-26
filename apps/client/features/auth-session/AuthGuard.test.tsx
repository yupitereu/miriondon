import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthGuard } from './index';

const { get, replace } = vi.hoisted(() => ({ get: vi.fn(), replace: vi.fn() }));
vi.mock('@/shared/api', () => ({ apiClient: { get } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

const responseError = (status: number) => new AxiosError('error', undefined, undefined, undefined, { status, statusText: '', data: {}, headers: {}, config: {} as never });
const renderGuard = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthGuard>
        <div>보호된 내용</div>
      </AuthGuard>
    </QueryClientProvider>
  );

describe('AuthGuard', () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it('renders children only after verifying the session', async () => {
    let resolve!: (value: unknown) => void;
    get.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    renderGuard();
    expect(screen.queryByText('보호된 내용')).toBeNull();
    resolve({ data: { id: 'user' } });
    expect(await screen.findByText('보호된 내용')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('redirects a guest to login without showing protected content', async () => {
    get.mockRejectedValue(responseError(401));
    renderGuard();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/auth'));
    expect(screen.queryByText('보호된 내용')).toBeNull();
  });

  it('does not redirect on a server error and permits retry', async () => {
    let authCalls = 0;
    get.mockImplementation(async (path: string) => {
      if (path === '/profile') return { data: { ledgers: [], avatarSrc: null, avatarColor: 'wine' } };
      authCalls += 1;
      if (authCalls === 1) throw responseError(503);
      return { data: { id: 'user' } };
    });
    renderGuard();
    fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('보호된 내용')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('prefetches /profile in parallel with /auth/me when profile cache is empty', async () => {
    get.mockImplementation(async (path: string) =>
      path === '/profile' ? { data: { ledgers: [{ id: 'l-1', name: '가계부', icon: 'home' }], avatarSrc: null, avatarColor: 'wine' } } : { data: { id: 'user' } }
    );
    renderGuard();
    expect(await screen.findByText('보호된 내용')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/auth/me', { session: 'optional' });
    expect(get).toHaveBeenCalledWith('/profile', { session: 'optional' });
  });

  it('keeps rendering protected content during background refetch when session is cached', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(['auth', 'me'], { id: 'user' });
    let resolve!: (value: unknown) => void;
    get.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    render(
      <QueryClientProvider client={queryClient}>
        <AuthGuard>
          <div>보호된 내용</div>
        </AuthGuard>
      </QueryClientProvider>
    );
    expect(screen.getByText('보호된 내용')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    resolve({ data: { id: 'user' } });
  });
});
