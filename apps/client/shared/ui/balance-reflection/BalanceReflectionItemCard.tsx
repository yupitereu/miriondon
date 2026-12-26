'use client';

import { Checkbox, NoticeBox, cn } from '@repo/ui-core';

import { formatSignedWon, formatWon } from '../../lib';

import { AccountKindIcon, AdjustmentPreviewCard, BalanceAccountSelector, BalancePreviewCard } from './BalanceReflectionPreviews';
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

  const isCheckboxMode = !item.staticNotice && !item.adjustmentOption;
  const isNegativeRow = isBalanceChecked && previews.some((preview) => preview.before + preview.delta < 0);
  const singleAccountPreview = previews.length === 1 && previews[0]!.accountName === item.title && previews[0]!.delta === item.amount && !item.accountSelector ? previews[0]! : null;

  if (isCheckboxMode) {
    if (singleAccountPreview) {
      const after = singleAccountPreview.before + singleAccountPreview.delta;
      return (
        <div
          className={cn(
            'flex items-center gap-2 px-3 py-2.5 text-xs tabular-nums transition-colors sm:px-3.5',
            isNegativeRow ? 'bg-destructive-tint/35' : !isBalanceChecked ? 'bg-muted/20' : 'bg-card'
          )}
        >
          <Checkbox
            aria-label="계좌 잔액에 바로 반영"
            disabled={Boolean(item.unavailableReason) || saving}
            checked={isBalanceChecked}
            onCheckedChange={(checked) => onChangeMode(checked === true ? 'balance' : 'none')}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className={cn('inline-flex min-w-0 items-center gap-1.5 text-sm font-bold', !isBalanceChecked ? 'text-muted-foreground' : 'text-foreground')}>
                <AccountKindIcon name={singleAccountPreview.accountName} isCash={singleAccountPreview.isCash} />
                <span className="truncate">{item.title}</span>
              </p>
              {isBalanceChecked ? (
                <strong className={cn('shrink-0 text-sm font-extrabold', after < 0 ? 'text-destructive' : 'text-foreground')}>{formatWon(after)}</strong>
              ) : (
                <span className="shrink-0 text-xs font-medium text-muted-foreground">반영 안 함</span>
              )}
            </div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2 text-xs">
              <span className="truncate text-muted-foreground">현재 {formatWon(singleAccountPreview.before)}</span>
              <span className={cn('shrink-0 font-semibold', !isBalanceChecked ? 'text-muted-foreground/70 line-through' : getAmountClassName(item.amountTone, item.amount))}>
                {formatSignedWon(singleAccountPreview.delta)}
              </span>
            </div>
            {item.unavailableReason && currentMode === 'balance' ? <p className="mt-1 text-xs text-muted-foreground">{item.unavailableReason}</p> : null}
            {noticeNode}
          </div>
        </div>
      );
    }

    return (
      <div
        className={cn(
          'px-3 py-2.5 text-xs tabular-nums transition-colors sm:px-3.5',
          isNegativeRow ? 'bg-destructive-tint/35' : !isBalanceChecked ? 'bg-muted/20' : 'bg-card'
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Checkbox
              aria-label="계좌 잔액에 바로 반영"
              disabled={Boolean(item.unavailableReason) || saving}
              checked={isBalanceChecked}
              onCheckedChange={(checked) => onChangeMode(checked === true ? 'balance' : 'none')}
            />
            <div className="min-w-0 flex-1">
              <p className={cn('inline-flex max-w-full items-center gap-1.5 text-sm font-bold', !isBalanceChecked ? 'text-muted-foreground' : 'text-foreground')}>
                {previews.some((preview) => preview.accountName === item.title) ? (
                  <AccountKindIcon name={item.title} isCash={previews.find((preview) => preview.accountName === item.title)?.isCash} />
                ) : null}
                <span className="truncate">{item.title}</span>
              </p>
              {item.headerMeta}
              {item.detail ? <p className="mt-0.5 text-xs text-muted-foreground">{item.detail}</p> : null}
            </div>
          </div>
          <span className={cn('shrink-0 text-sm font-extrabold', !isBalanceChecked ? 'text-muted-foreground' : getAmountClassName(item.amountTone, item.amount))}>
            {item.signedAmount || item.kind === 'recovery' ? formatSignedWon(item.amount) : formatWon(item.amount)}
          </span>
        </div>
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
  }

  return (
    <div className={cn('px-3.5 py-3 text-xs tabular-nums transition-colors', currentMode === 'none' && !item.staticNotice ? 'bg-muted/20' : 'bg-card')}>
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-foreground">{item.title}</p>
          {item.headerMeta}
          {item.detail ? <p className="mt-0.5 text-xs text-muted-foreground">{item.detail}</p> : null}
        </div>
        <span className={cn('shrink-0 text-sm font-extrabold', getAmountClassName(item.amountTone, item.amount))}>
          {item.signedAmount || item.kind === 'recovery' ? formatSignedWon(item.amount) : formatWon(item.amount)}
        </span>
      </div>

      <div className="mt-2.5">
        {item.staticNotice ? (
          <p className="text-xs text-muted-foreground break-keep">{item.staticNotice}</p>
        ) : (
          <>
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
                  label: item.adjustmentOption!.label ?? '추후 옮길 준비 금액만 조정',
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
          </>
        )}
      </div>
    </div>
  );
};
