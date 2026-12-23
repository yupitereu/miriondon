'use client';

import { CreditCard, MessageSquareWarning } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV_ITEMS = [
  { href: '/', label: '카드 상품 관리', icon: CreditCard },
  { href: '/feedback', label: '제보 · 피드백', icon: MessageSquareWarning }
] as const;

export const AdminNav = () => {
  const pathname = usePathname();

  return (
    <nav className="flex items-center gap-1 border-b border-border" aria-label="Admin 메뉴">
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              active
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
            }`}
          >
            <Icon className="size-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
};
