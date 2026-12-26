'use client';

import { dialog, toast } from '@repo/ui-composition';
import { Button, Dialog, DialogBody, DialogContent, DialogTitle, NoticeBox } from '@repo/ui-core';
import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowRight, Home, Link2Off, LogOut, UserCheck } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useLedgerSelection } from '@/entities/ledger';
import { apiClient, setSessionTransition } from '@/shared/api';
import type { AuthMeResponseDto, InvitationAcceptDto, InvitationPreviewDto } from '@/shared/types';
import { BrandSymbol, BrandWordmark } from '@/shared/ui';

const STORAGE_KEY = 'miriondon-invitation';

export const InvitationDialog = () => {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<InvitationPreviewDto | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    const capture = () => {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const incoming = params.get('invite');
      if (incoming && /^[A-Za-z0-9_-]{43}$/.test(incoming)) {
        sessionStorage.setItem(STORAGE_KEY, incoming);
        history.replaceState(history.state, '', `${window.location.pathname}${window.location.search}`);
      }
      setToken(sessionStorage.getItem(STORAGE_KEY));
    };
    capture();
    window.addEventListener('hashchange', capture);
    return () => window.removeEventListener('hashchange', capture);
  }, [pathname]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    void (async () => {
      try {
        const current = await apiClient.get<AuthMeResponseDto>('/auth/me', { session: 'optional' });
        if (active) setAuthenticated(true);
        const result = await apiClient.post<InvitationPreviewDto>('/invitations/preview', { token }, { session: 'optional' });
        if (active) {
          setExpired(false);
          setEmail(current.data.email);
          setInvitation(result.data);
        }
      } catch (error) {
        if (!active) return;
        if (axios.isAxiosError(error) && error.response?.status === 401) {
          setAuthenticated(false);
          try {
            await apiClient.post('/invitations/status', { token }, { session: 'optional' });
          } catch (statusError) {
            if (active && axios.isAxiosError(statusError) && [400, 404].includes(statusError.response?.status ?? 0)) {
              sessionStorage.removeItem(STORAGE_KEY);
              setToken(null);
              setExpired(true);
            } else if (active && axios.isAxiosError(statusError) && (statusError.response?.status ?? 0) >= 500) {
              await dialog.alert({ title: '초대 내용을 확인하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
            }
          }
          return;
        }
        if (axios.isAxiosError(error) && [400, 404].includes(error.response?.status ?? 0)) {
          sessionStorage.removeItem(STORAGE_KEY);
          setToken(null);
          setExpired(true);
        } else if (axios.isAxiosError(error) && (error.response?.status ?? 0) >= 500) {
          await dialog.alert({ title: '초대 내용을 확인하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [pathname, token]);

  const handleUnavailable = async (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) return;
    if (!axios.isAxiosError(error) || ![400, 404, 409].includes(error.response?.status ?? 0) || !token) {
      await dialog.alert({ title: '초대를 처리하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
      return;
    }
    if (error.response?.status === 409) {
      const message = typeof error.response.data?.message === 'string' ? error.response.data.message : '';
      if (message.includes('이미 참여 중인 구성원')) {
        sessionStorage.removeItem(STORAGE_KEY);
        setToken(null);
        setInvitation(null);
        await dialog.alert({ title: '이미 참여 중인 가계부예요', description: '초대는 취소했으며, 기존 구성원과 미참여 구성원의 기록은 각각 유지돼요.' });
        router.push('/settlement/monthly');
        return;
      }
      try {
        await apiClient.post('/invitations/status', { token }, { session: 'optional', errorNotice: 'handled' });
        await dialog.alert({ title: '초대를 처리할 수 없어요', description: '잠시 후 다시 시도해 주세요.' });
        return;
      } catch (statusError) {
        if (!axios.isAxiosError(statusError) || ![400, 404].includes(statusError.response?.status ?? 0)) {
          await dialog.alert({ title: '초대를 처리하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
          return;
        }
      }
    }
    sessionStorage.removeItem(STORAGE_KEY);
    setToken(null);
    setInvitation(null);
    setExpired(true);
  };

  const accept = async () => {
    if (!token || busy) return;
    setBusy(true);
    try {
      const { data } = await apiClient.post<InvitationAcceptDto>('/invitations/accept', { token }, { errorNotice: 'handled' });
      if (data?.ledgerId) useLedgerSelection.getState().selectLedger(data.ledgerId);
      queryClient.removeQueries({ queryKey: ['profile'] });
      sessionStorage.removeItem(STORAGE_KEY);
      setToken(null);
      setInvitation(null);
      await dialog.alert({ title: '가계부에 참여했어요', description: '초대받은 가계부에 연결되었어요.' });
      router.push('/settlement/monthly');
    } catch (error) {
      await handleUnavailable(error);
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    if (!token || busy) return;
    const confirmed = await dialog.confirm({ title: '초대를 거절할까요?', description: '다시 참여하려면 새 초대가 필요해요.', confirmText: '거절', cancelText: '취소' });
    if (!confirmed) return;
    setBusy(true);
    try {
      await apiClient.post('/invitations/decline', { token }, { errorNotice: 'handled' });
      sessionStorage.removeItem(STORAGE_KEY);
      setToken(null);
      setInvitation(null);
      await dialog.alert({ title: '초대를 거절했어요' });
      router.push(invitation?.newAccount || (email && invitation?.email && email.toLowerCase() !== invitation.email.toLowerCase()) ? '/onboarding' : '/');
    } catch (error) {
      await handleUnavailable(error);
    } finally {
      setBusy(false);
    }
  };

  const switchAccount = async () => {
    if (busy) return;
    setBusy(true);
    setSessionTransition('ending');
    try {
      await apiClient.post('/auth/logout', undefined, { session: 'optional', errorNotice: 'handled' });
      setSessionTransition('ended');
      queryClient.removeQueries({ queryKey: ['auth', 'me'] });
      queryClient.removeQueries({ queryKey: ['profile'] });
      setInvitation(null);
      toast({ title: '로그아웃했어요', description: '다른 카카오 계정으로 로그인해 주세요.' });
      router.push('/auth?switch=1');
    } catch {
      setSessionTransition('active');
      await dialog.alert({ title: '로그아웃하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    } finally {
      setBusy(false);
    }
  };

  const mismatch = Boolean(email && invitation?.email && email.toLowerCase() !== invitation.email.toLowerCase());
  const role = invitation?.role === 'admin' ? '관리자' : '구성원';
  return (
    <Dialog
      open={Boolean(invitation) || expired}
      onOpenChange={(open) => {
        if (!open && !busy) {
          setInvitation(null);
          setExpired(false);
        }
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[460px] gap-0 overflow-hidden p-0" aria-describedby={undefined} preventOutsideDismiss={Boolean(invitation)}>
        <DialogTitle className="sr-only">가계부 초대</DialogTitle>
        <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/35 px-5 py-4 pr-12 sm:px-6 sm:pr-12">
          <div className="flex items-center gap-2">
            <BrandSymbol className="size-7 shrink-0" />
            <BrandWordmark size="sm" />
          </div>
        </div>
        <DialogBody className="min-h-0 max-h-none gap-5 p-5 sm:p-6">
          {invitation ? (
            <>
              <div className="flex items-start gap-3.5">
                <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-tint text-primary ring-1 ring-inset ring-primary/15">
                  <Home aria-hidden="true" className="size-6" />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-lg font-extrabold tracking-tight text-foreground break-keep">{invitation.ledgerName}</p>
                  </div>
                  <p className="text-sm leading-relaxed font-semibold text-foreground break-keep">{invitation.inviterName}님이 함께 쓸 가계부에 초대했어요.</p>
                </div>
              </div>
              <dl className="space-y-2.5 rounded-xl border border-border bg-muted/35 p-3.5 text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <dt className="text-muted-foreground">초대자</dt>
                  <dd className="font-semibold text-foreground">{invitation.inviterName}</dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <dt className="text-muted-foreground">부여된 역할</dt>
                  <dd className="font-semibold text-foreground">{role}</dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-border pt-2.5">
                  <dt className="text-muted-foreground">초대 이메일</dt>
                  <dd className="font-medium break-all text-foreground">{invitation.email ?? '확인할 수 없음'}</dd>
                </div>
                {invitation.newAccount || mismatch ? (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <dt className="text-muted-foreground">초대 표시 이름</dt>
                    <dd className="font-semibold text-foreground">{invitation.invitedName}</dd>
                  </div>
                ) : null}
              </dl>
              <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs">
                <UserCheck aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
                <span className="text-muted-foreground">로그인 계정</span>
                <span className="min-w-0 flex-1 truncate text-right font-semibold text-foreground">{email ?? '이메일 미제공'}</span>
              </div>
              <div className="space-y-3">
                {mismatch ? (
                  <NoticeBox variant="warning">
                    초대 이메일(<strong>{invitation.email}</strong>)과 다른 카카오 계정으로 로그인했어요. 이 계정으로 참여해도 기존 초대 내역과 그대로 연결돼요.
                  </NoticeBox>
                ) : invitation.newAccount ? (
                  <NoticeBox>
                    초대자가 미리 입력해 둔 표시 이름(<strong>{invitation.invitedName}</strong>)과 세무 설정이 초기 기본값으로 적용돼요.
                  </NoticeBox>
                ) : (
                  <NoticeBox>이미 사용 중인 계정의 이름과 세무 설정이 그대로 적용돼요. 참여 후 가계부를 전환할 수 있어요.</NoticeBox>
                )}
                <div className="space-y-2">
                  <Button type="button" className="w-full" size="lg" disabled={busy} onClick={() => void accept()}>
                    {mismatch ? '이 계정으로 참여하기' : '가계부 참여하기'}
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </Button>
                  {mismatch ? (
                    <div className="space-y-2">
                      <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => void switchAccount()}>
                        <LogOut aria-hidden="true" className="size-3.5" />
                        다른 계정으로 로그인
                      </Button>
                      <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={() => void decline()}>
                        거절하고 새 가계부 만들기
                      </Button>
                    </div>
                  ) : (
                    <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => void decline()}>
                      {invitation.newAccount ? '거절하고 새 가계부 만들기' : '거절하고 내 가계부로 돌아가기'}
                    </Button>
                  )}
                </div>
              </div>
            </>
          ) : expired ? (
            <div className="space-y-5 py-2 text-center">
              <span className="mx-auto inline-flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Link2Off aria-hidden="true" className="size-6" />
              </span>
              <div className="space-y-1.5">
                <p className="text-lg font-extrabold tracking-tight text-foreground break-keep">만료되었거나 취소된 초대예요</p>
                <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-[13px]">
                  초대 링크가 만료되었거나 초대자가 초대를 취소했어요. 가계부 소유자나 관리자에게 새 초대 링크를 요청해 주세요.
                </p>
              </div>
              <div className="space-y-2 pt-1">
                <Button
                  className="w-full"
                  size="lg"
                  onClick={() => {
                    setExpired(false);
                    router.push(authenticated ? '/' : '/auth');
                  }}
                >
                  내 가계부로 가기
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Button>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    setExpired(false);
                    router.push('/onboarding');
                  }}
                >
                  새 가계부 만들기
                </Button>
              </div>
            </div>
          ) : null}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
};
