import { ASSET_KIND_OPTIONS, ASSET_SUBTYPES_BY_KIND, metalValue, type AssetKind } from '@repo/domain';
import type { ComponentType } from 'react';

import { getAssetBalance, getAssetPrincipal, type AssetStates } from '@/entities/asset';
import { ASSET_KIND_ICON_META } from '@/features/ledger-assets';
import { apiClient } from '@/shared/api';
import type { AssetExpectedFlowDto, AssetOverviewItemDto, AssetsOverviewResponseDto } from '@/shared/types';

export type AssetGroupMeta = {
  key: AssetKind;
  label: string;
  description: string;
};

const ASSET_KIND_LABELS = Object.fromEntries(ASSET_KIND_OPTIONS.map((option) => [option.value, option.label])) as Record<AssetKind, string>;

export const ASSET_GROUP_ORDER: readonly AssetGroupMeta[] = [
  { key: 'cash_account', label: ASSET_KIND_LABELS.cash_account, description: '생활비 입출금 계좌 · 현금' },
  { key: 'savings_deposit', label: ASSET_KIND_LABELS.savings_deposit, description: '입출금 계좌 · 현금 · 예·적금' },
  { key: 'investment', label: ASSET_KIND_LABELS.investment, description: '주식·채권·펀드 · 디지털 자산 · 연금 · 보험 · 외화 계좌 · 금·은 통장' },
  { key: 'real_estate', label: ASSET_KIND_LABELS.real_estate, description: '아파트 · 오피스텔 · 토지 등 부동산' },
  { key: 'other_asset', label: ASSET_KIND_LABELS.other_asset, description: '외화 현금 · 금·은 현물 · 명품·시계 · 자동차 · 수집품 · 회원권 · 상품권·포인트 등' },
  { key: 'receivable_deposit', label: ASSET_KIND_LABELS.receivable_deposit, description: '돌려받을 대여 원금 · 임차 보증금' },
  { key: 'liability', label: ASSET_KIND_LABELS.liability, description: '대출 남은 원금 · 차입금 · 임대 보증금' }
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
    icon: ASSET_KIND_ICON_META.cash_account.icon,
    iconBoxClass: 'bg-primary-tint text-primary',
    headerBgClass: 'bg-primary-tint/35',
    totalTextClass: 'text-foreground'
  },
  savings_deposit: {
    icon: ASSET_KIND_ICON_META.savings_deposit.icon,
    iconBoxClass: 'bg-positive-tint text-positive',
    headerBgClass: 'bg-positive-tint/35',
    totalTextClass: 'text-foreground'
  },
  investment: {
    icon: ASSET_KIND_ICON_META.investment.icon,
    iconBoxClass: 'bg-income-tint text-income',
    headerBgClass: 'bg-income-tint/35',
    totalTextClass: 'text-foreground'
  },
  real_estate: {
    icon: ASSET_KIND_ICON_META.real_estate.icon,
    iconBoxClass: 'bg-accent text-foreground',
    headerBgClass: 'bg-muted/60',
    totalTextClass: 'text-foreground'
  },
  other_asset: {
    icon: ASSET_KIND_ICON_META.other_asset.icon,
    iconBoxClass: 'bg-brand-secondary/15 text-brand-secondary',
    headerBgClass: 'bg-brand-secondary/8',
    totalTextClass: 'text-foreground'
  },
  receivable_deposit: {
    icon: ASSET_KIND_ICON_META.receivable_deposit.icon,
    iconBoxClass: 'bg-warning-tint text-warning',
    headerBgClass: 'bg-warning-tint/35',
    totalTextClass: 'text-foreground'
  },
  liability: {
    icon: ASSET_KIND_ICON_META.liability.icon,
    iconBoxClass: 'bg-destructive-tint text-destructive',
    headerBgClass: 'bg-destructive-tint/40',
    totalTextClass: 'text-destructive'
  }
};

export const fetchAssetsOverview = async (ledgerId: string): Promise<AssetsOverviewResponseDto> => (await apiClient.get<AssetsOverviewResponseDto>(`/ledgers/${ledgerId}/assets`)).data;

/** 공통 수량·잔액을 화면의 시세·예정 내역과 조합한다. */
export const applyAssetStatesToOverview = (overview: AssetsOverviewResponseDto, states: AssetStates): AssetsOverviewResponseDto => ({
  ...overview,
  assets: overview.assets.flatMap((asset) => {
    const state = states[asset.id];
    if (!state) return [];

    const quote = asset.marketQuote;
    const principal = getAssetPrincipal(state);
    if (!quote) return [{ ...asset, version: state.version, principal, currentValuation: getAssetBalance(state) }];

    const quantity = Number(state.quantity ?? 0);
    const unitLabel = quote.assetKind !== 'fx' ? (state.quantityUnit ?? quote.unitLabel) : quote.unitLabel;
    const reference = quote.assetKind === 'silver' ? overview.silverReferenceRate : overview.goldReferenceRate;
    const ratePerUnit = quote.assetKind !== 'fx' && unitLabel !== quote.unitLabel ? (reference ? Number(metalValue(reference.gramPrice, unitLabel)) : null) : quote.ratePerUnit;
    return [
      {
        ...asset,
        version: state.version,
        principal,
        marketQuote: { ...quote, quantity, unitLabel, ratePerUnit },
        currentValuation:
          quote.assetKind !== 'fx' ? (reference ? Number(metalValue(reference.gramPrice, unitLabel, state.quantity ?? '0')) : null) : ratePerUnit === null ? null : Math.round(quantity * ratePerUnit)
      }
    ];
  })
});

export const getAssetSubtypeLabel = (kind: AssetKind, subtype: string): string => ASSET_SUBTYPES_BY_KIND[kind]?.find((opt) => opt.value === subtype)?.label ?? '기타';

export const getCounterpartyRoleLabel = (kind: AssetKind): string => (kind === 'receivable_deposit' ? '채무자' : kind === 'liability' ? '채권자' : '상대');

export const getAssetCurrentValuation = (asset: AssetOverviewItemDto): number | null => asset.currentValuation;

/** 투자 원금과 현재 평가액이 모두 있을 때 평가손익과 수익률(소수 첫째 자리)을 계산한다. */
export const computeAssetReturn = (currentValuation: number | null, principal: number | null): { profit: number; ratePct: number | null } | null => {
  if (currentValuation === null || principal === null) return null;
  const profit = currentValuation - principal;
  const ratePct = principal > 0 ? Math.round((profit / principal) * 1000) / 10 : null;
  return { profit, ratePct };
};

export const formatAssetReturnRate = (ratePct: number): string => `${ratePct > 0 ? '+' : ratePct < 0 ? '−' : ''}${Math.abs(ratePct).toFixed(1)}%`;

export interface AssetDisplayExpectedFlow {
  id: string;
  label: string;
  subLabel: string;
  inflowAmount: number | null;
  outflowAmount: number | null;
  children?: AssetDisplayExpectedFlow[];
}

type PairedExpectedFlow = {
  entry: AssetDisplayExpectedFlow;
  cardId?: string;
  cardName?: string;
  dueDate?: string;
  isTransferOut: boolean;
};

const formatDueMonthDay = (isoDate: string): string => `${isoDate.slice(5, 7)}.${isoDate.slice(8, 10)}`;

export const groupAssetExpectedFlows = (flows: readonly AssetExpectedFlowDto[]): AssetDisplayExpectedFlow[] => {
  const outflowByOccId = new Map<string, AssetExpectedFlowDto>();
  for (const flow of flows) {
    if (flow.id.startsWith('occ-') && flow.direction === 'outflow') {
      outflowByOccId.set(flow.id.slice('occ-'.length), flow);
    }
  }

  const consumedOutflowIds = new Set<string>();
  const paired: PairedExpectedFlow[] = [];

  for (const flow of flows) {
    if (consumedOutflowIds.has(flow.id)) continue;

    if (flow.id.startsWith('transfer-in-') && flow.direction === 'inflow') {
      const occId = flow.id.slice('transfer-in-'.length);
      const pairedOutflow = outflowByOccId.get(occId);
      if (pairedOutflow) {
        consumedOutflowIds.add(pairedOutflow.id);
        paired.push({
          entry: {
            id: pairedOutflow.id,
            label: pairedOutflow.label,
            subLabel: flow.subLabel,
            inflowAmount: flow.amount,
            outflowAmount: pairedOutflow.amount
          },
          cardId: pairedOutflow.cardId ?? flow.cardId,
          cardName: pairedOutflow.cardName ?? flow.cardName,
          dueDate: pairedOutflow.dueDate ?? flow.dueDate,
          isTransferOut: false
        });
        continue;
      }
    }

    paired.push({
      entry: {
        id: flow.id,
        label: flow.label,
        subLabel: flow.subLabel,
        inflowAmount: flow.direction === 'inflow' ? flow.amount : null,
        outflowAmount: flow.direction === 'outflow' ? flow.amount : null
      },
      cardId: flow.cardId,
      cardName: flow.cardName,
      dueDate: flow.dueDate,
      isTransferOut: flow.id.startsWith('transfer-out-')
    });
  }

  const groupedByKey = new Map<string, PairedExpectedFlow[]>();
  for (const item of paired) {
    if (!item.cardId || !item.cardName || !item.dueDate) continue;
    const key = `${item.cardId}:${item.dueDate}:${item.isTransferOut ? 'out' : 'pay'}`;
    const bucket = groupedByKey.get(key) ?? [];
    bucket.push(item);
    groupedByKey.set(key, bucket);
  }

  const emittedGroupKeys = new Set<string>();
  const result: AssetDisplayExpectedFlow[] = [];

  for (const item of paired) {
    if (!item.cardId || !item.cardName || !item.dueDate) {
      result.push(item.entry);
      continue;
    }

    const key = `${item.cardId}:${item.dueDate}:${item.isTransferOut ? 'out' : 'pay'}`;
    if (emittedGroupKeys.has(key)) continue;
    emittedGroupKeys.add(key);

    const items = groupedByKey.get(key) ?? [item];
    if (items.length === 1) {
      result.push(item.entry);
      continue;
    }

    const inflowSum = items.reduce((sum, curr) => sum + (curr.entry.inflowAmount ?? 0), 0);
    const outflowSum = items.reduce((sum, curr) => sum + (curr.entry.outflowAmount ?? 0), 0);
    const dateLabel = formatDueMonthDay(item.dueDate);
    const baseSubLabel = item.isTransferOut ? `${dateLabel} 납부 송금 · ${items.length}건` : `${dateLabel} 납부 · ${items.length}건`;

    result.push({
      id: `card-group-${key}`,
      label: `${item.cardName} 결제대금`,
      subLabel: baseSubLabel,
      inflowAmount: inflowSum > 0 ? inflowSum : null,
      outflowAmount: outflowSum > 0 ? outflowSum : null,
      children: items.map((curr) => curr.entry)
    });
  }

  return result;
};

export const getAssetExpectedTotals = (asset: AssetOverviewItemDto, excludeTransfersWithin?: ReadonlySet<string>): { inflow: number; outflow: number } => {
  let inflow = 0;
  let outflow = 0;
  for (const flow of asset.expectedFlows) {
    if (flow.transferAccountId && excludeTransfersWithin?.has(flow.transferAccountId)) continue;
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
