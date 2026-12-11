import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_CREATE_LEDGER_HREF, isRouteActive, resolveActiveNav } from '../model/navigation';

import { AppShell } from './AppShell';

import type { LedgerSummary } from '@/entities/ledger';
import { AUTH_ME_QUERY_KEY, PROFILE_QUERY_KEY } from '@/features/auth-session';

const { mockPathname, mockPush, mockReplace, get, post, patch, toast, confirm, alert } = vi.hoisted(() => ({
  mockPathname: vi.fn<() => string | null>(() => '/settlement'),
  mockPush: vi.fn(),
  mockReplace: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  toast: vi.fn(),
  confirm: vi.fn(),
  alert: vi.fn()
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
  useRouter: () => ({ push: mockPush, replace: mockReplace })
}));
vi.mock('@/shared/api', () => ({ apiClient: { get, post, patch } }));
vi.mock('@repo/ui-composition', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@repo/ui-composition')>()),
  toast,
  dialog: { confirm, alert }
}));

const createTestQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

const renderWithQuery = (ui: ReactElement, queryClient = createTestQueryClient()) => ({
  queryClient,
  ...render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>)
});

const SAMPLE_LEDGERS: readonly LedgerSummary[] = [
  { id: 'ledger-home', name: '우리집 가계부', iconKey: 'home', role: '소유자' },
  { id: 'ledger-trip', name: '제주 여행', iconKey: 'plane', role: '구성원' }
];

const SAMPLE_PROFILE = {
  name: '김나인',
  email: 'nine@example.com'
};

describe('AppShell navigation helpers', () => {
  it('resolves top-level and nested routes to the expected nav key', () => {
    expect(resolveActiveNav('/settlement')).toBe('settlement');
    expect(resolveActiveNav('/expenses')).toBe('expenses');
    expect(resolveActiveNav('/funds')).toBe('expenses');
    expect(resolveActiveNav('/installments')).toBe('expenses');
    expect(resolveActiveNav('/receivables')).toBe('expenses');
    expect(resolveActiveNav('/income')).toBe('income');
    expect(resolveActiveNav('/assets')).toBe('assets');
    expect(resolveActiveNav('/settings')).toBe('settings');
    expect(resolveActiveNav('/settings/assets')).toBe('settings');
    expect(resolveActiveNav(null)).toBe('settlement');
  });

  it('matches exact routes and nested segments only', () => {
    expect(isRouteActive('/settings', '/settings')).toBe(true);
    expect(isRouteActive('/settings/assets', '/settings')).toBe(true);
    expect(isRouteActive('/settings-other', '/settings')).toBe(false);
  });
});

describe('AppShell', () => {
  afterEach(() => {
    cleanup();
    mockPathname.mockReturnValue('/settlement');
    vi.resetAllMocks();
  });

  it('marks the active sub-route with aria-current and renders main slots', () => {
    mockPathname.mockReturnValue('/funds');

    renderWithQuery(
      <AppShell
        title="납부 관리"
        ledgers={SAMPLE_LEDGERS}
        ledgerId="ledger-home"
        profile={SAMPLE_PROFILE}
        topNotice={<div role="status">알림 배너</div>}
        periodControl={<span>2026년 12월</span>}
        actions={<button type="button">일괄 납부</button>}
      >
        <section>납부 본문</section>
      </AppShell>
    );

    expect(screen.getByRole('link', { name: '납부 관리' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: '지출 내역' }).getAttribute('aria-current')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('알림 배너');
    expect(screen.getAllByText('2026년 12월').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: '일괄 납부' }).length).toBeGreaterThan(0);
    expect(screen.getByText('납부 본문')).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });

  it('switches ledgers from the switcher popover and links to create-ledger onboarding', () => {
    const onLedgerChange = vi.fn();

    renderWithQuery(
      <AppShell title="월간 결산" ledgers={SAMPLE_LEDGERS} ledgerId="ledger-home" onLedgerChange={onLedgerChange} profile={null}>
        <div>본문</div>
      </AppShell>
    );

    const switcherButtons = screen.getAllByRole('button', { name: '가계부 변경 (우리집 가계부)' });
    fireEvent.click(switcherButtons[0]!);

    const createLink = screen.getByRole('link', { name: '가계부 추가하기' });
    expect(createLink.getAttribute('href')).toBe(DEFAULT_CREATE_LEDGER_HREF);

    fireEvent.click(screen.getByRole('button', { name: /제주 여행/ }));
    expect(onLedgerChange).toHaveBeenCalledWith('ledger-trip');
    expect(get).not.toHaveBeenCalled();
  });

  it('asks confirmation before navigating to create a new ledger when allowed', async () => {
    confirm.mockResolvedValueOnce(true);

    renderWithQuery(
      <AppShell title="월간 결산" ledgers={SAMPLE_LEDGERS} ledgerId="ledger-home" profile={null}>
        <div>본문</div>
      </AppShell>
    );

    fireEvent.click(screen.getAllByRole('button', { name: '가계부 변경 (우리집 가계부)' })[0]!);
    fireEvent.click(screen.getByRole('link', { name: '가계부 추가하기' }));

    await waitFor(() => {
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: '새 가계부를 만들까요?' }));
      expect(mockPush).toHaveBeenCalledWith(DEFAULT_CREATE_LEDGER_HREF);
    });
  });

  it('toggles the mobile radial add menu, triggers expense/income callbacks, and closes on Escape', () => {
    const onAddExpense = vi.fn();
    const onAddIncome = vi.fn();

    renderWithQuery(
      <AppShell title="월간 결산" onAddExpense={onAddExpense} onAddIncome={onAddIncome} profile={null}>
        <div>본문</div>
      </AppShell>
    );

    const toggleButton = screen.getByRole('button', { name: '내역 추가 종류 선택' });
    expect(toggleButton.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggleButton);
    expect(toggleButton.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(screen.getByRole('menuitem', { name: '지출 추가' }));
    expect(onAddExpense).toHaveBeenCalledTimes(1);
    expect(toggleButton.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggleButton);
    expect(toggleButton.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(toggleButton.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggleButton);
    fireEvent.click(screen.getByRole('menuitem', { name: '수입 추가' }));
    expect(onAddIncome).toHaveBeenCalledTimes(1);
  });

  it('renders a direct expense primary action on the expenses route', () => {
    mockPathname.mockReturnValue('/expenses');
    const onAddExpense = vi.fn();

    renderWithQuery(
      <AppShell title="지출 내역" onAddExpense={onAddExpense} onAddIncome={vi.fn()} profile={null}>
        <div>본문</div>
      </AppShell>
    );

    const directButton = screen.getByRole('button', { name: '지출 추가' });
    fireEvent.click(directButton);
    expect(onAddExpense).toHaveBeenCalledTimes(1);
  });

  it('renders confirmation badges, profile triggers, and subpage back link', () => {
    const onOpenConfirmations = vi.fn();
    const onOpenProfile = vi.fn();

    renderWithQuery(
      <AppShell
        title="카드 상세"
        back={{ label: '가계부 설정', href: '/settings' }}
        profile={SAMPLE_PROFILE}
        onOpenProfile={onOpenProfile}
        confirmationCount={3}
        onOpenConfirmations={onOpenConfirmations}
      >
        <div>상세 본문</div>
      </AppShell>
    );

    const backLinks = screen.getAllByRole('link', { name: /가계부 설정/ });
    expect(backLinks.some((link) => link.getAttribute('href') === '/settings')).toBe(true);

    const confirmationButtons = screen.getAllByRole('button', { name: /입출금 확인/ });
    expect(confirmationButtons.length).toBeGreaterThan(0);
    fireEvent.click(confirmationButtons[0]!);
    expect(onOpenConfirmations).toHaveBeenCalledTimes(1);

    const profileButtons = screen.getAllByRole('button', { name: '내 정보' });
    fireEvent.click(profileButtons[0]!);
    expect(onOpenProfile).toHaveBeenCalledTimes(1);
  });

  it('reuses cached auth-session and profile queries without refetching when profile prop is omitted', () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(AUTH_ME_QUERY_KEY, {
      id: 'user-1',
      displayName: '캐시사용자',
      email: 'cached@example.com'
    });
    queryClient.setQueryData(PROFILE_QUERY_KEY, {
      avatarColor: 'mint',
      avatarSrc: null,
      defaultLedgerId: null,
      ledgers: []
    });

    renderWithQuery(
      <AppShell title="월간 결산">
        <div>결산 본문</div>
      </AppShell>,
      queryClient
    );

    expect(screen.getAllByRole('button', { name: '내 정보' }).length).toBeGreaterThan(0);
    expect(screen.getByText('캐시사용자')).toBeTruthy();
    expect(screen.getByText('cached@example.com')).toBeTruthy();
    expect(get).not.toHaveBeenCalled();
  });

  it('fetches session when uncached, opens PersonalProfileOverlay on click, and redirects to /auth on logout', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
    });
    get.mockImplementation((path: string) => {
      if (path === '/profile') return Promise.resolve({ data: { avatarColor: 'wine', avatarSrc: null, defaultLedgerId: null, ledgers: [] } });
      if (path === '/onboarding/tax-profile') return Promise.resolve({ data: { profile: null } });
      return Promise.resolve({ data: { id: 'user-1', displayName: '세션사용자', email: 'session@example.com' } });
    });
    post.mockResolvedValue({});
    confirm.mockResolvedValue(true);

    renderWithQuery(
      <AppShell title="월간 결산">
        <div>결산 본문</div>
      </AppShell>
    );

    const profileButtons = await screen.findAllByRole('button', { name: '내 정보' });
    fireEvent.click(profileButtons[0]!);

    expect(await screen.findByRole('button', { name: '로그아웃' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '로그아웃' }));

    await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/logout', undefined, { session: 'optional', errorNotice: 'handled' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/auth'));
    expect(toast).toHaveBeenCalledWith({ title: '로그아웃했어요' });
  });
});
