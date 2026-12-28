'use client';

import { useQuery } from '@tanstack/react-query';

import { apiClient } from '@/shared/api';
import type { LedgerMemberProfilesResponseDto, LedgerSettingsResponseDto } from '@/shared/types';

export const ledgerSettingsQueryKey = (ledgerId: string) => ['ledger-settings', ledgerId] as const;
export const ledgerMemberProfilesQueryKey = (ledgerId: string) => ['member-profiles', ledgerId] as const;

export const ledgerSettingsQueryOptions = (ledgerId: string) => ({
  queryKey: ledgerSettingsQueryKey(ledgerId),
  enabled: Boolean(ledgerId),
  queryFn: async () => (await apiClient.get<LedgerSettingsResponseDto>(`/ledgers/${ledgerId}/settings`)).data
});

export const ledgerMemberProfilesQueryOptions = (ledgerId: string) => ({
  queryKey: ledgerMemberProfilesQueryKey(ledgerId),
  enabled: Boolean(ledgerId),
  staleTime: 30_000,
  queryFn: async () => (await apiClient.get<LedgerMemberProfilesResponseDto>(`/ledgers/${ledgerId}/member-profiles`)).data
});

/** 활성 구성원(참여·미참여 포함)이 2명 이상인지 반환한다. */
export const hasMultipleLedgerMembers = (members: readonly unknown[]) => members.length > 1;

/** 가계부에 2명 이상이 있거나, 단일 구성원 상태에서 과거 삭제된 타 구성원 ID가 남아있는지 반환한다. */
export const shouldShowLedgerMember = (memberIds: readonly string[], currentMemberId?: string | null) =>
  memberIds.length > 1 || (memberIds.length === 1 && Boolean(currentMemberId) && memberIds[0] !== currentMemberId);

/** 가계부 설정 기준 활성 구성원(참여 + 미참여)이 2명 이상인지 반환한다. */
export const hasLedgerSettingsMultiplePeople = (settings: { members: readonly unknown[]; outsiders: readonly unknown[] } | null | undefined) =>
  Boolean(settings && settings.members.length + settings.outsiders.length > 1);

/** 가계부 설정 기준 로그인 참여 구성원(초대 대기 포함)이 2명 이상인지 반환한다. */
export const hasLedgerSettingsMultipleParticipants = (settings: { members: readonly unknown[] } | null | undefined) =>
  Boolean(settings && settings.members.length > 1);

/** 가계부의 구성원·미참여 인물 프로필을 공통 캐시에서 읽는다. */
export const useLedgerMemberProfiles = (ledgerId: string | undefined, enabled = true) => useQuery({ ...ledgerMemberProfilesQueryOptions(ledgerId ?? ''), enabled: Boolean(ledgerId) && enabled });

/** 공통 구성원 프로필 캐시에서 단일 인물의 표시 정보를 찾는다. */
export const useLedgerMemberProfile = (ledgerId: string | undefined, memberId: string | undefined) => {
  const profiles = useLedgerMemberProfiles(ledgerId, Boolean(memberId));
  const profile = profiles.data?.profiles.find((item) => item.id === memberId);

  return {
    name: profile?.name,
    email: profile?.email,
    avatarColor: profile?.avatarColor,
    avatarSrc: profile?.avatarSrc,
    isNonMember: profile?.isNonMember ?? false
  };
};
