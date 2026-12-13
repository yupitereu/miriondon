import type { ExpensePaymentStatusLabel } from '@repo/domain';

import type { FundAccountMetaDto, FundTransactionItemDto } from '@/shared/types';

export type FundAccountGroupSummary = {
  account: FundAccountMetaDto;
  count: number;
  total: number;
  adjustment: number;
  needed: number;
  /** 거래 카드에 연결된 공통 송금 계좌 ID (서로 다른 송금 계좌가 섞인 경우 undefined) */
  defaultTransferSourceId?: string;
  /** 동일 결제 계좌에 서로 다른 송금 계좌를 가진 카드 거래가 섞여 있는지 여부 */
  hasMixedTransferSources?: boolean;
};

export type FundPeriodScope = 'all-unpaid' | 'current-only' | 'past-only';

export type FundBalanceReflection = {
  accountId: string;
  accountVersion: string;
  delta: string;
};

export const FUND_STATUS_ORDER: readonly ExpensePaymentStatusLabel[] = ['납부 준비 필요', '납부 대기', '납부 완료'] as const;

export const requiresAccountTransfer = (account: Pick<FundAccountMetaDto, 'isCash' | 'sameAsLivingBudget'>): boolean => Boolean(account.isCash || !account.sameAsLivingBudget);

export const computeFundAccountGroups = (
  items: readonly FundTransactionItemDto[],
  accountById: ReadonlyMap<string, FundAccountMetaDto>,
  orderedAccounts: readonly FundAccountMetaDto[]
): FundAccountGroupSummary[] => {
  const byAccount = new Map<string, { count: number; total: number; sourceIds: Set<string> }>();

  for (const item of items) {
    const prev = byAccount.get(item.paymentAssetId) ?? { count: 0, total: 0, sourceIds: new Set<string>() };
    const amount = Number(item.amount) || 0;
    if (item.fundingAssetId && item.fundingAssetId !== item.paymentAssetId) {
      prev.sourceIds.add(item.fundingAssetId);
    }
    byAccount.set(item.paymentAssetId, {
      count: prev.count + 1,
      total: prev.total + amount,
      sourceIds: prev.sourceIds
    });
  }

  const orderedIds = orderedAccounts.map((account) => account.id);
  for (const assetId of byAccount.keys()) {
    if (!accountById.has(assetId)) {
      orderedIds.push(assetId);
    }
  }

  const summaries: FundAccountGroupSummary[] = [];
  for (const accountId of orderedIds) {
    const bucket = byAccount.get(accountId);
    if (!bucket) continue;
    const account: FundAccountMetaDto = accountById.get(accountId) ?? {
      id: accountId,
      name: '결제 계좌',
      isCash: false,
      sameAsLivingBudget: true,
      balance: '0',
      version: '1',
      adjustment: '0'
    };
    const adjustment = Number(account.adjustment) || 0;
    const needed = Math.max(0, bucket.total + adjustment);
    const defaultTransferSourceId = bucket.sourceIds.size === 1 ? Array.from(bucket.sourceIds)[0] : undefined;

    summaries.push({
      account,
      count: bucket.count,
      total: bucket.total,
      adjustment,
      needed,
      defaultTransferSourceId,
      hasMixedTransferSources: bucket.sourceIds.size > 1
    });
  }

  return summaries;
};
