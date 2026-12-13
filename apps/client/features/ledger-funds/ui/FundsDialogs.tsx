'use client';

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

import { requiresAccountTransfer, type FundAccountGroupSummary, type FundBalanceReflection } from '../model/fundsCalculations';

import { formatSignedWon, formatWon } from '@/shared/lib';
import type { FundAccountMetaDto, FundSourceAccountDto } from '@/shared/types';

type AdjustmentEditDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: FundAccountMetaDto | null;
  groupTotal: number;
  isPending?: boolean;
  onSave: (assetId: string, nextAdjustment: number, memo: string) => void;
};

export const AdjustmentEditDialog = ({ open, onOpenChange, account, groupTotal, isPending = false, onSave }: AdjustmentEditDialogProps) => {
  const [amount, setAmount] = useState<number | null>(() => (account ? Number(account.adjustment) || 0 : 0));
  const [memo, setMemo] = useState('');

  if (!account) return null;

  const signedAdjustment = Math.trunc(amount ?? 0);
  const previewNeeded = Math.max(0, groupTotal + signedAdjustment);

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave(account.id, signedAdjustment, memo.trim());
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" preventOutsideDismiss>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col gap-3">
          <DialogHeader>
            <DialogTitle>계좌별 금액 조정</DialogTitle>
            <DialogDescription>계좌에 이미 여유 돈이 있으면 음수(−)로 덜 준비하고, 부족분이 있으면 양수(+)로 더 준비해요.</DialogDescription>
          </DialogHeader>

          <DialogBody className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs">
              <span className="text-muted-foreground">결제 계좌 · 현금</span>
              <span className="font-bold text-foreground">{account.name}</span>
            </div>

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
                <span>거래 합계 {formatWon(groupTotal)}</span>
                <span>조정 {formatSignedWon(signedAdjustment)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 font-bold text-foreground">
                <span>준비 필요 금액</span>
                <span className="text-sm text-primary">{formatWon(previewNeeded)}</span>
              </div>
            </div>
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" size="md" disabled={isPending} onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={isPending}>
              {isPending ? '저장 중...' : '저장'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

type AccountSyncState = Record<string, { enabled: boolean; targetAccountId: string } | undefined>;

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
  selectedAccount: FundSourceAccountDto | undefined;
  eligibleAccounts: readonly FundSourceAccountDto[];
  onChangeAccount: (accountId: string) => void;
  previewLines: BalancePreviewLine[];
};

const AccountBalanceSyncSection = ({ selectAriaLabel, selectLabel, isEnabled, onToggle, selectedAccount, eligibleAccounts, onChangeAccount, previewLines }: AccountBalanceSyncSectionProps) => {
  return (
    <div className="mt-2.5 border-t border-border/70 pt-2 [&>label]:min-h-7">
      <Checkbox checked={isEnabled} onCheckedChange={(checked) => onToggle(checked === true)} label={<span className="text-xs font-semibold text-foreground">계좌 잔액에 반영</span>} />

      {isEnabled && selectedAccount ? (
        <div className="mt-1.5 flex flex-col gap-2 rounded-md bg-muted/50 p-2.5">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-muted-foreground">{selectLabel}</span>
            <Select value={selectedAccount.id} onValueChange={onChangeAccount}>
              <SelectTrigger aria-label={selectAriaLabel} className="min-h-control-md text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {eligibleAccounts.map((acc) => (
                  <SelectItem key={acc.id} value={acc.id}>
                    {acc.name} ({formatWon(Number(acc.balance) || 0)})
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
      ) : null}
    </div>
  );
};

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

const canPrepareGroupTransfer = (group: FundAccountGroupSummary): boolean => requiresAccountTransfer(group.account) && group.needed > 0;

const NoTransferNotice = ({ group }: { group: FundAccountGroupSummary }) => {
  if (group.account.isCash || !group.account.sameAsLivingBudget) {
    return null;
  }
  return <p className="mt-2.5 border-t border-border/70 pt-2 text-[11px] text-muted-foreground break-keep">생활비 계좌와 결제 계좌가 같아 별도 계좌 이동이 없어요.</p>;
};

const resolvePrepareSourceId = (group: FundAccountGroupSummary, nonCashSources: readonly FundSourceAccountDto[]): string => {
  const toAssetId = group.account.id;
  const preferredSource =
    group.defaultTransferSourceId && group.defaultTransferSourceId !== toAssetId && nonCashSources.some((acc) => acc.id === group.defaultTransferSourceId) ? group.defaultTransferSourceId : undefined;
  return preferredSource ?? nonCashSources.find((acc) => acc.id !== toAssetId)?.id ?? '';
};

const resolveCompleteSourceId = (accountId: string, allSources: readonly FundSourceAccountDto[]): string => {
  return allSources.find((acc) => acc.id === accountId)?.id ?? allSources[0]?.id ?? '';
};

type PrepareConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: readonly FundAccountGroupSummary[];
  sourceAccounts: readonly FundSourceAccountDto[];
  isPending?: boolean;
  onConfirm: (balanceReflections: FundBalanceReflection[]) => void;
};

export const PrepareConfirmDialog = ({ open, onOpenChange, groups, sourceAccounts, isPending = false, onConfirm }: PrepareConfirmDialogProps) => {
  const nonCashSources = useMemo(() => sourceAccounts.filter((acc) => !acc.isCash), [sourceAccounts]);

  const [syncMap, setSyncMap] = useState<AccountSyncState>(() => {
    const initial: AccountSyncState = {};
    for (const group of groups) {
      if (canPrepareGroupTransfer(group)) {
        const defaultId = resolvePrepareSourceId(group, nonCashSources);
        if (defaultId) {
          initial[group.account.id] = {
            enabled: true,
            targetAccountId: defaultId
          };
        }
      }
    }
    return initial;
  });

  const hasAnyBalanceSync = groups.some((group) => canPrepareGroupTransfer(group) && syncMap[group.account.id]?.enabled);

  const handleToggleSync = (group: FundAccountGroupSummary, enabled: boolean) => {
    const accountId = group.account.id;
    setSyncMap((prev) => {
      const existing = prev[accountId];
      return {
        ...prev,
        [accountId]: {
          enabled,
          targetAccountId: existing?.targetAccountId && existing.targetAccountId !== accountId ? existing.targetAccountId : resolvePrepareSourceId(group, nonCashSources)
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
    const reflections: FundBalanceReflection[] = [];
    for (const group of groups) {
      if (!canPrepareGroupTransfer(group)) continue;
      const toAssetId = group.account.id;
      const config = syncMap[toAssetId];
      const sourceAccount = config?.enabled && config.targetAccountId ? nonCashSources.find((acc) => acc.id === config.targetAccountId) : undefined;
      if (sourceAccount && sourceAccount.id !== toAssetId) {
        reflections.push(
          { accountId: sourceAccount.id, accountVersion: sourceAccount.version, delta: String(-group.needed) },
          { accountId: toAssetId, accountVersion: group.account.version, delta: String(group.needed) }
        );
      }
    }
    onConfirm(reflections);
  };

  const prepareChanges: BalanceChangeEntry[] = [];
  for (const group of groups) {
    if (!canPrepareGroupTransfer(group) || !syncMap[group.account.id]?.enabled) continue;
    const eligibleSources = nonCashSources.filter((acc) => acc.id !== group.account.id);
    const selectedSourceId = syncMap[group.account.id]?.targetAccountId ?? eligibleSources[0]?.id ?? '';
    const selectedSource = eligibleSources.find((acc) => acc.id === selectedSourceId) ?? eligibleSources[0];
    if (!selectedSource) continue;
    prepareChanges.push(
      { accountId: selectedSource.id, name: selectedSource.name, before: Number(selectedSource.balance) || 0, delta: -group.needed },
      { accountId: group.account.id, name: group.account.name, before: Number(group.account.balance) || 0, delta: group.needed }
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
              const eligibleSources = nonCashSources.filter((acc) => acc.id !== group.account.id);
              const canTransfer = canPrepareGroupTransfer(group) && eligibleSources.length > 0;
              const config = syncMap[group.account.id];
              const isEnabled = canTransfer && Boolean(config?.enabled);
              const selectedSourceId = config?.targetAccountId ?? eligibleSources[0]?.id ?? '';
              const selectedSource = eligibleSources.find((acc) => acc.id === selectedSourceId) ?? eligibleSources[0];
              const srcBalance = selectedSource ? Number(selectedSource.balance) || 0 : 0;
              const dstBalance = Number(group.account.balance) || 0;

              return (
                <div key={group.account.id} className="rounded-lg border border-border bg-card p-3 text-xs tabular-nums">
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
                      onChangeAccount={(value) => handleChangeSource(group.account.id, value)}
                      previewLines={
                        selectedSource
                          ? [
                              { label: selectedSource.name, before: srcBalance, delta: -group.needed },
                              { label: group.account.name, before: dstBalance, delta: group.needed }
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
            <Button type="button" variant="outline" size="md" disabled={isPending} onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={isPending}>
              {isPending ? '변경 중...' : '변경'}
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
  groups: readonly FundAccountGroupSummary[];
  sourceAccounts: readonly FundSourceAccountDto[];
  isPending?: boolean;
  onConfirm: (balanceReflections: FundBalanceReflection[]) => void;
};

export const CompleteConfirmDialog = ({ open, onOpenChange, groups, sourceAccounts, isPending = false, onConfirm }: CompleteConfirmDialogProps) => {
  const [syncMap, setSyncMap] = useState<AccountSyncState>(() => {
    const initial: AccountSyncState = {};
    for (const group of groups) {
      if (group.total > 0 && sourceAccounts.length > 0) {
        initial[group.account.id] = {
          enabled: true,
          targetAccountId: resolveCompleteSourceId(group.account.id, sourceAccounts)
        };
      }
    }
    return initial;
  });

  const hasAnyBalanceSync = groups.some((group) => group.total > 0 && syncMap[group.account.id]?.enabled);

  const handleToggleSync = (accountId: string, enabled: boolean) => {
    setSyncMap((prev) => ({
      ...prev,
      [accountId]: {
        enabled,
        targetAccountId: prev[accountId]?.targetAccountId ?? resolveCompleteSourceId(accountId, sourceAccounts)
      }
    }));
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
    const reflections: FundBalanceReflection[] = [];
    for (const group of groups) {
      if (group.total <= 0) continue;
      const config = syncMap[group.account.id];
      const target = config?.enabled && config.targetAccountId ? sourceAccounts.find((acc) => acc.id === config.targetAccountId) : undefined;
      if (target) {
        reflections.push({
          accountId: target.id,
          accountVersion: target.version,
          delta: String(-group.total)
        });
      }
    }
    onConfirm(reflections);
  };

  const completeChanges: BalanceChangeEntry[] = [];
  for (const group of groups) {
    if (group.total <= 0 || sourceAccounts.length === 0 || !syncMap[group.account.id]?.enabled) continue;
    const selectedSourceId = syncMap[group.account.id]?.targetAccountId ?? resolveCompleteSourceId(group.account.id, sourceAccounts);
    const selectedSource = sourceAccounts.find((acc) => acc.id === selectedSourceId) ?? sourceAccounts[0];
    if (selectedSource) {
      completeChanges.push({
        accountId: selectedSource.id,
        name: selectedSource.name,
        before: Number(selectedSource.balance) || 0,
        delta: -group.total
      });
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
              const canDeduct = group.total > 0 && sourceAccounts.length > 0;
              const config = syncMap[group.account.id];
              const isEnabled = canDeduct && Boolean(config?.enabled);
              const selectedSourceId = config?.targetAccountId ?? resolveCompleteSourceId(group.account.id, sourceAccounts);
              const selectedSource = sourceAccounts.find((acc) => acc.id === selectedSourceId) ?? sourceAccounts[0];
              const srcBalance = selectedSource ? Number(selectedSource.balance) || 0 : 0;

              return (
                <div key={group.account.id} className="rounded-lg border border-border bg-card p-3 text-xs tabular-nums">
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
                      onToggle={(checked) => handleToggleSync(group.account.id, checked)}
                      selectedAccount={selectedSource}
                      eligibleAccounts={sourceAccounts}
                      onChangeAccount={(value) => handleChangeSource(group.account.id, value)}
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
            <Button type="button" variant="outline" size="md" disabled={isPending} onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={isPending}>
              {isPending ? '변경 중...' : '변경'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

type ReleaseToPrepareDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fromStatus: '납부 대기' | '납부 완료';
  targetStatus?: '납부 준비 필요' | '납부 대기';
  groups: readonly FundAccountGroupSummary[];
  sourceAccounts: readonly FundSourceAccountDto[];
  isPending?: boolean;
  onConfirm: (balanceReflections: FundBalanceReflection[]) => void;
};

export const ReleaseToPrepareDialog = ({ open, onOpenChange, fromStatus, targetStatus = '납부 준비 필요', groups, sourceAccounts, isPending = false, onConfirm }: ReleaseToPrepareDialogProps) => {
  const [syncMap, setSyncMap] = useState<AccountSyncState>({});

  const isFromCompleted = fromStatus === '납부 완료';

  const canGroupSync = (group: FundAccountGroupSummary) => {
    if (group.total <= 0) return false;
    return isFromCompleted || requiresAccountTransfer(group.account);
  };

  const getEligibleTargets = (accountId: string) => (isFromCompleted ? sourceAccounts : sourceAccounts.filter((acc) => !acc.isCash && acc.id !== accountId));

  const getDefaultTargetId = (group: FundAccountGroupSummary): string => {
    const eligible = getEligibleTargets(group.account.id);
    if (isFromCompleted) {
      return eligible.find((acc) => acc.id === group.account.id)?.id ?? eligible[0]?.id ?? '';
    }
    if (group.defaultTransferSourceId && eligible.some((acc) => acc.id === group.defaultTransferSourceId)) {
      return group.defaultTransferSourceId;
    }
    return eligible[0]?.id ?? '';
  };

  const hasAnyBalanceSync = groups.some((group) => canGroupSync(group) && syncMap[group.account.id]?.enabled);

  const handleToggleSync = (group: FundAccountGroupSummary, enabled: boolean) => {
    const accountId = group.account.id;
    setSyncMap((prev) => {
      const existing = prev[accountId];
      const eligible = getEligibleTargets(accountId);
      const validExisting = existing?.targetAccountId && eligible.some((acc) => acc.id === existing.targetAccountId) ? existing.targetAccountId : undefined;
      return {
        ...prev,
        [accountId]: {
          enabled,
          targetAccountId: validExisting ?? getDefaultTargetId(group)
        }
      };
    });
  };

  const handleChangeTarget = (accountId: string, targetAccountId: string) => {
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
    const reflections: FundBalanceReflection[] = [];

    for (const group of groups) {
      if (!canGroupSync(group)) continue;
      const config = syncMap[group.account.id];
      const target = config?.enabled && config.targetAccountId ? getEligibleTargets(group.account.id).find((acc) => acc.id === config.targetAccountId) : undefined;
      if (!target) continue;

      if (isFromCompleted) {
        reflections.push({
          accountId: target.id,
          accountVersion: target.version,
          delta: String(group.total)
        });
      } else if (group.account.id !== target.id) {
        reflections.push(
          { accountId: group.account.id, accountVersion: group.account.version, delta: String(-group.total) },
          { accountId: target.id, accountVersion: target.version, delta: String(group.total) }
        );
      }
    }

    onConfirm(reflections);
  };

  const releaseChanges: BalanceChangeEntry[] = [];
  for (const group of groups) {
    const eligibleTargets = getEligibleTargets(group.account.id);
    if (!canGroupSync(group) || !syncMap[group.account.id]?.enabled || eligibleTargets.length === 0) continue;
    const selectedTargetId = syncMap[group.account.id]?.targetAccountId ?? getDefaultTargetId(group);
    const selectedTarget = eligibleTargets.find((acc) => acc.id === selectedTargetId) ?? eligibleTargets[0];
    if (!selectedTarget) continue;

    if (isFromCompleted) {
      releaseChanges.push({
        accountId: selectedTarget.id,
        name: selectedTarget.name,
        before: Number(selectedTarget.balance) || 0,
        delta: group.total
      });
    } else {
      releaseChanges.push(
        { accountId: group.account.id, name: group.account.name, before: Number(group.account.balance) || 0, delta: -group.total },
        { accountId: selectedTarget.id, name: selectedTarget.name, before: Number(selectedTarget.balance) || 0, delta: group.total }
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
              const canSync = canGroupSync(group);
              const eligibleTargets = getEligibleTargets(group.account.id);
              const config = syncMap[group.account.id];
              const isEnabled = canSync && Boolean(config?.enabled) && eligibleTargets.length > 0;
              const selectedTargetId = config?.targetAccountId ?? getDefaultTargetId(group);
              const selectedTarget = eligibleTargets.find((acc) => acc.id === selectedTargetId) ?? eligibleTargets[0];
              const fromBalance = Number(group.account.balance) || 0;
              const targetBalance = selectedTarget ? Number(selectedTarget.balance) || 0 : 0;

              const previewLines: BalancePreviewLine[] = selectedTarget
                ? isFromCompleted
                  ? [{ label: selectedTarget.name, before: targetBalance, delta: group.total }]
                  : [
                      { label: group.account.name, before: fromBalance, delta: -group.total },
                      { label: selectedTarget.name, before: targetBalance, delta: group.total }
                    ]
                : [];

              return (
                <div key={group.account.id} className="rounded-lg border border-border bg-card p-3 text-xs tabular-nums">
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

                  {canSync && eligibleTargets.length > 0 ? (
                    <AccountBalanceSyncSection
                      selectAriaLabel={`${group.account.name} ${isFromCompleted ? '입금 계좌' : '반환 계좌'}`}
                      selectLabel={isFromCompleted ? '입금 계좌' : '반환 계좌'}
                      isEnabled={isEnabled}
                      onToggle={(checked) => handleToggleSync(group, checked)}
                      selectedAccount={selectedTarget}
                      eligibleAccounts={eligibleTargets}
                      onChangeAccount={(value) => handleChangeTarget(group.account.id, value)}
                      previewLines={previewLines}
                    />
                  ) : !isFromCompleted ? (
                    <NoTransferNotice group={group} />
                  ) : null}
                </div>
              );
            })}

            <CombinedBalanceSummary changes={releaseChanges} />

            <NoticeBox variant="info" className="text-xs">
              {hasAnyBalanceSync
                ? isFromCompleted
                  ? '잔액 반영을 선택하면 입금 계좌·현금 잔액에 되돌릴 금액만큼 더해요.'
                  : '잔액 반영을 선택하면 결제 계좌·현금에서 차감해 반환 계좌 잔액에 더해요.'
                : '납부 상태만 바뀌며 계좌·현금 잔액은 변경되지 않아요.'}
            </NoticeBox>
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" size="md" disabled={isPending} onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={isPending}>
              {isPending ? '변경 중...' : '변경'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
