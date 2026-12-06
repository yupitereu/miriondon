'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle, dialog } from '@repo/ui-composition';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Tabs, TabsList, TabsTrigger, cn } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ArrowRight, ChevronRight, CreditCard, Plus, Repeat, Settings2, Tags } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';

import { LEDGER_ICON_OPTIONS, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import type { LedgerMember, LedgerOutsider, LedgerRole, MemberBusinessRecord, MemberTaxProfile, LedgerTaxStatus } from '@/entities/ledger';
import { LedgerBasicForm } from '@/features/ledger-basic';
import { LedgerMembersSection, MemberInviteDialog, MemberTaxFields, OutsiderAddDialog, useMemberBusinessSubView } from '@/features/ledger-members';
import { apiClient } from '@/shared/api';
import { formatWon } from '@/shared/lib';
import type { LedgerSettingsResponseDto, OnboardingTaxProfileResponseDto, ProfileSettingsDto, UpdateLedgerBasicSettingsRequest } from '@/shared/types';
import { AppShell } from '@/widgets/app-shell';

type BasicSettings = Pick<UpdateLedgerBasicSettingsRequest, 'name' | 'taxEnabled'> & { icon: LedgerIconKey };
type SettingsTab = 'assets' | 'fixed' | 'budget' | 'ledger';
type EditableKind = 'asset' | 'card' | 'category' | 'recurring-rule';
type EditableRecord = { kind: EditableKind; id: string; draft: Record<string, string | number | boolean | null> };
type TaxProfileSaveTarget = { kind: 'profile' } | { kind: 'member' | 'outsider'; id: string };
type InvitationSendResult = { sent: number; failed: number; limited: number; expired: number };
const EMPTY_TAX_PROFILE: MemberTaxProfile = { businesses: [] };

const SETTING_MENU = [
  { value: 'assets', label: '자산 · 카드', icon: CreditCard },
  { value: 'fixed', label: '고정 수입 · 지출', icon: Repeat },
  { value: 'budget', label: '분류 · 예산', icon: Tags },
  { value: 'ledger', label: '가계부 관리', icon: Settings2 }
] as const;
const ASSET_GROUPS = [
  { key: 'cash_account', label: '생활 자금' },
  { key: 'savings_investment', label: '저축 · 투자' },
  { key: 'receivable_deposit', label: '받을 돈 · 보증금' },
  { key: 'liability', label: '부채' }
] as const;
const ASSET_SUBTYPES: Record<string, Array<{ value: string; label: string }>> = {
  cash_account: [
    { value: 'bank_account', label: '입출금 계좌' },
    { value: 'cash', label: '현금' }
  ],
  savings_investment: [
    { value: 'bank_account', label: '입출금 계좌' },
    { value: 'savings', label: '예·적금' },
    { value: 'investment', label: '투자상품' },
    { value: 'pension', label: '연금' },
    { value: 'foreign_currency_account', label: '외화 계좌' },
    { value: 'gold_account', label: '금 통장' },
    { value: 'physical_gold', label: '금 실물' },
    { value: 'real_estate', label: '부동산' }
  ],
  receivable_deposit: [
    { value: 'loan_receivable', label: '대여금' },
    { value: 'rental_deposit_asset', label: '임차 보증금' }
  ],
  liability: [
    { value: 'loan_payable', label: '대출' },
    { value: 'borrowed_money', label: '차입금' },
    { value: 'rental_deposit_liability', label: '임대 보증금' },
    { value: 'other_liability', label: '기타 부채' }
  ]
};

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';
const resolveRole = (value: string): LedgerSummary['role'] => (value === 'owner' ? '소유자' : value === 'admin' ? '관리자' : '구성원');
const toLedgerSummary = (ledger: ProfileSettingsDto['ledgers'][number], active?: LedgerSettingsResponseDto['ledger']): LedgerSummary => ({
  id: ledger.id,
  name: active?.id === ledger.id ? active.name : ledger.name,
  iconKey: resolveIconKey(active?.id === ledger.id ? active.icon : ledger.icon),
  role: active?.id === ledger.id ? resolveRole(active.role) : '구성원'
});

export const SettingsView = ({ activeTab = 'assets' }: { activeTab?: SettingsTab }) => {
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ['profile'], queryFn: async () => (await apiClient.get<ProfileSettingsDto>('/profile')).data });
  const [selectedLedgerId, setSelectedLedgerId] = useState<string | null>(null);
  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = selectedLedgerId ?? profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '';
  const settings = useQuery({
    queryKey: ['ledger-settings', activeLedgerId],
    enabled: Boolean(activeLedgerId),
    queryFn: async () => (await apiClient.get<LedgerSettingsResponseDto>(`/ledgers/${activeLedgerId}/settings`)).data
  });
  const personalTaxProfile = useQuery({
    queryKey: ['onboarding', 'tax-profile'],
    enabled: activeTab === 'ledger' && Boolean(settings.data?.ledger.taxEnabled),
    queryFn: async () => (await apiClient.get<OnboardingTaxProfileResponseDto>('/onboarding/tax-profile')).data
  });
  const [draft, setDraft] = useState<BasicSettings | null>(null);
  const [editor, setEditor] = useState<EditableRecord | null>(null);
  const [memberEditor, setMemberEditor] = useState<LedgerMember | null>(null);
  const [memberRole, setMemberRole] = useState<LedgerRole>('구성원');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberEmailInvalid, setMemberEmailInvalid] = useState(false);
  const [outsiderEditor, setOutsiderEditor] = useState<LedgerOutsider | null>(null);
  const [outsiderName, setOutsiderName] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitePerson, setInvitePerson] = useState<LedgerOutsider | null>(null);
  const [outsiderOpen, setOutsiderOpen] = useState(false);
  const current = settings.data?.ledger;
  const basic: BasicSettings | null = draft ?? (current ? { name: current.name, icon: resolveIconKey(current.icon), taxEnabled: current.taxEnabled } : null);

  const saveBasic = useMutation({
    mutationFn: async (value: BasicSettings) => (await apiClient.patch(`/ledgers/${activeLedgerId}/settings/basic`, value)).data,
    onSuccess: () => {
      if (basic) {
        queryClient.setQueryData<LedgerSettingsResponseDto>(['ledger-settings', activeLedgerId], (previous) =>
          previous ? { ...previous, ledger: { ...previous.ledger, ...basic, icon: basic.icon } } : previous
        );
        queryClient.setQueryData<ProfileSettingsDto>(['profile'], (previous) =>
          previous ? { ...previous, ledgers: previous.ledgers.map((ledger) => (ledger.id === activeLedgerId ? { ...ledger, name: basic.name, icon: basic.icon } : ledger)) } : previous
        );
      }
      setDraft(null);
    },
    onError: (error: unknown) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '저장하지 못했어요', description: '가계부 기본 정보를 확인하고 다시 시도해 주세요.' });
    }
  });

  const saveRecord = useMutation({
    mutationFn: async (record: EditableRecord) => {
      const path = record.kind === 'asset' ? 'assets' : record.kind === 'card' ? 'cards' : record.kind === 'category' ? 'categories' : 'recurring-rules';
      const { kind: _kind, id, draft: values } = record;
      if (!id && ['asset', 'category', 'recurring-rule'].includes(record.kind)) return apiClient.post(`/ledgers/${activeLedgerId}/settings/${path}`, values);
      return apiClient.patch(`/ledgers/${activeLedgerId}/settings/${path}/${id}`, values);
    },
    onSuccess: async () => {
      setEditor(null);
      await queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] });
      void dialog.alert({ title: '저장했어요' });
    },
    onError: (error: unknown) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '저장하지 못했어요', description: '입력 내용을 확인한 뒤 다시 시도해 주세요.' });
    }
  });

  const addInvite = useMutation({
    mutationFn: async (payload: { name: string; email: string; role: LedgerRole; personId?: string }) => {
      await apiClient.post(`/ledgers/${activeLedgerId}/settings/members`, {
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
    mutationFn: (name: string) => apiClient.post(`/ledgers/${activeLedgerId}/settings/outsiders`, { name }),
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
        ? apiClient.patch(`/ledgers/${activeLedgerId}/settings/members/${memberId}`, { role: role === '소유자' ? 'owner' : role === '관리자' ? 'admin' : 'member' })
        : apiClient.delete(`/ledgers/${activeLedgerId}/settings/members/${memberId}`),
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
      if (target.kind === 'member') return apiClient.patch(`/ledgers/${activeLedgerId}/settings/members/${target.id}/tax-profile`, profile);
      return apiClient.patch(`/ledgers/${activeLedgerId}/settings/outsiders/${target.id}/tax-profile`, profile);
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
      name === undefined ? apiClient.delete(`/ledgers/${activeLedgerId}/settings/outsiders/${personId}`) : apiClient.patch(`/ledgers/${activeLedgerId}/settings/outsiders/${personId}`, { name }),
    onSuccess: async () => {
      setOutsiderEditor(null);
      await queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] });
    },
    onError: (error: unknown) => {
      const message = axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : null;
      void dialog.alert({ title: message?.startsWith('연결된') ? '구성원을 삭제할 수 없어요' : '미참여 인물을 변경하지 못했어요', description: message ?? '다시 시도해 주세요.' });
    }
  });

  const startEdit = (kind: EditableKind, id: string, draft: Record<string, string | number | boolean | null>) => setEditor({ kind, id, draft });
  const setEditValue = (name: string, value: string | number | boolean | null) => {
    const next = typeof value === 'string' && ['paymentDay', 'order', 'day', 'monthOffset'].includes(name) ? (value === '' ? null : Number(value)) : value;
    setEditor((previous) => {
      if (!previous) return previous;
      const draft = { ...previous.draft, [name]: next };
      if (previous.kind === 'recurring-rule' && next !== null && name === 'assetId') draft.cardId = null;
      if (previous.kind === 'recurring-rule' && next !== null && name === 'cardId') draft.assetId = null;
      return { ...previous, draft };
    });
  };

  const shellLedgers = ledgers.map((ledger) => toLedgerSummary(ledger, settings.data?.ledger));
  const isOwner = current?.role === 'owner';
  const canManageSettings = current?.role === 'owner' || current?.role === 'admin';
  const uiMembers: LedgerMember[] =
    settings.data?.members.map((member) => ({
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role as LedgerRole,
      pending: member.pending,
      invitationExpired: member.invitationExpired,
      linkedPersonId: member.linkedPersonId,
      linkedPersonName: member.linkedPersonName
    })) ?? [];
  const uiOutsiders: LedgerOutsider[] = settings.data?.outsiders ?? [];
  const outsiderNameKey = outsiderName.trim().toLowerCase();
  const duplicateOutsiderName = Boolean(
    outsiderEditor &&
    outsiderNameKey &&
    (uiOutsiders.some((person) => person.id !== outsiderEditor.id && person.name.trim().toLowerCase() === outsiderNameKey) ||
      uiMembers.some((member) => member.name.trim().toLowerCase() === outsiderNameKey))
  );
  const savedTaxProfilesByKey = Object.fromEntries([
    ...(settings.data?.members ?? []).filter((member) => member.taxProfile).map((member) => [member.id, { businesses: [], ...(member.taxProfile as object) }]),
    ...(settings.data?.outsiders ?? []).filter((person) => person.taxProfile).map((person) => [`outsider:${person.id}`, { businesses: [], ...(person.taxProfile as object) }])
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

  if (profile.isError) {
    return (
      <AppShell activeNav="settings" title="가계부 설정">
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">가계부 목록을 불러오지 못했어요.</p>
            <Button variant="outline" onClick={() => void profile.refetch()}>
              다시 불러오기
            </Button>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  if (profile.isPending) {
    return (
      <AppShell activeNav="settings" title="가계부 설정">
        <Card className="py-8 text-center text-sm text-muted-foreground">가계부 정보를 불러오는 중이에요.</Card>
      </AppShell>
    );
  }

  if (!ledgers.length) {
    return (
      <AppShell activeNav="settings" title="가계부 설정">
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm font-semibold">참여 중인 가계부가 없어요.</p>
            <Button asChild>
              <Link href="/onboarding/basic?entry=add">
                가계부 만들기 <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  if (settings.isError) {
    return (
      <AppShell activeNav="settings" title="가계부 설정" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId}>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">가계부 설정을 불러오지 못했어요.</p>
            <Button variant="outline" onClick={() => void settings.refetch()}>
              다시 불러오기
            </Button>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  if (settings.isPending || !current || !settings.data || !basic) {
    return (
      <AppShell activeNav="settings" title="가계부 설정" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId}>
        <Card className="py-8 text-center text-sm text-muted-foreground">가계부 설정을 불러오는 중이에요.</Card>
      </AppShell>
    );
  }

  return (
    <AppShell
      activeNav="settings"
      title="가계부 설정"
      ledgers={shellLedgers}
      ledgerId={activeLedgerId}
      onLedgerChange={(nextId) => {
        setDraft(null);
        setSelectedLedgerId(nextId);
      }}
    >
      <div className="flex w-full flex-col gap-5">
        <nav aria-label="가계부 설정 메뉴" className="grid grid-cols-2 gap-1.5 min-[520px]:grid-cols-4 md:hidden">
          {SETTING_MENU.map((menu) => {
            const isActive = activeTab === menu.value;
            const Icon = menu.icon;
            return (
              <Link
                key={menu.value}
                href={`/settings/${menu.value}`}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 max-[359px]:gap-1.5 max-[359px]:px-2',
                  isActive ? 'border-primary/45 bg-primary-tint/55 text-primary' : 'border-border bg-card text-foreground hover:bg-muted/35'
                )}
              >
                <Icon aria-hidden="true" className={cn('size-4 shrink-0', isActive ? 'text-primary' : 'text-muted-foreground')} />
                <span className="min-w-0 flex-1 text-xs font-semibold break-keep">{menu.label}</span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            );
          })}
        </nav>
        <Tabs variant="underline" value={activeTab} className="hidden md:block">
          <TabsList className="w-full justify-start border-b-0">
            {SETTING_MENU.map((menu) => (
              <TabsTrigger key={menu.value} value={menu.value} asChild className="group flex-none border-b-0 focus-visible:ring-0">
                <Link href={`/settings/${menu.value}`}>
                  <span className="relative inline-flex after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-transparent after:content-[''] group-data-[state=active]:after:bg-primary">
                    {menu.label}
                  </span>
                </Link>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {activeTab === 'assets' ? (
          <div className="space-y-4">
            <SettingsListCard
              title="자산"
              count={settings.data.assets.length}
              action={
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    startEdit('asset', '', {
                      name: '',
                      institution: '',
                      ownerMemberId: current.memberId,
                      kind: 'cash_account',
                      subtype: 'bank_account',
                      balance: '0',
                      memo: '',
                      currency: 'KRW'
                    })
                  }
                >
                  <Plus /> 추가
                </Button>
              }
            >
              {ASSET_GROUPS.map((group) => {
                const assets = settings.data.assets.filter((asset) => asset.kind === group.key);
                if (!assets.length) return null;
                return (
                  <section key={group.key} className="border-b border-border last:border-0">
                    <h3 className="bg-muted/35 px-3.5 py-2 text-xs font-semibold text-muted-foreground">{group.label}</h3>
                    {assets.map((asset) => (
                      <SettingsRow
                        key={asset.id}
                        title={asset.name}
                        detail={[settings.data.members.find((member) => member.id === asset.ownerMemberId)?.name, asset.institution, asset.subtype].filter(Boolean).join(' · ')}
                        value={asset.inactive ? '사용 중지' : asset.balance === null ? '잔액 미입력' : formatWon(Number(asset.balance))}
                        onEdit={
                          canManageSettings || asset.ownerMemberId === current.memberId
                            ? () =>
                                startEdit('asset', asset.id, {
                                  name: asset.name,
                                  institution: asset.institution,
                                  ownerMemberId: asset.ownerMemberId,
                                  kind: asset.kind,
                                  subtype: asset.subtype,
                                  inactive: asset.inactive,
                                  memo: asset.memo,
                                  version: asset.version
                                })
                            : undefined
                        }
                      />
                    ))}
                  </section>
                );
              })}
              {settings.data.assets.length === 0 ? <p className="px-4 py-6 text-center text-xs text-muted-foreground">등록된 자산이 없어요.</p> : null}
            </SettingsListCard>
            <SettingsListCard title="카드" count={settings.data.cards.length}>
              {settings.data.members.map((member) => {
                const cards = settings.data.cards.filter((card) => card.ownerMemberId === member.id);
                if (!cards.length) return null;
                return (
                  <section key={member.id} className="border-b border-border last:border-0">
                    <h3 className="bg-muted/35 px-3.5 py-2 text-xs font-semibold text-muted-foreground">{member.name}</h3>
                    {cards.map((card) => (
                      <SettingsRow
                        key={card.id}
                        title={card.name}
                        detail={`${card.issuer} · ${card.lastFour} · ${card.cardType === 'debit' ? '체크카드' : '신용카드'}${card.status === 'inactive' ? ' · 사용 중지' : ''}`}
                        value={card.paymentDay ? `${card.paymentDay}일 결제` : '결제일 미설정'}
                        onEdit={
                          canManageSettings || card.ownerMemberId === current.memberId
                            ? () =>
                                startEdit('card', card.id, {
                                  name: card.name,
                                  issuer: card.issuer,
                                  lastFour: card.lastFour,
                                  ownerMemberId: card.ownerMemberId,
                                  paymentAssetId: card.paymentAssetId,
                                  fundingAssetId: card.fundingAssetId,
                                  paymentDay: card.paymentDay,
                                  status: card.status,
                                  version: card.version
                                })
                            : undefined
                        }
                      />
                    ))}
                  </section>
                );
              })}
              {settings.data.cards.length === 0 ? <p className="px-4 py-6 text-center text-xs text-muted-foreground">등록된 카드가 없어요.</p> : null}
            </SettingsListCard>
          </div>
        ) : activeTab === 'fixed' ? (
          <div className="space-y-4">
            {(['income', 'expense'] as const).map((kind) => {
              const rules = settings.data.recurringRules.filter((rule) => rule.kind === kind);
              return (
                <SettingsListCard
                  key={kind}
                  title={kind === 'income' ? '고정 수입' : '고정 지출'}
                  count={rules.length}
                  action={
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const now = new Date();
                        startEdit('recurring-rule', '', {
                          kind,
                          title: '',
                          payer: null,
                          amount: null,
                          ownerMemberId: current.memberId,
                          personId: null,
                          cardId: null,
                          assetId: null,
                          categoryId: null,
                          startMonth: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
                          day: 25,
                          monthOffset: 0,
                          status: 'active',
                          incomeType: kind === 'income' ? '근로소득' : null
                        });
                      }}
                    >
                      <Plus /> 추가
                    </Button>
                  }
                >
                  {rules.map((rule) => (
                    <SettingsRow
                      key={rule.id}
                      title={rule.title}
                      detail={`${rule.startMonth}부터 매월 ${rule.day}일`}
                      value={rule.amount === null ? '금액 미입력' : formatWon(Number(rule.amount))}
                      onEdit={() =>
                        startEdit('recurring-rule', rule.id, {
                          title: rule.title,
                          payer: rule.payer,
                          amount: rule.amount,
                          ownerMemberId: rule.ownerMemberId,
                          personId: rule.personId,
                          cardId: rule.cardId,
                          assetId: rule.assetId,
                          categoryId: rule.categoryId,
                          startMonth: rule.startMonth,
                          day: rule.day,
                          monthOffset: rule.monthOffset,
                          status: rule.status,
                          version: rule.version
                        })
                      }
                    />
                  ))}
                </SettingsListCard>
              );
            })}
          </div>
        ) : activeTab === 'budget' ? (
          <SettingsListCard
            title="분류 · 예산"
            count={settings.data.categories.length}
            action={
              canManageSettings ? (
                <Button type="button" size="sm" onClick={() => startEdit('category', '', { name: '', type: 'consumption', defaultBudget: '0' })}>
                  <Plus /> 추가
                </Button>
              ) : undefined
            }
          >
            {settings.data.categories.map((category) => (
              <SettingsRow
                key={category.id}
                title={category.name}
                detail={category.type === 'saving_investment' ? '저축 · 투자' : '소비'}
                value={category.defaultBudget === null ? '예산 미설정' : formatWon(Number(category.defaultBudget))}
                onEdit={
                  canManageSettings
                    ? () =>
                        startEdit('category', category.id, {
                          name: category.name,
                          type: category.type,
                          order: category.order,
                          status: category.status,
                          defaultBudget: category.defaultBudget ?? '0'
                        })
                    : undefined
                }
              />
            ))}
          </SettingsListCard>
        ) : (
          <div className="space-y-4">
            <Card>
              <CardHeader className="flex-row items-center justify-between gap-3">
                <CardTitle>기본 정보</CardTitle>
                {!isOwner ? <Badge variant="neutral">소유자만 수정 가능</Badge> : null}
              </CardHeader>
              <CardContent className="space-y-4">
                <LedgerBasicForm
                  name={basic.name}
                  iconKey={basic.icon}
                  taxEnabled={basic.taxEnabled}
                  disabled={!isOwner || saveBasic.isPending}
                  taxDescription="추후 연말정산·종합소득세 신고 기능에서 활용할 정보를 미리 기록해 둘 수 있어요."
                  onNameChange={(name) => setDraft({ ...basic, name })}
                  onIconKeyChange={(icon) => setDraft({ ...basic, icon })}
                  onTaxEnabledChange={(taxEnabled) => setDraft({ ...basic, taxEnabled })}
                />
                {isOwner ? (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      disabled={saveBasic.isPending || (basic.name === current.name && basic.icon === current.icon && basic.taxEnabled === current.taxEnabled)}
                      onClick={() => saveBasic.mutate(basic)}
                    >
                      {saveBasic.isPending ? '저장 중…' : '기본 정보 저장'}
                    </Button>
                  </div>
                ) : null}
              </CardContent>
            </Card>
            <LedgerMembersSection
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
          </div>
        )}
      </div>

      <SettingsEditor
        editor={editor}
        saving={saveRecord.isPending}
        assets={settings.data.assets}
        cards={settings.data.cards}
        members={[...settings.data.members, ...settings.data.outsiders.map((person) => ({ id: person.id, name: person.name, email: '', role: '구성원' as const, pending: false }))]}
        categories={settings.data.categories}
        canManageSettings={canManageSettings}
        currentMemberId={current.memberId}
        onChange={setEditValue}
        onClose={() => setEditor(null)}
        onSave={() => {
          if (!editor) return;
          const payload = { ...editor, draft: { ...editor.draft } };
          if (payload.kind === 'recurring-rule') {
            if (payload.draft.amount === '') payload.draft.amount = null;
            if (payload.draft.payer === '') payload.draft.payer = null;
            if (!payload.id) {
              const title = String(payload.draft.title ?? '').trim();
              if (!title) {
                void dialog.alert({ title: '고정 거래 이름을 입력해 주세요.' });
                return;
              }
              payload.draft = {
                kind: payload.draft.kind ?? 'expense',
                title,
                payer: payload.draft.payer ?? null,
                amount: payload.draft.amount ?? null,
                ownerMemberId: payload.draft.ownerMemberId ?? current.memberId,
                personId: payload.draft.personId ?? null,
                cardId: payload.draft.cardId ?? null,
                assetId: payload.draft.assetId ?? null,
                categoryId: payload.draft.categoryId ?? null,
                startMonth: String(payload.draft.startMonth ?? '').slice(0, 7),
                day: payload.draft.day ?? 25,
                monthOffset: payload.draft.monthOffset ?? 0,
                incomeType: payload.draft.kind === 'income' ? (payload.draft.incomeType ?? '근로소득') : null
              };
            }
          }
          if (payload.kind === 'asset' && !payload.id) {
            const name = String(payload.draft.name ?? '').trim();
            if (!name) {
              void dialog.alert({ title: '자산 이름을 입력해 주세요.' });
              return;
            }
            payload.draft = {
              ...payload.draft,
              name,
              institution: String(payload.draft.institution ?? '').trim(),
              balance: payload.draft.balance === '' || payload.draft.balance == null ? '0' : String(payload.draft.balance),
              memo: String(payload.draft.memo ?? '').trim()
            };
          }
          if (payload.kind === 'category' && !payload.id) {
            const name = String(payload.draft.name ?? '').trim();
            if (!name) {
              void dialog.alert({ title: '분류명을 입력해 주세요.' });
              return;
            }
            payload.draft = { name, type: payload.draft.type ?? 'consumption', defaultBudget: '0' };
          }
          if (payload.kind === 'category' && payload.id) {
            const category = settings.data.categories.find((item) => item.id === payload.id);
            if (category && category.type !== payload.draft.type) {
              void dialog.confirm({ title: '분류 유형을 변경할까요?', description: '이 분류의 지출과 저축·투자 통계가 다시 집계돼요.', confirmText: '변경' }).then((confirmed) => {
                if (confirmed) saveRecord.mutate(payload);
              });
              return;
            }
          }
          saveRecord.mutate(payload);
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
    </AppShell>
  );
};

const SettingsListCard = ({ title, count, action, children }: { title: string; count: number; action?: ReactNode; children: ReactNode }) => (
  <Card>
    <CardHeader className="flex-row items-center justify-between gap-3">
      <CardTitle>{title}</CardTitle>
      <div className="flex items-center gap-2">
        <Badge variant="count">{count}</Badge>
        {action}
      </div>
    </CardHeader>
    <CardContent>
      {count ? (
        <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">{children}</div>
      ) : (
        <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">등록된 항목이 없어요.</p>
      )}
    </CardContent>
  </Card>
);

const SettingsRow = ({ title, detail, value, onEdit }: { title: string; detail: string; value: string; onEdit?: () => void }) => {
  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{title}</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{detail}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2 text-right text-xs font-medium text-foreground tabular-nums">
        {value}
        {onEdit ? <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground md:hidden" /> : null}
      </span>
    </>
  );
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 px-3.5 py-3">
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/30 md:cursor-default"
        >
          {content}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3">{content}</div>
      )}
      {onEdit ? (
        <Button type="button" variant="outline" size="sm" className="hidden md:inline-flex" onClick={onEdit}>
          관리
        </Button>
      ) : null}
    </div>
  );
};

const SettingsEditor = ({
  editor,
  saving,
  assets,
  cards,
  members,
  categories,
  canManageSettings,
  currentMemberId,
  onChange,
  onClose,
  onSave
}: {
  editor: EditableRecord | null;
  saving: boolean;
  assets: LedgerSettingsResponseDto['assets'];
  cards: LedgerSettingsResponseDto['cards'];
  members: LedgerSettingsResponseDto['members'];
  categories: LedgerSettingsResponseDto['categories'];
  canManageSettings: boolean;
  currentMemberId: string;
  onChange: (name: string, value: string | number | boolean | null) => void;
  onClose: () => void;
  onSave: () => void;
}) => {
  const draft = editor?.draft;
  const textField = (key: string, label: string, type = 'text') => (
    <label key={key} className="flex flex-col gap-1.5 text-sm font-semibold">
      {label}
      <Input type={type} value={String(draft?.[key] ?? '')} onChange={(event) => onChange(key, event.target.value)} />
    </label>
  );
  const selectField = (key: string, label: string, options: Array<{ value: string; label: string }>) => (
    <div key={key} className="flex flex-col gap-1.5 text-sm font-semibold">
      <span>{label}</span>
      <Select
        value={String(draft?.[key] ?? '')}
        onValueChange={(value) => {
          onChange(key, value);
          if (editor?.kind === 'asset' && !editor.id && key === 'kind') onChange('subtype', ASSET_SUBTYPES[value]?.[0]?.value ?? '');
        }}
      >
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  const optionalSelectField = (key: string, label: string, options: Array<{ value: string; label: string }>) => (
    <div key={key} className="flex flex-col gap-1.5 text-sm font-semibold">
      <span>{label}</span>
      <Select value={String(draft?.[key] ?? 'none')} onValueChange={(value) => onChange(key, value === 'none' ? null : value)}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">선택 안 함</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  const status = (labels: { active: string; inactive: string }) =>
    selectField('status', '상태', [
      { value: 'active', label: labels.active },
      { value: 'inactive', label: labels.inactive }
    ]);
  const assetOptions = assets.filter((asset) => !asset.inactive).map((asset) => ({ value: asset.id, label: asset.name }));
  const cardOptions = cards.filter((card) => card.status === 'active').map((card) => ({ value: card.id, label: card.name }));
  const categoryOptions = categories.filter((category) => category.status === 'active').map((category) => ({ value: category.id, label: category.name }));
  const ownerOptions = members.filter((member) => canManageSettings || member.id === currentMemberId).map((member) => ({ value: member.id, label: member.name }));
  const ruleStatus = selectField('status', '상태', [
    { value: 'active', label: '사용 중' },
    { value: 'paused', label: '일시중지' }
  ]);
  const fields =
    editor?.kind === 'asset' && editor.id
      ? [
          textField('name', '이름'),
          textField('institution', '금융기관'),
          selectField(
            'ownerMemberId',
            '소유자',
            members.map((member) => ({ value: member.id, label: member.name }))
          ),
          ...(draft?.subtype === 'bank_account'
            ? [
                selectField('kind', '자산 구분', [
                  { value: 'cash_account', label: '생활 자금' },
                  { value: 'savings_investment', label: '저축 · 투자' }
                ])
              ]
            : []),
          textField('memo', '용도 · 메모')
        ]
      : editor?.kind === 'asset'
        ? [
            textField('name', '자산 이름'),
            selectField('kind', '구분', [
              { value: 'cash_account', label: '생활 자금' },
              { value: 'savings_investment', label: '저축 · 투자' },
              { value: 'receivable_deposit', label: '받을 돈 · 보증금' },
              { value: 'liability', label: '부채' }
            ]),
            selectField('subtype', '유형', ASSET_SUBTYPES[String(draft?.kind ?? 'cash_account')] ?? []),
            selectField('ownerMemberId', '소유자', ownerOptions),
            textField('institution', '금융기관'),
            textField('balance', '현재 잔액', 'number'),
            textField('currency', '통화 코드'),
            textField('memo', '용도 · 메모')
          ]
        : editor?.kind === 'card'
          ? [
              textField('name', '카드 이름'),
              textField('issuer', '카드사'),
              textField('lastFour', '카드 번호 마지막 4자리'),
              selectField(
                'ownerMemberId',
                '소유자',
                members.map((member) => ({ value: member.id, label: member.name }))
              ),
              selectField('paymentAssetId', '결제 계좌', assetOptions),
              selectField('fundingAssetId', '결제 자금 계좌', assetOptions),
              textField('paymentDay', '결제일', 'number'),
              status({ active: '사용 중', inactive: '사용 중지' })
            ]
          : editor?.kind === 'category'
            ? [
                textField('name', '분류명'),
                selectField('type', '분류 유형', [
                  { value: 'consumption', label: '소비' },
                  { value: 'saving_investment', label: '저축·투자' }
                ]),
                ...(editor.id ? [textField('order', '표시 순서', 'number'), textField('defaultBudget', '기본 예산', 'number')] : [])
              ]
            : editor?.kind === 'recurring-rule' && !editor.id
              ? [
                  ...(draft?.kind === 'income'
                    ? [
                        selectField('incomeType', '수입 유형', [
                          { value: '근로소득', label: '근로소득' },
                          { value: '사업소득', label: '사업소득' },
                          { value: '이자소득', label: '이자소득' },
                          { value: '배당소득', label: '배당소득' },
                          { value: '연금소득', label: '연금소득' },
                          { value: '기타소득', label: '기타소득' },
                          { value: '퇴직소득', label: '퇴직소득' },
                          { value: '자산 처분', label: '자산 처분' },
                          { value: '그 밖의 입금', label: '그 밖의 입금' }
                        ])
                      ]
                    : []),
                  textField('title', '이름'),
                  textField('payer', '지급처'),
                  textField('amount', '금액', 'number'),
                  selectField(
                    'ownerMemberId',
                    '소유자',
                    members.map((member) => ({ value: member.id, label: member.name }))
                  ),
                  ...(draft?.kind === 'income'
                    ? [optionalSelectField('assetId', '입금 계좌', assetOptions)]
                    : [optionalSelectField('assetId', '결제 계좌', assetOptions), optionalSelectField('cardId', '결제 카드', cardOptions)]),
                  ...(draft?.kind === 'expense' ? [optionalSelectField('categoryId', '분류', categoryOptions)] : []),
                  textField('startMonth', '시작 월', 'month'),
                  textField('day', '매월 예정일', 'number')
                ]
              : editor
                ? [
                    textField('title', '이름'),
                    textField('payer', '지급처'),
                    textField('amount', '금액', 'number'),
                    selectField(
                      'ownerMemberId',
                      '소유자',
                      members.map((member) => ({ value: member.id, label: member.name }))
                    ),
                    textField('startMonth', '시작 월', 'month'),
                    textField('day', '매월 예정일', 'number'),
                    ruleStatus
                  ]
                : [];

  return (
    <ResponsiveOverlay
      open={Boolean(editor)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {editor ? (
        <ResponsiveOverlayContent aria-describedby={undefined}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>
              {editor.kind === 'asset'
                ? editor.id
                  ? '자산 관리'
                  : '자산 추가'
                : editor.kind === 'card'
                  ? '카드 관리'
                  : editor.kind === 'category'
                    ? editor.id
                      ? '분류 관리'
                      : '분류 추가'
                    : '고정 거래 관리'}
            </ResponsiveOverlayTitle>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
            {fields}
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              취소
            </Button>
            <Button type="button" disabled={saving} onClick={onSave}>
              {saving ? '저장 중…' : '저장'}
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      ) : null}
    </ResponsiveOverlay>
  );
};
