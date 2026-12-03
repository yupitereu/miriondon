'use client';

import type { SetStateAction } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { LedgerIconKey, LedgerMember, MemberTaxProfile, QuickLivingAsset } from '@/entities/ledger';

const INITIAL_MEMBERS: LedgerMember[] = [{ id: 'me', name: '나', email: '', role: '소유자' }];

type OnboardingDraftState = {
  ledgerName: string;
  iconKey: LedgerIconKey;
  taxEnabled: boolean;
  members: LedgerMember[];
  outsiders: string[];
  taxProfilesByKey: Record<string, MemberTaxProfile>;
  livingAssets: QuickLivingAsset[];
  setLedgerName: (next: SetStateAction<string>) => void;
  setIconKey: (next: SetStateAction<LedgerIconKey>) => void;
  setTaxEnabled: (next: SetStateAction<boolean>) => void;
  setMembers: (next: SetStateAction<LedgerMember[]>) => void;
  setOutsiders: (next: SetStateAction<string[]>) => void;
  setTaxProfilesByKey: (next: SetStateAction<Record<string, MemberTaxProfile>>) => void;
  setLivingAssets: (next: SetStateAction<QuickLivingAsset[]>) => void;
  resetDraft: () => void;
};

const applyAction = <T>(current: T, next: SetStateAction<T>): T => (typeof next === 'function' ? (next as (prev: T) => T)(current) : next);

const isTaxProfileUnset = (profile: MemberTaxProfile | undefined): boolean => {
  if (!profile) return true;
  const hasActiveBusiness = profile.businesses.some((business) => business.active);
  return !profile.taxStatus && !hasActiveBusiness;
};

const INITIAL_DATA = {
  ledgerName: '우리집 가계부',
  iconKey: 'home' as LedgerIconKey,
  taxEnabled: false,
  members: INITIAL_MEMBERS,
  outsiders: [] as string[],
  taxProfilesByKey: {} as Record<string, MemberTaxProfile>,
  livingAssets: [] as QuickLivingAsset[]
};

export const useOnboardingDraftStore = create<OnboardingDraftState>()(
  persist(
    (set) => ({
      ...INITIAL_DATA,
      setLedgerName: (next) => set((state) => ({ ledgerName: applyAction(state.ledgerName, next) })),
      setIconKey: (next) => set((state) => ({ iconKey: applyAction(state.iconKey, next) })),
      setTaxEnabled: (next) => set((state) => ({ taxEnabled: applyAction(state.taxEnabled, next) })),
      setMembers: (next) => set((state) => ({ members: applyAction(state.members, next) })),
      setOutsiders: (next) => set((state) => ({ outsiders: applyAction(state.outsiders, next) })),
      setTaxProfilesByKey: (next) => set((state) => ({ taxProfilesByKey: applyAction(state.taxProfilesByKey, next) })),
      setLivingAssets: (next) => set((state) => ({ livingAssets: applyAction(state.livingAssets, next) })),
      resetDraft: () => {
        set(INITIAL_DATA);
        void useOnboardingDraftStore.persist.clearStorage();
      }
    }),
    {
      name: 'miriondon-onboarding-draft',
      storage: createJSONStorage(() => sessionStorage),
      skipHydration: true,
      partialize: (state) => ({
        ledgerName: state.ledgerName,
        iconKey: state.iconKey,
        taxEnabled: state.taxEnabled,
        members: state.members,
        outsiders: state.outsiders,
        taxProfilesByKey: state.taxProfilesByKey,
        livingAssets: state.livingAssets
      })
    }
  )
);

export const useOnboardingDraft = () => {
  const state = useOnboardingDraftStore();

  const participants = state.members.filter((member) => !member.pending);
  const pending = state.members.filter((member) => member.pending);
  const orderedMembers = [...participants, ...pending];
  const ownerNames = orderedMembers.map((member) => member.name);

  const unsetTaxMembers = state.taxEnabled
    ? [...orderedMembers.map((member) => ({ display: member.name, key: member.id })), ...state.outsiders.map((person) => ({ display: person, key: `outsider:${person}` }))]
        .filter((entry) => isTaxProfileUnset(state.taxProfilesByKey[entry.key]))
        .map((entry) => entry.display)
    : [];

  const canProceedBasic = state.ledgerName.trim().length > 0;
  const canProceedMembers = !state.taxEnabled || unsetTaxMembers.length === 0;
  const hasLivingAsset = state.livingAssets.length > 0;

  return {
    ...state,
    canProceedBasic,
    unsetTaxMembers,
    canProceedMembers,
    hasLivingAsset,
    ownerNames
  };
};
