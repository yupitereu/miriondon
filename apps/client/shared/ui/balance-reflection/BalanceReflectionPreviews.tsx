'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';

import { formatSignedWon, formatWon } from '../../lib';

import { resolveTransferAdjustment, type BalanceReflectionItem, type BalanceReflectionPreview } from './types';

/** 항목 카드 내 송금·반환·출금·입금 계좌 선택 드롭다운. */
export const BalanceAccountSelector = ({
  selector,
  selectedAccountId,
  onSelectAccount
}: {
  selector: NonNullable<BalanceReflectionItem['accountSelector']>;
  selectedAccountId: string;
  onSelectAccount: (accountId: string) => void;
}) => {
  if (selector.options.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-col gap-1">
      <span className="text-[11px] font-semibold text-muted-foreground">{selector.label ?? '반영 계좌'}</span>
      <Select value={selectedAccountId} onValueChange={onSelectAccount}>
        <SelectTrigger aria-label={selector.label ?? '반영 계좌'} className="h-8 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {selector.options.map((opt) => (
            <SelectItem key={opt.accountId} value={opt.accountId}>
              {opt.accountName}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};

/** 계좌 잔액 변동 및 조정 차감·합산 계산식 배지 카드. */
export const BalancePreviewCard = ({
  item,
  previews,
  selectedAccountId
}: {
  item: BalanceReflectionItem;
  previews: readonly BalanceReflectionPreview[];
  selectedAccountId?: string;
}) => {
  if (previews.length === 0) return null;
  const transferAdj = resolveTransferAdjustment(item, selectedAccountId);

  return (
    <div className="mt-1.5 space-y-1.5">
      {transferAdj && transferAdj.adjustmentDelta !== 0 && item.transferAdjustment ? (
        <div className="rounded-md bg-primary/8 px-2.5 py-1.5 text-[11px] font-semibold text-primary tabular-nums">
          거래 {formatWon(item.transferAdjustment.baseAmount)} {transferAdj.adjustmentDelta > 0 ? '-' : '+'} 조정 {formatWon(Math.abs(transferAdj.adjustmentDelta))} = 이체{' '}
          {formatWon(transferAdj.transferAmount)}
        </div>
      ) : null}
      <div className="divide-y divide-border/70 overflow-hidden rounded-md border border-border">
        {previews.map((preview) => {
          const after = preview.before + preview.delta;
          const rowTint = preview.delta > 0 ? 'bg-income-tint/55' : preview.delta < 0 ? 'bg-expense-tint/55' : 'bg-muted/40';
          return (
            <div key={preview.accountId} className={cn('p-2.5', rowTint)}>
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>{preview.accountName}</span>
                <span className={cn('font-bold', preview.delta < 0 ? 'text-expense' : preview.delta > 0 ? 'text-income' : 'text-muted-foreground')}>
                  잔액 {formatSignedWon(preview.delta)}
                </span>
              </div>
              <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 tabular-nums">
                <span className="min-w-0 whitespace-normal break-all text-left text-sm font-semibold text-foreground">{formatWon(preview.before)}</span>
                <span aria-hidden="true" className="text-center text-muted-foreground">
                  →
                </span>
                <span
                  className={cn(
                    'min-w-0 whitespace-normal break-all text-right text-base font-extrabold',
                    after < 0 ? 'text-destructive' : preview.delta < 0 ? 'text-expense' : preview.delta > 0 ? 'text-income' : 'text-foreground'
                  )}
                >
                  {formatWon(after)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** 조정 금액 변화(현재 → 최종) 점선 카드. */
export const AdjustmentPreviewCard = ({
  item,
  selectedAccountId
}: {
  item: BalanceReflectionItem;
  selectedAccountId?: string;
}) => {
  if (!item.adjustmentOption) return null;
  const selectedSourceName = selectedAccountId ? item.accountSelector?.options.find((opt) => opt.accountId === selectedAccountId)?.accountName : undefined;

  return (
    <div className="mt-1.5 space-y-1.5">
      {item.adjustmentOption.previews.map((adj) => {
        const sourceName = selectedSourceName ?? adj.sourceAccountName;
        const before = selectedAccountId && adj.adjustmentsBySourceId ? (adj.adjustmentsBySourceId[selectedAccountId] ?? 0) : (adj.before ?? 0);
        const after = before + adj.delta;
        return (
          <div key={adj.assetId} className="rounded-md border border-dashed border-warning/35 bg-warning-tint/40 p-2.5">
            <div className="flex items-start justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>
                {sourceName ? (
                  <>
                    <span className="block">{sourceName}</span>
                    <span>→ {adj.accountName}</span>
                  </>
                ) : (
                  adj.accountName
                )}
              </span>
              <span className={cn('shrink-0 font-bold', adj.delta < 0 ? 'text-expense' : adj.delta > 0 ? 'text-income' : 'text-muted-foreground')}>
                조정 {formatSignedWon(adj.delta)}
              </span>
            </div>
            <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 tabular-nums">
              <span className="min-w-0 whitespace-normal break-all text-left text-sm font-semibold text-foreground">{formatSignedWon(before)}</span>
              <span aria-hidden="true" className="text-center text-muted-foreground">
                →
              </span>
              <span
                className={cn(
                  'min-w-0 whitespace-normal break-all text-right text-base font-extrabold',
                  adj.delta < 0 ? 'text-expense' : adj.delta > 0 ? 'text-income' : 'text-foreground'
                )}
              >
                {formatSignedWon(after)}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
