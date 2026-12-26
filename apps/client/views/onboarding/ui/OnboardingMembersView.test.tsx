import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useOnboardingDraftStore } from '../model/useOnboardingDraftStore';

import { OnboardingMembersView } from './OnboardingMembersView';

const { alert, confirm, patch } = vi.hoisted(() => ({
  alert: vi.fn().mockResolvedValue(undefined),
  confirm: vi.fn().mockResolvedValue(true),
  patch: vi.fn().mockResolvedValue({ data: {} })
}));
vi.mock('@repo/ui-composition', async (importOriginal) => ({ ...(await importOriginal()), dialog: { alert, confirm } }));
vi.mock('@/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  apiClient: { patch }
}));

Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });

const renderWithClient = (ui: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

describe('onboarding members', () => {
  afterEach(() => {
    cleanup();
    useOnboardingDraftStore.getState().resetDraft();
    vi.clearAllMocks();
  });

  it('shows the owner and allows adding non-participating members without an invitation action', () => {
    renderWithClient(<OnboardingMembersView />);
    expect(screen.getByText('참여 구성원')).toBeTruthy();
    expect(screen.getByText('미참여 구성원')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '초대' })).toBeNull();
    expect(screen.getByRole('button', { name: /추가/ })).toBeTruthy();
  });

  it('allows editing own name and profile via shared profile editor in onboarding', async () => {
    useOnboardingDraftStore.getState().setAccountProfile({ name: '기존이름', email: 'me@example.test', avatarColor: 'wine', avatarSrc: null });
    renderWithClient(<OnboardingMembersView />);

    fireEvent.click(screen.getByRole('button', { name: /기존이름.*관리|관리/ }));
    fireEvent.click(screen.getByRole('button', { name: '수정' }));

    const nameInput = screen.getByLabelText('내 이름');
    fireEvent.change(nameInput, { target: { value: '바뀐이름' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(patch).toHaveBeenCalledWith('/profile', expect.any(FormData), { errorNotice: 'handled' }));
    const profile = patch.mock.calls[0]?.[1] as FormData;
    expect(profile.get('name')).toBe('바뀐이름');
    expect(profile.get('email')).toBe('me@example.test');
    await waitFor(() => expect(useOnboardingDraftStore.getState().members.find((m) => m.id === 'me')?.name).toBe('바뀐이름'));
  });

  it('preserves a previous invitation while it owns a draft asset', async () => {
    useOnboardingDraftStore.getState().setMembers([
      { id: 'me', name: '나', email: '', role: '소유자' },
      { id: 'other', name: '가족', email: 'family@example.test', role: '구성원', pending: true }
    ]);
    useOnboardingDraftStore.getState().setLivingAssets([{ id: 'asset', kind: '현금', name: '현금', ownerMemberId: 'other', balance: 0 }]);
    renderWithClient(<OnboardingMembersView />);
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.objectContaining({ title: '이전 초대를 삭제할 수 없어요' })));
    expect(confirm).not.toHaveBeenCalled();
    expect(useOnboardingDraftStore.getState().members).toHaveLength(2);
    expect(useOnboardingDraftStore.getState().livingAssets).toHaveLength(1);
  });

  it('removes a previous invitation only after confirmation', async () => {
    useOnboardingDraftStore.getState().setMembers([
      { id: 'me', name: '나', email: '', role: '소유자' },
      { id: 'other', name: '가족', email: 'family@example.test', role: '구성원', pending: true }
    ]);
    confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    renderWithClient(<OnboardingMembersView />);
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(useOnboardingDraftStore.getState().members).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(useOnboardingDraftStore.getState().members).toHaveLength(1));
  });
});
