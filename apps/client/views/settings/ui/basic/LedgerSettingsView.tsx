'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle, dialog } from '@repo/ui-composition';
import { Badge, Button, Checkbox, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState } from 'react';

import { resolveIconKey, useSettingsData } from '../shared/SettingsFrame';

import { LedgerIcon, LedgerIconPicker, type LedgerIconKey } from '@/entities/ledger';
import type { LedgerMember, LedgerOutsider, LedgerRole, MemberBusinessRecord, MemberTaxProfile, LedgerTaxStatus } from '@/entities/ledger';
import { LedgerMembersSection, MemberInviteDialog, MemberTaxFields, OutsiderAddDialog, useMemberBusinessSubView } from '@/features/ledger-members';
import { LedgerPlanSection } from '@/features/ledger-plan';
import { apiClient } from '@/shared/api';
import type { LedgerSettingsResponseDto, OnboardingTaxProfileResponseDto, ProfileSettingsDto, UpdateLedgerBasicSettingsRequest } from '@/shared/types';

type BasicSettings = Pick<UpdateLedgerBasicSettingsRequest, 'name' | 'taxEnabled'> & { icon: LedgerIconKey };
type TaxProfileSaveTarget = { kind: 'profile' } | { kind: 'member' | 'outsider'; id: string };
type InvitationSendResult = { sent: number; failed: number; limited: number; expired: number };
const EMPTY_TAX_PROFILE: MemberTaxProfile = { businesses: [] };

export const LedgerSettingsView = () => {
  const { settings, ledgers, selectLedger: setSelectedLedgerId } = useSettingsData();
  const router = useRouter();
  const queryClient = useQueryClient();
  const activeLedgerId = settings.ledger.id;
  const personalTaxProfile = useQuery({
    queryKey: ['onboarding', 'tax-profile'],
    enabled: settings.ledger.taxEnabled,
    queryFn: async () => (await apiClient.get<OnboardingTaxProfileResponseDto>('/onboarding/tax-profile')).data
  });
  const membersSectionRef = useRef<HTMLElement>(null);
  const [editBasicOpen, setEditBasicOpen] = useState(false);
  const [memberEditor, setMemberEditor] = useState<LedgerMember | null>(null);
  const [memberRole, setMemberRole] = useState<LedgerRole>('구성원');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberEmailInvalid, setMemberEmailInvalid] = useState(false);
  const [outsiderEditor, setOutsiderEditor] = useState<LedgerOutsider | null>(null);
  const [outsiderName, setOutsiderName] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitePerson, setInvitePerson] = useState<LedgerOutsider | null>(null);
  const [outsiderOpen, setOutsiderOpen] = useState(false);
  const current = settings.ledger;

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

  const deleteLedger = useMutation({
    mutationFn: async (deletedName: string) => {
      await apiClient.delete(`/ledgers/${activeLedgerId}`);
      return deletedName;
    },
    onSuccess: async (deletedName) => {
      const deletedId = activeLedgerId;
      const remaining = ledgers.filter((ledger) => ledger.id !== deletedId);
      queryClient.setQueryData<ProfileSettingsDto>(['profile'], (previous) =>
        previous
          ? {
              ...previous,
              ledgers: previous.ledgers.filter((ledger) => ledger.id !== deletedId),
              defaultLedgerId: previous.defaultLedgerId === deletedId ? (remaining[0]?.id ?? null) : previous.defaultLedgerId
            }
          : previous
      );
      queryClient.removeQueries({ queryKey: ['ledger-settings', deletedId] });
      setEditBasicOpen(false);
      setSelectedLedgerId(remaining[0]?.id ?? null);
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

  const addInvite = useMutation({
    mutationFn: async (payload: { name: string; email: string; role: LedgerRole; personId?: string }) => {
      await apiClient.post(`/ledgers/${activeLedgerId}/members`, {
        ...payload,
        role: payload.role === '관리자' ? 'admin' : 'member'
      });
      try {
        return await apiClient.post<InvitationSendResult>('/invitations/send', { ledgerId: activeLedgerId });
      } catch {
        return { data: { sent: 0, failed: 1, limited: 0, expired: 0 } };
      }
    },
    onSuccess: async ({ data }, payload) => {
      await queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] });
      if (data.sent > 0) void dialog.alert({ title: '초대 메일을 보냈어요' });
      else if (data.limited > 0) void dialog.alert({ title: '초대를 추가했어요', description: '발송 한도에 도달했어요. 초대 상태에서 다시 시도해 주세요.' });
      else void dialog.alert({ title: '초대를 추가했어요', description: '메일 발송을 완료하지 못했어요. 초대 상태에서 다시 시도해 주세요.' });
      setInviteOpen(false);
      setInvitePerson(null);
      if (payload.personId) setOutsiderEditor(null);
    },
    onError: async (error: unknown) => {
      await queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] });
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
      await queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] });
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
      await queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] });
    },
    onError: () => {
      void dialog.alert({ title: '구성원을 변경하지 못했어요', description: '권한이나 연결된 자산을 확인해 주세요.' });
    }
  });

  const resendInvitation = useMutation({
    mutationFn: (payload: { memberId: string; email: string }) => apiClient.post<InvitationSendResult>('/invitations/resend', { ledgerId: activeLedgerId, ...payload }),
    onSuccess: async ({ data }) => {
      await queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] });
      if (data.sent > 0) void dialog.alert({ title: '초대 메일을 다시 보냈어요', description: '새 링크는 7일 동안 유효하고 이전 링크는 사용할 수 없어요.' });
      else if (data.limited > 0) void dialog.alert({ title: '초대를 다시 보내지 못했어요', description: '발송 한도에 도달했어요. 잠시 후 다시 시도해 주세요.' });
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
        queryClient.setQueryData<OnboardingTaxProfileResponseDto>(['onboarding', 'tax-profile'], { profile });
      } else {
        await queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] });
      }
    },
    onError: () => {
      void dialog.alert({ title: '세무 설정을 저장하지 못했어요', description: '입력한 내용을 확인하고 다시 시도해 주세요.' });
    }
  });

  const outsiderAction = useMutation({
    mutationFn: ({ personId, name }: { personId: string; name?: string }) =>
      name === undefined ? apiClient.delete(`/ledgers/${activeLedgerId}/outsiders/${personId}`) : apiClient.patch(`/ledgers/${activeLedgerId}/outsiders/${personId}`, { name }),
    onSuccess: async () => {
      setOutsiderEditor(null);
      await queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] });
    },
    onError: (error: unknown) => {
      const message = axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : null;
      void dialog.alert({ title: message?.startsWith('연결된') ? '구성원을 삭제할 수 없어요' : '미참여 인물을 변경하지 못했어요', description: message ?? '다시 시도해 주세요.' });
    }
  });

  const isOwner = current?.role === 'owner';
  const canManageSettings = current?.role === 'owner' || current?.role === 'admin';
  const uiMembers: LedgerMember[] =
    settings.members.map((member) => ({
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role as LedgerRole,
      pending: member.pending,
      invitationExpired: member.invitationExpired,
      linkedPersonId: member.linkedPersonId,
      linkedPersonName: member.linkedPersonName
    })) ?? [];
  const uiOutsiders: LedgerOutsider[] = settings.outsiders ?? [];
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
  const memberTaxSubView = useMemberBusinessSubView({
    taxProfile: memberEditorTaxProfile,
    onSaveBusiness: (business: MemberBusinessRecord) =>
      persistMemberTaxProfile({
        ...memberEditorTaxProfile,
        businesses: memberEditorTaxProfile.businesses.some((item) => item.id === business.id)
          ? memberEditorTaxProfile.businesses.map((item) => (item.id === business.id ? business : item))
          : [...memberEditorTaxProfile.businesses, business]
      }),
    onDeleteBusiness: (businessId) => persistMemberTaxProfile({ ...memberEditorTaxProfile, businesses: memberEditorTaxProfile.businesses.filter((item) => item.id !== businessId) })
  });
  const outsiderTaxSubView = useMemberBusinessSubView({
    taxProfile: outsiderEditorTaxProfile,
    onSaveBusiness: (business: MemberBusinessRecord) =>
      persistOutsiderTaxProfile({
        ...outsiderEditorTaxProfile,
        businesses: outsiderEditorTaxProfile.businesses.some((item) => item.id === business.id)
          ? outsiderEditorTaxProfile.businesses.map((item) => (item.id === business.id ? business : item))
          : [...outsiderEditorTaxProfile.businesses, business]
      }),
    onDeleteBusiness: (businessId) => persistOutsiderTaxProfile({ ...outsiderEditorTaxProfile, businesses: outsiderEditorTaxProfile.businesses.filter((item) => item.id !== businessId) })
  });

  return (
    <>
      <div className="space-y-4">
        <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-base font-bold">기본 정보</h2>
            {isOwner ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setEditBasicOpen(true)}>
                수정
              </Button>
            ) : null}
          </div>
          <dl className="divide-y divide-border text-sm">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-muted-foreground">가계부 이름</dt>
              <dd className="flex min-w-0 items-center gap-1.5 font-semibold">
                <LedgerIcon iconKey={resolveIconKey(current.icon)} className="size-4 shrink-0 text-primary" />
                <span className="truncate">{current.name}</span>
              </dd>
            </div>
          </dl>
          <div className="mt-2 border-t border-border pt-3">
            <Checkbox
              label="세무정보 기록하기"
              description="추후 업데이트 예정인 연말정산·종합소득세 신고 기능에서 활용할 정보를 미리 기록해 둘 수 있어요."
              checked={current.taxEnabled}
              disabled={!isOwner || saveBasic.isPending}
              onCheckedChange={(checked) => {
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
                            queryKey: ['onboarding', 'tax-profile'],
                            queryFn: async () => (await apiClient.get<OnboardingTaxProfileResponseDto>('/onboarding/tax-profile')).data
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
              }}
            />
          </div>
        </section>
        <LedgerPlanSection ledgerId={activeLedgerId} members={uiMembers} isOwner={isOwner} />
        <LedgerMembersSection
          sectionRef={membersSectionRef}
          members={uiMembers}
          outsiders={uiOutsiders}
          taxEnabled={current.taxEnabled}
          taxProfilesByKey={taxProfilesByKey}
          currentUserId={current.memberId}
          canManageSettings={canManageSettings}
          onOpenInvite={() => {
            setInvitePerson(null);
            setInviteOpen(true);
          }}
          onOpenAddOutsider={() => setOutsiderOpen(true)}
          onManageMember={(member) => {
            setMemberEditor(member);
            setMemberRole(member.role);
            setMemberEmail(member.email);
            setMemberEmailInvalid(false);
          }}
          onManageOutsider={(person) => {
            setOutsiderEditor(person);
            setOutsiderName(person.name);
          }}
        />
        {isOwner ? (
          <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold">가계부 삭제</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-destructive"
                disabled={deleteLedger.isPending}
                onClick={async () => {
                  const expectedPhrase = `${current.name} 삭제`;
                  const confirmedPhrase = await dialog.prompt({
                    title: '가계부를 삭제할까요?',
                    description: `확인을 위해 아래에 '${expectedPhrase}'를 입력해 주세요.`,
                    notice: '삭제한 가계부는 30일 이내에 복구를 요청할 수 있어요.',
                    label: '삭제 확인 문구',
                    placeholder: expectedPhrase,
                    confirmText: '삭제',
                    variant: 'destructive',
                    validate: (value) => (value.trim() === expectedPhrase ? null : `'${expectedPhrase}'를 정확히 입력해 주세요.`)
                  });
                  if (confirmedPhrase !== null) {
                    deleteLedger.mutate(current.name);
                  }
                }}
              >
                {deleteLedger.isPending ? '삭제 중…' : '삭제'}
              </Button>
            </div>
          </section>
        ) : null}
      </div>

      <LedgerBasicEditOverlay
        open={editBasicOpen}
        onOpenChange={setEditBasicOpen}
        initialName={current.name}
        initialIconKey={resolveIconKey(current.icon)}
        saving={saveBasic.isPending}
        onSubmit={(values) => {
          saveBasic.mutate({
            name: values.name,
            icon: values.iconKey,
            taxEnabled: current.taxEnabled
          });
        }}
      />

      <MemberInviteDialog
        open={inviteOpen}
        existingPerson={invitePerson}
        existingNames={[...uiMembers.map((member) => member.name), ...uiOutsiders.map((person) => person.name)]}
        onOpenChange={(open) => {
          setInviteOpen(open);
          if (!open) setInvitePerson(null);
        }}
        onInvite={(payload) => addInvite.mutate(payload)}
      />
      <OutsiderAddDialog
        open={outsiderOpen}
        onOpenChange={setOutsiderOpen}
        existingNames={[...uiMembers.map((member) => member.name), ...uiOutsiders.map((person) => person.name)]}
        onAdd={(name) => addOutsider.mutate(name)}
      />
      <ResponsiveOverlay
        open={Boolean(memberEditor)}
        onOpenChange={(open) => {
          if (!open) {
            memberTaxSubView.reset();
            setMemberEditor(null);
          }
        }}
      >
        {memberEditor ? (
          <ResponsiveOverlayContent aria-describedby={undefined}>
            <ResponsiveOverlayHeader>
              <ResponsiveOverlayTitle>{memberTaxSubView.editing ? memberTaxSubView.titleContent : `${memberEditor.name} 관리`}</ResponsiveOverlayTitle>
            </ResponsiveOverlayHeader>
            <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
              {memberTaxSubView.editing ? (
                memberTaxSubView.bodyContent
              ) : (
                <>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    {memberEditor.pending ? (
                      <>
                        <Badge variant="warning">{memberEditor.invitationExpired ? '초대 만료' : '초대중'}</Badge>
                        <span className="truncate">{memberEditor.email || '이메일 확인 필요'}</span>
                      </>
                    ) : (
                      <span>가계부 구성원</span>
                    )}
                  </div>
                  {memberEditor.pending && canManageSettings ? (
                    <div className="space-y-1.5">
                      <label className="text-sm font-semibold" htmlFor="resend-member-email">
                        초대 이메일
                      </label>
                      <Input
                        id="resend-member-email"
                        type="email"
                        value={memberEmail}
                        invalid={memberEmailInvalid}
                        placeholder="이메일 주소를 입력해 주세요"
                        onChange={(event) => {
                          setMemberEmail(event.target.value);
                          setMemberEmailInvalid(false);
                        }}
                      />
                      <p className="text-xs text-muted-foreground">새 초대 링크는 발송 후 7일 동안 유효해요.</p>
                    </div>
                  ) : null}
                  {canManageSettings && memberEditor.id !== current.memberId && memberEditor.role !== '소유자' ? (
                    <div className="space-y-1.5">
                      <span className="text-sm font-semibold">권한</span>
                      <Select value={memberRole} onValueChange={(value) => setMemberRole(value as LedgerRole)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="구성원">구성원</SelectItem>
                          <SelectItem value="관리자">관리자</SelectItem>
                          {isOwner && !memberEditor.pending ? <SelectItem value="소유자">소유자</SelectItem> : null}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                  {current.taxEnabled && (memberEditor.id === current.memberId || (canManageSettings && memberEditor.pending)) ? (
                    personalTaxProfile.isPending && memberEditor.id === current.memberId ? (
                      <p className="text-sm text-muted-foreground">세무 설정을 불러오는 중이에요.</p>
                    ) : (
                      <MemberTaxFields
                        taxProfile={memberEditorTaxProfile}
                        onTaxStatusChange={(taxStatus: LedgerTaxStatus) => persistMemberTaxProfile({ ...memberEditorTaxProfile, taxStatus })}
                        onAddBusiness={memberTaxSubView.openAdd}
                        onEditBusiness={memberTaxSubView.openEdit}
                      />
                    )
                  ) : null}
                  {current.taxEnabled && !memberEditor.pending && memberEditor.id !== current.memberId ? (
                    <p className="text-xs text-muted-foreground">참여 구성원의 세무 설정은 본인이 내 정보에서 관리해요.</p>
                  ) : null}
                </>
              )}
            </ResponsiveOverlayBody>
            <ResponsiveOverlayFooter sheetClassName="flex-wrap">
              {memberTaxSubView.editing ? (
                memberTaxSubView.footerContent
              ) : (
                <>
                  {canManageSettings && memberEditor.pending ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="mr-auto text-destructive"
                      onClick={async () => {
                        const confirmed = await dialog.confirm({
                          title: `${memberEditor.name}님 초대를 취소할까요?`,
                          description: '초대는 취소되지만 미참여 구성원과 연결된 기록은 유지돼요.',
                          confirmText: '초대 취소',
                          variant: 'destructive'
                        });
                        if (confirmed) memberAction.mutate({ memberId: memberEditor.id });
                      }}
                    >
                      초대 취소
                    </Button>
                  ) : null}
                  {!memberEditor.pending && canManageSettings && memberEditor.id !== current.memberId && memberEditor.role !== '소유자' && (memberEditor.role !== '관리자' || isOwner) ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="mr-auto text-destructive"
                      onClick={async () => {
                        const confirmed = await dialog.confirm({
                          title: `${memberEditor.name}님을 내보낼까요?`,
                          description: '가계부 접근은 종료되며 기존 금융 기록은 유지돼요.',
                          confirmText: '내보내기',
                          variant: 'destructive'
                        });
                        if (confirmed) memberAction.mutate({ memberId: memberEditor.id });
                      }}
                    >
                      내보내기
                    </Button>
                  ) : null}
                  {memberEditor.pending && canManageSettings ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={resendInvitation.isPending}
                      onClick={() => {
                        const email = memberEmail.trim();
                        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                          setMemberEmailInvalid(true);
                          void dialog.alert({ title: '이메일을 확인해 주세요' });
                          return;
                        }
                        resendInvitation.mutate({ memberId: memberEditor.id, email });
                      }}
                    >
                      {resendInvitation.isPending ? '발송 중…' : '다시 발송'}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      memberTaxSubView.reset();
                      setMemberEditor(null);
                    }}
                  >
                    닫기
                  </Button>
                  {canManageSettings && memberEditor.id !== current.memberId && memberEditor.role !== '소유자' ? (
                    <Button
                      type="button"
                      disabled={memberAction.isPending || memberRole === memberEditor.role}
                      onClick={async () => {
                        if (memberRole === '소유자') {
                          const confirmed = await dialog.confirm({
                            title: '소유권을 이전할까요?',
                            description: `${memberEditor.name}님이 새 소유자가 되고, 내 역할은 관리자로 변경돼요.`,
                            confirmText: '소유권 이전'
                          });
                          if (!confirmed) return;
                        }
                        memberAction.mutate({ memberId: memberEditor.id, role: memberRole });
                      }}
                    >
                      저장
                    </Button>
                  ) : null}
                </>
              )}
            </ResponsiveOverlayFooter>
          </ResponsiveOverlayContent>
        ) : null}
      </ResponsiveOverlay>
      <ResponsiveOverlay
        open={Boolean(outsiderEditor)}
        onOpenChange={(open) => {
          if (!open) {
            outsiderTaxSubView.reset();
            setOutsiderEditor(null);
          }
        }}
      >
        {outsiderEditor ? (
          <ResponsiveOverlayContent aria-describedby={undefined}>
            <ResponsiveOverlayHeader>
              <ResponsiveOverlayTitle>{outsiderTaxSubView.editing ? outsiderTaxSubView.titleContent : `${outsiderEditor.name} 관리`}</ResponsiveOverlayTitle>
            </ResponsiveOverlayHeader>
            <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
              {outsiderTaxSubView.editing ? (
                outsiderTaxSubView.bodyContent
              ) : (
                <>
                  <label className="flex flex-col gap-1.5 text-sm font-semibold">
                    이름
                    <Input value={outsiderName} maxLength={30} invalid={duplicateOutsiderName} onChange={(event) => setOutsiderName(event.target.value)} />
                    {duplicateOutsiderName ? <span className="text-xs font-normal text-destructive">같은 이름의 구성원이 있어요.</span> : null}
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    className="justify-between"
                    onClick={() => {
                      setInvitePerson(outsiderEditor);
                      setOutsiderEditor(null);
                      setInviteOpen(true);
                    }}
                  >
                    <span className="text-left">구성원 초대</span>
                    <span className="text-xs font-normal text-muted-foreground">기존 기록과 연결</span>
                  </Button>
                  {current.taxEnabled ? (
                    <MemberTaxFields
                      taxProfile={outsiderEditorTaxProfile}
                      onTaxStatusChange={(taxStatus: LedgerTaxStatus) => persistOutsiderTaxProfile({ ...outsiderEditorTaxProfile, taxStatus })}
                      onAddBusiness={outsiderTaxSubView.openAdd}
                      onEditBusiness={outsiderTaxSubView.openEdit}
                    />
                  ) : null}
                </>
              )}
            </ResponsiveOverlayBody>
            <ResponsiveOverlayFooter sheetClassName="flex-wrap">
              {outsiderTaxSubView.editing ? (
                outsiderTaxSubView.footerContent
              ) : (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    className="mr-auto text-destructive"
                    onClick={async () => {
                      const confirmed = await dialog.confirm({
                        title: `${outsiderEditor.name}님을 삭제할까요?`,
                        description: '기존 거래 내역은 유지돼요.',
                        confirmText: '삭제',
                        variant: 'destructive'
                      });
                      if (confirmed) outsiderAction.mutate({ personId: outsiderEditor.id });
                    }}
                  >
                    삭제
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      outsiderTaxSubView.reset();
                      setOutsiderEditor(null);
                    }}
                  >
                    취소
                  </Button>
                  <Button
                    type="button"
                    disabled={outsiderAction.isPending || duplicateOutsiderName || !outsiderName.trim() || outsiderName === outsiderEditor.name}
                    onClick={() => outsiderAction.mutate({ personId: outsiderEditor.id, name: outsiderName.trim() })}
                  >
                    저장
                  </Button>
                </>
              )}
            </ResponsiveOverlayFooter>
          </ResponsiveOverlayContent>
        ) : null}
      </ResponsiveOverlay>
    </>
  );
};
const LedgerBasicEditInner = ({
  initialName,
  initialIconKey,
  saving,
  onCancel,
  onSubmit
}: {
  initialName: string;
  initialIconKey: LedgerIconKey;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (values: { name: string; iconKey: LedgerIconKey }) => void;
}) => {
  const formId = useId();
  const inputId = useId();
  const [name, setName] = useState(initialName);
  const [iconKey, setIconKey] = useState<LedgerIconKey>(initialIconKey);

  const handleSubmit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onSubmit({ name: trimmed, iconKey });
  };

  return (
    <ResponsiveOverlayContent aria-describedby={undefined}>
      <ResponsiveOverlayHeader>
        <ResponsiveOverlayTitle>가계부 수정</ResponsiveOverlayTitle>
      </ResponsiveOverlayHeader>
      <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
        <form
          id={formId}
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-sm font-semibold text-foreground">
              이름
            </label>
            <Input id={inputId} maxLength={30} placeholder="예: 우리집 가계부" value={name} disabled={saving} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-foreground">아이콘</span>
            <LedgerIconPicker value={iconKey} onChange={setIconKey} disabled={saving} />
          </div>
        </form>
      </ResponsiveOverlayBody>
      <ResponsiveOverlayFooter>
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
          취소
        </Button>
        <Button type="submit" form={formId} variant="primary" disabled={saving || !name.trim()}>
          {saving ? '저장 중…' : '저장'}
        </Button>
      </ResponsiveOverlayFooter>
    </ResponsiveOverlayContent>
  );
};

const LedgerBasicEditOverlay = ({
  open,
  onOpenChange,
  initialName,
  initialIconKey,
  saving,
  onSubmit
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialName: string;
  initialIconKey: LedgerIconKey;
  saving: boolean;
  onSubmit: (values: { name: string; iconKey: LedgerIconKey }) => void;
}) => (
  <ResponsiveOverlay open={open} onOpenChange={onOpenChange}>
    {open ? <LedgerBasicEditInner initialName={initialName} initialIconKey={initialIconKey} saving={saving} onCancel={() => onOpenChange(false)} onSubmit={onSubmit} /> : null}
  </ResponsiveOverlay>
);
