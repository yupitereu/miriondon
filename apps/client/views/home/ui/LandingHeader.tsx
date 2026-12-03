import { Button } from '@repo/ui-core';
import Link from 'next/link';

import { BrandSymbol, BrandWordmark } from '@/shared/ui';

const NAV_ITEMS = [
  { href: '#features', label: '핵심 기능' },
  { href: '#how-to-start', label: '시작 방법' },
  { href: '#security', label: '보안' },
  { href: '#faq', label: '자주 묻는 질문' }
];

export const LandingHeader = () => (
  <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur-lg">
    <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
      <Link href="/" className="flex shrink-0 items-center gap-2">
        <BrandSymbol className="size-7 shrink-0 sm:size-8" />
        <BrandWordmark size="sm" className="text-lg sm:text-xl" />
      </Link>

      <nav aria-label="랜딩 섹션 이동" className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex">
        {NAV_ITEMS.map((item) => (
          <a key={item.href} href={item.href} className="transition-colors hover:text-foreground">
            {item.label}
          </a>
        ))}
      </nav>

      <Button asChild variant="ghost" size="sm">
        <Link href="/auth">로그인</Link>
      </Button>
    </div>
  </header>
);
