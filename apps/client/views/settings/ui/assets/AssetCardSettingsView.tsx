'use client';

import { useState } from 'react';

import { useSettingsData } from '../shared/SettingsFrame';

import { AssetCardSettings, AssetEditDialog, AssetRegistrationDialog, CardEditDialog } from '@/features/ledger-assets';
import type { LedgerSettingsResponseDto } from '@/shared/types';
import { useOpenAssistant } from '@/widgets/app-shell';

export const AssetCardSettingsView = () => {
  const { settings, selectedOwners } = useSettingsData();
  const openAssistant = useOpenAssistant();
  const [editingAsset, setEditingAsset] = useState<LedgerSettingsResponseDto['assets'][number] | null>(null);
  const [editingCard, setEditingCard] = useState<LedgerSettingsResponseDto['cards'][number] | null>(null);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  return (
    <>
      <AssetCardSettings settings={settings} selectedOwners={selectedOwners} onAddAsset={() => setRegistrationOpen(true)} onEditAsset={setEditingAsset} onEditCard={setEditingCard} />
      {registrationOpen ? <AssetRegistrationDialog settings={settings} onClose={() => setRegistrationOpen(false)} onOpenAssistant={openAssistant} /> : null}
      {editingAsset ? <AssetEditDialog asset={editingAsset} settings={settings} onClose={() => setEditingAsset(null)} /> : null}
      {editingCard ? <CardEditDialog card={editingCard} settings={settings} onClose={() => setEditingCard(null)} /> : null}
    </>
  );
};
