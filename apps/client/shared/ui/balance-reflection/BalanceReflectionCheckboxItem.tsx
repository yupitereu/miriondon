'use client';

import { Checkbox, cn } from '@repo/ui-core';
import type { ReactNode } from 'react';

import { BalanceReflectionItemHeader } from './BalanceReflectionItemHeader';
import { BalancePreviewCard } from './BalanceReflectionPreviews';
import type { BalanceReflectionItem, BalanceReflectionMode, BalanceReflectionPreview } from './types';

/** 체크박스 2지선다(`계좌 잔액 반영` / `반영 안 함`) 항목 카드. */
export const BalanceReflectionCheckboxItem = ({
  item,
  currentMode,
  previews,
  selectedAccountId,
  saving,
  accountSelectorNode,
  noticeNode,
  onChangeMode
}: {
  item: BalanceReflectionItem;
  currentMode: BalanceReflectionMode;
  previews: readonly BalanceReflectionPreview[];
  selectedAccountId?: string;
  saving: boolean;
  accountSelectorNode: ReactNode;
  noticeNode: ReactNode;
  onChangeMode: (mode: BalanceReflectionMode) => void;
}) => {
  const isBalanceChecked = !item.unavailableReason && currentMode === 'balance';
  const isNegativeRow = isBalanceChecked && previews.some((preview) => preview.before + preview.delta < 0);
  const titlePreview = previews.find((preview) => preview.accountName === item.title);

  return (
    <div
      className={cn(
        'px-3 py-2.5 text-xs tabular-nums transition-colors sm:px-3.5',
        isNegativeRow ? 'bg-destructive-tint/35' : !isBalanceChecked ? 'bg-muted/20' : 'bg-card'
      )}
    >
      <BalanceReflectionItemHeader
        item={item}
        muted={!isBalanceChecked}
        titlePreview={titlePreview}
        leading={
          <Checkbox
            aria-label="계좌 잔액에 바로 반영"
            disabled={Boolean(item.unavailableReason) || saving}
            checked={isBalanceChecked}
            onCheckedChange={(checked) => onChangeMode(checked === true ? 'balance' : 'none')}
          />
        }
      />
      {item.headerMeta ? <div className="mt-1.5">{item.headerMeta}</div> : null}
      {item.unavailableReason && currentMode === 'balance' ? <p className="mt-1.5 text-xs text-muted-foreground">{item.unavailableReason}</p> : null}
      {isBalanceChecked && (accountSelectorNode || previews.length > 0) ? (
        <div className="mt-2.5 space-y-2.5">
          {accountSelectorNode}
          <BalancePreviewCard item={item} previews={previews} selectedAccountId={selectedAccountId} />
        </div>
      ) : null}
      {noticeNode}
    </div>
  );
};
