import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LandingFooter } from './LandingFooter';

const { get, setSessionTransition } = vi.hoisted(() => ({ get: vi.fn(), setSessionTransition: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/shared/api', () => ({
  apiClient: { get, post: vi.fn(), delete: vi.fn() },
  setSessionTransition,
  getDemoSession: () => null,
  setDemoSession: vi.fn(),
  clearDemoSession: vi.fn(),
  isDemoMode: () => false
}));
vi.mock('@/shared/ui', () => ({ BrandSymbol: () => null, BrandWordmark: () => null }));
const renderFooter = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LandingFooter />
    </QueryClientProvider>
  );

describe('landing CTA', () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it('links guests to login', async () => {
    get.mockRejectedValue(new AxiosError('unauthorized', undefined, undefined, undefined, { status: 401, statusText: '', data: {}, headers: {}, config: {} as never }));
    renderFooter();
    expect((await screen.findByRole('link', { name: /무료로 시작하기/ })).getAttribute('href')).toBe('/auth');
    expect(screen.getByRole('button', { name: '로그인 없이 체험하기' })).toBeTruthy();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('keeps the start action available when session verification fails with a server error', async () => {
    get.mockRejectedValue(new AxiosError('unavailable', undefined, undefined, undefined, { status: 503, statusText: '', data: {}, headers: {}, config: {} as never }));
    renderFooter();
    expect((await screen.findByRole('link', { name: /무료로 시작하기/ })).getAttribute('href')).toBe('/auth');
  });

  it.each([
    [[], '/onboarding'],
    [[{ id: 'ledger' }], '/settlement/monthly']
  ])('links authenticated users according to their ledgers', async (ledgers, destination) => {
    get.mockImplementation(async (path: string) => (path === '/profile' ? { data: { ledgers } } : { data: { id: 'user' } }));
    renderFooter();
    await waitFor(() => expect(screen.getByRole('link', { name: /내 가계부 작성하기/ }).getAttribute('href')).toBe(destination));
    expect(screen.queryByRole('button', { name: '로그인 없이 체험하기' })).toBeNull();
    expect(get).toHaveBeenCalledTimes(2);
  });
});
