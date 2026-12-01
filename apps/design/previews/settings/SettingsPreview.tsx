'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle, dialog } from '@repo/ui-composition';
import { Badge, Button, Checkbox, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Tabs, TabsList, TabsTrigger, cn } from '@repo/ui-core';
import { Check, ChevronRight, CreditCard, Repeat, Settings2, Tags } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';

import { MemberInviteDialog, OutsiderAddDialog } from '@/previews/settings/MemberInviteDialogs';
import { SettingsAssetsTab } from '@/previews/settings/SettingsAssetsTab';
import { SettingsBudgetTab } from '@/previews/settings/SettingsBudgetTab';
import { SettingsFixedTab } from '@/previews/settings/SettingsFixedTab';
import { SettingsMembersSection } from '@/previews/settings/SettingsMembersSection';
import {
  SETTING_MENUS,
  buildPreviewHref,
  type FixedExpenseRuleRecord,
  type FixedIncomeRuleRecord,
  type LedgerAssetRecord,
  type LedgerCardRecord,
  type LedgerCategoryRecord,
  type SettingTabKey
} from '@/previews/settings/settings-model';
import { updateSettingsStore, useSettingsStore, type SettingsMember, type SettingsRole } from '@/previews/settings/settings-store';
import { DesignAppShell } from '@/shared/DesignAppShell';
import { LedgerFormOverlay } from '@/shared/LedgerFormOverlay';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { MemberTaxSettings, useMemberBusinessSubView, type MemberBusinessSubView } from '@/shared/MemberTaxSettings';
import { LedgerIcon, findDesignLedger, setTaxRecordingEnabled, updateDesignLedger, useActiveLedgerId, useDesignLedgers, useTaxRecordingEnabled } from '@/shared/design-ledger-settings';
import { DESIGN_PROFILE_NAME, renameMemberTaxOwner } from '@/shared/design-personal-businesses';

type Role = SettingsRole;
type Member = SettingsMember;
type OutsiderLinkMode = 'member' | 'pending' | 'invite';
const sectionClass = 'rounded-xl border border-border bg-card p-4 sm:p-5';
const labelClass = 'text-sm font-semibold text-foreground';

export const SettingsPreview = ({ activeTab = 'assets', previewQuery }: { activeTab?: SettingTabKey; previewQuery?: string } = {}) => {
  const ledgers = useDesignLedgers();
  const activeLedgerId = useActiveLedgerId();
  const currentLedger = findDesignLedger(ledgers, activeLedgerId);
  const name = currentLedger.name;
  const { members, outsiders, assets, cards, categories, fixedIncomes, fixedExpenses } = useSettingsStore();

  const setMembers = (updater: (prev: Member[]) => Member[]) => updateSettingsStore((prev) => ({ ...prev, members: updater(prev.members) }));
  const setOutsiders = (updater: (prev: string[]) => string[]) => updateSettingsStore((prev) => ({ ...prev, outsiders: updater(prev.outsiders) }));
  const setAssets = (updater: (prev: LedgerAssetRecord[]) => LedgerAssetRecord[]) => updateSettingsStore((prev) => ({ ...prev, assets: updater(prev.assets) }));
  const setCards = (updater: (prev: LedgerCardRecord[]) => LedgerCardRecord[]) => updateSettingsStore((prev) => ({ ...prev, cards: updater(prev.cards) }));
  const setCategories = (updater: (prev: LedgerCategoryRecord[]) => LedgerCategoryRecord[]) => updateSettingsStore((prev) => ({ ...prev, categories: updater(prev.categories) }));
  const setFixedIncomes = (updater: (prev: FixedIncomeRuleRecord[]) => FixedIncomeRuleRecord[]) => updateSettingsStore((prev) => ({ ...prev, fixedIncomes: updater(prev.fixedIncomes) }));
  const setFixedExpenses = (updater: (prev: FixedExpenseRuleRecord[]) => FixedExpenseRuleRecord[]) => updateSettingsStore((prev) => ({ ...prev, fixedExpenses: updater(prev.fixedExpenses) }));

  const membersSectionRef = useRef<HTMLElement>(null);
  const [editName, setEditName] = useState(false);
  const taxEnabled = useTaxRecordingEnabled();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editMember, setEditMember] = useState<Member | null>(null);
  const [draftRole, setDraftRole] = useState('구성원');
  const [outsiderOpen, setOutsiderOpen] = useState(false);
  const [editOutsider, setEditOutsider] = useState<string | null>(null);
  const [draftOutsiderName, setDraftOutsiderName] = useState('');
  const [linkOutsider, setLinkOutsider] = useState<string | null>(null);
  const [linkMode, setLinkMode] = useState<OutsiderLinkMode>('member');
  const [selectedLinkMemberId, setSelectedLinkMemberId] = useState('');
  const [selectedLinkPendingId, setSelectedLinkPendingId] = useState('');
  const [linkInviteEmail, setLinkInviteEmail] = useState('');
  const [linkInviteRole, setLinkInviteRole] = useState<Role>('구성원');
  const participants = members.filter((member) => !member.pending);
  const pending = members.filter((member) => member.pending);

  const transfer = async (member: Member) => {
    const ok = await dialog.confirm({ title: '소유권을 이전할까요?', description: `${member.name}님이 소유자가 되고, 내 역할은 관리자로 변경돼요.`, confirmText: '소유권 이전' });
    if (ok) {
      setMembers((prev) => prev.map((item) => (item.id === member.id ? { ...item, role: '소유자' } : item.role === '소유자' ? { ...item, role: '관리자' } : item)));
      setEditMember(null);
    }
  };
  const removeMember = async (member: Member) => {
    const ok = await dialog.confirm({ title: `${member.name}님을 내보낼까요?`, description: '가계부 접근은 종료되며 기존 기록은 유지돼요.', confirmText: '내보내기' });
    if (ok) setMembers((prev) => prev.filter((item) => item.id !== member.id));
    setEditMember(null);
  };
  const cancelInvite = async (member: Member) => {
    const linkedAssetCount = assets.filter((item) => !item.deletedAt && item.owner === member.name).length;
    const linkedCardCount = cards.filter((item) => item.owner === member.name).length;
    if (linkedAssetCount > 0 || linkedCardCount > 0) {
      const reasons = [linkedAssetCount > 0 ? `자산 ${linkedAssetCount}건` : null, linkedCardCount > 0 ? `카드 ${linkedCardCount}장` : null].filter(Boolean).join(', ');
      await dialog.alert({
        title: '초대를 바로 취소할 수 없어요',
        description: `${member.name}님 명의로 등록된 ${reasons}이 있어요. 연결된 자산·카드를 먼저 정리한 뒤 초대를 취소해 주세요.`
      });
      return;
    }
    const ok = await dialog.confirm({ title: `${member.name}님 초대를 취소할까요?`, description: '발송된 초대 링크는 더 이상 사용할 수 없어요.', confirmText: '초대 취소', variant: 'destructive' });
    if (ok) {
      setMembers((prev) => prev.filter((item) => item.id !== member.id));
      setEditMember(null);
    }
  };
  const myRole = members.find((item) => item.id === 'me')?.role ?? '구성원';
  const isOwner = myRole === '소유자';
  const canConfigure = myRole === '소유자' || myRole === '관리자';
  const ownerNames = members.map((member) => member.name);
  const pendingOwnerNames = pending.map((member) => member.name);
  const actualUserNames = [...ownerNames, ...outsiders];
  const memberManageOwner = editMember ? (editMember.id === 'me' ? DESIGN_PROFILE_NAME : editMember.name) : null;
  const memberBusinessSubView = useMemberBusinessSubView(memberManageOwner);
  const memberManageTitle = editMember ? `${editMember.name} 관리` : '구성원 관리';
  const memberManageBody = editMember ? (
    <>
      <div className="flex items-center gap-3">
        <MemberAvatar name={editMember.name} size="md" mode="icon-hover" className="!size-9 !text-sm" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="text-sm font-bold">{editMember.name}</p>
            {editMember.pending ? <Badge variant="warning">초대중</Badge> : null}
          </div>
          <p className="text-xs text-muted-foreground">{editMember.email}</p>
        </div>
      </div>
      {editMember.id !== 'me' && editMember.role !== '소유자' ? (
        <div>
          <span className={labelClass}>역할</span>
          <Select value={draftRole} onValueChange={setDraftRole}>
            <SelectTrigger className="mt-2">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="구성원">구성원</SelectItem>
              <SelectItem value="관리자">관리자</SelectItem>
              {isOwner && !editMember.pending ? <SelectItem value="소유자">소유자</SelectItem> : null}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      {taxEnabled && memberManageOwner ? <MemberTaxSettings owner={memberManageOwner} onAddBusiness={memberBusinessSubView.openAdd} onEditBusiness={memberBusinessSubView.openEdit} /> : null}
    </>
  ) : null;
  const memberManageFooter = (
    <>
      {editMember && editMember.pending ? (
        <Button variant="ghost" className="mr-auto text-destructive" onClick={() => void cancelInvite(editMember)}>
          초대 취소
        </Button>
      ) : editMember && editMember.id !== 'me' && editMember.role !== '소유자' && (isOwner || editMember.role === '구성원') ? (
        <Button variant="ghost" className="mr-auto text-destructive" onClick={() => void removeMember(editMember)}>
          내보내기
        </Button>
      ) : null}
      <Button variant="outline" onClick={() => setEditMember(null)}>
        닫기
      </Button>
      {editMember && editMember.id !== 'me' && editMember.role !== '소유자' ? (
        <Button
          onClick={() => {
            if (draftRole === '소유자') {
              void transfer(editMember);
              return;
            }
            setMembers((prev) => prev.map((item) => (item.id === editMember.id ? { ...item, role: draftRole as Role } : item)));
            setEditMember(null);
          }}
        >
          역할 저장
        </Button>
      ) : null}
    </>
  );
  const openLinkOverlay = (person: string) => {
    const existingPending = pending.find((item) => item.linkedOutsider === person);
    const availablePending = pending.filter((item) => !item.linkedOutsider || item.linkedOutsider === person);
    setLinkOutsider(person);
    setLinkMode(existingPending ? 'pending' : 'member');
    setSelectedLinkMemberId(participants[0]?.id ?? '');
    setSelectedLinkPendingId(existingPending?.id ?? availablePending[0]?.id ?? '');
    setLinkInviteEmail('');
    setLinkInviteRole('구성원');
  };
  const trimmedOutsiderName = draftOutsiderName.trim();
  const isDuplicateOutsiderName = Boolean(editOutsider && trimmedOutsiderName && outsiders.some((person) => person !== editOutsider && person === trimmedOutsiderName));
  const outsiderBusinessSubView = useMemberBusinessSubView(editOutsider);
  const linkedPendingForEditOutsider = editOutsider ? pending.find((item) => item.linkedOutsider === editOutsider) : undefined;
  const outsiderManageTitle = editOutsider ? `${editOutsider} 관리` : '미참여 구성원 관리';
  const outsiderManageBody = editOutsider ? (
    <>
      <div>
        <label className={labelClass} htmlFor="edit-outsider-name">
          이름
        </label>
        <Input
          id="edit-outsider-name"
          wrapperClassName="mt-2"
          maxLength={30}
          value={draftOutsiderName}
          error={isDuplicateOutsiderName ? '같은 이름의 미참여 구성원이 있어요.' : undefined}
          onChange={(event) => setDraftOutsiderName(event.target.value)}
        />
      </div>
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-foreground">계정 연결</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {linkedPendingForEditOutsider ? `${linkedPendingForEditOutsider.email} 수락 시 연결 예정` : '가입 계정과 기존 기록을 합쳐요.'}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="shrink-0"
          onClick={() => {
            const target = editOutsider;
            setEditOutsider(null);
            openLinkOverlay(target);
          }}
        >
          {linkedPendingForEditOutsider ? '연결 관리' : '연결하기'}
        </Button>
      </div>
      {taxEnabled ? <MemberTaxSettings owner={editOutsider} onAddBusiness={outsiderBusinessSubView.openAdd} onEditBusiness={outsiderBusinessSubView.openEdit} /> : null}
    </>
  ) : null;
  const outsiderManageFooter = (
    <>
      {editOutsider ? (
        <Button
          variant="ghost"
          className="mr-auto text-destructive"
          onClick={async () => {
            const target = editOutsider;
            if (await dialog.confirm({ title: `${target}님을 삭제할까요?`, description: '기존 거래 내역은 유지돼요.', confirmText: '삭제' })) {
              setOutsiders((prev) => prev.filter((item) => item !== target));
              setMembers((prev) => prev.map((item) => (item.linkedOutsider === target ? { ...item, linkedOutsider: undefined } : item)));
              setEditOutsider(null);
            }
          }}
        >
          삭제
        </Button>
      ) : null}
      <Button variant="outline" onClick={() => setEditOutsider(null)}>
        닫기
      </Button>
      <Button
        disabled={!trimmedOutsiderName || isDuplicateOutsiderName}
        onClick={() => {
          if (!editOutsider) return;
          if (trimmedOutsiderName !== editOutsider) {
            renameMemberTaxOwner(editOutsider, trimmedOutsiderName);
            setOutsiders((prev) => prev.map((item) => (item === editOutsider ? trimmedOutsiderName : item)));
            setMembers((prev) => prev.map((item) => (item.linkedOutsider === editOutsider ? { ...item, linkedOutsider: trimmedOutsiderName } : item)));
          }
          setEditOutsider(null);
        }}
      >
        저장
      </Button>
    </>
  );

  const currentLinkedPending = linkOutsider ? (pending.find((item) => item.linkedOutsider === linkOutsider) ?? null) : null;
  const selectablePendingForLink = pending.filter((item) => !item.linkedOutsider || item.linkedOutsider === linkOutsider);

  const handleConfirmOutsiderLink = async () => {
    if (!linkOutsider) return;
    if (linkMode === 'member') {
      const targetMember = participants.find((item) => item.id === selectedLinkMemberId);
      if (!targetMember) return;
      const confirmed = await dialog.confirm({
        title: `${linkOutsider}님을 ${targetMember.name} 계정에 연결할까요?`,
        description: `기존 ${linkOutsider}님의 거래·자산·1/N 정산·세무 기록이 ${targetMember.name}님으로 합쳐지며 되돌릴 수 없어요.`,
        confirmText: '연결'
      });
      if (!confirmed) return;
      setOutsiders((prev) => prev.filter((item) => item !== linkOutsider));
      setMembers((prev) => prev.map((item) => (item.linkedOutsider === linkOutsider ? { ...item, linkedOutsider: undefined } : item)));
      setLinkOutsider(null);
      return;
    }

    if (linkMode === 'pending') {
      const targetPending = selectablePendingForLink.find((item) => item.id === selectedLinkPendingId);
      if (!targetPending) return;
      const targetPerson = linkOutsider;
      setMembers((prev) =>
        prev.map((item) => {
          if (item.id === targetPending.id) return { ...item, linkedOutsider: targetPerson };
          if (item.linkedOutsider === targetPerson) return { ...item, linkedOutsider: undefined };
          return item;
        })
      );
      setLinkOutsider(null);
      return;
    }

    const email = linkInviteEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    const targetPerson = linkOutsider;
    setMembers((prev) => [
      ...prev.map((item) => (item.linkedOutsider === targetPerson ? { ...item, linkedOutsider: undefined } : item)),
      { id: `invite-${Date.now()}`, name: targetPerson, email, role: linkInviteRole, pending: true, linkedOutsider: targetPerson }
    ]);
    setLinkOutsider(null);
  };

  const isLinkConfirmDisabled =
    !linkOutsider ||
    (linkMode === 'member' && !participants.some((item) => item.id === selectedLinkMemberId)) ||
    (linkMode === 'pending' && !selectablePendingForLink.some((item) => item.id === selectedLinkPendingId)) ||
    (linkMode === 'invite' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(linkInviteEmail.trim()));

  const outsiderLinkBody = linkOutsider ? (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
        <MemberAvatar name={`${linkOutsider} (미참여)`} size="md" mode="icon-hover" className="!size-8 !text-xs" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-foreground">{linkOutsider}</p>
          <p className="text-xs text-muted-foreground">{currentLinkedPending ? `${currentLinkedPending.email} 수락 시 자동 연결 예정` : '구성원 계정 연결 또는 초대'}</p>
        </div>
      </div>

      <Tabs variant="segment" value={linkMode} onValueChange={(next) => setLinkMode(next as OutsiderLinkMode)}>
        <TabsList className="w-full">
          <TabsTrigger value="member" className="flex-1 text-xs sm:text-sm">
            기존 구성원
          </TabsTrigger>
          <TabsTrigger value="pending" className="flex-1 text-xs sm:text-sm">
            초대 대기
          </TabsTrigger>
          <TabsTrigger value="invite" className="flex-1 text-xs sm:text-sm">
            새로 초대
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {linkMode === 'member' ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground break-keep">이미 참여한 구성원을 선택하면 기존 기록이 즉시 해당 계정으로 합쳐져요.</p>
          <div className="divide-y divide-border rounded-lg border border-border bg-card">
            {participants.map((member) => {
              const active = selectedLinkMemberId === member.id;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => setSelectedLinkMemberId(member.id)}
                  className={`flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left transition-colors ${active ? 'bg-primary-tint/45' : 'hover:bg-muted/35'}`}
                >
                  <MemberAvatar name={member.name} size="sm" mode="icon-hover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">{member.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                  </div>
                  {active ? <Check aria-hidden="true" className="size-4 shrink-0 text-primary" /> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {linkMode === 'pending' ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground break-keep">초대 대기 계정에 연결을 예약해 두면 상대가 수락할 때 자동으로 합쳐져요.</p>
          {selectablePendingForLink.length > 0 ? (
            <div className="divide-y divide-border rounded-lg border border-border bg-card">
              {selectablePendingForLink.map((member) => {
                const active = selectedLinkPendingId === member.id;
                return (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => setSelectedLinkPendingId(member.id)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors ${active ? 'bg-primary-tint/45' : 'hover:bg-muted/35'}`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{member.email}</p>
                      <p className="text-xs text-muted-foreground">{member.role}</p>
                    </div>
                    {active ? <Check aria-hidden="true" className="size-4 shrink-0 text-primary" /> : null}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-border-strong px-3 py-4 text-center text-xs text-muted-foreground">
              연결할 수 있는 초대 대기 계정이 없어요. 새로 초대를 이용해 보세요.
            </p>
          )}
        </div>
      ) : null}

      {linkMode === 'invite' ? (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-muted-foreground break-keep">이메일로 초대를 보내면 초대 대기 상태에 연결이 함께 예약돼요.</p>
          <div>
            <label className={labelClass} htmlFor="link-invite-email">
              이메일
            </label>
            <Input id="link-invite-email" wrapperClassName="mt-1.5" type="email" placeholder="이메일 주소" value={linkInviteEmail} onChange={(event) => setLinkInviteEmail(event.target.value)} />
          </div>
          <div>
            <span className={labelClass}>역할</span>
            <Select value={linkInviteRole} onValueChange={(value) => setLinkInviteRole(value as Role)}>
              <SelectTrigger className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="구성원">구성원</SelectItem>
                <SelectItem value="관리자">관리자</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : null}
    </div>
  ) : null;

  const outsiderLinkFooter = (
    <>
      {currentLinkedPending ? (
        <Button
          variant="ghost"
          className="mr-auto text-destructive"
          onClick={() => {
            const target = linkOutsider;
            setMembers((prev) => prev.map((item) => (item.linkedOutsider === target ? { ...item, linkedOutsider: undefined } : item)));
            setLinkOutsider(null);
          }}
        >
          예약 해제
        </Button>
      ) : null}
      <Button variant="outline" onClick={() => setLinkOutsider(null)}>
        취소
      </Button>
      <Button disabled={isLinkConfirmDisabled} onClick={() => void handleConfirmOutsiderLink()}>
        {linkMode === 'member' ? '연결하기' : linkMode === 'pending' ? '연결 예약' : '초대 및 연결 예약'}
      </Button>
    </>
  );
  const renderResponsiveOverlay = ({
    open,
    onClose,
    title,
    body,
    footer,
    subView,
    bodyClassName
  }: {
    open: boolean;
    onClose: () => void;
    title: string;
    body: ReactNode;
    footer: ReactNode;
    subView?: MemberBusinessSubView;
    bodyClassName?: string;
  }) => (
    <ResponsiveOverlay
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          subView?.reset();
          onClose();
        }
      }}
    >
      <ResponsiveOverlayContent aria-describedby={undefined}>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>{subView?.editing ? subView.titleContent : title}</ResponsiveOverlayTitle>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody sheetClassName={`gap-4 pr-0.5 ${bodyClassName ?? ''}`} dialogClassName={`flex max-h-[calc(100dvh-11rem)] flex-col gap-4 ${bodyClassName ?? ''}`}>
          {subView?.editing ? subView.bodyContent : body}
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter sheetClassName="flex-wrap">{subView?.editing ? subView.footerContent : footer}</ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
  return (
    <DesignAppShell activeNav="settings" title="가계부 설정">
      <div className="flex w-full flex-col gap-5">
        <nav aria-label="가계부 설정 메뉴" className="grid grid-cols-2 gap-1.5 min-[520px]:grid-cols-4 md:hidden">
          {SETTING_MENUS.map((menu) => {
            const isActive = activeTab === menu.value;
            const MenuIcon = menu.value === 'assets' ? CreditCard : menu.value === 'fixed' ? Repeat : menu.value === 'budget' ? Tags : Settings2;
            return (
              <Link
                key={menu.value}
                href={buildPreviewHref(menu.href, previewQuery)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 max-[359px]:gap-1.5 max-[359px]:px-2',
                  isActive ? 'border-primary/45 bg-primary-tint/55 text-primary' : 'border-border bg-card text-foreground hover:border-border-strong hover:bg-muted/35'
                )}
              >
                <MenuIcon aria-hidden="true" className={cn('size-4 shrink-0 max-[359px]:size-3.5', isActive ? 'text-primary' : 'text-muted-foreground')} />
                <span className="min-w-0 flex-1 text-xs font-semibold break-keep max-[359px]:text-[11px] max-[359px]:whitespace-nowrap">{menu.label}</span>
                <ChevronRight aria-hidden="true" className={cn('size-4 shrink-0 max-[359px]:size-3', isActive ? 'text-primary' : 'text-muted-foreground')} />
              </Link>
            );
          })}
        </nav>
        <Tabs variant="underline" value={activeTab} className="hidden md:block">
          <TabsList className="w-full justify-start border-b-0">
            {SETTING_MENUS.map((menu) => (
              <TabsTrigger key={menu.value} value={menu.value} asChild className="group flex-none border-b-0 focus-visible:ring-0">
                <Link href={buildPreviewHref(menu.href, previewQuery)}>
                  <span className="relative inline-flex after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-transparent after:content-[''] group-data-[state=active]:after:bg-primary">
                    {menu.label}
                  </span>
                </Link>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {activeTab === 'assets' ? (
          <SettingsAssetsTab
            owners={ownerNames}
            pendingOwners={pendingOwnerNames}
            assets={assets}
            onAssetsChange={setAssets}
            cards={cards}
            onCardsChange={setCards}
            fixedIncomes={fixedIncomes}
            fixedExpenses={fixedExpenses}
          />
        ) : activeTab === 'budget' ? (
          <SettingsBudgetTab
            canConfigure={canConfigure}
            categories={categories}
            onCategoriesChange={setCategories}
            fixedIncomes={fixedIncomes}
            fixedExpenses={fixedExpenses}
            previewQuery={previewQuery}
          />
        ) : activeTab === 'fixed' ? (
          <SettingsFixedTab
            owners={ownerNames}
            actualUsers={actualUserNames}
            assets={assets}
            cards={cards}
            categories={categories}
            fixedIncomes={fixedIncomes}
            onFixedIncomesChange={setFixedIncomes}
            fixedExpenses={fixedExpenses}
            onFixedExpensesChange={setFixedExpenses}
          />
        ) : (
          <>
            <section className={sectionClass}>
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-base font-bold">기본 정보</h2>
                {isOwner ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditName(true);
                    }}
                  >
                    수정
                  </Button>
                ) : null}
              </div>
              <dl className="divide-y divide-border text-sm">
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-muted-foreground">가계부 이름</dt>
                  <dd className="flex min-w-0 items-center gap-1.5 font-semibold">
                    <LedgerIcon iconKey={currentLedger.iconKey} className="size-4 shrink-0 text-primary" />
                    <span className="truncate">{name}</span>
                  </dd>
                </div>
              </dl>
              <div className="mt-2 border-t border-border pt-3">
                <Checkbox
                  label="세무정보 기록하기"
                  description="추후 업데이트 예정인 연말정산·종합소득세 신고 기능에서 활용할 정보를 미리 기록해 둘 수 있어요."
                  checked={taxEnabled}
                  disabled={!isOwner}
                  onCheckedChange={(checked) => {
                    const nextEnabled = checked === true;
                    setTaxRecordingEnabled(nextEnabled);
                    if (nextEnabled) {
                      void dialog
                        .alert({
                          title: '구성원별 세무 기록을 설정해 주세요',
                          description: '아래 참여 구성원·미참여 구성원 관리에서 근로자·부양가족·사업자 여부를 등록하면 알맞은 세무 항목이 열려요.'
                        })
                        .then(() => {
                          membersSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        });
                    }
                  }}
                />
              </div>
            </section>
            <SettingsMembersSection
              sectionRef={membersSectionRef}
              members={members}
              outsiders={outsiders}
              taxEnabled={taxEnabled}
              onOpenInvite={() => setInviteOpen(true)}
              onOpenAddOutsider={() => setOutsiderOpen(true)}
              onManageMember={(member) => {
                setEditMember(member);
                setDraftRole(member.role);
              }}
              onManageOutsider={(person) => {
                setEditOutsider(person);
                setDraftOutsiderName(person);
              }}
            />
            {isOwner ? (
              <section className={sectionClass}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-bold">가계부 삭제</h2>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive"
                    onClick={async () => {
                      const expectedPhrase = `${name} 삭제`;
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
                        void dialog.alert({
                          title: '가계부가 삭제되었어요',
                          description: `${name} 가계부 삭제가 완료되었어요.`
                        });
                      }
                    }}
                  >
                    삭제
                  </Button>
                </div>
              </section>
            ) : null}
          </>
        )}
      </div>
      <LedgerFormOverlay
        open={editName}
        onOpenChange={setEditName}
        mode="edit"
        initialName={currentLedger.name}
        initialIconKey={currentLedger.iconKey}
        onSubmit={(values) => {
          updateDesignLedger(currentLedger.id, values);
          setEditName(false);
        }}
      />
      <MemberInviteDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        onInvite={({ name: nextName, email, role }) => {
          setMembers((prev) => [...prev, { id: `invite-${Date.now()}`, name: nextName, email, role, pending: true }]);
        }}
      />
      {renderResponsiveOverlay({
        open: Boolean(editMember),
        onClose: () => setEditMember(null),
        title: memberManageTitle,
        body: memberManageBody,
        footer: memberManageFooter,
        subView: memberBusinessSubView
      })}
      {renderResponsiveOverlay({
        open: Boolean(editOutsider),
        onClose: () => setEditOutsider(null),
        title: outsiderManageTitle,
        body: outsiderManageBody,
        footer: outsiderManageFooter,
        subView: outsiderBusinessSubView
      })}
      {renderResponsiveOverlay({
        open: Boolean(linkOutsider),
        onClose: () => setLinkOutsider(null),
        title: linkOutsider ? `${linkOutsider} 계정 연결` : '계정 연결',
        body: outsiderLinkBody,
        footer: outsiderLinkFooter,
        bodyClassName: 'h-[23rem] overflow-y-auto'
      })}
      <OutsiderAddDialog
        open={outsiderOpen}
        onOpenChange={setOutsiderOpen}
        existingNames={outsiders}
        onAdd={(nextName) => {
          setOutsiders((prev) => [...prev, nextName]);
        }}
      />
    </DesignAppShell>
  );
};
