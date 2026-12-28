'use client';

import { dialog, toast } from '@repo/ui-composition';
import { Button, Card, CardContent, ToastAction } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useCallback, useMemo, useState, type ComponentProps } from 'react';

import { applyAssetStatesToOverview, fetchAssetsOverview } from '../model/assets-data';

import { type AssetBalanceEditSubmitPayload } from './AssetsDialogs';
import { AssetsView } from './AssetsView';

import { patchAssetBalance, assetStatesQueryKey, assetsOverviewQueryKey, updateAssetState, useAssetStates } from '@/entities/asset';
import { ledgerSettingsQueryOptions, useLedgerSelection, LEDGER_ICON_OPTIONS, useLedgerMemberProfiles, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import { useRequiredLedgerProfile } from '@/features/auth-session';
import { ASSET_GROUPS, ASSET_SUBTYPES, AssetEditDialog, AssetRegistrationDialog, resolveGroupedOrderDraft, type ReorderGroup } from '@/features/ledger-assets';
import { apiClient } from '@/shared/api';
import { SAVED_TOAST_DURATION_MS, useAssistantReview, useRowHighlight } from '@/shared/lib';
import type { AiActionReviewDto, LedgerSettingsResponseDto } from '@/shared/types';
import { AppShell, AppShellSpinner, useOpenAssistant } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';
const getSubtypeName = (asset: LedgerSettingsResponseDto['assets'][number]) => ASSET_SUBTYPES[asset.kind]?.find(({ value }) => value === asset.subtype)?.label ?? '유형 확인 필요';

const AssetRegistrationWithAssistant = (props: ComponentProps<typeof AssetRegistrationDialog>) => {
  const openAssistant = useOpenAssistant();
  return <AssetRegistrationDialog {...props} onOpenAssistant={openAssistant} />;
};

export const AssetsScreen = () => {
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger: setSelectedLedgerId } = useLedgerSelection();
  const { highlightedId: highlightedAssetId, highlight: highlightAsset } = useRowHighlight();
  const [reopenDetail, setReopenDetail] = useState<{ assetId: string; nonce: number } | null>(null);

  const [registration, setRegistration] = useState<AiActionReviewDto | 'manual' | null>(null);
  const [editingAsset, setEditingAsset] = useState<LedgerSettingsResponseDto['assets'][number] | null>(null);
  const [proposal, setProposal] = useState<{ field: string; value: string } | 'delete'>();
  const [isReordering, setIsReordering] = useState(false);
  const [orderDraftByGroup, setOrderDraftByGroup] = useState<Record<string, string[]>>({});

  const profile = useRequiredLedgerProfile();

  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = selectedLedgerId ?? profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '';
  const shellLedgers: LedgerSummary[] = ledgers.map((ledger) => ({
    id: ledger.id,
    name: ledger.name,
    iconKey: resolveIconKey(ledger.icon),
    role: '구성원'
  }));
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);

  const assetsQuery = useQuery({
    queryKey: assetsOverviewQueryKey(activeLedgerId),
    enabled: Boolean(activeLedgerId),
    queryFn: () => fetchAssetsOverview(activeLedgerId)
  });
  const settingsQuery = useQuery(ledgerSettingsQueryOptions(activeLedgerId));
  const assetStates = useAssetStates(activeLedgerId);

  const saveBalanceMutation = useMutation({
    mutationFn: ({ ledgerId, assetId, ...payload }: AssetBalanceEditSubmitPayload & { ledgerId: string }) => patchAssetBalance(ledgerId, assetId, payload),
    onSuccess: async ({ id, version, balance, principal, quantity, quantityUnit }, { ledgerId }) => {
      await updateAssetState(queryClient, ledgerId, { id, version, balance, principal, quantity, quantityUnit });
      highlightAsset(id);
      const assetMeta = queryClient.getQueryData<LedgerSettingsResponseDto>(['ledger-settings', ledgerId])?.assets.find((item) => item.id === id);
      const title = quantity != null ? '보유량을 저장했어요' : assetMeta?.kind === 'liability' ? '부채 잔액을 저장했어요' : '잔액을 저장했어요';
      toast({
        title,
        description: assetMeta?.name,
        duration: SAVED_TOAST_DURATION_MS,
        action: (
          <ToastAction altText="방금 저장한 자산 보기" onClick={() => setReopenDetail((prev) => ({ assetId: id, nonce: (prev?.nonce ?? 0) + 1 }))}>
            보기
          </ToastAction>
        )
      });
    },
    onError: (error, { ledgerId }) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        void dialog.alert({ title: '자산 정보가 변경되었어요', description: '수정 창을 닫고 최신 잔액을 확인한 뒤 다시 시도해 주세요.' });
        void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(ledgerId) });
        return;
      }
      void dialog.alert({ title: '잔액을 저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const reorderMutation = useMutation({
    mutationFn: async (assetIds: string[]) => (await apiClient.patch(`/ledgers/${activeLedgerId}/assets/reorder`, { assetIds })).data,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] }),
        queryClient.invalidateQueries({ queryKey: assetsOverviewQueryKey(activeLedgerId) }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', activeLedgerId] })
      ]);
      setIsReordering(false);
      setOrderDraftByGroup({});
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '자산 순서를 저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const settings = settingsQuery.data;

  const canReorderAssets = useMemo(
    () => Boolean(settings && settings.ledger.role !== 'member' && ASSET_GROUPS.some((group) => settings.assets.filter((asset) => asset.kind === group.value).length > 1)),
    [settings]
  );

  const reorderGroups = useMemo<ReorderGroup[]>(() => {
    if (!settings) return [];
    return ASSET_GROUPS.map((group) => {
      const groupAssets = settings.assets.filter((asset) => asset.kind === group.value).sort((left, right) => Number(left.inactive) - Number(right.inactive));
      return {
        key: group.value,
        label: group.label,
        icon: group.icon,
        tint: group.tint,
        iconColor: group.iconColor,
        unitLabel: '건',
        items: groupAssets.map((asset) => ({
          id: asset.id,
          name: asset.name,
          subLabel: `${getSubtypeName(asset)}${asset.institution ? ` · ${asset.institution}` : ''}`,
          inactive: asset.inactive
        }))
      };
    }).filter((group) => group.items.length > 0);
  }, [settings]);

  const inactiveAssets = useMemo(
    () => (settings ? settings.assets.filter((asset) => asset.inactive && (settings.ledger.role !== 'member' || asset.ownerMemberId === settings.ledger.memberId)) : []),
    [settings]
  );

  const startReorder = useCallback(
    (proposedDraft?: Record<string, string[]>) => {
      if (proposedDraft) {
        setOrderDraftByGroup(proposedDraft);
        setIsReordering(true);
        return;
      }
      const initialDrafts: Record<string, string[]> = {};
      for (const group of reorderGroups) {
        initialDrafts[group.key] = group.items.map((item) => item.id);
      }
      setOrderDraftByGroup(initialDrafts);
      setIsReordering(true);
    },
    [reorderGroups]
  );

  const moveReorderItem = useCallback(
    (groupKey: string, fromIndex: number, toIndex: number) => {
      setOrderDraftByGroup((prev) => {
        const current = prev[groupKey] ?? reorderGroups.find((group) => group.key === groupKey)?.items.map((item) => item.id);
        if (!current || toIndex < 0 || toIndex >= current.length || fromIndex === toIndex) return prev;
        const next = [...current];
        const [moved] = next.splice(fromIndex, 1);
        if (!moved) return prev;
        next.splice(toIndex, 0, moved);
        return { ...prev, [groupKey]: next };
      });
    },
    [reorderGroups]
  );

  const saveReorder = useCallback(() => {
    const flattened = reorderGroups.flatMap((group) => orderDraftByGroup[group.key] ?? group.items.map((item) => item.id));
    if (flattened.length > 0) reorderMutation.mutate(flattened);
  }, [reorderGroups, orderDraftByGroup, reorderMutation]);

  const openAssetEdit = useCallback(
    async (asset: LedgerSettingsResponseDto['assets'][number]) => {
      const queryKey = ['ledger-settings', activeLedgerId];
      try {
        const state = assetStates.data?.[asset.id] ?? (await assetStates.refetch({ throwOnError: true })).data?.[asset.id];
        if (state?.version === asset.version) {
          setEditingAsset(asset);
          return;
        }

        // 편집 폼의 속성 스냅샷과 공통 버전이 일치해야 오래된 속성을 덮어쓰지 않는다.
        await queryClient.refetchQueries({ queryKey, exact: true }, { throwOnError: true });
        const current = queryClient.getQueryData<LedgerSettingsResponseDto>(queryKey)?.assets.find((item) => item.id === asset.id);
        if (current) {
          const latestState = current.version === state?.version ? state : (await assetStates.refetch({ throwOnError: true })).data?.[asset.id];
          if (latestState?.version === current.version) {
            setEditingAsset(current);
            return;
          }
        }
      } catch {
        // 자산 편집을 열기 전에 다시 시도할 수 있도록 안내한다.
      }
      void dialog.alert({ title: '최신 자산 정보를 불러오지 못했어요', description: '자산 정보를 확인한 뒤 다시 시도해 주세요.' });
    },
    [activeLedgerId, assetStates, queryClient]
  );

  useAssistantReview(activeLedgerId, ['assetCreate', 'assetEdit', 'assetDelete', 'assetOrder'], (action) => {
    const { kind, targetId, field, value } = action;
    if (kind === 'assetCreate') {
      setProposal(undefined);
      setRegistration(action);
      return;
    }
    if (kind === 'assetOrder') {
      if (canReorderAssets) startReorder(resolveGroupedOrderDraft(reorderGroups, value, targetId));
      else void dialog.alert({ title: '순서를 변경할 항목이 부족해요', description: '같은 구분에 두 개 이상의 항목이 있는지 확인해 주세요.' });
      return;
    }
    setProposal(kind === 'assetDelete' ? 'delete' : value ? { field: field ?? '', value } : undefined);
    const asset = settings?.assets.find((item) => item.id === targetId);
    if (asset) void openAssetEdit(asset);
  });

  if (profile.isPending || (Boolean(activeLedgerId) && (assetsQuery.isPending || settingsQuery.isPending || assetStates.isPending || memberProfiles.isPending))) {
    return (
      <AppShell activeNav="assets" title="자산 현황" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId} disableConfirmationAutoOpen>
        <AppShellSpinner />
      </AppShell>
    );
  }

  if (profile.isError || (Boolean(activeLedgerId) && (assetsQuery.isError || settingsQuery.isError || assetStates.isError || memberProfiles.isError))) {
    return (
      <AppShell activeNav="assets" title="자산 현황" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId}>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">자산 현황을 불러오지 못했어요.</p>
            <Button
              variant="outline"
              onClick={() => {
                if (profile.isError) void profile.refetch();
                else {
                  if (assetsQuery.isError) void assetsQuery.refetch();
                  if (settingsQuery.isError) void settingsQuery.refetch();
                  if (assetStates.isError) void assetStates.refetch();
                  if (memberProfiles.isError) void memberProfiles.refetch();
                }
              }}
            >
              다시 불러오기
            </Button>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  if (!activeLedgerId || !assetsQuery.data || !settings || !assetStates.data || !memberProfiles.data) {
    return (
      <AppShell activeNav="assets" title="자산 현황" ledgers={[]} ledgerId="">
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">가계부를 먼저 만들어 주세요.</CardContent>
        </Card>
      </AppShell>
    );
  }

  const editingState = editingAsset ? assetStates.data[editingAsset.id] : undefined;

  return (
    <>
      <AssetsView
        data={applyAssetStatesToOverview(assetsQuery.data, assetStates.data)}
        memberProfiles={memberProfiles.data.profiles}
        ledgers={shellLedgers}
        activeLedgerId={activeLedgerId}
        onLedgerChange={setSelectedLedgerId}
        isSavingBalance={saveBalanceMutation.isPending}
        onSaveBalance={(payload, onDone) => {
          saveBalanceMutation.mutate(
            { ...payload, ledgerId: activeLedgerId },
            {
              onSuccess: () => {
                onDone();
              }
            }
          );
        }}
        onAddAsset={() => {
          setProposal(undefined);
          setRegistration('manual');
        }}
        onEditAssetInfo={(assetId) => {
          const target = settings.assets.find((item) => item.id === assetId);
          if (!target) return;
          setProposal(undefined);
          void openAssetEdit(target);
        }}
        inactiveAssets={inactiveAssets}
        onEditInactiveAsset={(asset) => {
          setProposal(undefined);
          void openAssetEdit(asset);
        }}
        highlightedAssetId={highlightedAssetId}
        reopenDetailRequest={reopenDetail}
        canReorderAssets={canReorderAssets}
        isReordering={isReordering}
        reorderGroups={reorderGroups}
        orderDraftByGroup={orderDraftByGroup}
        isSavingOrder={reorderMutation.isPending}
        onStartReorder={() => startReorder()}
        onCancelReorder={() => {
          setIsReordering(false);
          setOrderDraftByGroup({});
        }}
        onSaveReorder={saveReorder}
        onMoveReorderItem={moveReorderItem}
        overlays={registration ? <AssetRegistrationWithAssistant initialAsset={registration === 'manual' ? undefined : registration} settings={settings} onClose={() => setRegistration(null)} /> : null}
      />
      {editingAsset && editingState ? (
        <AssetEditDialog
          confirmDeleteOnOpen={proposal === 'delete'}
          proposal={proposal === 'delete' ? undefined : proposal}
          asset={editingAsset}
          assetState={editingState}
          settings={settings}
          onSaved={({ id, label, isLiability }) => {
            highlightAsset(id);
            toast({
              title: isLiability ? '부채 정보를 저장했어요' : '자산 정보를 저장했어요',
              description: label,
              duration: SAVED_TOAST_DURATION_MS,
              action: (
                <ToastAction
                  altText="방금 저장한 자산 보기"
                  onClick={() => {
                    const latest = queryClient.getQueryData<LedgerSettingsResponseDto>(['ledger-settings', activeLedgerId]) ?? settings;
                    const target = latest.assets.find((item) => item.id === id);
                    if (target) {
                      setProposal(undefined);
                      void openAssetEdit(target);
                    }
                  }}
                >
                  보기
                </ToastAction>
              )
            });
          }}
          onClose={() => setEditingAsset(null)}
        />
      ) : null}
    </>
  );
};
