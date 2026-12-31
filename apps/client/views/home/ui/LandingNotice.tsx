import { NoticeBox, cn } from '@repo/ui-core';
import { CircleCheck, Info } from 'lucide-react';
import type { ReactNode } from 'react';

export const LandingNotice = ({ children, complete = false }: { children: ReactNode; complete?: boolean }) => (
  <NoticeBox aria-live="polite" icon={complete ? CircleCheck : Info} className={cn('rounded-xl border-0 text-sm leading-relaxed font-medium', complete && 'bg-positive-tint text-positive')}>
    {children}
  </NoticeBox>
);
