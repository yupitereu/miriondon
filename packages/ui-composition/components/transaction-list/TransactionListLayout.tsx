'use client';

import { Badge, CardHeader, CardTitle, cn } from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

export type TransactionListHeaderProps = {
  title: string;
  count: number;
  actions?: ReactNode;
  mobileLeading?: ReactNode;
  trailing?: ReactNode;
};

export const TransactionListHeader = ({ title, count, actions, mobileLeading, trailing }: TransactionListHeaderProps) => (
  <CardHeader className={cn('flex flex-row items-center border-b border-border px-3.5 md:px-4 md:py-3', mobileLeading ? 'gap-1.5 py-1.5 md:gap-2' : 'gap-2 py-2.5')}>
    {mobileLeading ? <div className="-ml-2.5 shrink-0 md:hidden">{mobileLeading}</div> : null}
    <CardTitle className="text-sm font-bold text-foreground md:text-base">{title}</CardTitle>
    <Badge variant="count" className="tabular-nums">
      {count}건
    </Badge>
    {trailing ? <div className="ml-auto flex shrink-0 items-center gap-1.5">{trailing}</div> : null}
    {actions ? <div className={cn('flex items-center gap-1.5 md:hidden', !trailing && 'ml-auto')}>{actions}</div> : null}
  </CardHeader>
);

export type TransactionMobileRowProps = {
  date: ReactNode;
  category?: ReactNode;
  content: ReactNode;
  amount: ReactNode;
  metadata?: ReactNode;
  status?: ReactNode;
  leading?: ReactNode;
  showChevron?: boolean;
  buttonClassName?: string;
  onClick: () => void;
};

export const TransactionMobileRow = ({ date, category, content, amount, metadata, status, leading, showChevron = true, buttonClassName, onClick }: TransactionMobileRowProps) => {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          {category ? <div className="min-w-0 truncate">{category}</div> : null}
          {category && date ? (
            <span aria-hidden="true" className="shrink-0 text-xs text-muted-foreground">
              ·
            </span>
          ) : null}
          {date ? <div className="shrink-0">{date}</div> : null}
        </div>
        {status ? (
          <div className="flex shrink-0 items-center gap-1.5">
            {status}
            <span aria-hidden="true" className="size-4 shrink-0" />
          </div>
        ) : null}
      </div>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {content}
          {metadata}
        </div>
        <div className="flex shrink-0 items-start gap-1.5 leading-5">
          {amount}
          {showChevron ? (
            <span aria-hidden="true" className="flex h-5 shrink-0 items-center text-muted-foreground">
              <ChevronRight className="size-4" />
            </span>
          ) : null}
        </div>
      </div>
    </>
  );

  if (leading) {
    return (
      <div className="flex items-center gap-1.5 px-3.5 py-3 transition-colors hover:bg-muted/35">
        <div className="-ml-2.5 shrink-0">{leading}</div>
        <button type="button" onClick={onClick} className={cn('flex min-w-0 flex-1 cursor-pointer flex-col gap-1 text-left focus-visible:outline-2 focus-visible:outline-primary', buttonClassName)}>
          {body}
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('flex min-h-11 w-full cursor-pointer flex-col gap-1 p-3.5 text-left transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-primary', buttonClassName)}
    >
      {body}
    </button>
  );
};
