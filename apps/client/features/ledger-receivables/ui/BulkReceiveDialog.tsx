'use client';

import { Badge, NoticeBox } from '@repo/ui-core';
import { useMemo } from 'react';

import { UNREGISTERED_SOURCE_ACCOUNT_LABEL, getEntryDisplayName, getEntryPersonKey } from '../model/receivablesModel';

import { formatWon } from '@/shared/lib';
import type { BulkReceiveReceivablesRequest, LedgerMemberProfileDto, ReceivableAccountOptionDto, ReceivableRecordDto } from '@/shared/types';
import { BalanceReflectionDialog, UNREGISTERED_REFLECTION_ACCOUNT_ID, type BalanceReflectionAccountOption, type BalanceReflectionItem } from '@/shared/ui';

type PersonSettlementGroup = {
  personKey: string;
  displayName: string;
  counterpartyMemberId: string | null;
  isMember: boolean;
  totalUncollected: number;
  items: Array<{
    recordId: string;
    entryId: string;
    entryVersion: string;
    remainingAmount: number;
    defaultDepositAccountId: string;
    defaultSourceAccountId: string;
  }>;
};

const toAccountOption = (account: ReceivableAccountOptionDto): BalanceReflectionAccountOption => ({
  accountId: account.id,
  accountName: account.name,
  isCash: account.isCash || account.subtype === 'cash',
  assetKind: account.kind,
  before: Number(account.balance) || 0
});

/** 선택한 미수금 거래를 상대별 그룹으로 묶어 공통 `BalanceReflectionDialog`로 일괄 회수 처리하는 모달. */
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
        const memberSources = entry.counterpartyMemberId ? accounts.filter((acc) => acc.ownerMemberId === entry.counterpartyMemberId) : [];
        const defaultDepositId = entry.depositAccountId && accountById.has(entry.depositAccountId) ? entry.depositAccountId : fallbackDepositAccountId;
        const defaultSourceId = entry.sourceAccountId && memberSources.some((acc) => acc.id === entry.sourceAccountId) ? entry.sourceAccountId : UNREGISTERED_REFLECTION_ACCOUNT_ID;

        const existing = byPerson.get(personKey);
        const item = {
          recordId: record.id,
          entryId: entry.id,
          entryVersion: entry.version,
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
            isMember: entry.isMember,
            totalUncollected: remaining,
            items: [item]
          });
        }
      }
    }
    return Array.from(byPerson.values());
  }, [records, accounts, accountById, fallbackDepositAccountId, memberProfilesById]);

  const totalUncollected = useMemo(() => groups.reduce((sum, group) => sum + group.totalUncollected, 0), [groups]);

  const dialogItems = useMemo<BalanceReflectionItem[]>(() => {
    const allDepositOptions = accounts.map(toAccountOption);
    return groups.map((group) => {
      const defaultDepositId = group.items[0]?.defaultDepositAccountId ?? fallbackDepositAccountId;
      const defaultDepositAccount = accountById.get(defaultDepositId);
      const memberSources = group.counterpartyMemberId ? accounts.filter((acc) => acc.ownerMemberId === group.counterpartyMemberId).map(toAccountOption) : [];
      const defaultSourceId = group.items[0]?.defaultSourceAccountId ?? UNREGISTERED_REFLECTION_ACCOUNT_ID;

      return {
        id: group.personKey,
        kind: 'recovery',
        title: `${group.displayName} 회수금`,
        titleBadge: group.isMember ? <Badge variant="wine">구성원</Badge> : <Badge variant="neutral">외부인</Badge>,
        detail: group.items.length > 1 ? `${group.items.length}건 합산` : undefined,
        defaultChecked: false,
        amount: group.totalUncollected,
        signedAmount: true,
        amountTone: 'auto',
        unavailableReason: allDepositOptions.length === 0 ? '등록된 입금 계좌가 없어요.' : undefined,
        ...(group.isMember && memberSources.length > 0
          ? {
              sourceAccountSelector: {
                label: '송금 계좌',
                options: [
                  ...memberSources,
                  {
                    accountId: UNREGISTERED_REFLECTION_ACCOUNT_ID,
                    accountName: UNREGISTERED_SOURCE_ACCOUNT_LABEL,
                    isUnregistered: true,
                    before: 0
                  }
                ],
                selectedAccountId: defaultSourceId
              }
            }
          : {}),
        accountSelector: {
          label: '입금 계좌',
          targetAccountId: defaultDepositId,
          options: allDepositOptions,
          selectedAccountId: defaultDepositId
        },
        previews: defaultDepositAccount
          ? [
              {
                accountId: defaultDepositAccount.id,
                accountName: defaultDepositAccount.name,
                isCash: defaultDepositAccount.isCash || defaultDepositAccount.subtype === 'cash',
                assetKind: defaultDepositAccount.kind,
                before: Number(defaultDepositAccount.balance) || 0,
                delta: group.totalUncollected
              }
            ]
          : []
      };
    });
  }, [groups, accounts, accountById, fallbackDepositAccountId]);

  if (!open) return null;

  const handleConfirm = (selectedBalanceIds: string[], _selectedAdjustmentIds: string[], accountOverrides: Record<string, string>) => {
    const selectedSet = new Set(selectedBalanceIds);
    const requestItems: BulkReceiveReceivablesRequest['items'] = [];
    const deltaByAccountId = new Map<string, number>();

    for (const group of groups) {
      const defaultDepositId = group.items[0]?.defaultDepositAccountId ?? fallbackDepositAccountId;
      const depositAccountId = accountOverrides[group.personKey] ?? defaultDepositId;
      const rawSource = group.isMember ? (accountOverrides[`${group.personKey}:source`] ?? group.items[0]?.defaultSourceAccountId ?? UNREGISTERED_REFLECTION_ACCOUNT_ID) : UNREGISTERED_REFLECTION_ACCOUNT_ID;
      const sourceAccountId = rawSource !== UNREGISTERED_REFLECTION_ACCOUNT_ID ? rawSource : null;

      for (const item of group.items) {
        requestItems.push({
          receivableId: item.entryId,
          version: item.entryVersion,
          depositAccountId,
          sourceAccountId
        });
      }

      if (selectedSet.has(group.personKey)) {
        if (depositAccountId && accountById.has(depositAccountId) && sourceAccountId !== depositAccountId) {
          deltaByAccountId.set(depositAccountId, (deltaByAccountId.get(depositAccountId) ?? 0) + group.totalUncollected);
        }
        if (sourceAccountId && accountById.has(sourceAccountId) && sourceAccountId !== depositAccountId) {
          deltaByAccountId.set(sourceAccountId, (deltaByAccountId.get(sourceAccountId) ?? 0) - group.totalUncollected);
        }
      }
    }

    const balanceReflections: BulkReceiveReceivablesRequest['balanceReflections'] = Array.from(deltaByAccountId.entries())
      .filter(([, amount]) => amount !== 0)
      .map(([accountId, amount]) => {
        const account = accountById.get(accountId);
        return account ? { accountId: account.id, accountVersion: account.version, delta: String(amount) } : null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    onConfirm({
      items: requestItems,
      applyToBalance: balanceReflections.length > 0,
      ...(balanceReflections.length > 0 ? { balanceReflections } : {})
    });
  };

  return (
    <BalanceReflectionDialog
      items={dialogItems}
      description={`선택한 ${records.length}건의 남은 금액 합계 ${formatWon(totalUncollected)}을 상대별 입금 계좌로 일괄 회수 처리해요.`}
      summary={<NoticeBox variant="info">입금일은 별도로 입력하지 않아요. 기존 받은 금액은 유지하며, 일부만 받은 건은 거래 행을 클릭해 지출 상세에서 직접 입력해 주세요.</NoticeBox>}
      confirmLabel={isPending ? '처리 중...' : '회수 완료'}
      saving={isPending}
      showCombinedSummary
      balanceNotice="선택한 상대의 회수 금액을 자산 현황의 현재 계좌 잔액에 반영해요."
      unselectedNotice="체크하지 않은 항목은 회수 상태만 기록하고 자산 현황의 실제 보유금은 변경하지 않아요."
      onClose={() => onOpenChange(false)}
      onConfirm={handleConfirm}
    />
  );
};
