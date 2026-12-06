import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LandingFooter } from './LandingFooter';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/shared/api', () => ({ apiClient: { get } }));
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
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('does not send the user to login when session verification fails with a server error', async () => {
    get.mockRejectedValue(new AxiosError('unavailable', undefined, undefined, undefined, { status: 503, statusText: '', data: {}, headers: {}, config: {} as never }));
    renderFooter();
    expect(await screen.findByRole('button', { name: /무료로 시작하기/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /무료로 시작하기/ })).toBeNull();
  });

  it.each([
    [[], '/onboarding'],
    [[{ id: 'ledger' }], '/settlement/monthly']
  ])('links authenticated users according to their ledgers', async (ledgers, destination) => {
    get.mockImplementation(async (path: string) => (path === '/profile' ? { data: { ledgers } } : { data: { id: 'user' } }));
    renderFooter();
    expect((await screen.findByRole('link', { name: /무료로 시작하기/ })).getAttribute('href')).toBe(destination);
    expect(get).toHaveBeenCalledTimes(2);
  });
});
