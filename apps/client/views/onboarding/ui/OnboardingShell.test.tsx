import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useOnboardingDraftStore } from '../model/useOnboardingDraftStore';

import { OnboardingShell } from './OnboardingShell';

const { push, alert, post, get, route } = vi.hoisted(() => ({
  push: vi.fn(),
  alert: vi.fn().mockResolvedValue(undefined),
  post: vi.fn().mockResolvedValue({ data: {} }),
  get: vi.fn().mockResolvedValue({ data: { id: 'user', displayName: null, email: null } }),
  route: { pathname: '/onboarding/assets' }
}));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname, useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams() }));
vi.mock('@repo/ui-composition', () => ({ dialog: { alert } }));
vi.mock('@/shared/ui', () => ({ BrandSymbol: () => null, BrandWordmark: () => null }));
vi.mock('@/shared/api', () => ({ apiClient: { post, get } }));

describe('onboarding draft cleanup', () => {
  afterEach(() => {
    cleanup();
    useOnboardingDraftStore.getState().resetDraft();
    route.pathname = '/onboarding/assets';
    vi.clearAllMocks();
    get.mockReset().mockResolvedValue({ data: { id: 'user', displayName: null, email: null } });
  });

  it('loads tax settings only after entering the members step', async () => {
    route.pathname = '/onboarding/basic';
    useOnboardingDraftStore.getState().setLedgerName('가계부');
    useOnboardingDraftStore.getState().setTaxEnabled(true);
    let resolveTax!: (value: { data: { profile: { taxStatus: string; businesses: never[] } } }) => void;
    const taxRequest = new Promise<{ data: { profile: { taxStatus: string; businesses: never[] } } }>((resolve) => {
      resolveTax = resolve;
    });
    get.mockImplementation((path: string) => (path === '/profile/tax' ? taxRequest : Promise.resolve({ data: { id: 'user', displayName: '사용자', email: null } })));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(
      <QueryClientProvider client={client}>
        <OnboardingShell>
          <span>content</span>
        </OnboardingShell>
      </QueryClientProvider>
    );
    await waitFor(() => expect(get).toHaveBeenCalledWith('/auth/me'));
    expect(get).not.toHaveBeenCalledWith('/profile/tax');
    expect((screen.getByRole('button', { name: '다음' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    expect(push).toHaveBeenCalledWith('/onboarding/members');
    route.pathname = '/onboarding/members';
    view.rerender(
      <QueryClientProvider client={client}>
        <OnboardingShell>
          <span>content</span>
        </OnboardingShell>
      </QueryClientProvider>
    );
    await waitFor(() => expect(get).toHaveBeenCalledWith('/profile/tax'));
    expect((screen.getByRole('button', { name: '다음' }) as HTMLButtonElement).disabled).toBe(true);
    resolveTax({ data: { profile: { taxStatus: '근로자', businesses: [] } } });
    await waitFor(() => expect(useOnboardingDraftStore.getState().taxProfilesByKey.me?.taxStatus).toBe('근로자'));
    await waitFor(() => expect((screen.getByRole('button', { name: '다음' }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('sets the default name from the account without overwriting an edited name', () => {
    useOnboardingDraftStore.getState().setAccountName('사용자');
    expect(useOnboardingDraftStore.getState().ledgerName).toBe('사용자의 가계부');
    useOnboardingDraftStore.getState().setLedgerName('직접 입력');
    useOnboardingDraftStore.getState().setAccountName('새 이름');
    expect(useOnboardingDraftStore.getState().ledgerName).toBe('직접 입력');
  });

  it('keeps existing draft names and does not generate one without an account name', async () => {
    sessionStorage.setItem(
      'miriondon-onboarding-draft',
      JSON.stringify({ version: 2, state: { ledgerName: '우리집 가계부', members: [{ id: 'me', name: '나', email: '', role: '소유자' }], outsiders: [], livingAssets: [] } })
    );
    await useOnboardingDraftStore.persist.rehydrate();
    useOnboardingDraftStore.getState().setAccountName('사용자');
    expect(useOnboardingDraftStore.getState().ledgerName).toBe('우리집 가계부');
    useOnboardingDraftStore.getState().resetDraft();
    useOnboardingDraftStore.getState().setAccountName(null);
    expect(useOnboardingDraftStore.getState().ledgerName).toBe('');
  });

  it('limits a generated name to the field length without splitting an emoji', () => {
    useOnboardingDraftStore.getState().setAccountName(`${'가'.repeat(24)}😀나`);
    expect(useOnboardingDraftStore.getState().ledgerName).toBe(`${'가'.repeat(24)}의 가계부`);
    expect(useOnboardingDraftStore.getState().ledgerName.length).toBeLessThanOrEqual(30);
  });

  it('migrates old draft owners only when their identity is unambiguous', async () => {
    sessionStorage.setItem(
      'miriondon-onboarding-draft',
      JSON.stringify({
        version: 0,
        state: {
          members: [
            { id: 'me', name: '나', email: '', role: '소유자' },
            { id: 'first', name: '동명이인', email: '', role: '구성원' },
            { id: 'second', name: '동명이인', email: '', role: '구성원' }
          ],
          livingAssets: [
            { id: 'one', name: '현금', kind: '현금', balance: 0, owner: '나' },
            { id: 'two', name: '통장', kind: '일반계좌', balance: 0, owner: 'first' },
            { id: 'three', name: '미확인', kind: '현금', balance: 0, owner: '동명이인' }
          ]
        }
      })
    );
    await useOnboardingDraftStore.persist.rehydrate();
    expect(useOnboardingDraftStore.getState().livingAssets.map((asset) => asset.ownerMemberId)).toEqual(['me', 'first', '동명이인']);
    useOnboardingDraftStore.getState().setAccountName('새 이름');
    expect(useOnboardingDraftStore.getState().livingAssets.map((asset) => asset.ownerMemberId)).toEqual(['me', 'first', '동명이인']);
  });

  it('migrates outsider tax settings to an ID and clears them when the outsider is deleted', async () => {
    sessionStorage.setItem(
      'miriondon-onboarding-draft',
      JSON.stringify({
        version: 1,
        state: {
          members: [{ id: 'me', name: '나', email: '', role: '소유자' }],
          outsiders: ['가족'],
          taxProfilesByKey: { 'outsider:가족': { taxStatus: '근로자', businesses: [] } },
          livingAssets: []
        }
      })
    );
    await useOnboardingDraftStore.persist.rehydrate();
    const person = useOnboardingDraftStore.getState().outsiders[0];
    expect(person?.name).toBe('가족');
    expect(useOnboardingDraftStore.getState().taxProfilesByKey[`outsider:${person?.id}`]?.taxStatus).toBe('근로자');
    expect(useOnboardingDraftStore.getState().taxProfilesByKey['outsider:가족']).toBeUndefined();
    if (!person) throw new Error('Missing outsider');
    useOnboardingDraftStore.getState().removeOutsider(person.id);
    expect(useOnboardingDraftStore.getState().taxProfilesByKey[`outsider:${person.id}`]).toBeUndefined();
    useOnboardingDraftStore.getState().setOutsiders([{ id: 'new-person', name: '가족' }]);
    expect(useOnboardingDraftStore.getState().taxProfilesByKey['outsider:new-person']).toBeUndefined();
  });

  it('keeps another outsider and tax profile when names match', () => {
    useOnboardingDraftStore.getState().setOutsiders([
      { id: 'first', name: '가족' },
      { id: 'second', name: '가족' }
    ]);
    useOnboardingDraftStore.getState().setTaxProfilesByKey({
      'outsider:first': { taxStatus: '근로자', businesses: [] },
      'outsider:second': { taxStatus: '해당 없음', businesses: [] }
    });
    useOnboardingDraftStore.getState().removeOutsider('first');
    expect(useOnboardingDraftStore.getState().outsiders).toEqual([{ id: 'second', name: '가족' }]);
    expect(useOnboardingDraftStore.getState().taxProfilesByKey['outsider:first']).toBeUndefined();
    expect(useOnboardingDraftStore.getState().taxProfilesByKey['outsider:second']?.taxStatus).toBe('해당 없음');
  });

  it('loads the account name without losing owners of existing draft assets', async () => {
    get.mockResolvedValueOnce({ data: { id: 'user', displayName: '사용자', email: null } });
    useOnboardingDraftStore.getState().setMembers([
      { id: 'me', name: '나', email: '', role: '소유자' },
      { id: 'other', name: '친구', email: '', role: '구성원', pending: true }
    ]);
    useOnboardingDraftStore.getState().setLivingAssets([
      { id: 'mine', kind: '현금', name: '현금', ownerMemberId: 'me', balance: 1000 },
      { id: 'other', kind: '현금', name: '친구 현금', ownerMemberId: 'other', balance: 0 }
    ]);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <OnboardingShell>
          <span>content</span>
        </OnboardingShell>
      </QueryClientProvider>
    );
    await waitFor(() => expect(useOnboardingDraftStore.getState().members[0]?.name).toBe('사용자'));
    expect(useOnboardingDraftStore.getState().livingAssets.map((asset) => asset.ownerMemberId)).toEqual(['me', 'other']);
    fireEvent.click(screen.getByRole('button', { name: '가계부 시작하기' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.objectContaining({ title: '이전 초대 정보를 확인해 주세요' })));
    expect(post).not.toHaveBeenCalled();
    expect(useOnboardingDraftStore.getState().livingAssets.map((asset) => asset.ownerMemberId)).toEqual(['me', 'other']);
  });

  it('saves a non-participating member as the owner of an initial asset', async () => {
    useOnboardingDraftStore.getState().setLedgerName('임시 가계부');
    useOnboardingDraftStore.getState().setOutsiders([{ id: 'outsider', name: '가족' }]);
    useOnboardingDraftStore.getState().setLivingAssets([{ id: 'asset', kind: '현금', name: '현금', ownerMemberId: 'outsider', balance: 0 }]);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OnboardingShell>
          <span>content</span>
        </OnboardingShell>
      </QueryClientProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: '가계부 시작하기' }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/onboarding', expect.objectContaining({ outsiders: [{ id: 'outsider', name: '가족' }], assets: [expect.objectContaining({ ownerId: 'outsider' })] }), {
        errorNotice: 'handled'
      })
    );
  });

  it('clears the draft after the completion confirmation', async () => {
    useOnboardingDraftStore.getState().setLedgerName('임시 가계부');
    useOnboardingDraftStore.getState().setLivingAssets([{ id: 'asset', kind: '현금', name: '현금', ownerMemberId: 'me', balance: 1000 }]);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OnboardingShell>
          <span>content</span>
        </OnboardingShell>
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: '가계부 시작하기' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/settlement/monthly'));

    expect(post).toHaveBeenCalledWith('/onboarding', expect.objectContaining({ invitees: [] }), { errorNotice: 'handled' });
    expect(post).not.toHaveBeenCalledWith('/invitations/send', expect.anything(), expect.anything());
    expect(sessionStorage.getItem('miriondon-onboarding-draft')).toBeNull();
    expect(useOnboardingDraftStore.getState().ledgerName).toBe('');
    expect(useOnboardingDraftStore.getState().livingAssets).toEqual([]);
  });

  it('retains the draft when saving fails', async () => {
    post.mockRejectedValueOnce(new Error('network error'));
    useOnboardingDraftStore.getState().setLedgerName('임시 가계부');
    useOnboardingDraftStore.getState().setLivingAssets([{ id: 'asset', kind: '현금', name: '현금', ownerMemberId: 'me', balance: 0 }]);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OnboardingShell>
          <span>content</span>
        </OnboardingShell>
      </QueryClientProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: '가계부 시작하기' }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(useOnboardingDraftStore.getState().ledgerName).toBe('임시 가계부');
    expect(push).not.toHaveBeenCalled();
  });

  it('preserves previous invitation drafts without sending them', async () => {
    useOnboardingDraftStore.getState().setLedgerName('임시 가계부');
    useOnboardingDraftStore.getState().setMembers([
      { id: 'me', name: '나', email: '', role: '소유자' },
      { id: '123e4567-e89b-42d3-a456-426614174000', name: '친구', email: 'test@example.test', role: '구성원', pending: true }
    ]);
    useOnboardingDraftStore.getState().setLivingAssets([{ id: 'asset', kind: '현금', name: '현금', ownerMemberId: 'me', balance: 0 }]);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <OnboardingShell>
          <span>content</span>
        </OnboardingShell>
      </QueryClientProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: '가계부 시작하기' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.objectContaining({ title: '이전 초대 정보를 확인해 주세요' })));
    expect(post).not.toHaveBeenCalled();
    expect(useOnboardingDraftStore.getState().members).toHaveLength(2);
    expect(push).not.toHaveBeenCalled();
  });

  it('mentions the available signup pass in the completion alert', async () => {
    get.mockImplementation((path: string) => {
      if (path === '/profile') {
        return Promise.resolve({
          data: {
            avatarColor: 'wine',
            avatarSrc: null,
            defaultLedgerId: null,
            canCreateLedger: true,
            ledgers: [],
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
          }
        });
      }
      return Promise.resolve({ data: { id: 'user', displayName: null, email: null } });
    });
    useOnboardingDraftStore.getState().setLedgerName('우리집');
    useOnboardingDraftStore.getState().setLivingAssets([{ id: 'asset', kind: '현금', name: '현금', ownerMemberId: 'me', balance: 1000 }]);

    render(
      <QueryClientProvider client={new QueryClient()}>
        <OnboardingShell>
          <span>content</span>
        </OnboardingShell>
      </QueryClientProvider>
    );

    await waitFor(() => expect(get).toHaveBeenCalledWith('/profile'));
    expect(await screen.findByRole('region', { name: '무료 체험 이용권 안내' })).toBeTruthy();
    expect(screen.getByText('플러스 6개월 무료 체험 이용권이 있어요')).toBeTruthy();
    expect(screen.queryByText('2099.01.20까지')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '가계부 시작하기' }));

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith({
        title: "'우리집' 준비를 마쳤어요",
        description: '플러스 6개월 무료 체험 이용권이 발급됐어요. 2099.01.20까지 가계부 설정에서 사용할 수 있어요.'
      })
    );
  });
});
