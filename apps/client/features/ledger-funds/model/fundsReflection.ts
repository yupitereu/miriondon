import {
  getFundAccountGroupKey,
  requiresAccountTransfer,
  type FundAccountGroupSummary,
  type FundAdjustmentReflection,
  type FundBalanceReflection
} from './fundsCalculations';

import { formatSignedWon, mergeAccountBalanceDeltas } from '@/shared/lib';
import type { FundSourceAccountDto } from '@/shared/types';
import type { BalanceReflectionItem } from '@/shared/ui';


export type FundsReflectionMode = 'prepare' | 'complete' | 'release';

export type FundsReflectionDialogConfig = {
  description: string;
  confirmLabel: string;
  items: BalanceReflectionItem[];
  resolveResult: (
    selectedIds: string[],
    selectedAdjustmentIds: string[],
    selectedAccountOverrides: Record<string, string>
  ) => {
    balanceReflections: FundBalanceReflection[];
    adjustmentReflections: FundAdjustmentReflection[];
  };
};

const canPrepareGroupTransfer = (group: FundAccountGroupSummary): boolean => group.total > 0;

const resolvePrepareSourceId = (group: FundAccountGroupSummary, nonCashSources: readonly FundSourceAccountDto[]): string => {
  const toAssetId = group.account.id;
  const preferredSource =
    group.defaultTransferSourceId && group.defaultTransferSourceId !== toAssetId && nonCashSources.some((acc) => acc.id === group.defaultTransferSourceId)
      ? group.defaultTransferSourceId
      : undefined;
  return preferredSource ?? nonCashSources.find((acc) => acc.id !== toAssetId)?.id ?? '';
};

const resolvePrepareTransfer = (group: FundAccountGroupSummary, selectedSourceId: string) => {
  const matchesAdjustmentSource = group.adjustment !== 0 && selectedSourceId === (group.sourceAssetId ?? '');
  const transferAmount = matchesAdjustmentSource ? group.needed : group.total;
  const adjustmentDelta = matchesAdjustmentSource ? (group.adjustment < 0 ? Math.min(group.total, -group.adjustment) : -group.adjustment) : 0;
  return { matchesAdjustmentSource, transferAmount, adjustmentDelta };
};

const resolveCompleteSourceId = (accountId: string, allSources: readonly FundSourceAccountDto[]): string =>
  allSources.find((acc) => acc.id === accountId)?.id ?? allSources[0]?.id ?? '';

const mergeFundBalanceReflections = (items: readonly FundBalanceReflection[]): FundBalanceReflection[] =>
  mergeAccountBalanceDeltas(items).map((item) => ({ accountId: item.accountId, accountVersion: item.accountVersion, delta: String(item.delta) }));

const sortReflectionItems = (items: BalanceReflectionItem[]): BalanceReflectionItem[] => [
  ...items.filter((item) => !item.staticNotice && item.defaultChecked),
  ...items.filter((item) => !item.staticNotice && !item.defaultChecked),
  ...items.filter((item) => Boolean(item.staticNotice))
];

/** 납부 관리 상태 전환 시 공통 BalanceReflectionDialog에 넘길 항목·변환기를 생성한다. */
export const buildFundsReflectionDialogConfig = ({
  mode,
  fromStatus,
  groups,
  sourceAccounts,
  adjustments = []
}: {
  mode: FundsReflectionMode;
  fromStatus: '납부 준비 필요' | '납부 대기' | '납부 완료';
  groups: readonly FundAccountGroupSummary[];
  sourceAccounts: readonly FundSourceAccountDto[];
  adjustments?: readonly { assetId: string; sourceAssetId?: string | null; amount: string }[];
}): FundsReflectionDialogConfig => {
  const nonCashSources = sourceAccounts.filter((acc) => !acc.isCash);
  const sourceById = new Map(sourceAccounts.map((acc) => [acc.id, acc]));

  if (mode === 'prepare') {
    const items: BalanceReflectionItem[] = groups.map((group) => {
      const groupKey = getFundAccountGroupKey(group);
      const eligibleSources = nonCashSources.filter((acc) => acc.id !== group.account.id);
      const canTransfer = canPrepareGroupTransfer(group) && eligibleSources.length > 0;
      const defaultSourceId = resolvePrepareSourceId(group, nonCashSources);
      const defaultSource = eligibleSources.find((acc) => acc.id === defaultSourceId) ?? eligibleSources[0];

      const isSameAccountGroup = !requiresAccountTransfer(group.account) || group.sourceAssetId === group.account.id;
      const detail = group.adjustment !== 0 ? `조정 ${formatSignedWon(group.adjustment)}` : undefined;
      if (!canTransfer || !defaultSource) {
        return {
          id: groupKey,
          title: group.account.name,
          ...(detail ? { detail } : {}),
          defaultChecked: false,
          amount: group.total,
          amountTone: 'primary',
          staticNotice: isSameAccountGroup && !group.account.isCash ? '송금 계좌와 결제 계좌가 같아 금액을 옮기지 않아도 돼요.' : '납부 상태만 변경해요.'
        };
      }

      const srcBalance = Number(defaultSource.balance) || 0;
      const dstBalance = Number(group.account.balance) || 0;

      return {
        id: groupKey,
        title: group.account.name,
        ...(detail ? { detail } : {}),
        defaultChecked: !isSameAccountGroup,
        amount: group.total,
        amountTone: 'primary',
        unselectedNotice: isSameAccountGroup
          ? '송금 계좌와 결제 계좌가 같아 납부 상태만 변경하며, 자산 현황의 현재 계좌 잔액은 바뀌지 않아요.'
          : '납부 상태만 변경하며, 자산 현황의 현재 계좌 잔액과 조정 금액은 바뀌지 않아요.',
        accountSelector: {
          label: '송금 계좌',
          targetAccountId: defaultSource.id,
          options: eligibleSources.map((acc) => ({ accountId: acc.id, accountName: acc.name, before: Number(acc.balance) || 0 })),
          selectedAccountId: defaultSource.id
        },
        previews: [
          { accountId: defaultSource.id, accountName: defaultSource.name, badge: formatSignedWon(-group.total), before: srcBalance, delta: -group.total },
          { accountId: group.account.id, accountName: group.account.name, badge: formatSignedWon(group.total), before: dstBalance, delta: group.total }
        ],
        transferAdjustment: {
          paymentAssetId: group.account.id,
          baseAmount: group.total,
          adjustmentsBySourceId: group.sourceAssetId ? { [group.sourceAssetId]: group.adjustment } : {}
        }
      };
    });

    return {
      description: '실제 계좌의 금액을 옮긴 후 계좌 잔액에 반영해 주세요.',
      confirmLabel: '변경',
      items: sortReflectionItems(items),
      resolveResult: (selectedIds, _selectedAdjustmentIds, selectedAccountOverrides) => {
        const balanceReflections: FundBalanceReflection[] = [];
        const adjustmentReflections: FundAdjustmentReflection[] = [];
        for (const group of groups) {
          const groupKey = getFundAccountGroupKey(group);
          if (!selectedIds.includes(groupKey) || !canPrepareGroupTransfer(group)) continue;
          const eligibleSources = nonCashSources.filter((acc) => acc.id !== group.account.id);
          const selectedSourceId = selectedAccountOverrides[groupKey] ?? resolvePrepareSourceId(group, nonCashSources);
          const sourceAccount = eligibleSources.find((acc) => acc.id === selectedSourceId);
          if (!sourceAccount || sourceAccount.id === group.account.id) continue;
          const { transferAmount, adjustmentDelta } = resolvePrepareTransfer(group, sourceAccount.id);
          if (transferAmount > 0) {
            balanceReflections.push(
              { accountId: sourceAccount.id, accountVersion: sourceAccount.version, delta: String(-transferAmount) },
              { accountId: group.account.id, accountVersion: group.account.version, delta: String(transferAmount) }
            );
          }
          if (adjustmentDelta !== 0) {
            adjustmentReflections.push({ assetId: group.account.id, sourceAssetId: group.sourceAssetId ?? undefined, delta: String(adjustmentDelta) });
          }
        }
        return { balanceReflections: mergeFundBalanceReflections(balanceReflections), adjustmentReflections };
      }
    };
  }

  if (mode === 'complete') {
    const items: BalanceReflectionItem[] = groups.map((group) => {
      const groupKey = getFundAccountGroupKey(group);
      const canDeduct = group.total > 0 && sourceAccounts.length > 0;
      const defaultSourceId = resolveCompleteSourceId(group.account.id, sourceAccounts);
      const defaultSource = sourceById.get(defaultSourceId) ?? sourceAccounts[0];
      const detail = undefined;

      if (!canDeduct || !defaultSource) {
        return {
          id: groupKey,
          title: group.account.name,
          ...(detail ? { detail } : {}),
          defaultChecked: false,
          amount: group.total,
          amountTone: 'primary',
          staticNotice: '납부 상태만 변경해요.'
        };
      }

      return {
        id: groupKey,
        title: group.account.name,
        ...(detail ? { detail } : {}),
        defaultChecked: true,
        amount: group.total,
        amountTone: 'primary',
        unselectedNotice: '납부 상태만 변경하며, 자산 현황의 현재 계좌 잔액과 조정 금액은 바뀌지 않아요.',
        accountSelector: {
          label: '출금 계좌',
          targetAccountId: defaultSource.id,
          options: sourceAccounts.map((acc) => ({ accountId: acc.id, accountName: acc.name, before: Number(acc.balance) || 0 })),
          selectedAccountId: defaultSource.id
        },
        previews: [
          {
            accountId: defaultSource.id,
            accountName: defaultSource.name,
            badge: formatSignedWon(-group.total),
            before: Number(defaultSource.balance) || 0,
            delta: -group.total
          }
        ]
      };
    });

    return {
      description: '실제 출금이나 납부가 끝났는지 확인한 후 계좌 잔액에 반영해 주세요.',
      confirmLabel: '변경',
      items: sortReflectionItems(items),
      resolveResult: (selectedIds, _selectedAdjustmentIds, selectedAccountOverrides) => {
        const balanceReflections: FundBalanceReflection[] = [];
        for (const group of groups) {
          const groupKey = getFundAccountGroupKey(group);
          if (!selectedIds.includes(groupKey) || group.total <= 0) continue;
          const selectedSourceId = selectedAccountOverrides[groupKey] ?? resolveCompleteSourceId(group.account.id, sourceAccounts);
          const sourceAccount = sourceById.get(selectedSourceId) ?? sourceAccounts[0];
          if (!sourceAccount) continue;
          balanceReflections.push({ accountId: sourceAccount.id, accountVersion: sourceAccount.version, delta: String(-group.total) });
        }
        return { balanceReflections: mergeFundBalanceReflections(balanceReflections), adjustmentReflections: [] };
      }
    };
  }

  // mode === 'release'
  const isFromCompleted = fromStatus === '납부 완료';
  const getEligibleTargets = (group: FundAccountGroupSummary) => (isFromCompleted ? sourceAccounts : nonCashSources.filter((acc) => acc.id !== group.account.id));
  const resolveReleaseTargetId = (group: FundAccountGroupSummary, eligible: readonly FundSourceAccountDto[]) => {
    if (isFromCompleted) {
      return eligible.find((acc) => acc.id === group.account.id)?.id ?? eligible[0]?.id ?? '';
    }
    if (group.defaultTransferSourceId && eligible.some((acc) => acc.id === group.defaultTransferSourceId)) {
      return group.defaultTransferSourceId;
    }
    return eligible[0]?.id ?? '';
  };

  const items: BalanceReflectionItem[] = groups.map((group) => {
    const groupKey = getFundAccountGroupKey(group);
    const eligibleTargets = getEligibleTargets(group);
    const isSameAccountGroup = !isFromCompleted && (!requiresAccountTransfer(group.account) || group.sourceAssetId === group.account.id);
    const defaultTargetId = resolveReleaseTargetId(group, eligibleTargets);
    const defaultTarget = eligibleTargets.find((acc) => acc.id === defaultTargetId) ?? eligibleTargets[0];
    const canSync = group.total > 0 && eligibleTargets.length > 0 && Boolean(defaultTarget);

    if (!canSync || !defaultTarget) {
      return {
        id: groupKey,
        title: group.account.name,
        defaultChecked: false,
        amount: group.total,
        amountTone: 'primary',
        staticNotice: isSameAccountGroup && !group.account.isCash ? '송금 계좌와 결제 계좌가 같아 금액을 옮기지 않아도 돼요.' : '납부 상태만 변경해요.'
      };
    }

    const fromBalance = Number(group.account.balance) || 0;
    const targetBalance = Number(defaultTarget.balance) || 0;

    return {
      id: groupKey,
      title: group.account.name,
      defaultChecked: false,
      amount: group.total,
      amountTone: 'primary',
      unselectedNotice: isSameAccountGroup ? '송금 계좌와 결제 계좌가 같아 납부 상태만 변경해요.' : '납부 상태만 변경해요.',
      accountSelector: {
        label: isFromCompleted ? '입금 계좌' : '반환 계좌',
        targetAccountId: defaultTarget.id,
        options: eligibleTargets.map((acc) => ({ accountId: acc.id, accountName: acc.name, before: Number(acc.balance) || 0 })),
        selectedAccountId: defaultTarget.id
      },
      previews: isFromCompleted
        ? [{ accountId: defaultTarget.id, accountName: defaultTarget.name, badge: formatSignedWon(group.total), before: targetBalance, delta: group.total }]
        : [
            { accountId: group.account.id, accountName: group.account.name, badge: formatSignedWon(-group.total), before: fromBalance, delta: -group.total },
            { accountId: defaultTarget.id, accountName: defaultTarget.name, badge: formatSignedWon(group.total), before: targetBalance, delta: group.total }
          ],
      ...(!isFromCompleted
        ? {
            adjustmentOption: {
              previews: [
                {
                  assetId: group.account.id,
                  accountName: group.account.name,
                  sourceAccountName: defaultTarget.name,
                  adjustmentsBySourceId: adjustments.reduce<Record<string, number>>((acc, adj) => {
                    if (adj.assetId === group.account.id && adj.sourceAssetId) {
                      acc[adj.sourceAssetId] = (acc[adj.sourceAssetId] ?? 0) + (Number(adj.amount) || 0);
                    }
                    return acc;
                  }, {}),
                  delta: -group.total
                }
              ]
            }
          }
        : {})
    };
  });

  const description =
    fromStatus === '납부 완료'
      ? '출금을 취소하거나 실제 계좌로 환불받았다면 계좌 잔액에 반영해 주세요.'
      : '실제 금액을 반환 계좌로 옮겼다면 계좌 잔액에 반영하고, 추후 옮길 금액을 조정하고 싶다면 조정 금액에 반영해 주세요.';

  return {
    description,
    confirmLabel: '변경',
    items: sortReflectionItems(items),
    resolveResult: (selectedIds, selectedAdjustmentIds, selectedAccountOverrides) => {
      const balanceReflections: FundBalanceReflection[] = [];
      const adjustmentReflections: FundAdjustmentReflection[] = [];
      for (const group of groups) {
        const groupKey = getFundAccountGroupKey(group);
        if (group.total <= 0) continue;
        const eligibleTargets = getEligibleTargets(group);
        const targetId = selectedAccountOverrides[groupKey] ?? resolveReleaseTargetId(group, eligibleTargets);
        const targetAccount = eligibleTargets.find((acc) => acc.id === targetId);
        if (!targetAccount) continue;

        if (!isFromCompleted && selectedAdjustmentIds.includes(groupKey)) {
          adjustmentReflections.push({ assetId: group.account.id, sourceAssetId: targetAccount.id, delta: String(-group.total) });
          continue;
        }
        if (!selectedIds.includes(groupKey)) continue;
        if (isFromCompleted) {
          balanceReflections.push({ accountId: targetAccount.id, accountVersion: targetAccount.version, delta: String(group.total) });
        } else if (targetAccount.id !== group.account.id) {
          balanceReflections.push(
            { accountId: group.account.id, accountVersion: group.account.version, delta: String(-group.total) },
            { accountId: targetAccount.id, accountVersion: targetAccount.version, delta: String(group.total) }
          );
        }
      }
      return { balanceReflections, adjustmentReflections };
    }
  };
};
