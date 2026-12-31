'use client';

import { BalanceReflectionItemHeader } from './BalanceReflectionItemHeader';
import type { BalanceReflectionItem } from './types';

/** 잔액 변동이 없거나 자동 반영 불가한 안내 전용(`staticNotice`) 항목 카드. */
export const BalanceReflectionStaticItem = ({ item }: { item: BalanceReflectionItem }) => (
  <div className="bg-card px-3.5 py-3 text-xs tabular-nums transition-colors">
    <BalanceReflectionItemHeader item={item} muted={false} />
    {item.headerMeta ? <div className="mt-1.5">{item.headerMeta}</div> : null}
    <p className="mt-2.5 text-xs text-muted-foreground break-keep">{item.staticNotice}</p>
  </div>
);
