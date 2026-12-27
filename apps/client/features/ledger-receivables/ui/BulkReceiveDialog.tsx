'use client';

import { ProfileAvatar, type ProfileAvatarColor } from '@repo/ui-composition';
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  NoticeBox,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@repo/ui-core';
import { useMemo, useState, type SubmitEvent } from 'react';

import { UNREGISTERED_SOURCE_ACCOUNT_ID, UNREGISTERED_SOURCE_ACCOUNT_LABEL, formatCompactYearMonthDate, getEntryDisplayName, getEntryPersonKey } from '../model/receivablesModel';

import { PaymentMethodIcon } from '@/entities/ledger';
import { apiAssetUrl } from '@/shared/api';
import { formatSignedWon, formatWon } from '@/shared/lib';
import type { BulkReceiveReceivablesRequest, LedgerMemberProfileDto, ReceivableAccountOptionDto, ReceivableRecordDto } from '@/shared/types';

type PersonSettlementGroup = {
  personKey: string;
  displayName: string;
  counterpartyMemberId: string | null;
  profile: LedgerMemberProfileDto | null;
  isMember: boolean;
  totalUncollected: number;
  items: Array<{
    recordId: string;
    entryId: string;
    entryVersion: string;
    merchant: string;
    dateText: string;
    remainingAmount: number;
    defaultDepositAccountId: string;
    defaultSourceAccountId: string;
  }>;
};

export const BulkReceiveDialog = ({
  open,
  onOpenChange,
  records,
  accounts,
  memberProfilesById,
  isPending = false,
  onConfirm
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  records: readonly ReceivableRecordDto[];
  accounts: readonly ReceivableAccountOptionDto[];
  memberProfilesById: ReadonlyMap<string, LedgerMemberProfileDto>;
  isPending?: boolean;
  onConfirm: (payload: BulkReceiveReceivablesRequest) => void;
}) => {
  const accountById = useMemo(() => new Map(accounts.map((acc) => [acc.id, acc])), [accounts]);
  const fallbackDepositAccountId = accounts[0]?.id ?? '';

  const groups = useMemo<PersonSettlementGroup[]>(() => {
    const byPerson = new Map<string, PersonSettlementGroup>();
    for (const record of records) {
      for (const entry of record.entries) {
        const target = Math.max(0, Number(entry.targetAmount) || 0);
        const received = Math.max(0, Math.min(target, Number(entry.receivedAmount) || 0));
        const remaining = target - received;
        if (remaining <= 0) continue;

        const personKey = getEntryPersonKey(entry);
        const displayName = getEntryDisplayName(entry, memberProfilesById);
        const profile = entry.counterpartyMemberId ? (memberProfilesById.get(entry.counterpartyMemberId) ?? null) : null;
        const memberSources = entry.counterpartyMemberId ? accounts.filter((acc) => acc.ownerMemberId === entry.counterpartyMemberId) : [];
        const defaultDepositId = entry.depositAccountId && accountById.has(entry.depositAccountId) ? entry.depositAccountId : fallbackDepositAccountId;
        const defaultSourceId = entry.sourceAccountId
          ? memberSources.some((acc) => acc.id === entry.sourceAccountId)
            ? entry.sourceAccountId
            : UNREGISTERED_SOURCE_ACCOUNT_ID
          : (memberSources[0]?.id ?? UNREGISTERED_SOURCE_ACCOUNT_ID);

        const existing = byPerson.get(personKey);
        const item = {
          recordId: record.id,
          entryId: entry.id,
          entryVersion: entry.version,
          merchant: record.merchant,
          dateText: formatCompactYearMonthDate(record.yearMonth, record.dateLabel),
          remainingAmount: remaining,
          defaultDepositAccountId: defaultDepositId,
          defaultSourceAccountId: defaultSourceId
        };

        if (existing) {
          existing.totalUncollected += remaining;
          existing.items.push(item);
        } else {
          byPerson.set(personKey, {
            personKey,
            displayName,
            counterpartyMemberId: entry.counterpartyMemberId ?? null,
            profile,
            isMember: entry.isMember,
            totalUncollected: remaining,
            items: [item]
          });
        }
      }
    }
    return Array.from(byPerson.values());
  }, [records, accounts, accountById, fallbackDepositAccountId, memberProfilesById]);

  const [depositByPerson, setDepositByPerson] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const group of groups) {
      initial[group.personKey] = group.items[0]?.defaultDepositAccountId ?? fallbackDepositAccountId;
    }
    return initial;
  });

  const [sourceByPerson, setSourceByPerson] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const group of groups) {
      if (group.isMember) {
        initial[group.personKey] = group.items[0]?.defaultSourceAccountId ?? UNREGISTERED_SOURCE_ACCOUNT_ID;
      }
    }
    return initial;
  });

  const [applyToBalance, setApplyToBalance] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const totalUncollected = useMemo(() => groups.reduce((sum, group) => sum + group.totalUncollected, 0), [groups]);

  const balanceDeltas = useMemo(() => {
    const deltaByAccountId = new Map<string, number>();

    for (const group of groups) {
      const depositId = depositByPerson[group.personKey] ?? fallbackDepositAccountId;
      if (depositId && accountById.has(depositId)) {
        deltaByAccountId.set(depositId, (deltaByAccountId.get(depositId) ?? 0) + group.totalUncollected);
      }
      if (group.isMember) {
        const sourceId = sourceByPerson[group.personKey];
        if (sourceId && sourceId !== UNREGISTERED_SOURCE_ACCOUNT_ID && accountById.has(sourceId)) {
          deltaByAccountId.set(sourceId, (deltaByAccountId.get(sourceId) ?? 0) - group.totalUncollected);
        }
      }
    }

    return Array.from(deltaByAccountId.entries())
      .filter(([, amount]) => amount !== 0)
      .map(([accountId, amount]) => ({ accountId, amount }));
  }, [groups, depositByPerson, sourceByPerson, accountById, fallbackDepositAccountId]);

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    for (const group of groups) {
      const depositId = depositByPerson[group.personKey] ?? fallbackDepositAccountId;
      if (!depositId) {
        setErrorMessage(`${group.displayName}의 입금 계좌를 선택해 주세요.`);
        return;
      }
      if (group.isMember) {
        const sourceId = sourceByPerson[group.personKey] ?? UNREGISTERED_SOURCE_ACCOUNT_ID;
        if (sourceId !== UNREGISTERED_SOURCE_ACCOUNT_ID && sourceId === depositId) {
          setErrorMessage(`${group.displayName}의 송금 계좌와 입금 계좌가 같아요. 서로 다른 계좌를 선택해 주세요.`);
          return;
        }
      }
    }

    setErrorMessage(null);
    const requestItems: BulkReceiveReceivablesRequest['items'] = [];
    for (const group of groups) {
      const depositAccountId = depositByPerson[group.personKey] ?? fallbackDepositAccountId;
      const selectedSource = group.isMember ? (sourceByPerson[group.personKey] ?? UNREGISTERED_SOURCE_ACCOUNT_ID) : UNREGISTERED_SOURCE_ACCOUNT_ID;
      const sourceAccountId = selectedSource !== UNREGISTERED_SOURCE_ACCOUNT_ID ? selectedSource : null;
      for (const item of group.items) {
        requestItems.push({
          receivableId: item.entryId,
          version: item.entryVersion,
          depositAccountId,
          sourceAccountId
        });
      }
    }

    const balanceReflections: BulkReceiveReceivablesRequest['balanceReflections'] = applyToBalance
      ? balanceDeltas
          .map((delta) => {
            const account = accountById.get(delta.accountId);
            return account ? { accountId: account.id, accountVersion: account.version, delta: String(delta.amount) } : null;
          })
          .filter((item): item is NonNullable<typeof item> => item !== null)
      : undefined;

    onConfirm({
      items: requestItems,
      applyToBalance,
      ...(balanceReflections && balanceReflections.length > 0 ? { balanceReflections } : {})
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" className="gap-0" preventOutsideDismiss>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle className="break-keep">회수 완료 처리 ({records.length}건)</DialogTitle>
            <DialogDescription className="break-keep">
              선택한 거래의 남은 금액 합계 <strong className="font-bold text-foreground tabular-nums">{formatWon(totalUncollected)}</strong>을 상대별 입금 계좌로 일괄 회수 처리해요.
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="flex flex-col gap-3.5 pt-4">
            <NoticeBox variant="info">입금일은 별도로 입력하지 않아요. 기존 받은 금액은 유지하며, 일부만 받은 건은 거래 행을 클릭해 지출 상세에서 직접 입력해 주세요.</NoticeBox>

            <div className="flex flex-col gap-3">
              {groups.map((group) => {
                const depositValue = depositByPerson[group.personKey] ?? fallbackDepositAccountId;
                const memberSources = group.counterpartyMemberId ? accounts.filter((acc) => acc.ownerMemberId === group.counterpartyMemberId) : [];
                const sourceValue = sourceByPerson[group.personKey] ?? UNREGISTERED_SOURCE_ACCOUNT_ID;

                return (
                  <div key={group.personKey} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <ProfileAvatar
                            name={group.displayName}
                            src={apiAssetUrl(group.profile?.avatarSrc)}
                            color={(group.profile?.avatarColor as ProfileAvatarColor | undefined) ?? undefined}
                            variant={group.profile && !group.profile.isNonMember ? 'member' : 'non-member'}
                            className="size-5 text-[10px]"
                          />
                          <span className="min-w-0 truncate text-sm font-bold text-foreground">{group.displayName}</span>
                        </span>
                        {group.isMember ? <Badge variant="wine">구성원</Badge> : <Badge variant="neutral">외부 정산</Badge>}
                      </div>
                      <span className="shrink-0 text-sm font-extrabold text-positive tabular-nums">{formatWon(group.totalUncollected)}</span>
                    </div>

                    <ul className="flex flex-col gap-1.5 text-xs">
                      {group.items.map((item) => (
                        <li key={`${item.recordId}-${item.entryId}`} className="flex items-center justify-between gap-2 text-muted-foreground">
                          <span className="min-w-0 truncate">
                            <span className="mr-1.5 tabular-nums">{item.dateText}</span>
                            <span className="font-medium text-foreground">{item.merchant}</span>
                          </span>
                          <span className="shrink-0 font-semibold text-foreground tabular-nums">{formatWon(item.remainingAmount)}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {group.isMember ? (
                        <div className="flex flex-col gap-1.5">
                          <label htmlFor={`source-${group.personKey}`} className="text-xs font-semibold text-foreground">
                            송금 계좌 (출발)
                          </label>
                          <Select
                            value={sourceValue}
                            onValueChange={(next) => {
                              setSourceByPerson((prev) => ({ ...prev, [group.personKey]: next }));
                              if (errorMessage) setErrorMessage(null);
                            }}
                          >
                            <SelectTrigger id={`source-${group.personKey}`} size="md">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {memberSources.map((account) => (
                                <SelectItem key={account.id} value={account.id}>
                                  {account.name}
                                </SelectItem>
                              ))}
                              <SelectItem value={UNREGISTERED_SOURCE_ACCOUNT_ID}>{UNREGISTERED_SOURCE_ACCOUNT_LABEL}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      ) : null}

                      <div className={group.isMember ? 'flex flex-col gap-1.5' : 'flex flex-col gap-1.5 sm:col-span-2'}>
                        <label htmlFor={`deposit-${group.personKey}`} className="text-xs font-semibold text-foreground">
                          입금 계좌 (도착)
                        </label>
                        <Select
                          value={depositValue}
                          onValueChange={(next) => {
                            setDepositByPerson((prev) => ({ ...prev, [group.personKey]: next }));
                            if (errorMessage) setErrorMessage(null);
                          }}
                        >
                          <SelectTrigger id={`deposit-${group.personKey}`} size="md">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {accounts.map((account) => (
                              <SelectItem key={account.id} value={account.id}>
                                <span className="inline-flex min-w-0 items-center gap-1.5">
                                  <PaymentMethodIcon kind={account.isCash || account.subtype === 'cash' ? 'cash' : 'account'} />
                                  <span className="truncate">{account.name}</span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/35 p-3">
              <Checkbox
                id="receivable-apply-balance"
                checked={applyToBalance}
                onCheckedChange={(checked) => setApplyToBalance(checked === true)}
                label="실제 계좌 잔액에 반영하기"
                description="체크하지 않으면 회수 상태만 기록하고 자산 현황의 실제 보유금은 변경하지 않아요."
              />

              {applyToBalance && balanceDeltas.length > 0 ? (
                <div className="mt-1 flex flex-col gap-1 rounded-lg border border-border bg-card px-3 py-2 text-xs tabular-nums">
                  {balanceDeltas.map((delta) => {
                    const account = accountById.get(delta.accountId);
                    const current = account ? Number(account.balance) || 0 : 0;
                    const nextBalance = current + delta.amount;
                    return (
                      <div key={delta.accountId} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">{account?.name ?? '계좌'}</span>
                        <span className="text-muted-foreground">
                          <span className={delta.amount > 0 ? 'font-bold text-positive' : 'font-bold text-destructive'}>{formatSignedWon(delta.amount)}</span> ({formatWon(current)} →{' '}
                          <strong className="font-bold text-foreground">{formatWon(nextBalance)}</strong>)
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {errorMessage ? (
              <p role="alert" className="text-xs font-semibold text-destructive break-keep">
                {errorMessage}
              </p>
            ) : null}
          </DialogBody>

          <DialogFooter className="grid grid-cols-2 gap-2 pt-4 sm:flex sm:justify-end">
            <Button type="button" variant="outline" size="md" disabled={isPending} onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={groups.length === 0 || accounts.length === 0 || isPending}>
              {isPending ? '처리 중...' : '회수 완료'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
