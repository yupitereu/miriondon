'use client';

import { cn } from '@repo/ui-core';
import type { ReactNode } from 'react';

import { formatSignedWon, formatWon } from '../../lib';

import { AccountKindIcon } from './BalanceReflectionPreviews';
import type { BalanceReflectionItem, BalanceReflectionPreview } from './types';

const getAmountClassName = (tone: BalanceReflectionItem['amountTone'], amount: number) => {
  if (tone === 'income') return 'text-income';
  if (tone === 'expense') return 'text-expense';
  if (tone === 'auto') return amount < 0 ? 'text-expense' : 'text-income';
  return 'text-primary';
};

/** `BalanceReflection` 항목 카드 공통 헤더 (체크박스 슬롯·아이콘·제목·배지·금액). */
export const BalanceReflectionItemHeader = ({
  item,
  muted,
  leading,
  titlePreview
}: {
  item: BalanceReflectionItem;
  muted: boolean;
  leading?: ReactNode;
  titlePreview?: BalanceReflectionPreview;
}) => {
  const formattedAmount = item.signedAmount || item.kind === 'recovery' ? formatSignedWon(item.amount) : formatWon(item.amount);
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {leading}
        <div className="min-w-0 flex-1">
          <p className={cn('inline-flex max-w-full items-center gap-1.5 text-sm font-bold', muted ? 'text-muted-foreground' : 'text-foreground')}>
            {titlePreview ? <AccountKindIcon name={item.title} isCash={titlePreview.isCash} assetKind={titlePreview.assetKind} /> : null}
            <span className="truncate">{item.title}</span>
            {item.titleBadge}
          </p>
          {item.detail ? <p className="mt-0.5 text-xs text-muted-foreground">{item.detail}</p> : null}
        </div>
      </div>
      <span className={cn('shrink-0 text-sm font-extrabold', muted ? 'text-muted-foreground' : getAmountClassName(item.amountTone, item.amount))}>
        {formattedAmount}
      </span>
    </div>
  );
};
