'use client';

import { ProgressBar } from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';

type CreditTrackProps = {
  order?: number;
  label: string;
  hint?: string;
  remaining: number;
  total: number;
  ariaLabel: string;
  actionLabel?: string;
  onAction?: () => void;
};

export const CreditTrack = ({ order, label, hint, remaining, total, ariaLabel, actionLabel, onAction }: CreditTrackProps) => {
  const percent = total > 0 ? (remaining / total) * 100 : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-xs font-semibold text-foreground">
            {order != null ? <span className="mr-1 text-muted-foreground tabular-nums">{order}.</span> : null}
            {label}
          </span>
          {hint ? <span className="text-[11px] text-muted-foreground">{hint}</span> : null}
          {actionLabel && onAction ? (
            <button
              type="button"
              onClick={onAction}
              className="-my-1.5 inline-flex min-h-8 cursor-pointer items-center gap-0.5 rounded px-1.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
            >
              <span>{actionLabel}</span>
              <ChevronRight aria-hidden="true" className="size-3.5" />
            </button>
          ) : null}
        </div>
        <span className="ml-auto shrink-0 text-right text-xs tabular-nums">
          <strong className="font-semibold text-foreground">잔여 {remaining.toLocaleString()}C</strong>
          <span className="text-muted-foreground"> / {total.toLocaleString()}C</span>
        </span>
      </div>
      <ProgressBar value={percent} aria-label={ariaLabel} />
    </div>
  );
};
