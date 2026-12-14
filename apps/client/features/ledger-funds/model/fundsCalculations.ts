import type { ExpensePaymentStatusLabel } from '@repo/domain';

import type { FundAccountMetaDto, FundTransactionItemDto } from '@/shared/types';

export type FundAccountGroupSummary = {
  account: FundAccountMetaDto;
  count: number;
  total: number;
  adjustment: number;
  needed: number;
  sourceAssetId: string | null;
  itemIds: string[];
  /** 거래 카드에 연결된 공통 송금 계좌 ID (서로 다른 송금 계좌가 섞인 경우 undefined) */
  defaultTransferSourceId?: string;
  /** 동일 결제 계좌에 서로 다른 송금 계좌를 가진 카드 거래가 섞여 있는지 여부 */
  hasMixedTransferSources?: boolean;
  /** 해당 결제 계좌의 미납 거래에 연결된 송금 계좌 ID 목록 */
  transferSourceIds: string[];
};

export type FundAdjustmentSummary = { assetId: string; sourceAssetId?: string | null; amount: string; memo?: string };

export type FundPeriodScope = 'all-unpaid' | 'current-only' | 'past-only';

export type FundBalanceReflection = {
  accountId: string;
  accountVersion: string;
  delta: string;
};

export type FundAdjustmentReflection = {
  assetId: string;
  sourceAssetId?: string;
  delta: string;
};

export const FUND_STATUS_ORDER: readonly ExpensePaymentStatusLabel[] = ['납부 준비 필요', '납부 대기', '납부 완료'] as const;

export const requiresAccountTransfer = (account: Pick<FundAccountMetaDto, 'isCash' | 'sameAsLivingBudget'>): boolean => Boolean(account.isCash || !account.sameAsLivingBudget);
export const requiresGroupTransfer = (group: Pick<FundAccountGroupSummary, 'account' | 'sourceAssetId'>): boolean => requiresAccountTransfer(group.account) && group.sourceAssetId !== group.account.id;
export const getFundAccountGroupKey = (group: Pick<FundAccountGroupSummary, 'account' | 'sourceAssetId'>): string => `${group.sourceAssetId ?? 'none'}:${group.account.id}`;

export const computeFundAccountGroups = (
  items: readonly FundTransactionItemDto[],
  accountById: ReadonlyMap<string, FundAccountMetaDto>,
  orderedAccounts: readonly FundAccountMetaDto[],
  adjustments: readonly FundAdjustmentSummary[] = [],
  sourceAccountById: ReadonlyMap<string, { name: string }> = accountById
): FundAccountGroupSummary[] => {
  const pairKey = (assetId: string, sourceAssetId: string | null) => `${sourceAssetId ?? ''}\u0000${assetId}`;
  const byPair = new Map<string, { accountId: string; sourceAssetId: string | null; count: number; total: number; adjustment: number; sourceIds: Set<string>; itemIds: string[] }>();

  for (const item of items) {
    const sourceAssetId = item.fundingAssetId ?? null;
    const key = pairKey(item.paymentAssetId, sourceAssetId);
    const prev = byPair.get(key) ?? { accountId: item.paymentAssetId, sourceAssetId, count: 0, total: 0, adjustment: 0, sourceIds: new Set<string>(), itemIds: [] };
    const amount = Number(item.amount) || 0;
    if (sourceAssetId) prev.sourceIds.add(sourceAssetId);
    byPair.set(key, {
      count: prev.count + 1,
      total: prev.total + amount,
      accountId: item.paymentAssetId,
      sourceAssetId,
      adjustment: prev.adjustment,
      sourceIds: prev.sourceIds,
      itemIds: [...prev.itemIds, item.id]
    });
  }

  for (const adjustment of adjustments) {
    const sourceAssetId = adjustment.sourceAssetId ?? null;
    const key = pairKey(adjustment.assetId, sourceAssetId);
    const existing = byPair.get(key) ?? {
      accountId: adjustment.assetId,
      sourceAssetId,
      count: 0,
      total: 0,
      adjustment: 0,
      sourceIds: new Set<string>(),
      itemIds: []
    };
    existing.adjustment += Number(adjustment.amount) || 0;
    if (sourceAssetId) existing.sourceIds.add(sourceAssetId);
    byPair.set(key, existing);
  }

  const accountName = (id: string) => sourceAccountById.get(id)?.name ?? accountById.get(id)?.name ?? '계좌 정보 없음';
  return Array.from(byPair.values())
    .sort((left, right) => {
      const sourceSort = (left.sourceAssetId ? accountName(left.sourceAssetId) : '미지정').localeCompare(right.sourceAssetId ? accountName(right.sourceAssetId) : '미지정', 'ko');
      return sourceSort || accountName(left.accountId).localeCompare(accountName(right.accountId), 'ko');
    })
    .map((bucket) => {
      const accountId = bucket.accountId;
      const account: FundAccountMetaDto = accountById.get(accountId) ?? {
        id: accountId,
        name: '결제 계좌',
        isCash: false,
        sameAsLivingBudget: true,
        balance: '0',
        version: '1',
        adjustment: '0'
      };
      const adjustment = bucket.adjustment;
      const needed = Math.max(0, bucket.total + adjustment);
      const defaultTransferSourceId = bucket.sourceAssetId ?? undefined;

      return {
        account,
        sourceAssetId: bucket.sourceAssetId,
        itemIds: bucket.itemIds,
        count: bucket.count,
        total: bucket.total,
        adjustment,
        needed,
        transferSourceIds: Array.from(bucket.sourceIds),
        defaultTransferSourceId,
        hasMixedTransferSources: false
      };
    });
};
