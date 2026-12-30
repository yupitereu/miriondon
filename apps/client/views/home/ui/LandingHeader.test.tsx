import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LandingHeader } from './LandingHeader';

const { get, post, patch, toast, confirm, alert, apiAssetUrl, setSessionTransition } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  toast: vi.fn(),
  confirm: vi.fn(),
  alert: vi.fn(),
  apiAssetUrl: (value: string | null) => value ?? '',
  setSessionTransition: vi.fn()
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/shared/api', () => ({ apiClient: { get, post, patch }, apiAssetUrl, setSessionTransition }));
vi.mock('@/shared/ui', () => ({ BrandSymbol: () => null, BrandWordmark: () => null, useUnsavedChanges: vi.fn() }));
vi.mock('@repo/ui-composition', async (importOriginal) => ({ ...(await importOriginal<typeof import('@repo/ui-composition')>()), toast, dialog: { confirm, alert } }));

describe('landing session controls', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });
  it('opens the signed-in user profile and shows login after logout', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
    });
    get.mockImplementation((path: string) => {
      if (path === '/profile') return Promise.resolve({ data: { avatarColor: 'wine', avatarSrc: null, defaultLedgerId: null, ledgers: [{ id: 'ledger-id', name: '가계부', icon: 'home' }] } });
      if (path === '/profile/tax') return Promise.resolve({ data: { profile: null } });
      return Promise.resolve({ data: { id: 'user', displayName: '사용자', email: null } });
    });
    post.mockResolvedValue({});
    confirm.mockResolvedValue(true);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LandingHeader />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '내 정보' }));
    expect(await screen.findByText('사용자')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '로그아웃' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/logout', undefined, { session: 'optional', errorNotice: 'handled' }));
    expect(await screen.findByRole('link', { name: '로그인' })).toBeTruthy();
    expect(toast).toHaveBeenCalledWith({ title: '로그아웃했어요' });
  });
  it('keeps the business action available while the tax setting saves', async () => {
    get.mockImplementation((path: string) => {
      if (path === '/profile') return Promise.resolve({ data: { avatarColor: 'wine', avatarSrc: null, defaultLedgerId: null, ledgers: [] } });
      if (path === '/profile/tax') return Promise.resolve({ data: { profile: null } });
      return Promise.resolve({ data: { id: 'user', displayName: '사용자', email: null } });
    });
    patch.mockImplementation(() => new Promise(() => {}));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LandingHeader />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '내 정보' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: '근로자' }));
    expect((screen.getByRole('button', { name: '사업자 정보 추가' }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('updates tax settings without refetching the profile or session', async () => {
    get.mockImplementation((path: string) => {
      if (path === '/profile') return Promise.resolve({ data: { avatarColor: 'wine', avatarSrc: null, defaultLedgerId: null, ledgers: [] } });
      if (path === '/profile/tax') return Promise.resolve({ data: { profile: null } });
      return Promise.resolve({ data: { id: 'user', displayName: '사용자', email: null } });
    });
    patch.mockResolvedValue({ data: { ok: true } });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LandingHeader />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '내 정보' }));
    const checkbox = await screen.findByRole('checkbox', { name: '근로자' });
    const callsBefore = get.mock.calls.length;
    fireEvent.click(checkbox);
    expect(checkbox.getAttribute('aria-checked')).toBe('true');
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/profile/tax', { taxStatus: '근로자', businesses: [] }, { errorNotice: 'handled' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '사업자 정보 추가' })).toBeTruthy());
    expect(get.mock.calls.length).toBe(callsBefore);
  });
  it('updates the displayed profile after saving without refetching', async () => {
    get.mockImplementation((path: string) => {
      if (path === '/profile') return Promise.resolve({ data: { avatarColor: 'wine', avatarSrc: null, defaultLedgerId: null, ledgers: [] } });
      if (path === '/profile/tax') return Promise.resolve({ data: { profile: null } });
      return Promise.resolve({ data: { id: 'user', displayName: '사용자', email: 'user@example.com' } });
    });
    patch.mockResolvedValue({ data: { ok: true } });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LandingHeader />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '내 정보' }));
    fireEvent.click(await screen.findByRole('button', { name: '수정' }));
    fireEvent.change(screen.getByLabelText('내 이름'), { target: { value: '새 이름' } });
    const callsBefore = get.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('새 이름')).toBeTruthy();
    expect(get.mock.calls.length).toBe(callsBefore);
  });
  it('renders untrusted profile and business names as text, not markup', async () => {
    const payload = '<img src=x onerror=alert(1)>';
    get.mockImplementation((path: string) => {
      if (path === '/profile') return Promise.resolve({ data: { avatarColor: 'wine', avatarSrc: null, defaultLedgerId: null, ledgers: [] } });
      if (path === '/profile/tax') return Promise.resolve({ data: { profile: { taxStatus: '근로자', businesses: [{ id: 'business', name: payload, active: true }] } } });
      return Promise.resolve({ data: { id: 'user', displayName: payload, email: 'user@example.com' } });
    });
    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LandingHeader />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '내 정보' }));
    expect((await screen.findAllByText(payload)).length).toBeGreaterThan(0);
    expect(container.querySelector('img[src="x"]')).toBeNull();
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });
  it('shows the save failure and restores the prior tax setting', async () => {
    get.mockImplementation((path: string) => {
      if (path === '/profile') return Promise.resolve({ data: { avatarColor: 'wine', avatarSrc: null, defaultLedgerId: null, ledgers: [] } });
      if (path === '/profile/tax') return Promise.resolve({ data: { profile: { taxStatus: '해당 없음', businesses: [] } } });
      return Promise.resolve({ data: { id: 'user', displayName: '사용자', email: null } });
    });
    patch.mockRejectedValue(new Error('network failure'));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LandingHeader />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '내 정보' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: '근로자' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.objectContaining({ title: '저장하지 못했어요' })));
    expect(screen.getByRole('checkbox', { name: '근로자' }).getAttribute('aria-checked')).toBe('false');
  });
  it('formats a business number and rejects an incomplete number', async () => {
    get.mockImplementation((path: string) => {
      if (path === '/profile') return Promise.resolve({ data: { avatarColor: 'wine', avatarSrc: null, defaultLedgerId: null, ledgers: [] } });
      if (path === '/profile/tax') return Promise.resolve({ data: { profile: null } });
      return Promise.resolve({ data: { id: 'user', displayName: '사용자', email: null } });
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LandingHeader />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '내 정보' }));
    fireEvent.click(await screen.findByRole('button', { name: '사업자 정보 추가' }));
    fireEvent.change(screen.getByLabelText('사업자명'), { target: { value: '사업장' } });
    const number = screen.getByLabelText('사업자 번호') as HTMLInputElement;
    fireEvent.change(number, { target: { value: '123456' } });
    expect(number.value).toBe('123-45-6');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining('10자리') }));
    expect(patch).not.toHaveBeenCalled();
    fireEvent.change(number, { target: { value: '1234567890' } });
    expect(number.value).toBe('123-45-67890');
  });
});
