'use client';

import { dialog } from '@repo/ui-composition';
import axios from 'axios';
import { ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { preconnect } from 'react-dom';

import { useLedgerProfile, useSession } from '@/features/auth-session';
import { setSessionTransition } from '@/shared/api';
import { trackEvent } from '@/shared/lib';
import { BrandSymbol, BrandWordmark } from '@/shared/ui';

const apiUrl = process.env.NEXT_PUBLIC_API_SERVER_URL ?? 'http://localhost:8000';
const KAKAO_AUTH_ORIGIN = 'https://kauth.kakao.com';

const resolveOrigin = (value: string) => {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
};

export const AuthView = ({ shouldCheckSession = true }: { shouldCheckSession?: boolean }) => {
  const router = useRouter();
  const [startingLogin, setStartingLogin] = useState(false);
  const authTrackedRef = useRef(false);
  const { isSuccess, isFetching, error } = useSession({ enabled: shouldCheckSession });
  const profile = useLedgerProfile(isSuccess && !isFetching);

  useEffect(() => {
    const apiOrigin = resolveOrigin(apiUrl);
    if (apiOrigin) preconnect(apiOrigin);
    preconnect(KAKAO_AUTH_ORIGIN);
  }, []);

  useEffect(() => {
    if (shouldCheckSession || typeof window.fetch !== 'function') return;
    const controller = new AbortController();
    void window.fetch(`${apiUrl}/`, { method: 'GET', mode: 'cors', credentials: 'omit', signal: controller.signal }).catch(() => {});
    return () => controller.abort();
  }, [shouldCheckSession]);

  useEffect(() => {
    const handlePageShow = () => setStartingLogin(false);
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  useEffect(() => {
    if (axios.isAxiosError(error) && (error.response?.status ?? 0) >= 500) {
      void dialog.alert({ title: '로그인 상태를 확인하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  }, [error]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const loginFailed = url.searchParams.get('login') === 'failed';
    if (loginFailed) {
      url.searchParams.delete('login');
      window.history.replaceState(window.history.state, '', url.toString());
      void dialog.alert({ title: '로그인을 완료하지 못했어요', description: '다시 시도해 주세요.' });
    }
  }, []);

  useEffect(() => {
    if (isSuccess && !isFetching) setSessionTransition('active');
  }, [isFetching, isSuccess]);

  useEffect(() => {
    if (isSuccess && !isFetching && profile.isSuccess && !profile.isFetching) {
      if (!authTrackedRef.current) {
        authTrackedRef.current = true;
        trackEvent('auth_complete', { provider: 'kakao', is_new_user: profile.data.ledgers.length === 0 });
      }
      router.replace(profile.data.ledgers.length ? '/settlement/monthly' : '/onboarding');
    }
  }, [isSuccess, isFetching, profile.data, profile.isFetching, profile.isSuccess, router]);

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-background px-5 py-10 text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 h-[320px] w-[520px] -translate-x-1/2 rounded-full bg-linear-to-tr from-primary/10 via-primary-tint/50 to-brand-secondary/10 blur-3xl"
      />
      <div className="relative flex w-full max-w-[360px] flex-col items-center">
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-2.5">
            <BrandSymbol className="size-10 shrink-0" />
            <BrandWordmark size="lg" className="text-[28px]" />
          </div>
          <p className="mt-2.5 text-[15px] font-semibold tracking-[-0.02em] text-muted-foreground break-keep">
            나갈 돈 <span className="font-bold text-primary">미리</span> 뺀 <span className="font-bold text-brand-secondary">온</span>전한 내 <span className="font-bold text-brand-secondary">돈</span>
          </p>
        </div>
        <div className="mt-9 w-full space-y-3.5">
          <>
            <p className="text-center text-xs leading-relaxed text-muted-foreground break-keep sm:text-[13px]">
              카카오 계정으로 새 가계부를 만들거나,
              <br />
              초대받은 가계부에 바로 참여할 수 있어요.
            </p>
            <button
              type="button"
              disabled={startingLogin}
              aria-busy={startingLogin}
              onClick={() => {
                if (startingLogin) return;
                setStartingLogin(true);
                trackEvent('auth_start', { provider: 'kakao' });
                window.location.assign(`${apiUrl}/auth/kakao/start${new URLSearchParams(window.location.search).get('switch') === '1' ? '?prompt=login' : ''}`);
              }}
              className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[12px] bg-[#FEE500] px-4 text-[15px] font-semibold text-black/85 transition-colors hover:bg-[#F5DC00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 active:bg-[#EAD000] disabled:cursor-wait disabled:opacity-80"
            >
              {startingLogin ? (
                <>
                  <Loader2 aria-hidden="true" className="size-[18px] shrink-0 animate-spin text-black" />
                  카카오로 이동 중…
                </>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-[18px] shrink-0 text-black">
                    <path d="M12 3C6.477 3 2 6.463 2 10.736c0 2.742 1.823 5.15 4.568 6.517-.154.56-.991 3.606-1.023 3.84 0 0-.02.172.091.238.111.066.242.015.242.015.32-.045 3.708-2.423 4.294-2.838.59.084 1.2.128 1.828.128 5.523 0 10-3.463 10-7.736S17.523 3 12 3Z" />
                  </svg>
                  카카오 로그인
                </>
              )}
            </button>
            {isSuccess && profile.isError && (
              <button type="button" className="w-full text-center text-sm text-primary underline" onClick={() => void profile.refetch()}>
                가계부 정보 다시 확인
              </button>
            )}
            <p className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-muted-foreground break-keep">
              <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
              <span>금융 기록은 암호화되어 안전하게 보관돼요.</span>
            </p>
          </>
        </div>
        <div className="mt-8 flex w-full flex-col items-center gap-4 border-t border-border/70 pt-5">
          <p className="text-center text-[11px] leading-relaxed text-muted-foreground break-keep">
            이용하시려면{' '}
            <Link href="/terms" className="font-medium text-foreground underline underline-offset-2">
              이용약관
            </Link>{' '}
            및{' '}
            <Link href="/privacy" className="font-medium text-foreground underline underline-offset-2">
              개인정보 처리방침
            </Link>
            에 동의해 주세요.
          </p>
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-primary">
            <ArrowLeft aria-hidden="true" className="size-3.5" />
            서비스 소개로 돌아가기
          </Link>
        </div>
      </div>
    </main>
  );
};
