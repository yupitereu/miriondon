import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_CREATE_LEDGER_HREF, isRouteActive, resolveActiveNav } from '../model/navigation';
import { resetTransactionConfirmationsSessionForTest } from '../model/useTransactionConfirmations';

import { AppShell } from './AppShell';

import type { LedgerSummary } from '@/entities/ledger';
import { AUTH_ME_QUERY_KEY, PROFILE_QUERY_KEY } from '@/features/auth-session';
import { resetSignupPassBannerStateForTest } from '@/features/ledger-plan';
import { requestAssistantReview } from '@/shared/lib';

const { mockPathname, mockPush, mockReplace, get, put, post, patch, toast, confirm, alert } = vi.hoisted(() => ({
  mockPathname: vi.fn<() => string | null>(() => '/settlement'),
  mockPush: vi.fn(),
  mockReplace: vi.fn(),
  get: vi.fn(),
  put: vi.fn(),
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
vi.mock('@/shared/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/api')>()),
  apiClient: { get, put, post, patch }
}));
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
    expect(resolveActiveNav('/settings/ledger')).toBe('settings');
    expect(resolveActiveNav('/settings/cards')).toBe('assets');
    expect(resolveActiveNav('/settings/members')).toBe('settings');
    expect(resolveActiveNav('/settings/plan')).toBe('settings');
    expect(resolveActiveNav('/income/budget')).toBe('income');
    expect(resolveActiveNav('/income/fixed')).toBe('income');
    expect(resolveActiveNav('/expenses/fixed')).toBe('expenses');
    expect(resolveActiveNav('/settings/budget')).toBe('income');
    expect(resolveActiveNav(null)).toBe('settlement');
  });

  it('matches exact routes and nested segments only', () => {
    expect(isRouteActive('/settings', '/settings')).toBe(true);
    expect(isRouteActive('/settings/cards', '/settings')).toBe(true);
    expect(isRouteActive('/settings-other', '/settings')).toBe(false);
  });
});

describe('AppShell', () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    resetSignupPassBannerStateForTest();
    resetTransactionConfirmationsSessionForTest();
    mockPathname.mockReturnValue('/settlement');
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it.each([false, true])('꿀이 기본 가계부 요청의 최종 확인 결과(%s)를 따른다', async (approved) => {
    confirm.mockResolvedValueOnce(approved);
    patch.mockResolvedValueOnce({ data: {} });
    requestAssistantReview('ledger-home', { kind: 'ledgerDefault', label: '기본 가계부 지정', targetId: null, field: null, month: null, unit: null, mode: null, value: 'current' });
    renderWithQuery(
      <AppShell title="가계부" ledgers={SAMPLE_LEDGERS} ledgerId="ledger-home" profile={SAMPLE_PROFILE}>
        <section>본문</section>
      </AppShell>
    );
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    if (approved) await waitFor(() => expect(patch).toHaveBeenCalledWith('/profile/default-ledger', { defaultLedgerId: 'ledger-home' }, expect.anything()));
    else expect(patch).not.toHaveBeenCalled();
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
    expect(screen.getByRole('link', { name: '카드' }).getAttribute('aria-current')).toBeNull();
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

    const confirmationButtons = screen.getAllByRole('button', { name: /확인할 거래/ });
    expect(confirmationButtons.length).toBeGreaterThan(0);
    fireEvent.click(confirmationButtons[0]!);
    expect(onOpenConfirmations).toHaveBeenCalledTimes(1);

    const profileButtons = screen.getAllByRole('button', { name: '내 정보' });
    fireEvent.click(profileButtons[0]!);
    expect(onOpenProfile).toHaveBeenCalledTimes(1);
  });

  it('모바일 입출금 알림에서 순증감을 검토하고 잔액 반영 없이 일괄 완료한다', async () => {
    vi.stubGlobal('innerWidth', 375);
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const client = createTestQueryClient();
    client.setQueryData(AUTH_ME_QUERY_KEY, { id: 'user-1', displayName: '사용자', email: 'user@example.com' });
    client.setQueryData(PROFILE_QUERY_KEY, { ledgers: [] });
    const path = '/ledgers/ledger-home/funds/confirmations';
    const items = [
      { token: 'a', preparationCount: 0, pendingCount: 1, kind: 'income', date: '2026-03-02', title: '입금 예시', amount: '3000', accountId: 'one' },
      { token: 'b', preparationCount: 1, pendingCount: 1, kind: 'expense', date: '2026-02-02', title: '지출 예시', amount: '1000', accountId: 'one' }
    ];
    get.mockImplementation(async (url: string) => ({ data: url === path ? { items, accounts: [{ id: 'one', name: '예시 계좌', balance: '5000', version: '1' }] } : {} }));
    put.mockImplementation(async () => {
      items.length = 0;
      return { data: { ok: true } };
    });
    window.localStorage.removeItem('miriondon:tx-confirm-dismiss');
    renderWithQuery(
      <AppShell title="월간 결산" ledgerId="ledger-home" ledgers={SAMPLE_LEDGERS}>
        <div>본문</div>
      </AppShell>,
      client
    );
    expect(await screen.findByRole('dialog', { name: '확인할 거래' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '오늘 하루 보지 않기' })).toBeTruthy();
    expect(screen.getByText(/입출금 예정일이 지난 거래 중 완료 처리할 내역/)).toBeTruthy();
    expect(screen.getByText('· 선택 확인 시 입금 완료로 변경')).toBeTruthy();
    expect(screen.getByText('· 선택 확인 시 납부 완료로 변경')).toBeTruthy();
    const selectAll = screen.getByRole('checkbox', { name: '전체 선택' });
    expect(screen.getByText('2건 선택')).toBeTruthy();
    fireEvent.click(selectAll);
    expect(screen.getByText('0건 선택')).toBeTruthy();
    expect(screen.getByRole('button', { name: '확인' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(selectAll);
    fireEvent.click(await screen.findByRole('button', { name: '확인' }));
    expect(await screen.findByText('자산 현황에 어떻게 반영할까요?')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: '자산 현황에 어떻게 반영할까요?' }).classList.contains('bottom-0')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    fireEvent.click(await screen.findByRole('button', { name: '확인' }));
    expect(screen.getByText('+2,000원')).toBeTruthy();
    expect(screen.queryByText('상태 변경')).toBeNull();
    expect(screen.getByText('입금 1건')).toBeTruthy();
    expect(screen.getByText('지출 1건')).toBeTruthy();
    expect(screen.getByText('7,000원')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: '계좌 잔액에 바로 반영' }));
    fireEvent.click(screen.getByRole('button', { name: '완료 처리' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith(path, { tokens: ['a', 'b'], accounts: [] }));
    await waitFor(() => expect(screen.queryByText('자산 현황에 어떻게 반영할까요?')).toBeNull());
    expect(screen.queryByRole('button', { name: /확인할 거래/ })).toBeNull();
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
      if (path === '/profile/tax') return Promise.resolve({ data: { profile: null } });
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

  it('prioritizes the signup pass banner over the PWA install banner and shows PWA banner after dismissal', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
    });
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
    );

    const queryClient = createTestQueryClient();
    queryClient.setQueryData(AUTH_ME_QUERY_KEY, {
      id: 'user-1',
      displayName: '신규회원',
      email: 'new@example.com'
    });
    queryClient.setQueryData(PROFILE_QUERY_KEY, {
      avatarColor: 'mint',
      avatarSrc: null,
      defaultLedgerId: null,
      canCreateLedger: false,
      ledgers: [{ id: 'ledger-home', name: '우리집 가계부', icon: 'home' }],
      passes: [
        {
          id: 'pass-beta-1',
          name: '베타테스터 플러스 무료 체험',
          benefitKind: 'signup_trial',
          targetPlan: 'plus',
          durationMonths: 6,
          status: 'available',
          expiresAt: '2099-01-20T01:00:00.000Z'
        }
      ]
    });

    renderWithQuery(
      <AppShell title="월간 결산" ledgers={SAMPLE_LEDGERS} ledgerId="ledger-home">
        <div>결산 본문</div>
      </AppShell>,
      queryClient
    );

    expect(screen.getByRole('region', { name: '이용권 안내' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: '앱 설치 안내' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '이용권 안내 닫기' }));

    expect(screen.queryByRole('region', { name: '이용권 안내' })).toBeNull();
    expect(screen.getByRole('region', { name: '앱 설치 안내' })).toBeTruthy();
  });

  it('초대받아 소유자가 아닌 가계부에서는 이용권 안내 배너를 노출하지 않는다', () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(AUTH_ME_QUERY_KEY, { id: 'user-1', displayName: '사용자', email: 'user@example.com' });
    queryClient.setQueryData(PROFILE_QUERY_KEY, {
      avatarColor: 'mint',
      avatarSrc: null,
      defaultLedgerId: null,
      canCreateLedger: true,
      ledgers: [{ id: 'ledger-invited', name: '초대받은 가계부', icon: 'home', role: 'member' }],
      passes: [
        {
          id: 'pass-1',
          name: '베타 플러스 6개월 체험',
          benefitKind: 'signup_trial',
          targetPlan: 'plus',
          durationMonths: 6,
          status: 'available',
          expiresAt: '2099-01-20T01:00:00.000Z'
        }
      ]
    });

    renderWithQuery(
      <AppShell title="월간 결산" ledgers={[{ id: 'ledger-invited', name: '초대받은 가계부', iconKey: 'home', role: '구성원' }]} ledgerId="ledger-invited">
        <div>결산 본문</div>
      </AppShell>,
      queryClient
    );

    expect(screen.queryByRole('region', { name: '이용권 안내' })).toBeNull();
  });

  it('suppresses confirmation auto-open on loading shell and does not reopen across AppShell remounts', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
    });
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(AUTH_ME_QUERY_KEY, { id: 'user-1', displayName: '사용자', email: 'user@example.com' });
    queryClient.setQueryData(PROFILE_QUERY_KEY, {
      avatarColor: 'mint',
      avatarSrc: null,
      defaultLedgerId: null,
      canCreateLedger: false,
      ledgers: [{ id: 'ledger-home', name: '우리집 가계부', icon: 'home' }]
    });
    queryClient.setQueryData(['ledgers', 'ledger-home', 'funds', 'confirmations'], {
      accounts: [{ id: 'acc-1', name: '생활비 통장', balance: '100000' }],
      items: [
        {
          token: 'tx-1',
          kind: 'expense',
          title: '관리비',
          date: '2026-12-19',
          amount: '50000',
          accountId: 'acc-1',
          preparationCount: 0,
          pendingCount: 1
        }
      ]
    });

    const first = renderWithQuery(
      <AppShell title="월간 결산" ledgers={SAMPLE_LEDGERS} ledgerId="ledger-home" disableConfirmationAutoOpen>
        <div>로딩 중</div>
      </AppShell>,
      queryClient
    );

    await new Promise((resolve) => window.setTimeout(resolve, 450));
    expect(screen.queryByRole('dialog', { name: '확인할 거래' })).toBeNull();
    first.unmount();

    const second = renderWithQuery(
      <AppShell title="월간 결산" ledgers={SAMPLE_LEDGERS} ledgerId="ledger-home">
        <div>본문</div>
      </AppShell>,
      queryClient
    );

    expect(await screen.findByRole('dialog', { name: '확인할 거래' }, { timeout: 1500 })).toBeTruthy();
    second.unmount();

    renderWithQuery(
      <AppShell title="지출 내역" ledgers={SAMPLE_LEDGERS} ledgerId="ledger-home">
        <div>다른 페이지</div>
      </AppShell>,
      queryClient
    );

    await new Promise((resolve) => window.setTimeout(resolve, 450));
    expect(screen.queryByRole('dialog', { name: '확인할 거래' })).toBeNull();
  });

  it('exposes direct settings link and ledger switcher/settings sheet in mobile header', async () => {
    const onLedgerChange = vi.fn();
    renderWithQuery(
      <AppShell title="월간 결산" ledgers={SAMPLE_LEDGERS} ledgerId="ledger-home" onLedgerChange={onLedgerChange} profile={SAMPLE_PROFILE}>
        <div>본문</div>
      </AppShell>
    );

    const headerMenuButton = screen.getByRole('button', { name: '전체 메뉴' });
    expect(headerMenuButton).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '현재 가계부 우리집 가계부 · 전환 및 설정' }));

    const sheet = await screen.findByRole('dialog', { name: '가계부 전환 · 설정' });
    expect(sheet).toBeTruthy();

    const sheetSettingsLinks = screen.getAllByRole('link', { name: /가계부 설정/ });
    expect(sheetSettingsLinks.some((link) => link.getAttribute('href') === '/settings/ledger')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /제주 여행/ }));
    expect(onLedgerChange).toHaveBeenCalledWith('ledger-trip');
  });

  it('standalone PWA 환경에서도 전체 메뉴 시트에 화면 새로고침 버튼을 노출하지 않는다', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })
    });

    renderWithQuery(
      <AppShell title="월간 결산" ledgers={SAMPLE_LEDGERS} ledgerId="ledger-home" profile={SAMPLE_PROFILE}>
        <div>본문</div>
      </AppShell>
    );

    fireEvent.click(screen.getByRole('button', { name: '전체 메뉴' }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('link', { name: '서비스 소개' })).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: '화면 새로고침' })).toBeNull();
  });
});
