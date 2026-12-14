'use client';

import { dialog } from '@repo/ui-composition';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@repo/ui-core';
import { Info } from 'lucide-react';
import { useState } from 'react';

import { BalanceReflectionItemCard } from './balance-reflection/BalanceReflectionItemCard';
import {
  BalanceReflectionSummaryCard,
  type CombinedAdjustmentSummary,
  type CombinedBalanceSummary
} from './balance-reflection/BalanceReflectionSummaryCard';
import {
  resolveItemPreviews,
  type BalanceReflectionAccountOption,
  type BalanceReflectionAdjustmentOption,
  type BalanceReflectionItem,
  type BalanceReflectionMode,
  type BalanceReflectionPreview
} from './balance-reflection/types';

export type {
  BalanceReflectionAccountOption,
  BalanceReflectionAdjustmentOption,
  BalanceReflectionItem,
  BalanceReflectionMode,
  BalanceReflectionPreview
};

/** 거래 저장·삭제·상태 변경 시 자산 현황 반영 여부를 선택하는 공통 확인 다이얼로그. */
export const BalanceReflectionDialog = ({
  items,
  title = '자산 현황에 어떻게 반영할까요?',
  description = '내역을 저장할 때 계좌 잔액에도 반영할 항목을 선택해 주세요.',
  confirmLabel = '저장',
  confirmVariant = 'primary',
  saving = false,
  showCombinedSummary = false,
  balanceNotice = '자산 현황의 현재 계좌 잔액이 즉시 변경돼요.',
  adjustmentNotice,
  unselectedNotice = '내역만 저장하며, 자산 현황의 현재 계좌 잔액은 바뀌지 않아요.',
  onClose,
  onConfirm
}: {
  items: BalanceReflectionItem[];
  title?: string;
  description?: string;
  confirmLabel?: string;
  confirmVariant?: 'primary' | 'income' | 'expense' | 'destructive';
  saving?: boolean;
  showCombinedSummary?: boolean;
  balanceNotice?: string;
  adjustmentNotice?: string;
  unselectedNotice?: string;
  onClose: () => void;
  onConfirm: (selectedIds: string[], selectedAdjustmentIds: string[], selectedAccountOverrides: Record<string, string>) => void;
}) => {
  const [modes, setModes] = useState<Map<string, BalanceReflectionMode>>(() => {
    const map = new Map<string, BalanceReflectionMode>();
    for (const item of items) {
      if (item.adjustmentOption?.defaultSelected) {
        map.set(item.id, 'adjustment');
      } else if (item.defaultChecked && !item.unavailableReason) {
        map.set(item.id, 'balance');
      } else {
        map.set(item.id, 'none');
      }
    }
    return map;
  });
  const [selectedAccounts, setSelectedAccounts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const item of items) {
      if (item.accountSelector) map[item.id] = item.accountSelector.selectedAccountId;
    }
    return map;
  });

  const selectedBalanceIds = items.filter((item) => !item.staticNotice && modes.get(item.id) === 'balance' && !item.unavailableReason).map((item) => item.id);
  const selectedAdjustmentIds = items.filter((item) => !item.staticNotice && modes.get(item.id) === 'adjustment' && Boolean(item.adjustmentOption)).map((item) => item.id);

  const combinedBalanceSummaries: CombinedBalanceSummary[] = (() => {
    if (!showCombinedSummary) return [];
    const map = new Map<string, CombinedBalanceSummary>();
    for (const item of items) {
      if (item.staticNotice || modes.get(item.id) !== 'balance' || item.unavailableReason) continue;
      for (const preview of resolveItemPreviews(item, selectedAccounts[item.id])) {
        const existing = map.get(preview.accountId);
        if (existing) {
          existing.netDelta += preview.delta;
          existing.count += 1;
        } else {
          map.set(preview.accountId, { accountId: preview.accountId, name: preview.accountName, before: preview.before, netDelta: preview.delta, count: 1 });
        }
      }
    }
    return Array.from(map.values()).filter((summary) => summary.count >= 2 && summary.netDelta !== 0);
  })();

  const combinedAdjustmentSummaries: CombinedAdjustmentSummary[] = (() => {
    if (!showCombinedSummary) return [];
    const map = new Map<string, CombinedAdjustmentSummary>();
    for (const item of items) {
      if (item.staticNotice || modes.get(item.id) !== 'adjustment' || !item.adjustmentOption) continue;
      const selectedSourceId = item.accountSelector ? (selectedAccounts[item.id] ?? item.accountSelector.selectedAccountId) : undefined;
      const selectedSourceName = selectedSourceId ? item.accountSelector?.options.find((opt) => opt.accountId === selectedSourceId)?.accountName : undefined;
      for (const adj of item.adjustmentOption.previews) {
        const sourceName = selectedSourceName ?? adj.sourceAccountName ?? '';
        const pairKey = `${selectedSourceId ?? sourceName}:${adj.assetId}`;
        const before = selectedSourceId && adj.adjustmentsBySourceId ? (adj.adjustmentsBySourceId[selectedSourceId] ?? 0) : (adj.before ?? 0);
        const existing = map.get(pairKey);
        if (existing) {
          existing.netDelta += adj.delta;
          existing.count += 1;
        } else {
          map.set(pairKey, { key: pairKey, sourceName, accountName: adj.accountName, before, netDelta: adj.delta, count: 1 });
        }
      }
    }
    return Array.from(map.values()).filter((summary) => summary.count >= 2 && summary.netDelta !== 0);
  })();

  const hasNegativeAfter = (() => {
    for (const item of items) {
      if (modes.get(item.id) !== 'balance' || item.unavailableReason) continue;
      for (const preview of resolveItemPreviews(item, selectedAccounts[item.id])) {
        if (preview.before + preview.delta < 0) return true;
      }
    }
    return combinedBalanceSummaries.some((summary) => summary.before + summary.netDelta < 0);
  })();

  const handleConfirmClick = async () => {
    if (hasNegativeAfter) {
      const confirmed = await dialog.confirm({
        title: '마이너스 잔액이 되는 계좌가 있어요',
        description: '차감 후 잔액이 마이너스로 반영돼요. 그대로 진행할까요?',
        confirmText: confirmLabel,
        cancelText: '취소',
        variant: 'destructive'
      });
      if (!confirmed) return;
    }
    onConfirm(selectedBalanceIds, selectedAdjustmentIds, selectedAccounts);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent size="lg" className="gap-0" onEscapeKeyDown={(event) => saving && event.preventDefault()}>
        <DialogHeader className="gap-2">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogBody className="mt-4 flex max-h-[min(65vh,32rem)] flex-col gap-2.5 overflow-y-auto">
          {items.map((item) => (
            <BalanceReflectionItemCard
              key={item.id}
              item={item}
              currentMode={modes.get(item.id) ?? 'none'}
              previews={resolveItemPreviews(item, selectedAccounts[item.id])}
              selectedAccountId={selectedAccounts[item.id]}
              saving={saving}
              defaultBalanceNotice={balanceNotice}
              defaultAdjustmentNotice={adjustmentNotice}
              defaultUnselectedNotice={unselectedNotice}
              onChangeMode={(nextMode) =>
                setModes((prev) => {
                  const next = new Map(prev);
                  next.set(item.id, nextMode);
                  return next;
                })
              }
              onSelectAccount={(accountId) => setSelectedAccounts((prev) => ({ ...prev, [item.id]: accountId }))}
            />
          ))}

          <BalanceReflectionSummaryCard balanceSummaries={combinedBalanceSummaries} adjustmentSummaries={combinedAdjustmentSummaries} />

          {hasNegativeAfter ? (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-tint/60 p-2.5 text-xs leading-relaxed text-destructive">
              <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              <span>차감 후 잔액이 마이너스가 되는 계좌가 있어요. 반드시 확인 후 반영해 주세요.</span>
            </div>
          ) : null}
        </DialogBody>
        <DialogFooter className="mt-4">
          <Button type="button" variant="outline" size="md" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button type="button" variant={confirmVariant} size="md" disabled={saving} onClick={() => void handleConfirmClick()}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
