'use client';

import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';

import type { LedgerIconKey, LedgerMember, MemberTaxProfile, QuickLivingAsset } from '@/entities/ledger';

const INITIAL_MEMBERS: LedgerMember[] = [{ id: 'me', name: '나', email: '', role: '소유자' }];

type OnboardingDraftContextValue = {
  ledgerName: string;
  setLedgerName: Dispatch<SetStateAction<string>>;
  iconKey: LedgerIconKey;
  setIconKey: Dispatch<SetStateAction<LedgerIconKey>>;
  taxEnabled: boolean;
  setTaxEnabled: Dispatch<SetStateAction<boolean>>;
  members: LedgerMember[];
  setMembers: Dispatch<SetStateAction<LedgerMember[]>>;
  outsiders: string[];
  setOutsiders: Dispatch<SetStateAction<string[]>>;
  taxProfilesByKey: Record<string, MemberTaxProfile>;
  setTaxProfilesByKey: Dispatch<SetStateAction<Record<string, MemberTaxProfile>>>;
  livingAssets: QuickLivingAsset[];
  setLivingAssets: Dispatch<SetStateAction<QuickLivingAsset[]>>;
  canProceedBasic: boolean;
  unsetTaxMembers: string[];
  canProceedMembers: boolean;
  hasLivingAsset: boolean;
  ownerNames: string[];
};

const OnboardingDraftContext = createContext<OnboardingDraftContextValue | null>(null);

const isTaxProfileUnset = (profile: MemberTaxProfile | undefined): boolean => {
  if (!profile) return true;
  const hasActiveBusiness = profile.businesses.some((business) => business.active);
  return !profile.taxStatus && !hasActiveBusiness;
};

export const OnboardingDraftProvider = ({ children }: { children: ReactNode }) => {
  const [ledgerName, setLedgerName] = useState('우리집 가계부');
  const [iconKey, setIconKey] = useState<LedgerIconKey>('home');
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [members, setMembers] = useState<LedgerMember[]>(INITIAL_MEMBERS);
  const [outsiders, setOutsiders] = useState<string[]>([]);
  const [taxProfilesByKey, setTaxProfilesByKey] = useState<Record<string, MemberTaxProfile>>({});
  const [livingAssets, setLivingAssets] = useState<QuickLivingAsset[]>([]);

  const participants = members.filter((member) => !member.pending);
  const pending = members.filter((member) => member.pending);
  const orderedMembers = [...participants, ...pending];
  const ownerNames = orderedMembers.map((member) => member.name);

  const unsetTaxMembers = taxEnabled
    ? [...orderedMembers.map((member) => ({ display: member.name, key: member.id })), ...outsiders.map((person) => ({ display: person, key: `outsider:${person}` }))]
        .filter((entry) => isTaxProfileUnset(taxProfilesByKey[entry.key]))
        .map((entry) => entry.display)
    : [];

  const canProceedBasic = ledgerName.trim().length > 0;
  const canProceedMembers = !taxEnabled || unsetTaxMembers.length === 0;
  const hasLivingAsset = livingAssets.length > 0;

  return (
    <OnboardingDraftContext
      value={{
        ledgerName,
        setLedgerName,
        iconKey,
        setIconKey,
        taxEnabled,
        setTaxEnabled,
        members,
        setMembers,
        outsiders,
        setOutsiders,
        taxProfilesByKey,
        setTaxProfilesByKey,
        livingAssets,
        setLivingAssets,
        canProceedBasic,
        unsetTaxMembers,
        canProceedMembers,
        hasLivingAsset,
        ownerNames
      }}
    >
      {children}
    </OnboardingDraftContext>
  );
};

export const useOnboardingDraft = (): OnboardingDraftContextValue => {
  const ctx = useContext(OnboardingDraftContext);
  if (!ctx) {
    throw new Error('useOnboardingDraft must be used within OnboardingDraftProvider.');
  }
  return ctx;
};
