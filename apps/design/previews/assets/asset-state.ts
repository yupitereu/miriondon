'use client';

import { useSyncExternalStore } from 'react';

import { INITIAL_DETAILED_ASSETS, type AssetDetailItem, type AssetValuationMode } from './assets-model';

export type AssetBalanceSavePayload = {
  assetId: string;
  currentBalance: number;
  valuationMode?: AssetValuationMode;
  quantity?: number;
  unitLabel?: string;
  ratePerUnit?: number;
};

const assetsByLedger = new Map<string, AssetDetailItem[]>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** 자산현황과 결산 시안이 같은 가계부의 자산 잔액을 공유한다. */
export const useDesignAssets = (ledgerId: string) =>
  useSyncExternalStore(
    subscribe,
    () => assetsByLedger.get(ledgerId) ?? INITIAL_DETAILED_ASSETS,
    () => INITIAL_DETAILED_ASSETS
  );

export const saveDesignAssetBalance = (ledgerId: string, payload: AssetBalanceSavePayload) => {
  const assets = assetsByLedger.get(ledgerId) ?? INITIAL_DETAILED_ASSETS;
  const updatedAssets = assets.map((item) => {
    if (item.id !== payload.assetId) return item;

    const quote = item.marketQuote;
    return {
      ...item,
      currentBalance: payload.currentBalance,
      updatedAt: '방금 수정',
      marketQuote: quote
        ? {
            ...quote,
            valuationMode: payload.valuationMode ?? quote.valuationMode,
            quantity: payload.quantity ?? quote.quantity,
            unitLabel: payload.unitLabel ?? quote.unitLabel,
            ratePerUnit: payload.ratePerUnit ?? quote.ratePerUnit
          }
        : undefined
    };
  });
  assetsByLedger.set(ledgerId, updatedAssets);
  listeners.forEach((listener) => listener());
};
