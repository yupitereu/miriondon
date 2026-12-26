'use client';

import { dialog } from '@repo/ui-composition';
import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@repo/ui-core';
import { Loader2, LogIn, LogOut, RotateCcw } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { useDemoActions, useDemoPendingKind, useDemoSessionState } from '../model/useDemoSession';

import { apiClient, clearDemoSession, getDemoSession } from '@/shared/api';

const formatExpiryTime = (iso: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(date);
};

const hasRealSessionHint = () => {
  if (typeof document === 'undefined') return false;
  return document.cookie.split('; ').some((item) => item === 'session_hint=1');
};

export const DemoModeBanner = () => {
  const demoSession = useDemoSessionState();
  const pendingKind = useDemoPendingKind();
  const { resetDemo, exitDemo } = useDemoActions();
  const expiryAlertOpened = useRef(false);
  const bannerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const banner = bannerRef.current;
    if (!banner) return;
    let previousHeight = 0;
    const updateHeight = () => {
      const height = banner.getBoundingClientRect().height;
      if (height === previousHeight) return;
      previousHeight = height;
      document.documentElement.style.setProperty('--demo-banner-height', `${height}px`);
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(banner);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--demo-banner-height');
    };
  }, [demoSession]);

  useEffect(() => {
    if (!demoSession) {
      expiryAlertOpened.current = false;
      return;
    }
    const expiresAtMs = new Date(demoSession.expiresAt).getTime();
    if (!Number.isFinite(expiresAtMs)) return;

    const triggerExpiry = () => {
      if (expiryAlertOpened.current) return;
      expiryAlertOpened.current = true;
      void apiClient.delete('/demo/session', { session: 'optional', errorNotice: 'handled' }).catch(() => undefined);
      clearDemoSession();
      void dialog
        .alert({
          title: '체험 시간이 만료되었어요',
          description: '1시간 체험이 종료되어 처음 화면으로 이동해요.\n다시 체험하거나 무료로 시작해 보세요.'
        })
        .then(() => {
          window.location.assign('/');
        });
    };

    const remainingMs = expiresAtMs - Date.now();
    if (remainingMs <= 0) {
      triggerExpiry();
      return;
    }

    const timer = window.setTimeout(triggerExpiry, remainingMs);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() >= expiresAtMs) {
        triggerExpiry();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [demoSession]);

  const busy = resetDemo.isPending || exitDemo.isPending || pendingKind !== null;
  const expiryTime = demoSession ? formatExpiryTime(demoSession.expiresAt) : null;
  const isLoggedInUser = demoSession ? hasRealSessionHint() : false;

  const handleReset = async () => {
    if (!demoSession || busy) return;
    const confirmed = await dialog.confirm({
      title: '체험 가계부를 초기화할까요?',
      description: '체험 중 입력한 데이터가 모두 사라지고 샘플 가계부가 처음 상태로 돌아가요.',
      confirmText: '초기화',
      cancelText: '취소',
      variant: 'destructive'
    });
    if (confirmed && getDemoSession()?.sessionId === demoSession.sessionId) resetDemo.mutate();
  };

  const handleExit = async () => {
    if (!demoSession || busy) return;
    const confirmed = await dialog.confirm({
      title: '체험을 종료할까요?',
      description: '체험 중 입력한 데이터가 모두 사라져요. 그래도 체험을 종료할까요?',
      confirmText: '체험 종료',
      cancelText: '계속 체험하기'
    });
    if (confirmed && getDemoSession()?.sessionId === demoSession.sessionId) exitDemo.mutate('/');
  };

  return (
    <>
      <Dialog open={pendingKind !== null}>
        <DialogContent showCloseButton={false} preventOutsideDismiss onEscapeKeyDown={(event) => event.preventDefault()} className="text-center">
          <DialogHeader className="items-center text-center">
            <span className="mb-1 inline-flex size-11 items-center justify-center rounded-2xl bg-primary-tint text-primary">
              <Loader2 aria-hidden="true" className="size-5 animate-spin motion-reduce:animate-none" />
            </span>
            <DialogTitle>{pendingKind === 'reset' ? '체험 가계부를 초기화하고 있어요' : '체험 가계부를 준비하고 있어요'}</DialogTitle>
            <DialogDescription className="leading-relaxed break-keep">
              1년치 샘플 거래·카드·할부 데이터를 만들고 있어요.
              <br />약 10초 정도 걸릴 수 있으니 잠시만 기다려 주세요.
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>

      {demoSession ? (
        <div ref={bannerRef} role="region" aria-label="체험 모드 안내" className="sticky top-0 z-40 border-b border-primary/20 bg-primary-tint text-foreground">
          <div className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <Badge size="sm" variant="wine" className="shrink-0">
                체험 모드
              </Badge>
              <p className="truncate font-medium text-foreground tabular-nums">{expiryTime ? `샘플 가계부 체험 중 (${expiryTime} 종료)` : '샘플 가계부 체험 중 (1시간 뒤 종료)'}</p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Button type="button" size="sm" disabled={busy} onClick={() => exitDemo.mutate(isLoggedInUser ? '/settlement/monthly' : '/auth')} className="h-8 gap-1 px-2.5 text-xs">
                <LogIn aria-hidden="true" className="size-3.5" />
                <span>내 가계부 시작하기</span>
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void handleReset()} className="h-8 gap-1 px-2.5 text-xs">
                {resetDemo.isPending ? <Loader2 aria-hidden="true" className="size-3.5 animate-spin" /> : <RotateCcw aria-hidden="true" className="size-3.5" />}
                <span>초기화</span>
              </Button>
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void handleExit()} className="h-8 gap-1 px-2 text-xs text-muted-foreground">
                <LogOut aria-hidden="true" className="size-3.5" />
                <span>종료</span>
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};
