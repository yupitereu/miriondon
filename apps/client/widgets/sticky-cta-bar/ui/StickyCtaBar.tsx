'use client';

import { Button } from '@repo/ui-core';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

import { useLedgerProfile, useSession } from '@/features/auth-session';
import { StartDemoButton } from '@/features/demo-session';
import { trackEvent } from '@/shared/lib';

type StickyCtaBarProps = {
  hasSessionHint?: boolean;
  demoLocation?: string;
  ctaLocation?: string;
};

/** 랜딩·기능 가이드 하단에 고정 노출되는 체험 및 시작 CTA 바. */
export const StickyCtaBar = ({ hasSessionHint = true, demoLocation = 'sticky_footer_demo', ctaLocation = 'sticky_footer' }: StickyCtaBarProps) => {
  const session = useSession({ enabled: hasSessionHint });
  const isAuthenticated = session.isSuccess && !session.isFetching;
  const profile = useLedgerProfile(isAuthenticated);
  const destination = isAuthenticated && profile.isSuccess && !profile.isFetching ? (profile.data.ledgers.length ? '/settlement/monthly' : '/onboarding') : '/auth';

  return (
    <aside
      aria-label="미리온돈 시작하기"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-card/95 px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-6px_22px_hsl(var(--foreground)/0.05)] backdrop-blur-md sm:px-6 md:pt-4 md:pb-[calc(1rem+env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-5">
        <div className="hidden md:block">
          <p className="font-bold tracking-tight">나갈 돈 미리 뺀, 온전한 내 돈</p>
          <p className="text-sm text-muted-foreground">혼자 쓰는 돈 관리 기능은 계속 무료예요.</p>
        </div>
        <div className={`mx-auto grid w-full max-w-lg gap-2 md:mx-0 md:w-auto ${isAuthenticated ? 'grid-cols-1' : 'grid-cols-[1.1fr_1fr]'}`}>
          {!isAuthenticated && (
            <StartDemoButton
              location={demoLocation}
              variant="outline"
              size="lg"
              className="min-h-11 w-full gap-1 rounded-xl px-1 text-[13px] font-bold min-[370px]:text-sm sm:px-5 sm:text-base"
            />
          )}
          <Button asChild size="lg" className="min-h-11 w-full gap-1 rounded-xl px-1 text-[13px] font-bold min-[370px]:text-sm sm:px-5 sm:text-base">
            <Link href={destination} onClick={() => trackEvent('cta_click', { location: ctaLocation, destination })}>
              {isAuthenticated ? '내 가계부 작성하기' : '무료로 시작하기'}
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </Button>
        </div>
      </div>
    </aside>
  );
};
