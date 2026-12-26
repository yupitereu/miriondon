import { cn } from '@repo/ui-core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { InvitationDialog } from './InvitationDialog';

import { useLedgerSelection } from '@/entities/ledger';

const { get, post, alert, toast, push, setSessionTransition } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  alert: vi.fn().mockResolvedValue(undefined),
  toast: vi.fn(),
  push: vi.fn(),
  setSessionTransition: vi.fn()
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push }) }));
vi.mock('@/shared/api', () => ({ apiClient: { get, post }, setSessionTransition }));
vi.mock('@/shared/ui', () => ({ BrandSymbol: () => null, BrandWordmark: () => null }));
vi.mock('@repo/ui-composition', () => ({ dialog: { alert }, toast }));

describe('invitation after login', () => {
  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    useLedgerSelection.setState({ selectedLedgerId: null });
    history.replaceState({}, '', '/');
    vi.clearAllMocks();
  });
  it('lets the invitation modal override the shared default dialog width', () => {
    expect(cn('max-w-dialog', 'max-w-[460px]')).toBe('max-w-[460px]');
  });
  it('keeps the token through login and shows the invitation even for an existing user', async () => {
    const token = 'a'.repeat(43);
    history.replaceState({}, '', `/#invite=${token}`);
    get.mockResolvedValue({ data: { email: 'existing@example.test' } });
    post.mockImplementation(async (path: string) =>
      path === '/invitations/preview'
        ? { data: { ledgerName: '우리 가계부', inviterName: '소유자', invitedName: '초대자', email: 'invited@example.test', role: 'member', newAccount: false } }
        : { data: { ledgerId: 'ledger' } }
    );
    const queryClient = new QueryClient();
    queryClient.setQueryData(['profile'], { ledgers: [] });
    render(
      <QueryClientProvider client={queryClient}>
        <InvitationDialog />
      </QueryClientProvider>
    );
    expect(await screen.findByText('우리 가계부')).toBeTruthy();
    expect(window.location.hash).toBe('');
    expect(screen.getByRole('button', { name: '다른 계정으로 로그인' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '이 계정으로 참여하기' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/invitations/accept', { token }, { errorNotice: 'handled' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/settlement/monthly'));
    expect(queryClient.getQueryData(['profile'])).toBeUndefined();
    expect(useLedgerSelection.getState().selectedLedgerId).toBe('ledger');
    expect(sessionStorage.getItem('miriondon-invitation')).toBeNull();
  });

  it('keeps the invitation while starting the account-switch login flow', async () => {
    const token = 'b'.repeat(43);
    history.replaceState({}, '', `/#invite=${token}`);
    get.mockResolvedValue({ data: { email: 'one@example.test' } });
    post.mockImplementation(async (path: string) =>
      path === '/invitations/preview' ? { data: { ledgerName: '가계부', inviterName: '초대자', invitedName: '구성원', email: 'two@example.test', role: 'member', newAccount: false } } : { data: {} }
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <InvitationDialog />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '다른 계정으로 로그인' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/auth?switch=1'));
    expect(post).toHaveBeenCalledWith('/auth/logout', undefined, { session: 'optional', errorNotice: 'handled' });
    expect(toast).toHaveBeenCalledWith({ title: '로그아웃했어요', description: '다른 카카오 계정으로 로그인해 주세요.' });
    expect(sessionStorage.getItem('miriondon-invitation')).toBe(token);
  });

  it('shows the expired invitation state and clears the unusable token', async () => {
    sessionStorage.setItem('miriondon-invitation', 'c'.repeat(43));
    get.mockResolvedValue({ data: { email: 'person@example.test' } });
    post.mockRejectedValue(new AxiosError('expired', undefined, undefined, undefined, { status: 404, statusText: 'Not Found', data: {}, headers: {}, config: {} as never }));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <InvitationDialog />
      </QueryClientProvider>
    );
    expect(await screen.findByText('만료되었거나 취소된 초대예요')).toBeTruthy();
    expect(sessionStorage.getItem('miriondon-invitation')).toBeNull();
  });

  it('shows an expired link before login and routes to login for an existing account', async () => {
    sessionStorage.setItem('miriondon-invitation', 'd'.repeat(43));
    get.mockRejectedValue(new AxiosError('unauthorized', undefined, undefined, undefined, { status: 401, statusText: 'Unauthorized', data: {}, headers: {}, config: {} as never }));
    post.mockRejectedValue(new AxiosError('expired', undefined, undefined, undefined, { status: 404, statusText: 'Not Found', data: {}, headers: {}, config: {} as never }));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <InvitationDialog />
      </QueryClientProvider>
    );
    expect(await screen.findByText('만료되었거나 취소된 초대예요')).toBeTruthy();
    expect(post).toHaveBeenCalledWith('/invitations/status', { token: 'd'.repeat(43) }, { session: 'optional' });
    fireEvent.click(screen.getByRole('button', { name: '내 가계부로 가기' }));
    expect(push).toHaveBeenCalledWith('/auth');
  });

  it('shows the expired state when an invitation expires after opening', async () => {
    const token = 'e'.repeat(43);
    sessionStorage.setItem('miriondon-invitation', token);
    get.mockResolvedValue({ data: { email: 'person@example.test' } });
    post.mockImplementation(async (path: string) => {
      if (path === '/invitations/preview') return { data: { ledgerName: '가계부', inviterName: '초대자', invitedName: '구성원', email: 'person@example.test', role: 'member', newAccount: false } };
      throw new AxiosError('expired', undefined, undefined, undefined, { status: 404, statusText: 'Not Found', data: {}, headers: {}, config: {} as never });
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <InvitationDialog />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '가계부 참여하기' }));
    expect(await screen.findByText('만료되었거나 취소된 초대예요')).toBeTruthy();
    expect(sessionStorage.getItem('miriondon-invitation')).toBeNull();
  });

  it('does not mark a valid invitation expired for an unrelated conflict', async () => {
    const token = 'f'.repeat(43);
    sessionStorage.setItem('miriondon-invitation', token);
    get.mockResolvedValue({ data: { email: 'person@example.test' } });
    post.mockImplementation(async (path: string) => {
      if (path === '/invitations/preview') return { data: { ledgerName: '가계부', inviterName: '초대자', invitedName: '구성원', email: 'person@example.test', role: 'member', newAccount: false } };
      if (path === '/invitations/status') return { data: { valid: true } };
      throw new AxiosError('conflict', undefined, undefined, undefined, { status: 409, statusText: 'Conflict', data: {}, headers: {}, config: {} as never });
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <InvitationDialog />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: '가계부 참여하기' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.objectContaining({ title: '초대를 처리할 수 없어요' })));
    expect(sessionStorage.getItem('miriondon-invitation')).toBe(token);
    expect(screen.queryByText('만료되었거나 취소된 초대예요')).toBeNull();
  });
});
