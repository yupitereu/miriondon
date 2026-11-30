'use client';

import { ArrowLeft, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useSyncExternalStore } from 'react';

import { BRAND_SECONDARY_TEXT_CLASS, MiriondonSymbol, MiriondonWordmark } from '@/shared/BrandLogo';

const subscribeNoop = () => () => {};
const getClientSearch = () => window.location.search;
const getServerSearch = () => '';

const KakaoSymbol = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M12 3C6.477 3 2 6.463 2 10.736c0 2.742 1.823 5.15 4.568 6.517-.154.56-.991 3.606-1.023 3.84 0 0-.02.172.091.238.111.066.242.015.242.015.32-.045 3.708-2.423 4.294-2.838.59.084 1.2.128 1.828.128 5.523 0 10-3.463 10-7.736S17.523 3 12 3Z" />
  </svg>
);

export const AuthPreview = () => {
  const search = useSyncExternalStore(subscribeNoop, getClientSearch, getServerSearch);

  const landingHref = search ? `/preview/landing${search}` : '/preview/landing';
  const onboardingHref = search ? `/preview/onboarding${search}` : '/preview/onboarding';
  const termsHref = search ? `/preview/terms${search}` : '/preview/terms';
  const privacyHref = search ? `/preview/privacy${search}` : '/preview/privacy';

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-background px-5 py-10 text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 h-[320px] w-[520px] -translate-x-1/2 rounded-full bg-gradient-to-tr from-primary/10 via-primary-tint/50 to-[#2F4E6E]/10 blur-3xl"
      />

      <div className="relative flex w-full max-w-[360px] flex-col items-center">
        {/* 브랜드 로고 + 슬로건 */}
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-2.5">
            <MiriondonSymbol className="size-10 shrink-0" />
            <MiriondonWordmark size="lg" className="text-[28px]" />
          </div>
          <p className="mt-2.5 text-[15px] font-semibold tracking-[-0.02em] text-muted-foreground break-keep">
            나갈 돈 <span className="font-bold text-primary">미리</span> 뺀 <span className={`font-bold ${BRAND_SECONDARY_TEXT_CLASS}`}>온</span>전한 내{' '}
            <span className={`font-bold ${BRAND_SECONDARY_TEXT_CLASS}`}>돈</span>
          </p>
        </div>

        {/* 로그인 안내 & CTA */}
        <div className="mt-9 w-full space-y-3.5">
          <p className="text-center text-xs leading-relaxed text-muted-foreground break-keep sm:text-[13px]">
            카카오 계정으로 새 가계부를 만들거나,
            <br />
            초대받은 가계부에 바로 참여할 수 있어요.
          </p>

          <Link
            href={onboardingHref}
            className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[12px] bg-[#FEE500] px-4 text-[15px] font-semibold text-black/85 transition-colors hover:bg-[#F5DC00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 active:bg-[#EAD000]"
          >
            <KakaoSymbol className="size-[18px] shrink-0 text-black" />
            <span>카카오 로그인</span>
          </Link>

          <p className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-muted-foreground break-keep">
            <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
            <span>금융 기록은 암호화되어 안전하게 보관돼요.</span>
          </p>
        </div>

        {/* 약관 및 랜딩 복귀 링크 */}
        <div className="mt-8 flex w-full flex-col items-center gap-4 border-t border-border/70 pt-5">
          <p className="text-center text-[11px] leading-relaxed text-muted-foreground break-keep">
            이용하시려면{' '}
            <Link href={termsHref} className="font-medium text-foreground underline underline-offset-2 transition-colors hover:text-primary">
              이용약관
            </Link>{' '}
            및{' '}
            <Link href={privacyHref} className="font-medium text-foreground underline underline-offset-2 transition-colors hover:text-primary">
              개인정보 처리방침
            </Link>
            에 동의해 주세요.
          </p>

          <Link href={landingHref} className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft aria-hidden="true" className="size-3.5" />
            <span>서비스 소개로 돌아가기</span>
          </Link>
        </div>
      </div>
    </main>
  );
};
