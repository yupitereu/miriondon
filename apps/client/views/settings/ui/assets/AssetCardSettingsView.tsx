'use client';

import { dialog } from '@repo/ui-composition';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useSettingsData } from '../shared/SettingsFrame';

import { useAssetStates } from '@/entities/asset';
import { AssetCardSettings, AssetEditDialog, AssetRegistrationDialog, CardEditDialog } from '@/features/ledger-assets';
import { useAssistantReview } from '@/shared/lib';
import type { AiActionReviewDto, LedgerSettingsResponseDto } from '@/shared/types';
import { useOpenAssistant } from '@/widgets/app-shell';

export const AssetCardSettingsView = () => {
  const { settings, selectedOwners } = useSettingsData();
  const queryClient = useQueryClient();
  const assetStates = useAssetStates(settings.ledger.id);
  const openAssistant = useOpenAssistant();
  const [editingAsset, setEditingAsset] = useState<LedgerSettingsResponseDto['assets'][number] | null>(null);
  const [editingCard, setEditingCard] = useState<LedgerSettingsResponseDto['cards'][number] | null>(null);
  const [proposal, setProposal] = useState<{ field: string; value: string } | 'delete'>();
  const [registration, setRegistration] = useState<AiActionReviewDto | 'manual' | null>(null);
  const openAssetEdit = async (asset: LedgerSettingsResponseDto['assets'][number]) => {
    const queryKey = ['ledger-settings', settings.ledger.id];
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
  };

  useAssistantReview(settings.ledger.id, ['assetCreate', 'assetEdit', 'assetDelete', 'cardEdit', 'cardDelete'], (action) => {
    const { kind, targetId, field, value } = action;
    if (kind === 'assetCreate') return setRegistration(action);
    setProposal(kind === 'assetDelete' || kind === 'cardDelete' ? 'delete' : value ? { field: field ?? '', value } : undefined);
    if (kind === 'cardEdit' || kind === 'cardDelete') {
      const card = settings.cards.find((item) => item.id === targetId);
      if (card) setEditingCard(card);
      return;
    }
    const asset = settings.assets.find((item) => item.id === targetId);
    if (asset) void openAssetEdit(asset);
  });

  const editingState = editingAsset ? assetStates.data?.[editingAsset.id] : undefined;

  return (
    <>
      <AssetCardSettings
        settings={settings}
        selectedOwners={selectedOwners}
        onAddAsset={() => {
          setProposal(undefined);
          setRegistration('manual');
        }}
        onEditAsset={(asset) => {
          setProposal(undefined);
          void openAssetEdit(asset);
        }}
        onEditCard={(card) => {
          setProposal(undefined);
          setEditingCard(card);
        }}
      />
      {registration ? (
        <AssetRegistrationDialog initialAsset={registration === 'manual' ? undefined : registration} settings={settings} onClose={() => setRegistration(null)} onOpenAssistant={openAssistant} />
      ) : null}
      {editingAsset && editingState ? (
        <AssetEditDialog
          confirmDeleteOnOpen={proposal === 'delete'}
          proposal={proposal === 'delete' ? undefined : proposal}
          asset={editingAsset}
          assetState={editingState}
          settings={settings}
          onClose={() => setEditingAsset(null)}
        />
      ) : null}
      {editingCard ? (
        <CardEditDialog
          confirmDeleteOnOpen={proposal === 'delete'}
          proposal={proposal === 'delete' ? undefined : proposal}
          card={editingCard}
          settings={settings}
          onClose={() => setEditingCard(null)}
        />
      ) : null}
    </>
  );
};
