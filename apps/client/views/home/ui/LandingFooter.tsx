'use client';

import { Button } from '@repo/ui-core';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

import { renderLandingNumbers } from './landing-numbers';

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
      <footer className="border-t border-border/70 bg-background pt-8 pb-36 md:pb-32">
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

      <aside className="fixed inset-x-0 bottom-0 z-30 bg-background py-4 shadow-[0_-8px_16px_4px_hsl(var(--background))] md:py-5">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-2.5 px-4 sm:px-6 md:flex-row md:items-center md:justify-between md:gap-6">
          <div className="text-center md:text-left">
            <p className="text-xs font-bold text-foreground break-keep sm:text-sm md:text-base">
              카드값·할부·순생활비, 오차 없이 맞추는 가계부 <span className="text-primary">지금 시작해 보세요</span>
            </p>
            <p className="mt-0.5 hidden text-xs text-muted-foreground md:block">{renderLandingNumbers('기본 기능 제한 없이 무료 · 베타 기간 플러스 6개월 무료 이용권 제공')}</p>
          </div>
          <div className="flex w-full shrink-0 flex-col gap-2 sm:flex-row md:w-auto">
            <StartDemoButton location="sticky_footer_demo" variant="outline" size="lg" className="h-12 w-full rounded-xl px-5 text-[15px] font-bold md:w-auto" />
            <Button asChild size="lg" className="h-12 w-full shrink-0 rounded-xl px-7 text-[15px] font-bold shadow-[0_8px_24px_-8px_hsl(var(--primary)/0.6)] md:w-auto md:px-8">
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
