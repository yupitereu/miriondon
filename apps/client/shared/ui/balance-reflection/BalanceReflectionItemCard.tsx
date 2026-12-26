'use client';

import { Checkbox, NoticeBox, cn } from '@repo/ui-core';

import { formatSignedWon, formatWon } from '../../lib';

import { AdjustmentPreviewCard, BalanceAccountSelector, BalancePreviewCard } from './BalanceReflectionPreviews';
import {
  resolveItemAdjustmentNotice,
  resolveItemBalanceNotice,
  type BalanceReflectionItem,
  type BalanceReflectionMode,
  type BalanceReflectionPreview
} from './types';

const getAmountClassName = (tone: BalanceReflectionItem['amountTone'], amount: number) => {
  if (tone === 'income') return 'text-income';
  if (tone === 'expense') return 'text-expense';
  if (tone === 'auto') return amount < 0 ? 'text-expense' : 'text-income';
  return 'text-primary';
};

/** 단일 거래·그룹의 잔액/조정 반영 선택과 미리보기를 렌더링하는 카드. */
export const BalanceReflectionItemCard = ({
  item,
  currentMode,
  previews,
  selectedAccountId,
  saving,
  defaultBalanceNotice,
  defaultAdjustmentNotice,
  defaultUnselectedNotice,
  suppressDefaultNotice = false,
  onChangeMode,
  onSelectAccount
}: {
  item: BalanceReflectionItem;
  currentMode: BalanceReflectionMode;
  previews: readonly BalanceReflectionPreview[];
  selectedAccountId?: string;
  saving: boolean;
  defaultBalanceNotice: string;
  defaultAdjustmentNotice?: string;
  defaultUnselectedNotice: string;
  suppressDefaultNotice?: boolean;
  onChangeMode: (mode: BalanceReflectionMode) => void;
  onSelectAccount: (accountId: string) => void;
}) => {
  const isBalanceChecked = !item.unavailableReason && currentMode === 'balance';
  const isAdjustmentChecked = Boolean(item.adjustmentOption) && currentMode === 'adjustment';

  const accountSelectorNode = item.accountSelector ? (
    <BalanceAccountSelector selector={item.accountSelector} selectedAccountId={selectedAccountId ?? item.accountSelector.selectedAccountId} onSelectAccount={onSelectAccount} />
  ) : null;

  const activeNoticeText = isBalanceChecked
    ? resolveItemBalanceNotice(item, defaultBalanceNotice, selectedAccountId)
    : isAdjustmentChecked
      ? resolveItemAdjustmentNotice(item, defaultAdjustmentNotice)
      : !item.unavailableReason
        ? (item.unselectedNotice ?? defaultUnselectedNotice)
        : '';

  const hasCustomNotice = isBalanceChecked ? Boolean(item.balanceNotice) : isAdjustmentChecked ? Boolean(item.adjustmentNotice) : Boolean(item.unselectedNotice);
  const noticeNode =
    activeNoticeText && (!suppressDefaultNotice || hasCustomNotice) ? (
      <NoticeBox variant="info" className="mt-2.5">
        {activeNoticeText}
      </NoticeBox>
    ) : null;

  return (
    <section
      className={cn(
        'rounded-xl border p-3 text-xs tabular-nums transition-colors',
        currentMode === 'none' && !item.staticNotice ? 'border-border/70 bg-muted/30' : 'border-border bg-card'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-foreground">{item.title}</p>
          {item.headerMeta}
          {item.detail ? <p className="mt-0.5 text-muted-foreground">{item.detail}</p> : null}
        </div>
        <div className="shrink-0 text-right">
          <span className={cn('text-sm font-extrabold', getAmountClassName(item.amountTone, item.amount))}>
            {item.signedAmount || item.kind === 'recovery' ? formatSignedWon(item.amount) : formatWon(item.amount)}
          </span>
        </div>
      </div>

      <div className="mt-2 border-t border-border/70 pt-2">
        {item.staticNotice ? (
          <p className="text-[11px] text-muted-foreground break-keep">{item.staticNotice}</p>
        ) : !item.adjustmentOption ? (
          <>
            <Checkbox
              label="계좌 잔액에 바로 반영"
              disabled={Boolean(item.unavailableReason) || saving}
              checked={isBalanceChecked}
              onCheckedChange={(checked) => onChangeMode(checked === true ? 'balance' : 'none')}
            />
            {item.unavailableReason && currentMode === 'balance' ? <p className="mt-1 text-xs text-muted-foreground">{item.unavailableReason}</p> : null}
            {isBalanceChecked ? accountSelectorNode : null}
            {isBalanceChecked ? <BalancePreviewCard item={item} previews={previews} selectedAccountId={selectedAccountId} /> : null}
            {noticeNode}
          </>
        ) : (
          <>
            <div role="radiogroup" aria-label="반영 방식 선택" className="flex flex-col gap-2">
              {[
                {
                  mode: 'balance' as const,
                  label: '계좌 잔액에 바로 반영',
                  disabled: Boolean(item.unavailableReason),
                  content: isBalanceChecked ? (
                    <div className="mt-2 pl-6">
                      {accountSelectorNode}
                      <BalancePreviewCard item={item} previews={previews} selectedAccountId={selectedAccountId} />
                    </div>
                  ) : item.unavailableReason && currentMode === 'balance' ? (
                    <p className="mt-1 pl-6 text-xs text-muted-foreground">{item.unavailableReason}</p>
                  ) : null
                },
                {
                  mode: 'adjustment' as const,
                  label: item.adjustmentOption.label ?? '추후 옮길 준비 금액만 조정',
                  disabled: false,
                  content: isAdjustmentChecked ? (
                    <div className="mt-2 pl-6">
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
                  <div key={option.mode} className="flex flex-col">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={option.disabled || saving}
                      onClick={() => onChangeMode(option.mode)}
                      className="flex w-full cursor-pointer items-center gap-2 text-left text-xs font-medium text-foreground disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors',
                          selected ? 'border-primary' : 'border-border-strong'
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
          </>
        )}
      </div>
    </section>
  );
};
