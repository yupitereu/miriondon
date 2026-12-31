'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { Banknote, BookText, CircleHelp, Vault } from 'lucide-react';

import { formatSignedWon, formatWon } from '../../lib';

import { resolveTransferAdjustment, type BalanceReflectionItem, type BalanceReflectionPreview } from './types';

export const AccountKindIcon = ({ name, isCash, assetKind, isUnregistered }: { name: string; isCash?: boolean; assetKind?: string; isUnregistered?: boolean }) => {
  if (isUnregistered) {
    return (
      <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground ring-1 ring-inset ring-border" aria-hidden="true">
        <CircleHelp className="size-3" />
      </span>
    );
  }
  const cash = isCash ?? name.includes('현금');
  const isSavings = assetKind === 'savings_deposit';
  const Icon = cash ? Banknote : isSavings ? Vault : BookText;
  return (
    <span
      className={cn(
        'inline-flex size-5 shrink-0 items-center justify-center rounded-md ring-1 ring-inset',
        isSavings ? 'bg-positive-tint text-positive ring-positive/15' : 'bg-primary-tint text-primary ring-primary/15'
      )}
      aria-hidden="true"
    >
      <Icon className="size-3" />
    </span>
  );
};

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
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold text-muted-foreground">{selector.label ?? '반영 계좌'}</span>
      <Select value={selectedAccountId} onValueChange={onSelectAccount}>
        <SelectTrigger aria-label={selector.label ?? '반영 계좌'} className="h-8 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {selector.options.map((opt) => (
            <SelectItem key={opt.accountId} value={opt.accountId}>
              <span className="inline-flex items-center gap-1.5">
                <AccountKindIcon name={opt.accountName} isCash={opt.isCash} assetKind={opt.assetKind} isUnregistered={opt.isUnregistered} />
                <span>{opt.accountName}</span>
              </span>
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

  const isDuplicateSingleHeader = previews.length === 1 && previews[0]!.accountName === item.title && previews[0]!.delta === item.amount;

  return (
    <div className="mt-1 space-y-1 text-xs tabular-nums">
      {transferAdj && transferAdj.adjustmentDelta !== 0 && item.transferAdjustment ? (
        <div className="rounded-md bg-primary-tint/50 px-2 py-1 text-[11px] font-semibold text-primary">
          거래 {formatWon(item.transferAdjustment.baseAmount)} {transferAdj.adjustmentDelta > 0 ? '−' : '+'} 조정 {formatWon(Math.abs(transferAdj.adjustmentDelta))} = 이체{' '}
          {formatWon(transferAdj.transferAmount)}
        </div>
      ) : null}
      {isDuplicateSingleHeader ? (
        (() => {
          const preview = previews[0]!;
          const after = preview.before + preview.delta;
          return (
            <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
              <span>{formatWon(preview.before)}</span>
              <span aria-hidden="true" className="text-muted-foreground/70">
                →
              </span>
              <strong className={cn('font-bold', after < 0 ? 'text-destructive' : 'text-foreground')}>{formatWon(after)}</strong>
            </p>
          );
        })()
      ) : (
        <div className="divide-y divide-border/70 overflow-hidden rounded-lg bg-muted/40">
          {previews.map((preview) => {
            const after = preview.before + preview.delta;
            return (
              <div key={preview.accountId} className={cn('flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-3 py-2 text-xs', after < 0 && 'bg-destructive-tint/45')}>
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <AccountKindIcon name={preview.accountName} isCash={preview.isCash} assetKind={preview.assetKind} />
                  <span className="truncate font-semibold text-foreground">{preview.accountName}</span>
                  <span className={cn('shrink-0 font-bold', preview.delta < 0 ? 'text-expense' : preview.delta > 0 ? 'text-income' : 'text-muted-foreground')}>
                    {formatSignedWon(preview.delta)}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span className="text-muted-foreground">{formatWon(preview.before)}</span>
                  <span aria-hidden="true" className="text-muted-foreground/70">
                    →
                  </span>
                  <strong className={cn('font-bold', after < 0 ? 'text-destructive' : 'text-foreground')}>{formatWon(after)}</strong>
                </span>
              </div>
            );
          })}
        </div>
      )}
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
    <div className="mt-1 space-y-1.5 text-xs tabular-nums">
      {item.adjustmentOption.previews.map((adj) => {
        const sourceName = selectedSourceName ?? adj.sourceAccountName;
        const before = selectedAccountId && adj.adjustmentsBySourceId ? (adj.adjustmentsBySourceId[selectedAccountId] ?? 0) : (adj.before ?? 0);
        const after = before + adj.delta;
        return (
          <div key={adj.assetId} className="space-y-1 rounded-lg bg-warning-tint/35 px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="truncate font-semibold text-foreground">{sourceName ? `${sourceName} → ${adj.accountName}` : adj.accountName}</span>
              <span className={cn('shrink-0 font-bold', adj.delta < 0 ? 'text-expense' : adj.delta > 0 ? 'text-income' : 'text-muted-foreground')}>
                조정 {formatSignedWon(adj.delta)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="text-[11px] font-medium text-muted-foreground">조정 금액</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="text-muted-foreground">{formatSignedWon(before)}</span>
                <span aria-hidden="true" className="text-muted-foreground/70">
                  →
                </span>
                <strong className={cn('font-bold', adj.delta < 0 ? 'text-expense' : adj.delta > 0 ? 'text-income' : 'text-foreground')}>{formatSignedWon(after)}</strong>
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
