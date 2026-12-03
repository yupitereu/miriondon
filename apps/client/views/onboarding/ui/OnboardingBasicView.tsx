'use client';

import { useOnboardingDraft } from '../model/useOnboardingDraftStore';

import { LedgerBasicForm } from '@/features/ledger-basic';

export const OnboardingBasicView = () => {
  const { ledgerName, setLedgerName, iconKey, setIconKey, taxEnabled, setTaxEnabled } = useOnboardingDraft();

  return <LedgerBasicForm name={ledgerName} onNameChange={setLedgerName} iconKey={iconKey} onIconKeyChange={setIconKey} taxEnabled={taxEnabled} onTaxEnabledChange={setTaxEnabled} />;
};
