'use client';

import { toast } from '@repo/ui-composition';
import { ToastAction } from '@repo/ui-core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useSettingsData } from '../shared/SettingsFrame';

import { AssetCardSettings, CardEditDialog } from '@/features/ledger-assets';
import { SAVED_FEEDBACK_DURATION_MS, useAssistantReview, useRowHighlight } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';

export const AssetCardSettingsView = () => {
  const { settings, selectedOwners } = useSettingsData();
  const queryClient = useQueryClient();
  const [editingCard, setEditingCard] = useState<LedgerSettingsResponseDto['cards'][number] | null>(null);
  const [proposal, setProposal] = useState<{ field: string; value: string } | 'delete'>();
  const { highlightedId: highlightedCardId, highlight: highlightCard } = useRowHighlight();

  useAssistantReview(settings.ledger.id, ['cardEdit', 'cardDelete'], (action) => {
    const { kind, targetId, field, value } = action;
    setProposal(kind === 'cardDelete' ? 'delete' : value ? { field: field ?? '', value } : undefined);
    const card = settings.cards.find((item) => item.id === targetId);
    if (card) setEditingCard(card);
  });

  const handleCardSaved = ({ id, label }: { id: string; label: string }) => {
    highlightCard(id);
    toast({
      title: '카드 정보를 저장했어요',
      description: label,
      duration: SAVED_FEEDBACK_DURATION_MS,
      action: (
        <ToastAction
          altText="방금 저장한 카드 보기"
          onClick={() => {
            const latest = queryClient.getQueryData<LedgerSettingsResponseDto>(['ledger-settings', settings.ledger.id]) ?? settings;
            const target = latest.cards.find((item) => item.id === id);
            if (target) {
              setProposal(undefined);
              setEditingCard(target);
            }
          }}
        >
          보기
        </ToastAction>
      )
    });
  };

  return (
    <>
      <AssetCardSettings
        settings={settings}
        selectedOwners={selectedOwners}
        highlightedCardId={highlightedCardId}
        onEditCard={(card) => {
          setProposal(undefined);
          setEditingCard(card);
        }}
      />
      {editingCard ? (
        <CardEditDialog
          confirmDeleteOnOpen={proposal === 'delete'}
          proposal={proposal === 'delete' ? undefined : proposal}
          card={editingCard}
          settings={settings}
          onSaved={handleCardSaved}
          onClose={() => setEditingCard(null)}
        />
      ) : null}
    </>
  );
};
