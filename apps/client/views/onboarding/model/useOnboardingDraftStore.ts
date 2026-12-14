'use client';

import type { ProfileAvatarColor } from '@repo/ui-composition';
import type { SetStateAction } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { LedgerIconKey, LedgerMember, LedgerOutsider, MemberTaxProfile, QuickLivingAsset } from '@/entities/ledger';

const INITIAL_MEMBERS: LedgerMember[] = [{ id: 'me', name: '나', email: '', role: '소유자' }];

type AccountProfilePatch = {
  name?: string | null;
  email?: string | null;
  avatarColor?: ProfileAvatarColor;
  avatarSrc?: string | null;
};

type OnboardingDraftState = {
  ledgerId: string | null;
  ledgerName: string;
  ledgerNameEdited: boolean;
  iconKey: LedgerIconKey;
  taxEnabled: boolean;
  members: LedgerMember[];
  outsiders: LedgerOutsider[];
  taxProfilesByKey: Record<string, MemberTaxProfile>;
  livingAssets: QuickLivingAsset[];
  setLedgerName: (next: SetStateAction<string>) => void;
  setLedgerId: (id: string) => void;
  setIconKey: (next: SetStateAction<LedgerIconKey>) => void;
  setTaxEnabled: (next: SetStateAction<boolean>) => void;
  setMembers: (next: SetStateAction<LedgerMember[]>) => void;
  setAccountName: (name: string | null) => void;
  setAccountProfile: (profile: AccountProfilePatch) => void;
  setOutsiders: (next: SetStateAction<LedgerOutsider[]>) => void;
  removeOutsider: (id: string) => void;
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
  ledgerId: null as string | null,
  ledgerName: '',
  ledgerNameEdited: false,
  iconKey: 'home' as LedgerIconKey,
  taxEnabled: false,
  members: INITIAL_MEMBERS,
  outsiders: [] as LedgerOutsider[],
  taxProfilesByKey: {} as Record<string, MemberTaxProfile>,
  livingAssets: [] as QuickLivingAsset[]
};

export const useOnboardingDraftStore = create<OnboardingDraftState>()(
  persist(
    (set) => ({
      ...INITIAL_DATA,
      setLedgerId: (id) => set({ ledgerId: id }),
      setLedgerName: (next) => set((state) => ({ ledgerName: applyAction(state.ledgerName, next), ledgerNameEdited: true })),
      setIconKey: (next) => set((state) => ({ iconKey: applyAction(state.iconKey, next) })),
      setTaxEnabled: (next) => set((state) => ({ taxEnabled: applyAction(state.taxEnabled, next) })),
      setMembers: (next) => set((state) => ({ members: applyAction(state.members, next) })),
      setAccountName: (name) =>
        set((state) => {
          const owner = state.members.find((member) => member.id === 'me');
          const displayName = name?.trim() || '나';
          const accountName = name?.trim();
          const prefix = accountName?.slice(0, 25).replace(/[\uD800-\uDBFF]$/, '');
          return {
            members: owner && owner.name !== displayName ? state.members.map((member) => (member.id === 'me' ? { ...member, name: displayName } : member)) : state.members,
            ...(!state.ledgerNameEdited && !state.ledgerId && prefix ? { ledgerName: `${prefix}의 가계부` } : {})
          };
        }),
      setAccountProfile: (profile) =>
        set((state) => {
          const owner = state.members.find((member) => member.id === 'me');
          if (!owner) return {};
          const nextName = profile.name !== undefined ? profile.name?.trim() || '나' : owner.name;
          const nextEmail = profile.email !== undefined ? profile.email?.trim() || '' : owner.email;
          const nextAvatarColor = profile.avatarColor !== undefined ? profile.avatarColor : owner.avatarColor;
          const nextAvatarSrc = profile.avatarSrc !== undefined ? profile.avatarSrc : owner.avatarSrc;
          const changed = owner.name !== nextName || owner.email !== nextEmail || owner.avatarColor !== nextAvatarColor || owner.avatarSrc !== nextAvatarSrc;
          const accountName = profile.name?.trim();
          const prefix = accountName?.slice(0, 25).replace(/[\uD800-\uDBFF]$/, '');
          return {
            members: changed
              ? state.members.map((member) => (member.id === 'me' ? { ...member, name: nextName, email: nextEmail, avatarColor: nextAvatarColor, avatarSrc: nextAvatarSrc } : member))
              : state.members,
            ...(!state.ledgerNameEdited && !state.ledgerId && prefix ? { ledgerName: `${prefix}의 가계부` } : {})
          };
        }),
      setOutsiders: (next) => set((state) => ({ outsiders: applyAction(state.outsiders, next) })),
      removeOutsider: (id) =>
        set((state) => {
          const profiles = { ...state.taxProfilesByKey };
          delete profiles[`outsider:${id}`];
          return {
            outsiders: state.outsiders.filter((person) => person.id !== id),
            members: state.members.map((member) => (member.linkedPersonId === id ? { ...member, linkedPersonId: undefined } : member)),
            taxProfilesByKey: profiles
          };
        }),
      setTaxProfilesByKey: (next) => set((state) => ({ taxProfilesByKey: applyAction(state.taxProfilesByKey, next) })),
      setLivingAssets: (next) => set((state) => ({ livingAssets: applyAction(state.livingAssets, next) })),
      resetDraft: () => {
        set(INITIAL_DATA);
        void useOnboardingDraftStore.persist.clearStorage();
      }
    }),
    {
      name: 'miriondon-onboarding-draft',
      version: 3,
      migrate: (persistedState) => {
        const draft = persistedState as Partial<OnboardingDraftState>;
        const members = draft.members ?? [];
        const livingAssets = (draft.livingAssets ?? []).map((asset) => {
          const legacy = asset as QuickLivingAsset & { owner?: string };
          const owner = legacy.ownerMemberId ?? legacy.owner ?? '';
          const matchingIds = members.filter((member) => member.id === owner);
          const matchingNames = members.filter((member) => member.name === owner);
          const ownerMemberId = matchingIds[0]?.id ?? (matchingNames.length === 1 ? matchingNames[0]?.id : undefined) ?? owner;
          const { owner: _legacyOwner, ...rest } = legacy;
          return { ...rest, ownerMemberId };
        });
        const legacyOutsiders = (draft.outsiders ?? []) as (string | LedgerOutsider)[];
        const outsiders = legacyOutsiders.map((person) => (typeof person === 'string' ? { id: crypto.randomUUID(), name: person } : person));
        const taxProfilesByKey = { ...draft.taxProfilesByKey };
        for (const person of outsiders) {
          const oldKey = `outsider:${person.name}`;
          if (legacyOutsiders.filter((old) => old === person.name).length === 1 && taxProfilesByKey[oldKey]) {
            taxProfilesByKey[`outsider:${person.id}`] = taxProfilesByKey[oldKey];
            delete taxProfilesByKey[oldKey];
          }
        }
        const updatedMembers = members.map((member) => {
          const legacy = member as LedgerMember & { linkedOutsider?: string };
          const matching = outsiders.filter((person) => person.name === legacy.linkedOutsider);
          const { linkedOutsider: _legacyLink, ...rest } = legacy;
          return { ...rest, ...(matching.length === 1 ? { linkedPersonId: matching[0]?.id } : {}) };
        });
        return {
          ...draft,
          ledgerNameEdited: draft.ledgerNameEdited ?? typeof draft.ledgerName === 'string',
          members: updatedMembers,
          outsiders,
          taxProfilesByKey,
          livingAssets
        } as OnboardingDraftState;
      },
      storage: createJSONStorage(() => sessionStorage),
      skipHydration: true,
      partialize: (state) => ({
        ledgerId: state.ledgerId,
        ledgerName: state.ledgerName,
        ledgerNameEdited: state.ledgerNameEdited,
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

  const orderedMembers = state.members.filter((member) => member.id === 'me');

  const unsetTaxMembers = state.taxEnabled
    ? [...orderedMembers.map((member) => ({ display: member.name, key: member.id })), ...state.outsiders.map((person) => ({ display: person.name, key: `outsider:${person.id}` }))]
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
    hasLivingAsset
  };
};
