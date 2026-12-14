'use client';

import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import {
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  NoticeBox,
  NumberInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  cn
} from '@repo/ui-core';
import { useMemo, useState, type SubmitEvent } from 'react';

import {
  fundAccountPairKey,
  getFundAccountMeta,
  requiresAccountTransfer,
  requiresGroupTransfer,
  type FundAccountGroupSummary,
  type FundAccountId,
  type FundTransactionItem
} from '@/previews/funds/funds-model';
import { BalanceReflectionModeSelector, type BalanceReflectionMode } from '@/shared/BalanceReflectionModeSelector';
import type { AccountBalanceDelta, AccountBalanceTransfer } from '@/shared/design-assets-store';
import { formatSignedWon, formatWon } from '@/shared/design-format';

type AdjustmentEditDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialAccountId: FundAccountId;
  sourceAssetId: FundAccountId | null;
  sourceAccountName: string;
  adjustments: Record<string, number>;
  adjustmentMemo: string;
  groupTotals: Record<string, number>;
  transactions: readonly FundTransactionItem[];
  onSave: (accountId: FundAccountId, sourceAssetId: FundAccountId | null, nextAdjustment: number, memo: string) => void;
};

export const AdjustmentEditDialog = ({
  open,
  onOpenChange,
  initialAccountId,
  sourceAssetId,
  sourceAccountName,
  adjustments,
  adjustmentMemo,
  groupTotals,
  transactions,
  onSave
}: AdjustmentEditDialogProps) => {
  const account = getFundAccountMeta(initialAccountId);
  const pairKey = `${sourceAssetId ?? 'none'}:${initialAccountId}`;
  const [amount, setAmount] = useState<number | null>(() => adjustments[pairKey] ?? 0);
  const [memo, setMemo] = useState(adjustmentMemo);

  const signedAdjustment = Math.trunc(amount ?? 0);
  const baseTotal = groupTotals[pairKey] ?? 0;
  const previewNeeded = Math.max(0, baseTotal + signedAdjustment);

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave(initialAccountId, sourceAssetId, signedAdjustment, memo.trim());
    onOpenChange(false);
  };

  return (
    <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
      <ResponsiveOverlayContent size="md" aria-describedby={undefined} preventOutsideDismiss>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col gap-3">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>계좌별 현황</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>
              {sourceAccountName}에서 {account.name}(으)로 옮길 준비 금액의 조정을 수정해요.
            </ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>

          <ResponsiveOverlayBody className="gap-3">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs">
              <span className="text-muted-foreground">송금 계좌 → 결제 계좌 · 현금</span>
              <span className="font-bold text-foreground">
                {sourceAccountName} → {account.name}
              </span>
            </div>

            <section className="flex flex-col gap-1.5">
              <h3 className="text-xs font-semibold text-foreground">
                거래 내역 <span className="font-normal text-muted-foreground">{transactions.length}건</span>
              </h3>
              <div className="max-h-52 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {transactions.length ? (
                  transactions.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs">
                      <div className="min-w-0 flex flex-col gap-0.5">
                        <span className="truncate font-semibold text-foreground">{item.merchant}</span>
                        <span className="truncate text-[11px] text-muted-foreground">
                          {item.dateLabel} · {item.paymentMethod}
                          {item.installmentLabel ? ` · ${item.installmentLabel}` : ''}
                        </span>
                        {item.memo ? <span className="truncate text-[11px] text-muted-foreground">{item.memo}</span> : null}
                      </div>
                      <span className="shrink-0 font-bold text-foreground tabular-nums">{formatWon(item.amount)}</span>
                    </div>
                  ))
                ) : (
                  <p className="px-3 py-4 text-center text-xs text-muted-foreground">해당 계좌 거래가 없어요.</p>
                )}
              </div>
            </section>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">조정 금액</span>
                {signedAdjustment !== 0 ? (
                  <button type="button" onClick={() => setAmount(0)} className="text-[11px] font-semibold text-primary hover:underline">
                    0원으로 초기화
                  </button>
                ) : null}
              </div>

              <NumberInput allowNegative aria-label="조정 금액" value={amount} onValueChange={setAmount} suffix="원" placeholder="예: -15,000 또는 15,000" />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="fund-adjust-memo" className="text-xs font-semibold text-foreground">
                메모 (선택)
              </label>
              <Input id="fund-adjust-memo" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="예: 지난달 납부 대기 취소 잔액" />
            </div>

            <div className="rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-xs tabular-nums">
              <div className="flex items-center justify-between gap-2 text-muted-foreground">
                <span>거래 합계 {formatWon(baseTotal)}</span>
                <span>
                  조정 금액 {formatSignedWon(signedAdjustment)} · {signedAdjustment > 0 ? '준비 금액에 더해요' : signedAdjustment < 0 ? '준비 금액에서 빼요' : '변화 없음'}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 font-bold text-foreground">
                <span>준비 필요 금액</span>
                <span className="text-sm text-primary">{formatWon(previewNeeded)}</span>
              </div>
            </div>
          </ResponsiveOverlayBody>

          <ResponsiveOverlayFooter>
            <Button type="button" variant="outline" size="md" onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" size="md">
              저장
            </Button>
          </ResponsiveOverlayFooter>
        </form>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};

export type AccountSyncState = Record<string, { enabled: boolean; targetAccountId: string }>;

type BalancePreviewLine = {
  label: string;
  before: number;
  delta: number;
};

type AccountBalanceSyncSectionProps = {
  selectAriaLabel: string;
  selectLabel: string;
  isEnabled: boolean;
  onToggle: (enabled: boolean) => void;
  selectedAccount: { id: string; name: string } | undefined;
  eligibleAccounts: Array<{ id: string; name: string }>;
  onChangeAccount: (accountId: string) => void;
  accountBalances: Record<string, number>;
  previewLines: BalancePreviewLine[];
};

const AccountBalanceSyncSection = ({
  selectAriaLabel,
  selectLabel,
  isEnabled,
  onToggle,
  selectedAccount,
  eligibleAccounts,
  onChangeAccount,
  accountBalances,
  previewLines
}: AccountBalanceSyncSectionProps) => {
  return (
    <div className="mt-2.5 border-t border-border/70 pt-2 [&>label]:min-h-7">
      <Checkbox checked={isEnabled} onCheckedChange={(checked) => onToggle(checked === true)} label={<span className="text-xs font-semibold text-foreground">계좌 잔액에 반영</span>} />

      {isEnabled ? (
        <AccountBalanceTargetSection
          selectAriaLabel={selectAriaLabel}
          selectLabel={selectLabel}
          selectedAccount={selectedAccount}
          eligibleAccounts={eligibleAccounts}
          onChangeAccount={onChangeAccount}
          accountBalances={accountBalances}
          previewLines={previewLines}
        />
      ) : null}
    </div>
  );
};

const AccountBalanceTargetSection = ({
  selectAriaLabel,
  selectLabel,
  selectedAccount,
  eligibleAccounts,
  onChangeAccount,
  accountBalances,
  previewLines
}: Omit<AccountBalanceSyncSectionProps, 'isEnabled' | 'onToggle'>) => (
  <div className="mt-1.5 flex flex-col gap-2 rounded-md bg-muted/50 p-2.5">
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold text-muted-foreground">{selectLabel}</span>
      <Select value={selectedAccount?.id ?? ''} onValueChange={onChangeAccount}>
        <SelectTrigger aria-label={selectAriaLabel} className="min-h-control-md text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {eligibleAccounts.map((acc) => (
            <SelectItem key={acc.id} value={acc.id}>
              {acc.name} ({formatWon(accountBalances[acc.id] ?? 0)})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>

    <div className="flex flex-col gap-0.5 text-[11px] text-muted-foreground">
      {previewLines.map((line) => (
        <div key={line.label} className="flex items-center justify-between gap-2">
          <span className="truncate">{line.label}</span>
          <span className={cn('shrink-0 font-semibold', line.delta > 0 ? 'text-positive' : 'text-foreground')}>
            {formatWon(line.before)} → {formatWon(line.before + line.delta)}
          </span>
        </div>
      ))}
    </div>
  </div>
);

type BalanceChangeEntry = {
  accountId: string;
  name: string;
  before: number;
  delta: number;
};

const CombinedBalanceSummary = ({ changes }: { changes: BalanceChangeEntry[] }) => {
  const summaries = useMemo(() => {
    const map = new Map<string, { accountId: string; name: string; before: number; netDelta: number; count: number }>();
    for (const entry of changes) {
      const existing = map.get(entry.accountId);
      if (existing) {
        existing.netDelta += entry.delta;
        existing.count += 1;
      } else {
        map.set(entry.accountId, {
          accountId: entry.accountId,
          name: entry.name,
          before: entry.before,
          netDelta: entry.delta,
          count: 1
        });
      }
    }
    return Array.from(map.values()).filter((item) => item.count >= 2);
  }, [changes]);

  if (summaries.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-primary/25 bg-primary-tint/50 p-2.5 text-xs tabular-nums">
      <span className="text-[11px] font-bold text-primary">동일 계좌 합산 예상 잔액</span>
      {summaries.map((item) => (
        <div key={item.accountId} className="flex items-center justify-between gap-2 text-[11px]">
          <span className="truncate font-medium text-foreground">
            {item.name} ({item.count}건 · {formatSignedWon(item.netDelta)})
          </span>
          <span className={cn('shrink-0 font-bold', item.netDelta > 0 ? 'text-positive' : 'text-foreground')}>
            {formatWon(item.before)} → {formatWon(item.before + item.netDelta)}
          </span>
        </div>
      ))}
    </div>
  );
};

const getAssetIdForFundAccount = (accountId: FundAccountId): string => (accountId === 'cash' ? 'asset-cash' : accountId);

const getAssetDisplayName = (group: FundAccountGroupSummary, allAccounts: Array<{ id: string; name: string }>): string => {
  const assetId = getAssetIdForFundAccount(group.account.id);
  const found = allAccounts.find((acc) => acc.id === assetId)?.name;
  if (found) {
    return found;
  }
  return group.account.id === 'cash' ? '영수 현금' : group.account.name;
};

const canPrepareGroupTransfer = (group: FundAccountGroupSummary): boolean => requiresGroupTransfer(group) && group.needed > 0;
const getGroupKey = (group: FundAccountGroupSummary) => fundAccountPairKey(group.sourceAssetId, group.account.id);

const NoTransferNotice = ({ group }: { group: FundAccountGroupSummary }) => {
  if (group.account.isCash || !group.account.sameAsLivingBudget) {
    return null;
  }
  return <p className="mt-2.5 border-t border-border/70 pt-2 text-[11px] text-muted-foreground break-keep">생활비 계좌와 결제 계좌가 같아 별도 계좌 이동이 없어요.</p>;
};

const resolvePrepareSourceId = (group: FundAccountGroupSummary, sourceAccounts: Array<{ id: string; name: string }>): string => {
  const toAssetId = getAssetIdForFundAccount(group.account.id);
  const preferredSource =
    group.defaultTransferSourceId && group.defaultTransferSourceId !== toAssetId && sourceAccounts.some((acc) => acc.id === group.defaultTransferSourceId) ? group.defaultTransferSourceId : undefined;
  return preferredSource ?? sourceAccounts.find((acc) => acc.id !== toAssetId)?.id ?? 'account-living';
};

const resolveCompleteSourceId = (accountId: FundAccountId, sourceAccounts: Array<{ id: string; name: string }>): string => {
  const mappedAssetId = getAssetIdForFundAccount(accountId);
  return sourceAccounts.find((acc) => acc.id === mappedAssetId)?.id ?? sourceAccounts[0]?.id ?? 'account-living';
};

type PrepareConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: FundAccountGroupSummary[];
  accountBalances: Record<string, number>;
  sourceAccounts: Array<{ id: string; name: string }>;
  onConfirm: (transfers: AccountBalanceTransfer[]) => void;
};

export const PrepareConfirmDialog = ({ open, onOpenChange, groups, accountBalances, sourceAccounts, onConfirm }: PrepareConfirmDialogProps) => {
  const [syncMap, setSyncMap] = useState<AccountSyncState>(() => {
    const initial: AccountSyncState = {};
    for (const group of groups) {
      if (canPrepareGroupTransfer(group)) {
        initial[getGroupKey(group)] = {
          enabled: true,
          targetAccountId: resolvePrepareSourceId(group, sourceAccounts)
        };
      }
    }
    return initial;
  });

  const canGroupTransfer = canPrepareGroupTransfer;
  const hasAnyBalanceSync = groups.some((group) => canGroupTransfer(group) && syncMap[getGroupKey(group)]?.enabled);

  const handleToggleSync = (group: FundAccountGroupSummary, enabled: boolean) => {
    const key = getGroupKey(group);
    const toAssetId = getAssetIdForFundAccount(group.account.id);
    setSyncMap((prev) => {
      const existing = prev[key];
      return {
        ...prev,
        [key]: {
          enabled,
          targetAccountId: existing?.targetAccountId && existing.targetAccountId !== toAssetId ? existing.targetAccountId : resolvePrepareSourceId(group, sourceAccounts)
        }
      };
    });
  };

  const handleChangeSource = (accountId: string, targetAccountId: string) => {
    setSyncMap((prev) => ({
      ...prev,
      [accountId]: {
        enabled: prev[accountId]?.enabled ?? true,
        targetAccountId
      }
    }));
  };

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const transfers: AccountBalanceTransfer[] = [];
    for (const group of groups) {
      if (!canGroupTransfer(group)) {
        continue;
      }
      const toAssetId = getAssetIdForFundAccount(group.account.id);
      const config = syncMap[getGroupKey(group)];
      if (config?.enabled && config.targetAccountId && config.targetAccountId !== toAssetId) {
        transfers.push({
          fromAccountId: config.targetAccountId,
          toAccountId: toAssetId,
          amount: group.needed
        });
      }
    }
    onConfirm(transfers);
  };

  const prepareChanges: BalanceChangeEntry[] = [];
  for (const group of groups) {
    const key = getGroupKey(group);
    if (!canGroupTransfer(group) || !syncMap[key]?.enabled) {
      continue;
    }
    const toAssetId = getAssetIdForFundAccount(group.account.id);
    const eligibleSources = sourceAccounts.filter((acc) => acc.id !== toAssetId);
    const selectedSourceId = syncMap[key]?.targetAccountId ?? eligibleSources[0]?.id ?? 'account-living';
    const selectedSource = eligibleSources.find((acc) => acc.id === selectedSourceId) ?? eligibleSources[0];
    if (!selectedSource) {
      continue;
    }
    prepareChanges.push(
      { accountId: selectedSource.id, name: selectedSource.name, before: accountBalances[selectedSource.id] ?? 0, delta: -group.needed },
      { accountId: toAssetId, name: getAssetDisplayName(group, sourceAccounts), before: accountBalances[toAssetId] ?? 0, delta: group.needed }
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" preventOutsideDismiss>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col gap-3">
          <DialogHeader>
            <DialogTitle>납부 대기로 변경</DialogTitle>
            <DialogDescription>생활비 계좌에서 결제 계좌로 돈을 옮긴 후 변경해 주세요.</DialogDescription>
          </DialogHeader>

          <DialogBody className="flex flex-col gap-2">
            {groups.map((group) => {
              const canTransfer = canGroupTransfer(group);
              const toAssetId = getAssetIdForFundAccount(group.account.id);
              const key = getGroupKey(group);
              const config = syncMap[key];
              const isEnabled = canTransfer && Boolean(config?.enabled);
              const eligibleSources = sourceAccounts.filter((acc) => acc.id !== toAssetId);
              const selectedSourceId = config?.targetAccountId ?? eligibleSources[0]?.id ?? 'account-living';
              const selectedSource = eligibleSources.find((acc) => acc.id === selectedSourceId) ?? eligibleSources[0];
              const srcBalance = selectedSource ? (accountBalances[selectedSource.id] ?? 0) : 0;
              const dstBalance = accountBalances[toAssetId] ?? 0;

              return (
                <div key={key} className="rounded-lg border border-border bg-card p-3 text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-foreground break-keep">{group.account.name}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground break-keep">
                        선택 {group.count}건 합계 {formatWon(group.total)}
                        {group.adjustment !== 0 ? ` · 조정 ${formatSignedWon(group.adjustment)}` : ''}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="block text-[10px] text-muted-foreground">준비 필요 금액</span>
                      <span className="text-sm font-extrabold text-primary">{formatWon(group.needed)}</span>
                    </div>
                  </div>

                  {canTransfer ? (
                    <AccountBalanceSyncSection
                      selectAriaLabel={`${group.account.name} 송금 계좌`}
                      selectLabel={group.defaultTransferSourceId ? '송금 계좌 (카드 연결 자동 선택)' : group.hasMixedTransferSources ? '송금 계좌 (카드별 송금 계좌 상이 · 직접 선택)' : '송금 계좌'}
                      isEnabled={isEnabled}
                      onToggle={(checked) => handleToggleSync(group, checked)}
                      selectedAccount={selectedSource}
                      eligibleAccounts={eligibleSources}
                      onChangeAccount={(value) => handleChangeSource(key, value)}
                      accountBalances={accountBalances}
                      previewLines={
                        selectedSource
                          ? [
                              { label: selectedSource.name, before: srcBalance, delta: -group.needed },
                              { label: getAssetDisplayName(group, sourceAccounts), before: dstBalance, delta: group.needed }
                            ]
                          : []
                      }
                    />
                  ) : (
                    <NoTransferNotice group={group} />
                  )}
                </div>
              );
            })}

            <CombinedBalanceSummary changes={prepareChanges} />

            <NoticeBox variant="info" className="text-xs">
              {hasAnyBalanceSync ? '잔액 반영을 선택하면 송금 계좌에서 차감해 결제 계좌·현금 잔액에 더해요.' : '납부 상태만 바뀌며 계좌·현금 잔액은 변경되지 않아요.'}
            </NoticeBox>
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" size="md" onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" size="md">
              변경
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

type CompleteConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: FundAccountGroupSummary[];
  accountBalances: Record<string, number>;
  sourceAccounts: Array<{ id: string; name: string }>;
  onConfirm: (deductions: AccountBalanceDelta[]) => void;
};

export const CompleteConfirmDialog = ({ open, onOpenChange, groups, accountBalances, sourceAccounts, onConfirm }: CompleteConfirmDialogProps) => {
  const groupKey = (group: FundAccountGroupSummary) => getGroupKey(group);
  const [syncMap, setSyncMap] = useState<AccountSyncState>(() => {
    const initial: AccountSyncState = {};
    for (const group of groups) {
      if (group.total > 0 && sourceAccounts.length > 0) {
        initial[groupKey(group)] = {
          enabled: true,
          targetAccountId: resolveCompleteSourceId(group.account.id, sourceAccounts)
        };
      }
    }
    return initial;
  });

  const getDefaultSourceId = (accountId: FundAccountId): string => resolveCompleteSourceId(accountId, sourceAccounts);

  const hasAnyBalanceSync = groups.some((group) => group.total > 0 && syncMap[groupKey(group)]?.enabled);

  const handleToggleSync = (group: FundAccountGroupSummary, enabled: boolean) => {
    const key = groupKey(group);
    setSyncMap((prev) => {
      const existing = prev[key];
      return {
        ...prev,
        [key]: {
          enabled,
          targetAccountId: existing?.targetAccountId ?? getDefaultSourceId(group.account.id)
        }
      };
    });
  };

  const handleChangeSource = (accountId: string, targetAccountId: string) => {
    setSyncMap((prev) => ({
      ...prev,
      [accountId]: {
        enabled: prev[accountId]?.enabled ?? true,
        targetAccountId
      }
    }));
  };

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const deductions: AccountBalanceDelta[] = [];
    for (const group of groups) {
      if (group.total <= 0) {
        continue;
      }
      const config = syncMap[groupKey(group)];
      if (config?.enabled && config.targetAccountId) {
        deductions.push({
          accountId: config.targetAccountId,
          amount: group.total
        });
      }
    }
    onConfirm(deductions);
  };

  const completeChanges: BalanceChangeEntry[] = [];
  for (const group of groups) {
    const key = groupKey(group);
    if (group.total <= 0 || sourceAccounts.length === 0 || !syncMap[key]?.enabled) {
      continue;
    }
    const selectedSourceId = syncMap[key]?.targetAccountId ?? getDefaultSourceId(group.account.id);
    const selectedSource = sourceAccounts.find((acc) => acc.id === selectedSourceId) ?? sourceAccounts[0];
    if (selectedSource) {
      completeChanges.push({ accountId: selectedSource.id, name: selectedSource.name, before: accountBalances[selectedSource.id] ?? 0, delta: -group.total });
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" preventOutsideDismiss>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col gap-3">
          <DialogHeader>
            <DialogTitle>납부 완료로 변경</DialogTitle>
            <DialogDescription>실제 출금이나 납부가 끝났는지 확인한 후 변경해 주세요.</DialogDescription>
          </DialogHeader>

          <DialogBody className="flex flex-col gap-2">
            {groups.map((group) => {
              const key = groupKey(group);
              const canDeduct = group.total > 0 && sourceAccounts.length > 0;
              const config = syncMap[key];
              const isEnabled = canDeduct && Boolean(config?.enabled);
              const selectedSourceId = config?.targetAccountId ?? getDefaultSourceId(group.account.id);
              const selectedSource = sourceAccounts.find((acc) => acc.id === selectedSourceId) ?? sourceAccounts[0];
              const srcBalance = selectedSource ? (accountBalances[selectedSource.id] ?? 0) : 0;

              return (
                <div key={key} className="rounded-lg border border-border bg-card p-3 text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-foreground break-keep">{group.account.name}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground break-keep">
                        선택 {group.count}건 합계 {formatWon(group.total)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="block text-[10px] text-muted-foreground">납부 금액</span>
                      <span className="text-sm font-extrabold text-primary">{formatWon(group.total)}</span>
                    </div>
                  </div>

                  {canDeduct ? (
                    <AccountBalanceSyncSection
                      selectAriaLabel={`${group.account.name} 출금 계좌`}
                      selectLabel="출금 계좌"
                      isEnabled={isEnabled}
                      onToggle={(checked) => handleToggleSync(group, checked)}
                      selectedAccount={selectedSource}
                      eligibleAccounts={sourceAccounts}
                      onChangeAccount={(value) => handleChangeSource(key, value)}
                      accountBalances={accountBalances}
                      previewLines={selectedSource ? [{ label: selectedSource.name, before: srcBalance, delta: -group.total }] : []}
                    />
                  ) : null}
                </div>
              );
            })}

            <CombinedBalanceSummary changes={completeChanges} />

            <NoticeBox variant="info" className="text-xs">
              {hasAnyBalanceSync ? '잔액 반영을 선택하면 출금 계좌·현금 잔액에서 납부 금액만큼 차감해요.' : '납부 상태만 바뀌며 계좌·현금 잔액은 변경되지 않아요.'}
            </NoticeBox>
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" size="md" onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" size="md">
              변경
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export type ReleaseBalanceSyncResult = {
  transfers: AccountBalanceTransfer[];
  credits: AccountBalanceDelta[];
  adjustmentReflections: Array<{ accountId: string; sourceAccountId: string; amount: number }>;
};

type ReleaseToPrepareDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fromStatus: '납부 대기' | '납부 완료';
  targetStatus?: '납부 준비 필요' | '납부 대기';
  groups: FundAccountGroupSummary[];
  accountBalances: Record<string, number>;
  sourceAccounts: Array<{ id: string; name: string }>;
  onConfirm: (result: ReleaseBalanceSyncResult) => void;
};

export const ReleaseToPrepareDialog = ({ open, onOpenChange, fromStatus, targetStatus = '납부 준비 필요', groups, accountBalances, sourceAccounts, onConfirm }: ReleaseToPrepareDialogProps) => {
  const [syncMap, setSyncMap] = useState<AccountSyncState>({});
  const [adjustmentReflectMap, setAdjustmentReflectMap] = useState<Record<string, boolean>>({});
  const [adjustmentReturnAccountMap, setAdjustmentReturnAccountMap] = useState<Record<string, string>>({});

  const isFromCompleted = fromStatus === '납부 완료';

  const canGroupSync = (group: FundAccountGroupSummary) => {
    if (group.total <= 0) {
      return false;
    }
    return isFromCompleted || requiresAccountTransfer(group.account);
  };

  const getEligibleTargets = (accountId: FundAccountId) => {
    const assetId = getAssetIdForFundAccount(accountId);
    return isFromCompleted ? sourceAccounts : sourceAccounts.filter((acc) => acc.id !== assetId);
  };

  const getDefaultTargetId = (accountId: FundAccountId): string => {
    const eligible = getEligibleTargets(accountId);
    if (isFromCompleted) {
      const mapped = getAssetIdForFundAccount(accountId);
      return eligible.find((acc) => acc.id === mapped)?.id ?? eligible[0]?.id ?? 'account-living';
    }
    return eligible.find((acc) => acc.id === 'account-living')?.id ?? eligible[0]?.id ?? 'account-living';
  };

  const hasAnyBalanceSync = groups.some((group) => canGroupSync(group) && syncMap[getGroupKey(group)]?.enabled);
  const hasAnyAdjustmentReflection = groups.some((group) => !isFromCompleted && group.total > 0 && adjustmentReflectMap[getGroupKey(group)]);

  const getReflectionMode = (group: FundAccountGroupSummary): BalanceReflectionMode => {
    const key = getGroupKey(group);
    if (adjustmentReflectMap[key]) return 'adjustment';
    return syncMap[key]?.enabled ? 'balance' : 'none';
  };

  const getAdjustmentReturnAccountId = (group: FundAccountGroupSummary) => adjustmentReturnAccountMap[getGroupKey(group)] ?? getDefaultTargetId(group.account.id);

  const handleToggleSync = (group: FundAccountGroupSummary, enabled: boolean) => {
    const key = getGroupKey(group);
    setSyncMap((prev) => {
      const existing = prev[key];
      const eligible = getEligibleTargets(group.account.id);
      const validExisting = existing?.targetAccountId && eligible.some((acc) => acc.id === existing.targetAccountId) ? existing.targetAccountId : undefined;
      return {
        ...prev,
        [key]: {
          enabled,
          targetAccountId: validExisting ?? getDefaultTargetId(group.account.id)
        }
      };
    });
  };

  const handleChangeTarget = (group: FundAccountGroupSummary, targetAccountId: string) => {
    const accountId = getGroupKey(group);
    setSyncMap((prev) => ({
      ...prev,
      [accountId]: {
        enabled: prev[accountId]?.enabled ?? true,
        targetAccountId
      }
    }));
  };

  const handleChangeAdjustmentReturnAccount = (group: FundAccountGroupSummary, returnAccountId: string) => {
    setAdjustmentReturnAccountMap((prev) => ({ ...prev, [getGroupKey(group)]: returnAccountId }));
  };

  const handleChangeReflection = (group: FundAccountGroupSummary, mode: BalanceReflectionMode) => {
    const accountId = getGroupKey(group);
    setAdjustmentReflectMap((prev) => ({ ...prev, [accountId]: mode === 'adjustment' }));
    if (mode === 'balance') {
      handleToggleSync(group, true);
    } else {
      setSyncMap((prev) => ({
        ...prev,
        [accountId]: {
          enabled: false,
          targetAccountId: prev[accountId]?.targetAccountId ?? getDefaultTargetId(group.account.id)
        }
      }));
    }
  };

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const transfers: AccountBalanceTransfer[] = [];
    const credits: AccountBalanceDelta[] = [];
    const adjustmentReflections: ReleaseBalanceSyncResult['adjustmentReflections'] = [];

    for (const group of groups) {
      const key = getGroupKey(group);
      if (!isFromCompleted && adjustmentReflectMap[key] && group.total > 0) {
        const sourceAccountId = getAdjustmentReturnAccountId(group);
        if (sourceAccountId) adjustmentReflections.push({ accountId: getAssetIdForFundAccount(group.account.id), sourceAccountId, amount: -group.total });
        continue;
      }
      if (!canGroupSync(group)) {
        continue;
      }
      const config = syncMap[key];
      if (!config?.enabled || !config.targetAccountId) {
        continue;
      }
      if (isFromCompleted) {
        credits.push({
          accountId: config.targetAccountId,
          amount: group.total
        });
      } else {
        const fromAssetId = getAssetIdForFundAccount(group.account.id);
        if (fromAssetId !== config.targetAccountId) {
          transfers.push({
            fromAccountId: fromAssetId,
            toAccountId: config.targetAccountId,
            amount: group.total
          });
        }
      }
    }

    onConfirm({ transfers, credits, adjustmentReflections });
  };

  const releaseChanges: BalanceChangeEntry[] = [];
  for (const group of groups) {
    const eligibleTargets = getEligibleTargets(group.account.id);
    const key = getGroupKey(group);
    if (!canGroupSync(group) || !syncMap[key]?.enabled || eligibleTargets.length === 0) {
      continue;
    }
    const selectedTargetId = syncMap[key]?.targetAccountId ?? getDefaultTargetId(group.account.id);
    const selectedTarget = eligibleTargets.find((acc) => acc.id === selectedTargetId) ?? eligibleTargets[0];
    if (!selectedTarget) {
      continue;
    }
    if (isFromCompleted) {
      releaseChanges.push({ accountId: selectedTarget.id, name: selectedTarget.name, before: accountBalances[selectedTarget.id] ?? 0, delta: group.total });
    } else {
      const fromAssetId = getAssetIdForFundAccount(group.account.id);
      releaseChanges.push(
        { accountId: fromAssetId, name: getAssetDisplayName(group, sourceAccounts), before: accountBalances[fromAssetId] ?? 0, delta: -group.total },
        { accountId: selectedTarget.id, name: selectedTarget.name, before: accountBalances[selectedTarget.id] ?? 0, delta: group.total }
      );
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" preventOutsideDismiss>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col gap-3">
          <DialogHeader>
            <DialogTitle>{targetStatus === '납부 대기' ? '납부 대기로 변경' : '납부 준비 필요로 변경'}</DialogTitle>
            <DialogDescription>{isFromCompleted ? '결제가 실제로 취소·환불되었는지 확인한 후 변경해 주세요.' : '결제 계좌에서 생활비 계좌로 돈을 옮긴 후 변경해 주세요.'}</DialogDescription>
          </DialogHeader>

          <DialogBody className="flex flex-col gap-2">
            {groups.map((group) => {
              const key = getGroupKey(group);
              const canSync = canGroupSync(group);
              const eligibleTargets = getEligibleTargets(group.account.id);
              const config = syncMap[key];
              const isEnabled = canSync && Boolean(config?.enabled) && eligibleTargets.length > 0;
              const reflectionMode = getReflectionMode(group);
              const selectedTargetId = config?.targetAccountId ?? getDefaultTargetId(group.account.id);
              const selectedTarget = eligibleTargets.find((acc) => acc.id === selectedTargetId) ?? eligibleTargets[0];
              const fromAssetId = getAssetIdForFundAccount(group.account.id);
              const fromBalance = accountBalances[fromAssetId] ?? 0;
              const targetBalance = selectedTarget ? (accountBalances[selectedTarget.id] ?? 0) : 0;

              const previewLines: BalancePreviewLine[] = selectedTarget
                ? isFromCompleted
                  ? [{ label: selectedTarget.name, before: targetBalance, delta: group.total }]
                  : [
                      { label: getAssetDisplayName(group, sourceAccounts), before: fromBalance, delta: -group.total },
                      { label: selectedTarget.name, before: targetBalance, delta: group.total }
                    ]
                : [];

              return (
                <div key={key} className="rounded-lg border border-border bg-card p-3 text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-foreground break-keep">{group.account.name}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground break-keep">
                        선택 {group.count}건 합계 {formatWon(group.total)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="block text-[10px] text-muted-foreground">되돌릴 금액</span>
                      <span className="text-sm font-extrabold text-primary">{formatWon(group.total)}</span>
                    </div>
                  </div>

                  {group.total > 0 ? (
                    <div className="mt-2 border-t border-border/70 pt-2">
                      <BalanceReflectionModeSelector
                        value={reflectionMode}
                        onChange={(mode) => handleChangeReflection(group, mode)}
                        hasAdjustmentOption={!isFromCompleted}
                        balanceDisabled={!canSync || eligibleTargets.length === 0}
                        adjustmentDisabled={eligibleTargets.length === 0}
                      />
                      {reflectionMode === 'balance' && canSync && eligibleTargets.length > 0 ? (
                        <AccountBalanceTargetSection
                          selectAriaLabel={`${group.account.name} ${isFromCompleted ? '입금 계좌' : '반환 계좌'}`}
                          selectLabel={isFromCompleted ? '입금 계좌' : '반환 계좌'}
                          selectedAccount={isEnabled ? selectedTarget : undefined}
                          eligibleAccounts={eligibleTargets}
                          onChangeAccount={(value) => handleChangeTarget(group, value)}
                          accountBalances={accountBalances}
                          previewLines={previewLines}
                        />
                      ) : null}
                      {reflectionMode === 'adjustment' && !isFromCompleted ? (
                        <div className="mt-1.5 flex flex-col gap-2 rounded-md bg-muted/50 p-2.5">
                          <div className="flex flex-col gap-1">
                            <span className="text-[11px] font-semibold text-muted-foreground">반환 계좌</span>
                            <Select value={getAdjustmentReturnAccountId(group)} onValueChange={(value) => handleChangeAdjustmentReturnAccount(group, value)}>
                              <SelectTrigger aria-label={`${group.account.name} 반환 계좌`} className="min-h-control-md text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {eligibleTargets.map((acc) => (
                                  <SelectItem key={acc.id} value={acc.id}>
                                    {acc.name} ({formatWon(accountBalances[acc.id] ?? 0)})
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-2 text-xs">
                            <span className="font-medium text-muted-foreground">{group.account.name} 조정 금액</span>
                            <span className="font-extrabold text-primary tabular-nums">{formatSignedWon(-group.total)} 반영</span>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  {!isFromCompleted && !canSync ? <NoTransferNotice group={group} /> : null}
                </div>
              );
            })}

            <CombinedBalanceSummary changes={releaseChanges} />

            <NoticeBox variant="info" className="text-xs">
              {hasAnyBalanceSync
                ? isFromCompleted
                  ? '잔액 반영을 선택하면 입금 계좌·현금 잔액에 되돌릴 금액만큼 더해요.'
                  : hasAnyAdjustmentReflection
                    ? '잔액 반영 금액은 결제 계좌에서 반환 계좌로 옮겨요. 조정 금액 반영은 반환 계좌에서 결제 계좌로 옮길 준비 금액에서 해당 금액을 차감하며, 계좌 잔액은 바뀌지 않아요.'
                    : '잔액 반영을 선택하면 결제 계좌·현금에서 차감해 반환 계좌 잔액에 더해요.'
                : hasAnyAdjustmentReflection
                  ? '조정 금액에 반영하면 반환 계좌에서 결제 계좌로 옮길 준비 금액에서 해당 금액을 차감해요. 계좌 잔액은 바뀌지 않아요.'
                  : '납부 상태만 바뀌며 계좌·현금 잔액은 변경되지 않아요.'}
            </NoticeBox>
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" size="md" onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" size="md">
              변경
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
