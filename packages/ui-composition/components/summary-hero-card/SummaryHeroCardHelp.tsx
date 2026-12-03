'use client';

import { Popover, PopoverContent, PopoverTrigger } from '@repo/ui-core';
import { CircleHelp } from 'lucide-react';
import type { ReactNode } from 'react';

export const SummaryHeroCardHelp = ({ label, content }: { label: string; content: ReactNode }) => (
  <Popover>
    <PopoverTrigger asChild>
      <button
        type="button"
        aria-label={label}
        className="-my-0.5 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-hero-foreground/85 transition-colors hover:bg-hero-foreground/15 hover:text-hero-foreground focus-visible:outline-2 focus-visible:outline-hero-foreground"
      >
        <CircleHelp aria-hidden="true" className="size-3.5" />
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed text-foreground break-keep">
      {content}
    </PopoverContent>
  </Popover>
);
