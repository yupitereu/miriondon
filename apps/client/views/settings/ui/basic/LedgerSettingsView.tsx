'use client';

import { dialog, type ProfileAvatarColor } from '@repo/ui-composition';
import { Button, Popover, PopoverContent, PopoverTrigger, Switch } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ChevronRight, CircleHelp, Crown, ExternalLink, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

import { resolveIconKey, useSettingsData } from '../shared/SettingsFrame';

import { AiRulesOverlay } from './AiRulesOverlay';
import { LedgerBasicEditOverlay } from './LedgerBasicEditOverlay';
import { confirmMemberRemoval, confirmOutsiderRemoval, confirmOwnershipTransfer, LedgerMemberEditOverlay, LedgerOutsiderEditOverlay } from './LedgerMemberOverlays';

import { ledgerMemberProfilesQueryKey, LedgerIcon, MemberAvatar, useLedgerMemberProfiles, type LedgerIconKey } from '@/entities/ledger';
import type { LedgerMember, LedgerOutsider, LedgerRole, MemberTaxProfile } from '@/entities/ledger';
import { LedgerMembersSection, MemberInviteDialog, OutsiderAddDialog } from '@/features/ledger-members';
import { LedgerPlanSection, fetchLedgerPlan, ledgerPlanQueryKey, type LedgerPlanDto } from '@/features/ledger-plan';
import { parseProfileAvatarColor } from '@/features/personal-profile';
import { apiClient } from '@/shared/api';
import { useAssistantReview } from '@/shared/lib';
import type { LedgerSettingsResponseDto, OnboardingTaxProfileResponseDto, ProfileSettingsDto, UpdateLedgerBasicSettingsRequest } from '@/shared/types';

type BasicSettings = Pick<UpdateLedgerBasicSettingsRequest, 'name' | 'taxEnabled'> & { icon: LedgerIconKey };
type TaxProfileSaveTarget = { kind: 'profile' } | { kind: 'member' | 'outsider'; id: string };
type InvitationSendResult = { sent: number; failed: number; limited: number; expired: number };
const EMPTY_TAX_PROFILE: MemberTaxProfile = { businesses: [] };

/**
 * 가계부 기본 설정(이름·아이콘·세무 기록), 플랜, 참여·미참여 구성원, 가계부 삭제를 관리하는 설정 뷰.
 */
export const LedgerSettingsView = ({ section = 'basic' }: { section?: 'basic' | 'members' | 'plan' }) => {
  const { settings, ledgers, selectLedger: setSelectedLedgerId } = useSettingsData();
  const router = useRouter();
  const queryClient = useQueryClient();
  const activeLedgerId = settings.ledger.id;
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
  const personalTaxProfile = useQuery({
    queryKey: ['profile', 'tax'],
    enabled: settings.ledger.taxEnabled,
    queryFn: async () => (await apiClient.get<OnboardingTaxProfileResponseDto>('/profile/tax')).data
  });
  const membersSectionRef = useRef<HTMLElement>(null);
  const [proposedName, setProposedName] = useState<string>();
  const [ruleAddition, setRuleAddition] = useState<{ scope: 'shared' | 'personal'; text: string }>();
  const [rulesOpen, setRulesOpen] = useState(false);
  const [editBasicOpen, setEditBasicOpen] = useState(false);
  const [memberEditor, setMemberEditor] = useState<LedgerMember | null>(null);
  const [memberRole, setMemberRole] = useState<LedgerRole>('구성원');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberEmailInvalid, setMemberEmailInvalid] = useState(false);
  const [outsiderEditor, setOutsiderEditor] = useState<LedgerOutsider | null>(null);
  const [outsiderName, setOutsiderName] = useState('');
  const [outsiderAvatarColor, setOutsiderAvatarColor] = useState<ProfileAvatarColor>('wine');
  const [memberProposal, setMemberProposal] = useState<{ kind: 'invite' | 'outsiderCreate' | 'reinvite' | 'outsiderEdit'; name?: string; email?: string }>();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitePerson, setInvitePerson] = useState<LedgerOutsider | null>(null);
  const [outsiderOpen, setOutsiderOpen] = useState(false);
  const current = settings.ledger;
  const planQuery = useQuery({
    queryKey: ledgerPlanQueryKey(activeLedgerId),
    enabled: Boolean(activeLedgerId),
    queryFn: () => fetchLedgerPlan(activeLedgerId)
  });

  const openInviteDialog = (person: LedgerOutsider | null) => {
    if (planQuery.data?.plan === 'free') {
      void dialog.alert({
        title: '구성원을 초대할 수 없어요',
        description: '2명 이상이 함께 가계부를 관리하려면 플러스 플랜 이상을 구독해야 해요.'
      });
      return;
    }
    setMemberProposal(undefined);
    setInvitePerson(person);
    if (person) setOutsiderEditor(null);
    setInviteOpen(true);
  };

  const saveBasic = useMutation({
    mutationFn: async (value: BasicSettings) => (await apiClient.patch(`/ledgers/${activeLedgerId}/basic`, value)).data,
    onSuccess: (_data, variables) => {
      queryClient.setQueryData<LedgerSettingsResponseDto>(['ledger-settings', activeLedgerId], (previous) =>
        previous ? { ...previous, ledger: { ...previous.ledger, ...variables, icon: variables.icon } } : previous
      );
      queryClient.setQueryData<ProfileSettingsDto>(['profile'], (previous) =>
        previous ? { ...previous, ledgers: previous.ledgers.map((ledger) => (ledger.id === activeLedgerId ? { ...ledger, name: variables.name, icon: variables.icon } : ledger)) } : previous
      );
      setEditBasicOpen(false);
    },
    onError: (error: unknown) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '저장하지 못했어요', description: '가계부 기본 정보를 확인하고 다시 시도해 주세요.' });
    }
  });

  const clearRemovedLedgerState = (targetId: string) => {
    const remaining = ledgers.filter((ledger) => ledger.id !== targetId);
    queryClient.setQueryData<ProfileSettingsDto>(['profile'], (previous) =>
      previous
        ? {
            ...previous,
            ledgers: previous.ledgers.filter((ledger) => ledger.id !== targetId),
            defaultLedgerId: previous.defaultLedgerId === targetId ? (remaining[0]?.id ?? null) : previous.defaultLedgerId
          }
        : previous
    );
    queryClient.removeQueries({ queryKey: ['ledger-settings', targetId] });
    queryClient.removeQueries({ queryKey: ledgerMemberProfilesQueryKey(targetId) });
    setEditBasicOpen(false);
    setSelectedLedgerId(remaining[0]?.id ?? null);
    return remaining;
  };

  const deleteLedger = useMutation({
    mutationFn: async (deletedName: string) => {
      await apiClient.delete(`/ledgers/${activeLedgerId}`);
      return deletedName;
    },
    onSuccess: async (deletedName) => {
      const remaining = clearRemovedLedgerState(activeLedgerId);
      await dialog.alert({
        title: '가계부가 삭제되었어요',
        description: `${deletedName} 가계부 삭제가 완료되었어요.`
      });
      if (remaining.length === 0) {
        router.replace('/onboarding/basic');
      }
    },
    onError: (error: unknown) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '삭제하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const leaveLedger = useMutation({
    mutationFn: async (leftName: string) => {
      await apiClient.post(`/ledgers/${activeLedgerId}/leave`);
      return leftName;
    },
    onSuccess: async (leftName) => {
      const remaining = clearRemovedLedgerState(activeLedgerId);
      await dialog.alert({
        title: '가계부에서 나갔어요',
        description: `${leftName} 가계부에서 나왔어요.`
      });
      if (remaining.length === 0) {
        router.replace('/onboarding/basic');
      }
    },
    onError: (error: unknown) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '가계부를 나가지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const addInvite = useMutation({
    mutationFn: async (payload: { name: string; email: string; role: LedgerRole; personId?: string }) => {
      const created = (
        await apiClient.post<{ ok: boolean; memberId: string }>(`/ledgers/${activeLedgerId}/members`, {
          ...payload,
          role: payload.role === '관리자' ? 'admin' : 'member'
        })
      ).data;
      let result: InvitationSendResult;
      try {
        result = (await apiClient.post<InvitationSendResult>('/invitations/send', { ledgerId: activeLedgerId })).data;
      } catch {
        result = { sent: 0, failed: 1, limited: 0, expired: 0 };
      }
      if (result.sent === 0) {
        // 최초 초대 발송이 실패·한도로 완료되지 않았으면 초대중 상태로 남지 않도록 생성된 초대를 되돌림
        try {
          await apiClient.delete(`/ledgers/${activeLedgerId}/members/${created.memberId}`);
          if (!payload.personId) {
            await apiClient.delete(`/ledgers/${activeLedgerId}/outsiders/${created.memberId}`);
          }
        } catch {
          // 롤백 실패 시에도 아래 실패 알림은 그대로 노출함
        }
      }
      return { data: result };
    },
    onSuccess: async ({ data }, payload) => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] }), queryClient.invalidateQueries({ queryKey: ledgerMemberProfilesQueryKey(activeLedgerId) })]);
      if (data.sent > 0) void dialog.alert({ title: '초대 메일을 보냈어요', description: '초대 링크는 발송 후 7일 동안 유효해요.' });
      else if (data.limited > 0) void dialog.alert({ title: '초대 발송에 실패했어요', description: '발송 한도에 도달했어요. 최대 24시간 후 다시 발송 가능해요.' });
      else void dialog.alert({ title: '초대 발송에 실패했어요', description: '메일 발송을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.' });
      setInviteOpen(false);
      setInvitePerson(null);
      if (data.sent > 0 && payload.personId) setOutsiderEditor(null);
    },
    onError: async (error: unknown) => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] }), queryClient.invalidateQueries({ queryKey: ledgerMemberProfilesQueryKey(activeLedgerId) })]);
      const message = axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : '';
      if (message.includes('참여 정원')) {
        void dialog.alert({ title: '참여 정원이 가득 찼어요', description: '플랜을 확인한 뒤 다시 초대해 주세요.' });
        return;
      }
      void dialog.alert({ title: '초대하지 못했어요', description: '입력한 정보를 확인하고 다시 시도해 주세요.' });
    }
  });

  const addOutsider = useMutation({
    mutationFn: (name: string) => apiClient.post(`/ledgers/${activeLedgerId}/outsiders`, { name }),
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] }), queryClient.invalidateQueries({ queryKey: ledgerMemberProfilesQueryKey(activeLedgerId) })]);
    },
    onError: () => {
      void dialog.alert({ title: '추가하지 못했어요', description: '이름을 확인하고 다시 시도해 주세요.' });
    }
  });

  const memberAction = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role?: LedgerRole }) =>
      role
        ? apiClient.patch(`/ledgers/${activeLedgerId}/members/${memberId}`, { role: role === '소유자' ? 'owner' : role === '관리자' ? 'admin' : 'member' })
        : apiClient.delete(`/ledgers/${activeLedgerId}/members/${memberId}`),
    onSuccess: async () => {
      setMemberEditor(null);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] }), queryClient.invalidateQueries({ queryKey: ledgerMemberProfilesQueryKey(activeLedgerId) })]);
    },
    onError: () => {
      void dialog.alert({ title: '구성원을 변경하지 못했어요', description: '권한이나 연결된 자산을 확인해 주세요.' });
    }
  });

  const reorderMembers = useMutation({
    mutationFn: (memberIds: string[]) => apiClient.patch(`/ledgers/${activeLedgerId}/members/reorder`, { memberIds }),
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] }), queryClient.invalidateQueries({ queryKey: ledgerMemberProfilesQueryKey(activeLedgerId) })]);
    },
    onError: (error: unknown) => {
      const message = axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : '잠시 후 다시 시도해 주세요.';
      void dialog.alert({ title: '구성원 순서를 저장하지 못했어요', description: message });
    }
  });

  const resendInvitation = useMutation({
    mutationFn: (payload: { memberId: string; email: string }) => apiClient.post<InvitationSendResult>('/invitations/resend', { ledgerId: activeLedgerId, ...payload }),
    onSuccess: async ({ data }) => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] }), queryClient.invalidateQueries({ queryKey: ledgerMemberProfilesQueryKey(activeLedgerId) })]);
      if (data.sent > 0) void dialog.alert({ title: '초대 메일을 다시 보냈어요', description: '새 링크는 7일 동안 유효하고 이전 링크는 사용할 수 없어요.' });
      else if (data.limited > 0) void dialog.alert({ title: '초대를 다시 보내지 못했어요', description: '발송 한도에 도달했어요. 최대 24시간 후 다시 발송 가능해요.' });
      else void dialog.alert({ title: '초대를 다시 보내지 못했어요', description: '이메일 주소를 확인하고 다시 시도해 주세요.' });
      if (data.sent > 0) setMemberEditor(null);
    },
    onError: () => {
      void dialog.alert({ title: '초대를 다시 보내지 못했어요', description: '이메일 주소를 확인하고 다시 시도해 주세요.' });
    }
  });

  const saveTaxProfile = useMutation({
    mutationFn: ({ target, profile }: { target: TaxProfileSaveTarget; profile: MemberTaxProfile }) => {
      if (target.kind === 'profile') return apiClient.patch('/profile/tax', profile);
      if (target.kind === 'member') return apiClient.patch(`/ledgers/${activeLedgerId}/members/${target.id}/tax-profile`, profile);
      return apiClient.patch(`/ledgers/${activeLedgerId}/outsiders/${target.id}/tax-profile`, profile);
    },
    onSuccess: async (_response, { target, profile }) => {
      if (target.kind === 'profile') {
        queryClient.setQueryData<OnboardingTaxProfileResponseDto>(['profile', 'tax'], { profile });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['ledger-settings'] }),
          queryClient.invalidateQueries({
            predicate: (query) => Array.isArray(query.queryKey) && query.queryKey[0] === 'ledgers' && (query.queryKey[2] === 'expenses' || query.queryKey[2] === 'incomes')
          })
        ]);
      } else {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] }),
          queryClient.invalidateQueries({ queryKey: ['ledgers', activeLedgerId, 'expenses'] }),
          queryClient.invalidateQueries({ queryKey: ['ledgers', activeLedgerId, 'incomes'] })
        ]);
      }
    },
    onError: () => {
      void dialog.alert({ title: '세무 설정을 저장하지 못했어요', description: '입력한 내용을 확인하고 다시 시도해 주세요.' });
    }
  });

  const outsiderAction = useMutation({
    mutationFn: ({ personId, name, avatarColor }: { personId: string; name?: string; avatarColor?: ProfileAvatarColor }) =>
      name === undefined
        ? apiClient.delete(`/ledgers/${activeLedgerId}/outsiders/${personId}`)
        : apiClient.patch(`/ledgers/${activeLedgerId}/outsiders/${personId}`, { name, ...(avatarColor ? { avatarColor } : {}) }),
    onSuccess: async (_data, variables) => {
      if (variables.name === undefined) setOutsiderEditor(null);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] }), queryClient.invalidateQueries({ queryKey: ledgerMemberProfilesQueryKey(activeLedgerId) })]);
    },
    onError: (error: unknown) => {
      const message = axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : null;
      void dialog.alert({ title: message?.startsWith('연결된') ? '구성원을 삭제할 수 없어요' : '미참여 인물을 변경하지 못했어요', description: message ?? '다시 시도해 주세요.' });
    }
  });

  const isOwner = current?.role === 'owner';
  const canManageSettings = current?.role === 'owner' || current?.role === 'admin';
  const profileByMemberId = new Map((memberProfiles.data?.profiles ?? []).map((profile) => [profile.id, profile]));
  const uiMembers: LedgerMember[] =
    settings.members.map((member) => {
      const profile = profileByMemberId.get(member.id);
      return {
        id: member.id,
        name: profile?.name ?? '구성원',
        email: profile?.email ?? '',
        avatarColor: profile?.avatarColor as ProfileAvatarColor | undefined,
        avatarSrc: profile?.avatarSrc ?? null,
        role: member.role as LedgerRole,
        pending: member.pending,
        invitationExpired: member.invitationExpired,
        linkedPersonId: member.linkedPersonId,
        linkedPersonName: member.linkedPersonName
      };
    }) ?? [];
  const uiOutsiders: LedgerOutsider[] =
    settings.outsiders?.map((person) => ({
      id: person.id,
      name: profileByMemberId.get(person.id)?.name ?? '구성원',
      avatarColor: profileByMemberId.get(person.id)?.avatarColor as ProfileAvatarColor | undefined
    })) ?? [];
  const outsiderNameKey = outsiderName.trim().toLowerCase();
  const duplicateOutsiderName = Boolean(
    outsiderEditor &&
    outsiderNameKey &&
    (uiOutsiders.some((person) => person.id !== outsiderEditor.id && person.name.trim().toLowerCase() === outsiderNameKey) ||
      uiMembers.some((member) => member.name.trim().toLowerCase() === outsiderNameKey))
  );
  const savedTaxProfilesByKey = Object.fromEntries([
    ...(settings.members ?? []).filter((member) => member.taxProfile).map((member) => [member.id, { businesses: [], ...(member.taxProfile as object) }]),
    ...(settings.outsiders ?? []).filter((person) => person.taxProfile).map((person) => [`outsider:${person.id}`, { businesses: [], ...(person.taxProfile as object) }])
  ]) as Record<string, MemberTaxProfile>;
  const taxProfilesByKey = current && personalTaxProfile.data?.profile ? { ...savedTaxProfilesByKey, [current.memberId]: personalTaxProfile.data.profile as MemberTaxProfile } : savedTaxProfilesByKey;
  const memberEditorTaxProfile = memberEditor
    ? memberEditor.id === current?.memberId
      ? ((personalTaxProfile.data?.profile as MemberTaxProfile | null) ?? EMPTY_TAX_PROFILE)
      : (taxProfilesByKey[memberEditor.id] ?? EMPTY_TAX_PROFILE)
    : EMPTY_TAX_PROFILE;
  const outsiderEditorTaxProfile = outsiderEditor ? (taxProfilesByKey[`outsider:${outsiderEditor.id}`] ?? EMPTY_TAX_PROFILE) : EMPTY_TAX_PROFILE;
  const persistMemberTaxProfile = (next: MemberTaxProfile) => {
    if (!memberEditor) return;
    if (memberEditor.id === current?.memberId) {
      saveTaxProfile.mutate({ target: { kind: 'profile' }, profile: next });
    } else if (memberEditor.pending) {
      saveTaxProfile.mutate({ target: { kind: 'member', id: memberEditor.id }, profile: next });
    }
  };
  const persistOutsiderTaxProfile = (next: MemberTaxProfile) => {
    if (outsiderEditor) saveTaxProfile.mutate({ target: { kind: 'outsider', id: outsiderEditor.id }, profile: next });
  };
  const confirmDelete = async () => {
    const plan = queryClient.getQueryData<LedgerPlanDto>(ledgerPlanQueryKey(activeLedgerId));
    const isTrialLedger = plan?.status === 'trial';
    const expectedPhrase = `${current.name} 삭제`;
    const confirmedPhrase = await dialog.prompt({
      title: '가계부를 삭제할까요?',
      description: `확인을 위해 아래에 '${expectedPhrase}'를 입력해 주세요.`,
      notice: isTrialLedger
        ? ['이용권을 사용 중인 가계부를 삭제해도 사용한 이용권은 복구되지 않아요.', '삭제한 가계부는 30일 이내에 복구를 요청할 수 있어요.']
        : '삭제한 가계부는 30일 이내에 복구를 요청할 수 있어요.',
      label: '삭제 확인 문구',
      placeholder: expectedPhrase,
      confirmText: '삭제',
      variant: 'destructive',
      validate: (value) => (value.trim() === expectedPhrase ? null : `'${expectedPhrase}'를 정확히 입력해 주세요.`)
    });
    if (confirmedPhrase !== null) {
      deleteLedger.mutate(current.name);
    }
  };
  const confirmLeave = async () => {
    const confirmed = await dialog.confirm({
      title: '가계부에서 나갈까요?',
      description: `'${current.name}' 가계부에서 나가면 다시 초대를 받아야 참여할 수 있어요.`,
      confirmText: '나가기',
      variant: 'destructive'
    });
    if (confirmed) {
      leaveLedger.mutate(current.name);
    }
  };
  const toggleTax = (checked: boolean | string) => {
    const nextEnabled = checked === true;
    saveBasic.mutate(
      { name: current.name, icon: resolveIconKey(current.icon), taxEnabled: nextEnabled },
      {
        onSuccess: async () => {
          if (!nextEnabled) return;
          const personalProfile =
            personalTaxProfile.data?.profile ??
            (
              await queryClient.fetchQuery({
                queryKey: ['profile', 'tax'],
                queryFn: async () => (await apiClient.get<OnboardingTaxProfileResponseDto>('/profile/tax')).data
              })
            ).profile;
          const hasUnsetMember =
            !((personalProfile as MemberTaxProfile | null)?.taxStatus ?? savedTaxProfilesByKey[current.memberId]?.taxStatus) ||
            uiMembers.some((member) => member.pending && !savedTaxProfilesByKey[member.id]?.taxStatus) ||
            uiOutsiders.some((person) => !savedTaxProfilesByKey[`outsider:${person.id}`]?.taxStatus);
          if (!hasUnsetMember) return;
          void dialog
            .alert({
              title: '구성원별 세무 기록을 설정해 주세요',
              description: '아래 참여 구성원·미참여 구성원 관리에서 근로자·부양가족·사업자 여부를 등록하면 알맞은 세무 항목이 열려요.'
            })
            .then(() => {
              membersSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
        }
      }
    );
  };

  useAssistantReview(
    memberProfiles.data ? activeLedgerId : undefined,
    [
      'ledgerEdit',
      'ledgerDelete',
      'ledgerLeave',
      'taxToggle',
      'aiPersonal',
      'aiShared',
      'invite',
      'reinvite',
      'memberRole',
      'transferOwner',
      'memberRemove',
      'memberTax',
      'outsiderCreate',
      'outsiderEdit',
      'outsiderDelete',
      'outsiderTax'
    ],
    async ({ kind, targetId, value, field, inviteEmail }) => {
      if (kind === 'ledgerDelete') return confirmDelete();
      if (kind === 'ledgerLeave') return confirmLeave();
      if (kind === 'ledgerEdit') {
        setProposedName(field === 'name' && value ? value : undefined);
        return setEditBasicOpen(true);
      }
      if (kind === 'taxToggle') {
        const next = value === 'true' ? true : value === 'false' ? false : null;
        if (next === null || next === current.taxEnabled) return;
        if (await dialog.confirm({ title: next ? '세무 기록을 켤까요?' : '세무 기록을 끌까요?', confirmText: '변경' })) toggleTax(next);
        return;
      }
      if (kind === 'aiPersonal' || kind === 'aiShared') {
        setRuleAddition(value ? { scope: kind === 'aiPersonal' ? 'personal' : 'shared', text: value } : undefined);
        return setRulesOpen(true);
      }
      if (kind === 'invite' || kind === 'outsiderCreate') {
        setMemberProposal({ kind, name: value ?? undefined, email: inviteEmail ?? undefined });
        if (kind === 'outsiderCreate') return setOutsiderOpen(true);
        setInvitePerson(null);
        setInviteOpen(true);
        return;
      }
      const person = uiOutsiders.find((row) => row.id === targetId);
      if (person) {
        if (kind === 'outsiderDelete') {
          if (canManageSettings && (await confirmOutsiderRemoval(person))) outsiderAction.mutate({ personId: person.id });
          return;
        }
        setMemberProposal(kind === 'outsiderEdit' ? { kind } : undefined);
        setOutsiderEditor(person);
        setOutsiderName(kind === 'outsiderEdit' && value ? value : person.name);
        setOutsiderAvatarColor(parseProfileAvatarColor(person.avatarColor));
        return;
      }
      const member = uiMembers.find((row) => row.id === targetId);
      if (member) {
        if (kind === 'memberRemove') {
          if (canManageSettings && member.id !== current.memberId && member.role !== '소유자' && (member.pending || member.role !== '관리자' || isOwner) && (await confirmMemberRemoval(member)))
            memberAction.mutate({ memberId: member.id });
          return;
        }
        if (kind === 'transferOwner') {
          if (isOwner && !member.pending && member.id !== current.memberId && (await confirmOwnershipTransfer(member))) memberAction.mutate({ memberId: member.id, role: '소유자' });
          return;
        }
        setMemberProposal(kind === 'reinvite' ? { kind } : undefined);
        setMemberEditor(member);
        setMemberEmail(member.email);
        setMemberEmailInvalid(false);
        setMemberRole(kind === 'memberRole' && (value === '관리자' || value === '구성원') ? value : member.role);
      }
    }
  );

  const showBasic = section === 'basic';
  const showPlan = section === 'plan';
  const showMembers = section === 'members';
  const planLabel = planQuery.data?.plan === 'family' ? '패밀리' : planQuery.data?.plan === 'plus' ? '플러스' : planQuery.data?.plan === 'basic' ? '베이직' : '무료';

  return (
    <>
      <div className="space-y-4">
        {showBasic ? (
          <>
            <section aria-label="가계부 관리 메뉴 이동" className="grid grid-cols-2 gap-2 md:gap-3">
              <Link
                href="/settings/members"
                className="group flex min-w-0 items-center justify-between gap-2.5 rounded-xl border border-income/20 bg-linear-to-b from-income-tint/35 to-card p-3 text-left transition-colors hover:border-income/45 hover:from-income-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary md:p-3.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-income-tint text-income ring-1 ring-inset ring-income/15 md:size-9">
                    <Users aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <span className="truncate text-xs font-bold text-foreground md:text-sm">구성원</span>
                    <span className="truncate text-[11px] font-semibold text-income tabular-nums md:text-xs">{uiMembers.length + uiOutsiders.length}명</span>
                  </div>
                </div>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-income" />
              </Link>

              <Link
                href="/settings/plan"
                className="group flex min-w-0 items-center justify-between gap-2.5 rounded-xl border border-primary/20 bg-linear-to-b from-primary-tint/35 to-card p-3 text-left transition-colors hover:border-primary/45 hover:from-primary-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary md:p-3.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary ring-1 ring-inset ring-primary/15 md:size-9">
                    <Crown aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <span className="truncate text-xs font-bold text-foreground md:text-sm">플랜</span>
                    <span className="truncate text-[11px] font-semibold text-primary md:text-xs">{planLabel}</span>
                  </div>
                </div>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </Link>
            </section>

            <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-base font-bold">기본 정보</h2>
            {canManageSettings ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setProposedName(undefined);
                  setEditBasicOpen(true);
                }}
              >
                수정
              </Button>
            ) : null}
          </div>
          <dl className="divide-y divide-border text-sm">
            <div className="flex min-h-12 items-center justify-between gap-4 py-2">
              <dt className="text-muted-foreground">가계부 이름</dt>
              <dd className="flex min-w-0 items-center gap-1.5 font-semibold">
                <LedgerIcon iconKey={resolveIconKey(current.icon)} className="size-4 shrink-0 text-primary" />
                <span className="truncate">{current.name}</span>
              </dd>
            </div>
            <div className="flex min-h-12 items-center justify-between gap-4 py-2">
              <dt className="text-muted-foreground">소유자</dt>
              <dd className="flex min-w-0 items-center font-semibold">
                {(() => {
                  const ownerMember = uiMembers.find((member) => member.role === '소유자');
                  return ownerMember ? <MemberAvatar ledgerId={activeLedgerId} memberId={ownerMember.id} size="sm" variant="default" /> : '—';
                })()}
              </dd>
            </div>
            <div className="flex min-h-12 items-center justify-between gap-4 py-2">
              <dt className="text-muted-foreground">생성일</dt>
              <dd className="font-semibold tabular-nums">
                {(() => {
                  const parsed = new Date(current.createdAt);
                  return Number.isNaN(parsed.getTime()) ? '—' : new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }).format(parsed);
                })()}
              </dd>
            </div>
            <div className="flex min-h-12 items-center justify-between gap-4 py-2">
              <dt className="shrink-0 text-muted-foreground">장부 시작월</dt>
              <dd className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-right">
                {current.firstMonth ? (
                  <Button asChild variant="link" size="sm" className="h-auto min-h-0 px-0 py-0 text-sm tabular-nums">
                    <Link href={{ pathname: '/settlement/monthly', query: { month: current.firstMonth } }}>
                      <ExternalLink aria-hidden="true" className="size-3.5" />
                      {current.firstMonth.slice(0, 4)}년 {Number(current.firstMonth.slice(5))}월
                    </Link>
                  </Button>
                ) : (
                  <span className="text-muted-foreground">생성된 월 없음</span>
                )}
              </dd>
            </div>
            <div className="flex min-h-12 items-center justify-between gap-4 py-2">
              <dt className="text-muted-foreground">기준 통화</dt>
              <dd className="font-semibold">원 (KRW)</dd>
            </div>
            <div className="flex min-h-12 items-center justify-between gap-4 py-2">
              <dt className="flex items-center gap-1 text-muted-foreground">
                <span>AI 비서 꿀이 규칙</span>
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label="AI 비서 꿀이 규칙 안내"
                      className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <CircleHelp aria-hidden="true" className="size-3.5" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed text-foreground break-keep">
                    AI 비서 꿀이가 이 가계부에서 거래를 분석·분류할 때 따르는 공통 규칙과 내 규칙을 설정해요.
                  </PopoverContent>
                </Popover>
              </dt>
              <dd>
                <Button type="button" variant="outline" size="sm" aria-label="AI 비서 꿀이 규칙 설정" onClick={() => setRulesOpen(true)}>
                  설정
                </Button>
              </dd>
            </div>
            <div className="flex min-h-12 items-center justify-between gap-4 py-2">
              <dt className="flex items-center gap-1 text-muted-foreground">
                <span>세무정보 기록하기</span>
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label="세무정보 기록하기 안내"
                      className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <CircleHelp aria-hidden="true" className="size-3.5" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed text-foreground break-keep">
                    추후 업데이트 예정인 연말정산·종합소득세 신고 기능에서 활용할 정보를 미리 기록해 둘 수 있어요.
                  </PopoverContent>
                </Popover>
              </dt>
              <dd className="shrink-0">
                <Switch
                  aria-label="세무정보 기록하기"
                  wrapperClassName="min-h-0 min-w-0"
                  checked={current.taxEnabled}
                  disabled={!isOwner || saveBasic.isPending}
                  onCheckedChange={toggleTax}
                />
              </dd>
            </div>
          </dl>
        </section>
          </>
        ) : null}
        {showPlan ? <LedgerPlanSection ledgerId={activeLedgerId} members={uiMembers} isOwner={isOwner} /> : null}
        {showMembers ? (
          <LedgerMembersSection
            ledgerId={activeLedgerId}
            sectionRef={membersSectionRef}
            members={uiMembers}
            outsiders={uiOutsiders}
            taxEnabled={current.taxEnabled}
            taxProfilesByKey={taxProfilesByKey}
            currentUserId={current.memberId}
            canManageSettings={canManageSettings}
            onOpenInvite={() => openInviteDialog(null)}
            onOpenAddOutsider={() => {
              setMemberProposal(undefined);
              setOutsiderOpen(true);
            }}
            onManageMember={(member) => {
              setMemberProposal(undefined);
              setMemberEditor(member);
              setMemberRole(member.role);
              setMemberEmail(member.email);
              setMemberEmailInvalid(false);
            }}
            onManageOutsider={(person) => {
              setMemberProposal(undefined);
              setOutsiderEditor(person);
              setOutsiderName(person.name);
              setOutsiderAvatarColor(parseProfileAvatarColor(person.avatarColor));
            }}
            onReorderMembers={async (memberIds) => {
              await reorderMembers.mutateAsync(memberIds);
            }}
            reorderingMembers={reorderMembers.isPending}
          />
        ) : null}
        {showBasic ? (
          isOwner ? (
            <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold">가계부 삭제</h2>
                <Button type="button" variant="outline" size="sm" className="text-destructive" disabled={deleteLedger.isPending} onClick={confirmDelete}>
                  {deleteLedger.isPending ? '삭제 중…' : '삭제'}
                </Button>
              </div>
            </section>
          ) : (
            <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold">가계부 나가기</h2>
                <Button type="button" variant="outline" size="sm" className="text-destructive" disabled={leaveLedger.isPending} onClick={confirmLeave}>
                  {leaveLedger.isPending ? '나가는 중…' : '나가기'}
                </Button>
              </div>
            </section>
          )
        ) : null}
      </div>

      {rulesOpen ? (
        <AiRulesOverlay
          addition={ruleAddition}
          key={current.memberId}
          ledgerId={activeLedgerId}
          memberId={current.memberId}
          canManage={canManageSettings}
          onClose={() => {
            setRulesOpen(false);
            setRuleAddition(undefined);
          }}
        />
      ) : null}
      <LedgerBasicEditOverlay
        open={editBasicOpen}
        proposedName={proposedName}
        onOpenChange={(open) => {
          setEditBasicOpen(open);
          if (!open) setProposedName(undefined);
        }}
        initialName={current.name}
        initialIconKey={resolveIconKey(current.icon)}
        saving={saveBasic.isPending}
        onSubmit={(values) => {
          if (values.name.trim() === current.name && values.iconKey === resolveIconKey(current.icon)) return;
          saveBasic.mutate({
            name: values.name,
            icon: values.iconKey,
            taxEnabled: current.taxEnabled
          });
        }}
      />

      <MemberInviteDialog
        initialName={memberProposal?.kind === 'invite' ? memberProposal.name : undefined}
        initialEmail={memberProposal?.kind === 'invite' ? memberProposal.email : undefined}
        open={inviteOpen}
        pending={addInvite.isPending}
        existingPerson={invitePerson}
        existingNames={[...uiMembers.map((member) => member.name), ...uiOutsiders.map((person) => person.name)]}
        onOpenChange={(open) => {
          if (addInvite.isPending) return;
          setInviteOpen(open);
          if (!open) setInvitePerson(null);
        }}
        onInvite={(payload) => addInvite.mutate(payload)}
      />
      <OutsiderAddDialog
        initialName={memberProposal?.kind === 'outsiderCreate' ? memberProposal.name : undefined}
        open={outsiderOpen}
        onOpenChange={setOutsiderOpen}
        existingNames={[...uiMembers.map((member) => member.name), ...uiOutsiders.map((person) => person.name)]}
        onAdd={(name) => addOutsider.mutate(name)}
      />
      <LedgerMemberEditOverlay
        key={memberEditor?.id ?? 'member-closed'}
        startResending={memberProposal?.kind === 'reinvite' && Boolean(memberEditor?.pending) && canManageSettings}
        memberEditor={memberEditor ? (uiMembers.find((member) => member.id === memberEditor.id) ?? memberEditor) : null}
        currentMemberId={current.memberId}
        taxEnabled={current.taxEnabled}
        canManageSettings={canManageSettings}
        isOwner={isOwner}
        personalTaxLoading={personalTaxProfile.isPending}
        memberEditorTaxProfile={memberEditorTaxProfile}
        memberRole={memberRole}
        onMemberRoleChange={setMemberRole}
        memberEmail={memberEmail}
        onMemberEmailChange={setMemberEmail}
        memberEmailInvalid={memberEmailInvalid}
        onClearMemberEmailInvalid={() => setMemberEmailInvalid(false)}
        onPersistTaxProfile={persistMemberTaxProfile}
        onMemberAction={(input) => {
          if (input.role && memberEditor?.role === input.role) return;
          memberAction.mutate(input);
        }}
        memberActionPending={memberAction.isPending}
        onResendInvitation={(input) => resendInvitation.mutate(input)}
        resendPending={resendInvitation.isPending}
        onClose={() => setMemberEditor(null)}
      />

      <LedgerOutsiderEditOverlay
        key={outsiderEditor?.id ?? 'outsider-closed'}
        startEditing={memberProposal?.kind === 'outsiderEdit' && Boolean(outsiderEditor)}
        outsiderEditor={outsiderEditor ? (uiOutsiders.find((person) => person.id === outsiderEditor.id) ?? outsiderEditor) : null}
        outsiderName={outsiderName}
        onOutsiderNameChange={setOutsiderName}
        outsiderAvatarColor={outsiderAvatarColor}
        onOutsiderAvatarColorChange={setOutsiderAvatarColor}
        duplicateOutsiderName={duplicateOutsiderName}
        taxEnabled={current.taxEnabled}
        outsiderEditorTaxProfile={outsiderEditorTaxProfile}
        onPersistTaxProfile={persistOutsiderTaxProfile}
        onInviteOutsider={(person) => openInviteDialog(person)}
        onOutsiderAction={(input) => outsiderAction.mutateAsync(input)}
        outsiderActionPending={outsiderAction.isPending}
        onClose={() => setOutsiderEditor(null)}
      />
    </>
  );
};
