import type { ReactNode } from 'react';

import { formatWon } from '../../lib';

export const UNREGISTERED_REFLECTION_ACCOUNT_ID = '__unregistered__';

export type BalanceReflectionPreview = {
  accountId: string;
  accountName: string;
  isCash?: boolean;
  assetKind?: string;
  badge?: string;
  before: number;
  delta: number;
};

export type BalanceReflectionAdjustmentOption = {
  label?: string;
  defaultSelected?: boolean;
  previews: Array<{
    assetId: string;
    accountName: string;
    sourceAccountName?: string;
    before?: number;
    adjustmentsBySourceId?: Record<string, number>;
    delta: number;
  }>;
};

export type BalanceReflectionAccountOption = {
  accountId: string;
  accountName: string;
  isCash?: boolean;
  assetKind?: string;
  isUnregistered?: boolean;
  before: number;
};

export type BalanceReflectionItem = {
  id: string;
  kind?: string;
  title: string;
  titleBadge?: ReactNode;
  detail?: string;
  headerMeta?: ReactNode;
  defaultChecked: boolean;
  amount: number;
  signedAmount?: boolean;
  amountTone?: 'primary' | 'income' | 'expense' | 'auto';
  balanceNotice?: string;
  adjustmentNotice?: string;
  unselectedNotice?: string;
  staticNotice?: string;
  unavailableReason?: string;
  preview?: BalanceReflectionPreview;
  previews?: BalanceReflectionPreview[];
  adjustmentOption?: BalanceReflectionAdjustmentOption;
  accountSelector?: {
    label?: string;
    targetAccountId?: string;
    options: BalanceReflectionAccountOption[];
    selectedAccountId: string;
  };
  sourceAccountSelector?: {
    label?: string;
    options: BalanceReflectionAccountOption[];
    selectedAccountId: string;
  };
  transferAdjustment?: {
    paymentAssetId: string;
    baseAmount: number;
    adjustmentsBySourceId: Record<string, number>;
  };
};

export type BalanceReflectionMode = 'balance' | 'adjustment' | 'none';

export const resolveTransferAdjustment = (item: BalanceReflectionItem, selectedAccountId?: string) => {
  if (!item.transferAdjustment) return null;
  const sourceId = selectedAccountId ?? item.accountSelector?.selectedAccountId ?? '';
  const rawAdj = sourceId ? (item.transferAdjustment.adjustmentsBySourceId[sourceId] ?? 0) : 0;
  const adjustmentDelta = rawAdj < 0 ? Math.min(item.transferAdjustment.baseAmount, -rawAdj) : rawAdj > 0 ? -rawAdj : 0;
  const transferAmount = item.transferAdjustment.baseAmount - adjustmentDelta;
  return { adjustmentDelta, transferAmount, paymentAssetId: item.transferAdjustment.paymentAssetId };
};

export const resolveItemPreviews = (item: BalanceReflectionItem, selectedAccountId?: string, selectedSourceAccountId?: string): BalanceReflectionPreview[] => {
  const raw = item.previews ?? (item.preview ? [item.preview] : []);
  const targetId = item.accountSelector?.targetAccountId;
  const overrideId = item.accountSelector ? (selectedAccountId ?? item.accountSelector.selectedAccountId) : undefined;
  const option = overrideId ? item.accountSelector?.options.find((opt) => opt.accountId === overrideId) : undefined;
  const transferAdj = resolveTransferAdjustment(item, selectedAccountId);

  const mapped = raw.map((preview, index) => {
    let next = preview;
    if (option && ((!targetId && raw.length === 1 && index === 0) || (targetId && preview.accountId === targetId))) {
      next = {
        ...next,
        accountId: option.accountId,
        accountName: option.accountName,
        isCash: option.isCash ?? next.isCash,
        assetKind: option.assetKind ?? next.assetKind,
        before: option.before
      };
    }
    if (transferAdj) {
      const nextDelta = next.accountId === transferAdj.paymentAssetId ? transferAdj.transferAmount : -transferAdj.transferAmount;
      next = { ...next, delta: nextDelta };
    }
    return next;
  });

  if (item.sourceAccountSelector) {
    const sourceId = selectedSourceAccountId ?? item.sourceAccountSelector.selectedAccountId;
    const sourceOption = sourceId && sourceId !== UNREGISTERED_REFLECTION_ACCOUNT_ID ? item.sourceAccountSelector.options.find((opt) => opt.accountId === sourceId) : undefined;
    const primaryTarget = mapped[0];
    if (sourceOption) {
      if (primaryTarget && sourceOption.accountId === primaryTarget.accountId) {
        return [];
      }
      return [
        {
          accountId: sourceOption.accountId,
          accountName: sourceOption.accountName,
          isCash: sourceOption.isCash,
          assetKind: sourceOption.assetKind,
          before: sourceOption.before,
          delta: -item.amount
        },
        ...mapped
      ];
    }
  }

  return mapped;
};

export const resolveItemBalanceNotice = (item: BalanceReflectionItem, defaultBalanceNotice: string, selectedAccountId?: string): string => {
  if (item.balanceNotice !== undefined) return item.balanceNotice;
  const transferAdj = resolveTransferAdjustment(item, selectedAccountId);
  if (transferAdj && transferAdj.adjustmentDelta > 0) {
    return transferAdj.transferAmount > 0
      ? `조정 금액에서 ${formatWon(transferAdj.adjustmentDelta)}을 차감한 금액을 자산 현황의 현재 계좌 잔액에 반영해요.`
      : `조정 금액에서 ${formatWon(transferAdj.adjustmentDelta)}을 차감해 자산 현황의 현재 계좌 잔액은 바뀌지 않아요.`;
  }
  if (transferAdj && transferAdj.adjustmentDelta < 0) {
    return `조정 금액 ${formatWon(-transferAdj.adjustmentDelta)}을 더한 금액을 자산 현황의 현재 계좌 잔액에 반영해요.`;
  }
  return defaultBalanceNotice;
};

export const resolveItemAdjustmentNotice = (item: BalanceReflectionItem, defaultAdjustmentNotice?: string): string => {
  if (item.adjustmentNotice !== undefined) return item.adjustmentNotice;
  if (defaultAdjustmentNotice !== undefined) return defaultAdjustmentNotice;
  const sourceLabel = item.accountSelector?.label ?? '송금 계좌';
  const deltas = item.adjustmentOption?.previews.map((p) => p.delta) ?? [];
  const hasPositive = deltas.some((d) => d > 0);
  const hasNegative = deltas.some((d) => d < 0);
  if (hasPositive && !hasNegative) {
    return `자산 현황의 현재 계좌 잔액은 유지되고, 추후에 ${sourceLabel}에서 결제 계좌로 옮겨야 할 준비 금액과 입출금 예정액에 더해요.`;
  }
  if (hasNegative && !hasPositive) {
    return `자산 현황의 현재 계좌 잔액은 유지되고, 추후에 ${sourceLabel}에서 결제 계좌로 옮겨야 할 준비 금액과 입출금 예정액에서 차감해요.`;
  }
  return `자산 현황의 현재 계좌 잔액은 유지되고, 추후에 ${sourceLabel}에서 결제 계좌로 옮겨야 할 준비 금액과 입출금 예정액에 더하거나 차감해요.`;
};
