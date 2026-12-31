'use client';

import { cn } from '@repo/ui-core';
import type { ReactNode } from 'react';

import { BalanceReflectionItemHeader } from './BalanceReflectionItemHeader';
import { AdjustmentPreviewCard, BalancePreviewCard } from './BalanceReflectionPreviews';
import type { BalanceReflectionItem, BalanceReflectionMode, BalanceReflectionPreview } from './types';

/** 라디오 3단 선택(`잔액 반영` / `조정 금액만 조정` / `반영 안 함`) 항목 카드. */
export const BalanceReflectionRadioItem = ({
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
  const isAdjustmentChecked = Boolean(item.adjustmentOption) && currentMode === 'adjustment';

  return (
    <div className={cn('px-3.5 py-3 text-xs tabular-nums transition-colors', currentMode === 'none' ? 'bg-muted/20' : 'bg-card')}>
      <BalanceReflectionItemHeader item={item} muted={false} />
      {item.headerMeta ? <div className="mt-1.5">{item.headerMeta}</div> : null}

      <div className="mt-2.5">
        <div role="radiogroup" aria-label="반영 방식 선택" className="flex flex-col gap-1.5">
          {[
            {
              mode: 'balance' as const,
              label: '계좌 잔액에 바로 반영',
              disabled: Boolean(item.unavailableReason),
              content: isBalanceChecked ? (
                <div className="mt-1.5 pl-6">
                  {accountSelectorNode}
                  <BalancePreviewCard item={item} previews={previews} selectedAccountId={selectedAccountId} />
                </div>
              ) : item.unavailableReason && currentMode === 'balance' ? (
                <p className="mt-1 pl-6 text-xs text-muted-foreground">{item.unavailableReason}</p>
              ) : null
            },
            {
              mode: 'adjustment' as const,
              label: item.adjustmentOption?.label ?? '추후 옮길 준비 금액만 조정',
              disabled: false,
              content: isAdjustmentChecked ? (
                <div className="mt-1.5 pl-6">
                  {accountSelectorNode}
                  <AdjustmentPreviewCard item={item} selectedAccountId={selectedAccountId} />
                </div>
              ) : null
            },
            {
              mode: 'none' as const,
              label: '반영 안 함',
              disabled: false,
              content: null
            }
          ].map((option) => {
            const selected = currentMode === option.mode && !option.disabled;
            return (
              <div
                key={option.mode}
                className={cn(
                  'flex flex-col rounded-lg border px-2.5 py-2 transition-colors',
                  selected ? 'border-primary/30 bg-primary-tint/25' : 'border-transparent bg-muted/25 hover:bg-muted/45'
                )}
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={option.disabled || saving}
                  onClick={() => onChangeMode(option.mode)}
                  className="flex w-full cursor-pointer items-center gap-2 text-left text-xs font-semibold text-foreground disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors',
                      selected ? 'border-primary bg-card' : 'border-border-strong bg-card'
                    )}
                  >
                    {selected ? <span className="size-2 rounded-full bg-primary" /> : null}
                  </span>
                  <span>{option.label}</span>
                </button>
                {option.content}
              </div>
            );
          })}
        </div>
        {noticeNode}
      </div>
    </div>
  );
};
