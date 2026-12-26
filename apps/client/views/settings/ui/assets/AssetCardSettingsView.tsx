'use client';

import { useState } from 'react';

import { useSettingsData } from '../shared/SettingsFrame';

import { AssetCardSettings, CardEditDialog } from '@/features/ledger-assets';
import { useAssistantReview } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';

export const AssetCardSettingsView = () => {
  const { settings, selectedOwners } = useSettingsData();
  const [editingCard, setEditingCard] = useState<LedgerSettingsResponseDto['cards'][number] | null>(null);
  const [proposal, setProposal] = useState<{ field: string; value: string } | 'delete'>();

  useAssistantReview(settings.ledger.id, ['cardEdit', 'cardDelete'], (action) => {
    const { kind, targetId, field, value } = action;
    setProposal(kind === 'cardDelete' ? 'delete' : value ? { field: field ?? '', value } : undefined);
    const card = settings.cards.find((item) => item.id === targetId);
    if (card) setEditingCard(card);
  });

  return (
    <>
      <AssetCardSettings
        settings={settings}
        selectedOwners={selectedOwners}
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
          onClose={() => setEditingCard(null)}
        />
      ) : null}
    </>
  );
};
