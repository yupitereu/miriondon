'use client';

import {
  dialog,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import { Button, Checkbox, NoticeBox } from '@repo/ui-core';
import { type ReactNode, useState } from 'react';

import { BalanceReflectionItemCard } from './balance-reflection/BalanceReflectionItemCard';
import { BalanceReflectionSummaryCard, type CombinedAdjustmentSummary, type CombinedBalanceSummary } from './balance-reflection/BalanceReflectionSummaryCard';
import {
  resolveItemPreviews,
  UNREGISTERED_REFLECTION_ACCOUNT_ID,
  type BalanceReflectionAccountOption,
  type BalanceReflectionAdjustmentOption,
  type BalanceReflectionItem,
  type BalanceReflectionMode,
  type BalanceReflectionPreview
} from './balance-reflection/types';

export { UNREGISTERED_REFLECTION_ACCOUNT_ID, type BalanceReflectionAccountOption, type BalanceReflectionAdjustmentOption, type BalanceReflectionItem, type BalanceReflectionMode, type BalanceReflectionPreview };

/** 거래 저장·삭제·상태 변경 시 자산 현황 반영 여부를 선택하는 공통 확인 다이얼로그. */
export const BalanceReflectionDialog = ({
  items,
  summary,
  selectAllLabel,
  title = '자산 현황에 어떻게 반영할까요?',
  description = '내역을 저장할 때 계좌 잔액에도 반영할 항목을 선택해 주세요.',
  confirmLabel = '저장',
  confirmVariant = 'primary',
  saving = false,
  showCombinedSummary = false,
  balanceNotice = '',
  adjustmentNotice,
  unselectedNotice = '내역만 저장하며, 자산 현황의 현재 계좌 잔액은 바뀌지 않아요.',
  onClose,
  onConfirm
}: {
  items: BalanceReflectionItem[];
  summary?: ReactNode;
  selectAllLabel?: string;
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
      if (item.sourceAccountSelector) map[`${item.id}:source`] = item.sourceAccountSelector.selectedAccountId;
    }
    return map;
  });

  const selectableItems = items.filter((item) => !item.staticNotice && !item.unavailableReason && !item.adjustmentOption);
  const resolvedSelectAllLabel = selectAllLabel ?? (selectableItems.length > 1 ? '계좌 전체 선택' : undefined);
  const selectedBalanceIds = items.filter((item) => !item.staticNotice && modes.get(item.id) === 'balance' && !item.unavailableReason).map((item) => item.id);
  const selectedAdjustmentIds = items.filter((item) => !item.staticNotice && modes.get(item.id) === 'adjustment' && Boolean(item.adjustmentOption)).map((item) => item.id);

  const combinedBalanceSummaries: CombinedBalanceSummary[] = (() => {
    if (!showCombinedSummary) return [];
    const map = new Map<string, CombinedBalanceSummary>();
    for (const item of items) {
      if (item.staticNotice || modes.get(item.id) !== 'balance' || item.unavailableReason) continue;
      for (const preview of resolveItemPreviews(item, selectedAccounts[item.id], selectedAccounts[`${item.id}:source`])) {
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
      for (const preview of resolveItemPreviews(item, selectedAccounts[item.id], selectedAccounts[`${item.id}:source`])) {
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
    <ResponsiveOverlay
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <ResponsiveOverlayContent size="lg" className="gap-0" onEscapeKeyDown={(event) => saving && event.preventDefault()}>
        <ResponsiveOverlayHeader className="gap-2">
          <ResponsiveOverlayTitle>{title}</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>{description}</ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody className="mt-4 gap-3" dialogClassName="flex max-h-[min(65vh,32rem)] flex-col overflow-y-auto">
          {summary}
          {items.length > 0 ? (
            <div className="shrink-0 overflow-hidden rounded-xl border border-border bg-card">
              {resolvedSelectAllLabel && items.length > 1 ? (
                <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/35 px-3 py-1.5 text-xs sm:px-3.5">
                  <Checkbox
                    label={resolvedSelectAllLabel}
                    disabled={saving}
                    checked={selectedBalanceIds.length === items.length ? true : selectedBalanceIds.length > 0 ? 'indeterminate' : false}
                    onCheckedChange={(checked) => setModes(new Map(items.map((item) => [item.id, checked === true && !item.unavailableReason && !item.staticNotice ? 'balance' : 'none'])))}
                  />
                  <span className="font-medium text-muted-foreground tabular-nums">
                    {selectedBalanceIds.length} / {items.length}건
                  </span>
                </div>
              ) : null}
              <div className="divide-y divide-border">
                {items.map((item) => (
                  <BalanceReflectionItemCard
                    key={item.id}
                    item={item}
                    currentMode={modes.get(item.id) ?? 'none'}
                    previews={resolveItemPreviews(item, selectedAccounts[item.id], selectedAccounts[`${item.id}:source`])}
                    selectedAccountId={selectedAccounts[item.id]}
                    selectedSourceAccountId={selectedAccounts[`${item.id}:source`]}
                    saving={saving}
                    defaultBalanceNotice={balanceNotice}
                    defaultAdjustmentNotice={adjustmentNotice}
                    defaultUnselectedNotice={unselectedNotice}
                    suppressDefaultNotice={items.length > 1}
                    onChangeMode={(nextMode) =>
                      setModes((prev) => {
                        const next = new Map(prev);
                        next.set(item.id, nextMode);
                        return next;
                      })
                    }
                    onSelectAccount={(accountId) =>
                      setSelectedAccounts((prev) => ({
                        ...prev,
                        [item.id]: accountId,
                        ...(item.sourceAccountSelector && prev[`${item.id}:source`] === accountId ? { [`${item.id}:source`]: UNREGISTERED_REFLECTION_ACCOUNT_ID } : {})
                      }))
                    }
                    onSelectSourceAccount={(accountId) => setSelectedAccounts((prev) => ({ ...prev, [`${item.id}:source`]: accountId }))}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {items.length > 1 && (selectedBalanceIds.length > 0 ? balanceNotice : selectedAdjustmentIds.length > 0 && adjustmentNotice ? adjustmentNotice : unselectedNotice) ? (
            <NoticeBox variant="info" className="shrink-0">
              {selectedBalanceIds.length > 0 ? balanceNotice : selectedAdjustmentIds.length > 0 && adjustmentNotice ? adjustmentNotice : unselectedNotice}
            </NoticeBox>
          ) : null}

          <BalanceReflectionSummaryCard balanceSummaries={combinedBalanceSummaries} adjustmentSummaries={combinedAdjustmentSummaries} />

          {hasNegativeAfter ? (
            <NoticeBox variant="error" className="shrink-0">
              차감 후 잔액이 마이너스가 되는 계좌가 있어요. 반드시 확인 후 반영해 주세요.
            </NoticeBox>
          ) : null}
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter sheetClassName="grid grid-cols-2" className="mt-4">
          <Button type="button" variant="outline" size="md" disabled={saving} onClick={onClose}>
            취소
          </Button>
          <Button type="button" variant={confirmVariant} size="md" disabled={saving} onClick={() => void handleConfirmClick()}>
            {confirmLabel}
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
