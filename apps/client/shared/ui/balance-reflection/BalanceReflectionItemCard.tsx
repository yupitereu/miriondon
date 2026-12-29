'use client';

import { NoticeBox } from '@repo/ui-core';

import { BalanceReflectionCheckboxItem } from './BalanceReflectionCheckboxItem';
import { BalanceAccountSelector } from './BalanceReflectionPreviews';
import { BalanceReflectionRadioItem } from './BalanceReflectionRadioItem';
import { BalanceReflectionStaticItem } from './BalanceReflectionStaticItem';
import {
  resolveItemAdjustmentNotice,
  resolveItemBalanceNotice,
  UNREGISTERED_REFLECTION_ACCOUNT_ID,
  type BalanceReflectionItem,
  type BalanceReflectionMode,
  type BalanceReflectionPreview
} from './types';

/** 단일 거래·그룹의 유형(안내 전용 / 체크박스 / 라디오 3단)에 맞는 카드로 분기 렌더링한다. */
export const BalanceReflectionItemCard = ({
  item,
  currentMode,
  previews,
  selectedAccountId,
  selectedSourceAccountId,
  saving,
  defaultBalanceNotice,
  defaultAdjustmentNotice,
  defaultUnselectedNotice,
  suppressDefaultNotice = false,
  onChangeMode,
  onSelectAccount,
  onSelectSourceAccount
}: {
  item: BalanceReflectionItem;
  currentMode: BalanceReflectionMode;
  previews: readonly BalanceReflectionPreview[];
  selectedAccountId?: string;
  selectedSourceAccountId?: string;
  saving: boolean;
  defaultBalanceNotice: string;
  defaultAdjustmentNotice?: string;
  defaultUnselectedNotice: string;
  suppressDefaultNotice?: boolean;
  onChangeMode: (mode: BalanceReflectionMode) => void;
  onSelectAccount: (accountId: string) => void;
  onSelectSourceAccount?: (accountId: string) => void;
}) => {
  if (item.staticNotice) {
    return <BalanceReflectionStaticItem item={item} />;
  }

  const isBalanceChecked = !item.unavailableReason && currentMode === 'balance';
  const isAdjustmentChecked = Boolean(item.adjustmentOption) && currentMode === 'adjustment';
  const resolvedDepositId = item.accountSelector ? (selectedAccountId ?? item.accountSelector.selectedAccountId) : undefined;
  const resolvedSourceId = item.sourceAccountSelector ? (selectedSourceAccountId ?? item.sourceAccountSelector.selectedAccountId) : undefined;

  const accountSelectorNode =
    item.sourceAccountSelector && item.accountSelector && onSelectSourceAccount ? (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <BalanceAccountSelector
          selector={{
            label: item.sourceAccountSelector.label ?? '송금 계좌',
            options: item.sourceAccountSelector.options.filter((opt) => opt.accountId === UNREGISTERED_REFLECTION_ACCOUNT_ID || opt.accountId !== resolvedDepositId),
            selectedAccountId: item.sourceAccountSelector.selectedAccountId
          }}
          selectedAccountId={resolvedSourceId ?? item.sourceAccountSelector.selectedAccountId}
          onSelectAccount={onSelectSourceAccount}
        />
        <BalanceAccountSelector
          selector={{
            ...item.accountSelector,
            options: item.accountSelector.options.filter((opt) => !resolvedSourceId || resolvedSourceId === UNREGISTERED_REFLECTION_ACCOUNT_ID || opt.accountId !== resolvedSourceId)
          }}
          selectedAccountId={resolvedDepositId ?? item.accountSelector.selectedAccountId}
          onSelectAccount={onSelectAccount}
        />
      </div>
    ) : item.accountSelector ? (
      <BalanceAccountSelector selector={item.accountSelector} selectedAccountId={resolvedDepositId ?? item.accountSelector.selectedAccountId} onSelectAccount={onSelectAccount} />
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

  if (item.adjustmentOption) {
    return (
      <BalanceReflectionRadioItem
        item={item}
        currentMode={currentMode}
        previews={previews}
        selectedAccountId={selectedAccountId}
        saving={saving}
        accountSelectorNode={accountSelectorNode}
        noticeNode={noticeNode}
        onChangeMode={onChangeMode}
      />
    );
  }

  return (
    <BalanceReflectionCheckboxItem
      item={item}
      currentMode={currentMode}
      previews={previews}
      selectedAccountId={selectedAccountId}
      saving={saving}
      accountSelectorNode={accountSelectorNode}
      noticeNode={noticeNode}
      onChangeMode={onChangeMode}
    />
  );
};
