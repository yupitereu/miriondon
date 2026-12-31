import { cn } from '@repo/ui-core';
import { MousePointerClick } from 'lucide-react';
import type { ReactNode } from 'react';

/** 랜딩 체험 영역에서 사용자가 직접 눌러볼 수 있는 조작을 안내하는 배지. */
export const LandingActionHint = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cn('inline-flex items-center gap-1.5 rounded-full bg-primary-tint px-3 py-1 text-xs font-bold text-primary ring-1 ring-inset ring-primary/20', className)}>
    <MousePointerClick aria-hidden="true" className="size-3.5 shrink-0" />
    <span>{children}</span>
  </span>
);
