import { ASSET_SUBTYPES_BY_KIND, type AssetKind } from '@repo/domain';
import { Handshake, Landmark, PiggyBank, Wallet } from 'lucide-react';
import type { ComponentType } from 'react';

import { getAssetBalance, type AssetStates } from '@/entities/asset';
import { apiClient } from '@/shared/api';
import type { AssetOverviewItemDto, AssetsOverviewResponseDto, UpdateAssetBalanceResponseDto } from '@/shared/types';

export type AssetGroupMeta = {
  key: AssetKind;
  label: string;
  description: string;
};

export const ASSET_GROUP_ORDER: readonly AssetGroupMeta[] = [
  { key: 'cash_account', label: '생활 자금', description: '생활비 입출금 계좌 · 현금' },
  { key: 'savings_investment', label: '저축·투자·외화', description: '입출금 계좌 · 예·적금 · 디지털 자산 · 주식·채권·펀드 · 연금 · 외화 · 금 · 부동산' },
  { key: 'receivable_deposit', label: '대여·임차보증금', description: '돌려받을 대여 원금 · 임차 보증금' },
  { key: 'liability', label: '부채', description: '대출 남은 원금 · 차입금 · 임대 보증금' }
] as const;

export const ASSET_GROUP_VISUALS: Record<
  AssetKind,
  {
    icon: ComponentType<{ className?: string }>;
    iconBoxClass: string;
    headerBgClass: string;
    totalTextClass: string;
  }
> = {
  cash_account: {
    icon: Wallet,
    iconBoxClass: 'bg-primary-tint text-primary',
    headerBgClass: 'bg-primary-tint/35',
    totalTextClass: 'text-foreground'
  },
  savings_investment: {
    icon: PiggyBank,
    iconBoxClass: 'bg-positive-tint text-positive',
    headerBgClass: 'bg-positive-tint/35',
    totalTextClass: 'text-foreground'
  },
  receivable_deposit: {
    icon: Handshake,
    iconBoxClass: 'bg-warning-tint text-warning',
    headerBgClass: 'bg-warning-tint/35',
    totalTextClass: 'text-foreground'
  },
  liability: {
    icon: Landmark,
    iconBoxClass: 'bg-destructive-tint text-destructive',
    headerBgClass: 'bg-destructive-tint/40',
    totalTextClass: 'text-destructive'
  }
};

export const fetchAssetsOverview = async (ledgerId: string): Promise<AssetsOverviewResponseDto> => (await apiClient.get<AssetsOverviewResponseDto>(`/ledgers/${ledgerId}/assets`)).data;

export type UpdateAssetBalancePayload = {
  balance?: string;
  quantity?: string;
  quantityUnit?: 'g' | '돈';
  version: string;
};

export const patchAssetBalance = async (ledgerId: string, assetId: string, payload: UpdateAssetBalancePayload): Promise<UpdateAssetBalanceResponseDto> =>
  (await apiClient.patch<UpdateAssetBalanceResponseDto>(`/ledgers/${ledgerId}/assets/${assetId}/balance`, payload)).data;

/** 공통 수량·잔액을 화면의 시세·예정 내역과 조합한다. */
export const applyAssetStatesToOverview = (overview: AssetsOverviewResponseDto, states: AssetStates): AssetsOverviewResponseDto => ({
  ...overview,
  assets: overview.assets.flatMap((asset) => {
    const state = states[asset.id];
    if (!state) return [];

    const quote = asset.marketQuote;
    if (!quote) return [{ ...asset, version: state.version, currentValuation: getAssetBalance(state) }];

    const quantity = Number(state.quantity ?? 0);
    const unitLabel = quote.assetKind === 'gold' ? (state.quantityUnit ?? quote.unitLabel) : quote.unitLabel;
    const ratePerUnit =
      quote.assetKind === 'gold' && unitLabel !== quote.unitLabel
        ? ((unitLabel === '돈' ? overview.goldReferenceRate?.ratePerDon : overview.goldReferenceRate?.ratePerGram) ?? null)
        : quote.ratePerUnit;
    return [
      {
        ...asset,
        version: state.version,
        marketQuote: { ...quote, quantity, unitLabel, ratePerUnit },
        currentValuation: ratePerUnit === null ? null : Math.round(quantity * ratePerUnit)
      }
    ];
  })
});

export const getAssetSubtypeLabel = (kind: AssetKind, subtype: string): string => ASSET_SUBTYPES_BY_KIND[kind]?.find((opt) => opt.value === subtype)?.label ?? '기타';

export const getCounterpartyRoleLabel = (kind: AssetKind): string => (kind === 'receivable_deposit' ? '채무자' : kind === 'liability' ? '채권자' : '상대');

export const getAssetCurrentValuation = (asset: AssetOverviewItemDto): number | null => asset.currentValuation;

export const getAssetExpectedTotals = (asset: AssetOverviewItemDto): { inflow: number; outflow: number } => {
  let inflow = 0;
  let outflow = 0;
  for (const flow of asset.expectedFlows) {
    if (flow.direction === 'inflow') inflow += flow.amount;
    else outflow += flow.amount;
  }
  return { inflow, outflow };
};

export const getAssetProjectedBalance = (asset: AssetOverviewItemDto): number | null => {
  const current = getAssetCurrentValuation(asset);
  if (current === null) return null;
  if (asset.kind === 'liability') return current;
  const { inflow, outflow } = getAssetExpectedTotals(asset);
  return current + inflow - outflow;
};

export const formatQuantityWithUnit = (quote: NonNullable<AssetOverviewItemDto['marketQuote']>): string => {
  const formatted = quote.quantity.toLocaleString('ko-KR', { maximumFractionDigits: 6 });
  return quote.assetKind === 'fx' ? `${formatted} ${quote.unitLabel}` : `${formatted}${quote.unitLabel}`;
};

export const computeAssetsSummary = (items: readonly AssetOverviewItemDto[]): { totalAssets: number; totalDebt: number; netWorth: number } => {
  let totalAssets = 0;
  let totalDebt = 0;
  for (const item of items) {
    const val = getAssetCurrentValuation(item);
    if (val === null) continue;
    if (item.kind === 'liability') totalDebt += val;
    else totalAssets += val;
  }
  return { totalAssets, totalDebt, netWorth: totalAssets - totalDebt };
};

export const formatQuoteRateTimestamp = (iso: string | null): string | undefined => {
  if (!iso) return undefined;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(date);
};
