'use client';

import Link from 'next/link';

import { BrandSymbol, BrandWordmark } from '@/shared/ui';
import { StickyCtaBar } from '@/widgets/sticky-cta-bar';

export const LandingFooter = ({ hasSessionHint = true }: { hasSessionHint?: boolean }) => (
  <>
    <section className="bg-primary-solid px-5 py-20 text-center text-white">
      <h2 className="text-3xl text-balance font-extrabold tracking-tight break-keep sm:text-[42px]">나갈 돈 미리 뺀, 온전한 내 돈</h2>
      <a className="mt-6 inline-block underline underline-offset-4" href="https://blog.naver.com/yupitereu/224535387411" target="_blank" rel="noopener noreferrer">
        10년 쓰던 엑셀 가계부를 직접 바꾼 이야기 ↗
      </a>
    </section>
    <footer className="border-t border-border/70 bg-background pt-8 pb-[calc(7rem+env(safe-area-inset-bottom))]">
      <div className="mx-auto flex w-full max-w-[1168px] flex-col items-center justify-between gap-4 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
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
    <StickyCtaBar hasSessionHint={hasSessionHint} />
  </>
);
