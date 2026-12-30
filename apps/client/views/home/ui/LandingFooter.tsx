'use client';

import { Button } from '@repo/ui-core';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

import { useLedgerProfile, useSession } from '@/features/auth-session';
import { StartDemoButton } from '@/features/demo-session';
import { trackEvent } from '@/shared/lib';
import { BrandSymbol, BrandWordmark } from '@/shared/ui';

export const LandingFooter = ({ hasSessionHint = true }: { hasSessionHint?: boolean }) => {
  const session = useSession({ enabled: hasSessionHint });
  const profile = useLedgerProfile(session.isSuccess && !session.isFetching);
  const destination = session.isSuccess && !session.isFetching && profile.isSuccess && !profile.isFetching ? (profile.data.ledgers.length ? '/settlement/monthly' : '/onboarding') : '/auth';

  return (
    <>
      <section className="bg-primary-solid px-5 py-20 text-center text-white">
        <h2 className="text-3xl text-balance font-extrabold tracking-tight break-keep sm:text-[42px]">나갈 돈 미리 뺀, 온전한 내 돈</h2>
        <a className="mt-6 inline-block underline underline-offset-4" href="https://blog.naver.com/yupitereu/224535387411" target="_blank" rel="noopener noreferrer">
          10년 쓰던 엑셀 가계부를 직접 바꾼 이야기 ↗
        </a>
      </section>
      <footer className="border-t border-border/70 bg-background pt-8 pb-[calc(7rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-4 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <BrandSymbol className="size-5 shrink-0" />
            <BrandWordmark size="sm" className="text-sm" />
            <span className="text-muted-foreground/70">· 나갈 돈 미리 뺀 온전한 내 돈</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-5">
            <Link href="/guides" className="transition-colors hover:text-foreground">
              기능 가이드
            </Link>
            <Link href="/terms" className="transition-colors hover:text-foreground">
              이용약관
            </Link>
            <Link href="/privacy" className="font-medium text-foreground transition-colors hover:text-primary">
              개인정보 처리방침
            </Link>
            <a href="mailto:miriondon.support@gmail.com" className="transition-colors hover:text-foreground">
              문의하기
            </a>
          </div>
        </div>
      </footer>
      <aside
        aria-label="미리온돈 시작하기"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-card/95 px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-6px_22px_hsl(var(--foreground)/0.05)] backdrop-blur-md sm:px-6 md:pt-4 md:pb-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-5">
          <div className="hidden md:block">
            <p className="font-bold tracking-tight">나갈 돈 미리 뺀, 온전한 내 돈</p>
            <p className="text-sm text-muted-foreground">혼자 쓰는 돈 관리 기능은 계속 무료예요.</p>
          </div>
          <div className="mx-auto grid w-full max-w-lg grid-cols-[1.1fr_1fr] gap-2 md:mx-0 md:w-auto">
            <StartDemoButton
              location="sticky_footer_demo"
              variant="outline"
              size="lg"
              className="min-h-11 w-full gap-1 rounded-xl px-1 text-[13px] font-bold min-[370px]:text-sm sm:px-5 sm:text-base"
            />
            <Button asChild size="lg" className="min-h-11 w-full gap-1 rounded-xl px-1 text-[13px] font-bold min-[370px]:text-sm sm:px-5 sm:text-base">
              <Link href={destination} onClick={() => trackEvent('cta_click', { location: 'sticky_footer', destination })}>
                무료로 시작하기
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </Button>
          </div>
        </div>
      </aside>
    </>
  );
};
