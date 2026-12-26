import type { MetalUnit } from '@repo/domain';
import { useQuery, type QueryClient } from '@tanstack/react-query';

import { apiClient } from '@/shared/api';
import type { AssetStateDto, UpdateAssetBalanceResponseDto } from '@/shared/types';

export type AssetStates = Partial<Record<string, AssetStateDto>>;

export const ASSET_STATES_QUERY_KEY = ['asset-state'] as const;
export const assetStatesQueryKey = (ledgerId: string) => [...ASSET_STATES_QUERY_KEY, ledgerId] as const;
export const assetsOverviewQueryKey = (ledgerId: string) => ['assets', 'overview', ledgerId] as const;

export const getAssetBalance = (asset: AssetStateDto | undefined): number | null => {
  if (asset?.balance == null) return null;
  const balance = Number(asset.balance);
  return Number.isSafeInteger(balance) ? balance : null;
};

export const getAssetPrincipal = (asset: AssetStateDto | undefined): number | null => {
  if (asset?.principal == null) return null;
  const principal = Number(asset.principal);
  return Number.isSafeInteger(principal) ? principal : null;
};

/** 화면별 조회와 분리된 가계부 자산 상태를 같은 키로 구독한다. */
export const useAssetStates = (ledgerId: string, enabled = true) =>
  useQuery({
    queryKey: assetStatesQueryKey(ledgerId),
    enabled: Boolean(ledgerId) && enabled,
    queryFn: async ({ signal }): Promise<AssetStates> => {
      const { data } = await apiClient.get<AssetStateDto[]>(`/ledgers/${ledgerId}/assets/state`, { signal });
      return Object.fromEntries(data.map((asset) => [asset.id, asset]));
    }
  });

/** 조회 중인 응답이 저장 결과를 덮어쓰지 않도록 하고 더 최신인 버전은 보존한다. */
export const updateAssetState = async (queryClient: QueryClient, ledgerId: string, updated: Pick<AssetStateDto, 'id' | 'version'> & Partial<AssetStateDto>) => {
  const queryKey = assetStatesQueryKey(ledgerId);
  const cached = queryClient.getQueryData<AssetStates>(queryKey)?.[updated.id];
  if (!cached) {
    await queryClient.invalidateQueries({ queryKey });
    return;
  }
  if (BigInt(cached.version) >= BigInt(updated.version)) return;
  await queryClient.cancelQueries({ queryKey });

  const state = queryClient.getQueryState(queryKey);
  queryClient.setQueryData<AssetStates>(
    queryKey,
    (states) => {
      const previous = states?.[updated.id];
      if (!previous || BigInt(previous.version) >= BigInt(updated.version)) return undefined;
      return { ...states, [updated.id]: { ...previous, ...updated } };
    },
    { updatedAt: state?.dataUpdatedAt }
  );
  if (state?.isInvalidated) await queryClient.invalidateQueries({ queryKey });
};

export type UpdateAssetBalancePayload = {
  balance?: string;
  principal?: string | null;
  quantity?: string;
  quantityUnit?: MetalUnit;
  version: string;
};

export const patchAssetBalance = async (ledgerId: string, assetId: string, payload: UpdateAssetBalancePayload): Promise<UpdateAssetBalanceResponseDto> =>
  (await apiClient.patch<UpdateAssetBalanceResponseDto>(`/ledgers/${ledgerId}/assets/${assetId}/balance`, payload)).data;
