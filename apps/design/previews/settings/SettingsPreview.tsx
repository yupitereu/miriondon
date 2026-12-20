'use client';

import {
  FilterMultiSelect,
  ProfileAvatar,
  ProfileAvatarColorPicker,
  ProfileSummary,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog,
  type ProfileAvatarColor
} from '@repo/ui-composition';
import { Badge, Button, Checkbox, Input, NoticeBox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Tabs, TabsList, TabsTrigger, cn } from '@repo/ui-core';
import { ArrowLeft, ChevronRight, CreditCard, ExternalLink, Repeat, RotateCw, Settings2, Tags, X } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';

import { MemberInviteDialog, OutsiderAddDialog } from '@/previews/settings/MemberInviteDialogs';
import { SettingsAssetsTab } from '@/previews/settings/SettingsAssetsTab';
import { SettingsBudgetTab } from '@/previews/settings/SettingsBudgetTab';
import { SettingsFixedTab } from '@/previews/settings/SettingsFixedTab';
import { SettingsMembersSection } from '@/previews/settings/SettingsMembersSection';
import { SettingsPlanSection } from '@/previews/settings/SettingsPlanSection';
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
import { FIRST_DEMO_LEDGER_MONTH } from '@/previews/settlement/annual-settlement-data';
import { DesignAppShell } from '@/shared/DesignAppShell';
import { LedgerFormOverlay } from '@/shared/LedgerFormOverlay';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { MemberTaxSettings, useMemberBusinessSubView, type MemberBusinessSubView } from '@/shared/MemberTaxSettings';
import { LedgerIcon, findDesignLedger, setTaxRecordingEnabled, updateDesignLedger, useActiveLedgerId, useDesignLedgers, useTaxRecordingEnabled } from '@/shared/design-ledger-settings';
import { DESIGN_PROFILE_NAME, renameMemberTaxOwner } from '@/shared/design-personal-businesses';
import { canStartDesignTrial, PLAN_LIMITS, useDesignPlan } from '@/shared/design-plan';

type Role = SettingsRole;
type Member = SettingsMember;
const sectionClass = 'rounded-xl border border-border bg-card p-4 sm:p-5';
const labelClass = 'text-sm font-semibold text-foreground';

export const SettingsPreview = ({ activeTab = 'assets', previewQuery }: { activeTab?: SettingTabKey; previewQuery?: string } = {}) => {
  const ledgers = useDesignLedgers();
  const activeLedgerId = useActiveLedgerId();
  const currentLedger = findDesignLedger(ledgers, activeLedgerId);
  const firstMonth = activeLedgerId === 'home' || activeLedgerId === 'personal' ? FIRST_DEMO_LEDGER_MONTH : null;
  const plan = useDesignPlan(activeLedgerId);
  const name = currentLedger.name;
  const { members, outsiders, expiredInvitations, assets, cards, categories, fixedIncomes, fixedExpenses } = useSettingsStore(activeLedgerId);

  const setMembers = (updater: (prev: Member[]) => Member[]) => updateSettingsStore(activeLedgerId, (prev) => ({ ...prev, members: updater(prev.members) }));
  const setOutsiders = (updater: (prev: string[]) => string[]) => updateSettingsStore(activeLedgerId, (prev) => ({ ...prev, outsiders: updater(prev.outsiders) }));
  const setAssets = (updater: (prev: LedgerAssetRecord[]) => LedgerAssetRecord[]) => updateSettingsStore(activeLedgerId, (prev) => ({ ...prev, assets: updater(prev.assets) }));
  const setCards = (updater: (prev: LedgerCardRecord[]) => LedgerCardRecord[]) => updateSettingsStore(activeLedgerId, (prev) => ({ ...prev, cards: updater(prev.cards) }));
  const setCategories = (updater: (prev: LedgerCategoryRecord[]) => LedgerCategoryRecord[]) => updateSettingsStore(activeLedgerId, (prev) => ({ ...prev, categories: updater(prev.categories) }));
  const setFixedIncomes = (updater: (prev: FixedIncomeRuleRecord[]) => FixedIncomeRuleRecord[]) =>
    updateSettingsStore(activeLedgerId, (prev) => ({ ...prev, fixedIncomes: updater(prev.fixedIncomes) }));
  const setFixedExpenses = (updater: (prev: FixedExpenseRuleRecord[]) => FixedExpenseRuleRecord[]) =>
    updateSettingsStore(activeLedgerId, (prev) => ({ ...prev, fixedExpenses: updater(prev.fixedExpenses) }));

  const membersSectionRef = useRef<HTMLElement>(null);
  const [editName, setEditName] = useState(false);
  const taxEnabled = useTaxRecordingEnabled();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editMember, setEditMember] = useState<Member | null>(null);
  const [draftRole, setDraftRole] = useState('구성원');
  const [resendEmail, setResendEmail] = useState('');
  const [resendEmailInvalid, setResendEmailInvalid] = useState(false);
  const [resendingMember, setResendingMember] = useState(false);
  const [outsiderOpen, setOutsiderOpen] = useState(false);
  const [editOutsider, setEditOutsider] = useState<string | null>(null);
  const [draftOutsiderName, setDraftOutsiderName] = useState('');
  const [outsiderAvatarColor, setOutsiderAvatarColor] = useState<ProfileAvatarColor>('wine');
  const [editingOutsiderProfile, setEditingOutsiderProfile] = useState(false);
  const [linkOutsider, setLinkOutsider] = useState<string | null>(null);
  const [linkInviteEmail, setLinkInviteEmail] = useState('');
  const [linkInviteRole, setLinkInviteRole] = useState<Role>('구성원');
  const participants = members.filter((member) => !member.pending);
  const pending = members.filter((member) => member.pending);
  const canInvite = () => {
    if (participants.length + pending.length < PLAN_LIMITS[plan.plan]) return true;
    void dialog.alert({
      title: '참여 정원이 가득 찼어요',
      description:
        plan.plan === '무료' && canStartDesignTrial(activeLedgerId)
          ? isOwner
            ? '플러스 무료 체험 또는 상위 플랜을 확인해 주세요.'
            : '소유자에게 플러스 무료 체험 또는 플랜 변경을 요청해 주세요.'
          : '상위 플랜의 참여 정원을 확인해 주세요.'
    });
    return false;
  };

  const transfer = async (member: Member) => {
    const ok = await dialog.confirm({
      title: '소유권을 이전할까요?',
      description: `${member.name}님이 소유자가 되고, 내 역할은 관리자로 변경돼요. 다음 결제는 새 소유자의 결제수단으로 진행되며 결제되지 않으면 결제일 다음 날 무료 플랜이 적용돼요.`,
      confirmText: '소유권 이전'
    });
    if (ok) {
      setMembers((prev) => prev.map((item) => (item.id === member.id ? { ...item, role: '소유자' } : item.role === '소유자' ? { ...item, role: '관리자' } : item)));
      setEditMember(null);
    }
  };
  const removeMember = async (member: Member) => {
    const ok = await dialog.confirm({ title: `${member.name}님을 내보낼까요?`, description: '접근은 종료되지만 미참여 구성원과 기존 기록은 유지돼요.', confirmText: '내보내기' });
    if (ok) {
      updateSettingsStore(activeLedgerId, (prev) => ({ ...prev, members: prev.members.filter((item) => item.id !== member.id), outsiders: [...prev.outsiders, member.name] }));
      setEditMember(null);
    }
  };
  const cancelInvite = async (member: Member) => {
    const ok = await dialog.confirm({
      title: `${member.name}님 초대를 취소할까요?`,
      description: '초대만 취소되며 미참여 구성원과 연결된 기록은 유지돼요.',
      confirmText: '초대 취소',
      variant: 'destructive'
    });
    if (ok) {
      updateSettingsStore(activeLedgerId, (prev) => ({ ...prev, members: prev.members.filter((item) => item.id !== member.id), outsiders: [...prev.outsiders, member.name] }));
      setEditMember(null);
    }
  };
  const myRole = members.find((item) => item.id === 'me')?.role ?? '구성원';
  const isOwner = myRole === '소유자';
  const canConfigure = myRole === '소유자' || myRole === '관리자';
  const ownerNames = members.map((member) => member.name);
  const [selectedOwners, setSelectedOwners] = useState<Set<string>>(() => new Set());
  const activeSelectedOwners = new Set(Array.from(selectedOwners).filter((owner) => ownerNames.includes(owner)));
  const ownerFilter = (mobile: boolean) =>
    activeTab === 'assets' && ownerNames.length > 1 ? (
      <FilterMultiSelect
        label="구성원"
        options={ownerNames}
        selected={activeSelectedOwners}
        onChange={setSelectedOwners}
        renderOption={(option) => <MemberAvatar name={option} size="xs" />}
        align="end"
        variant={mobile ? 'ghost' : 'outlined'}
        className={mobile ? '-mr-2 min-h-9 max-w-none' : undefined}
      />
    ) : null;
  const pendingOwnerNames = pending.map((member) => member.name);
  const actualUserNames = [...ownerNames, ...outsiders];
  const memberManageOwner = editMember ? (editMember.id === 'me' ? DESIGN_PROFILE_NAME : editMember.name) : null;
  const memberBusinessSubView = useMemberBusinessSubView(memberManageOwner);
  const memberManageTitle = resendingMember ? (
    <span className="flex items-center gap-1.5">
      <button
        type="button"
        aria-label="돌아가기"
        onClick={() => setResendingMember(false)}
        className="-ml-1 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
      >
        <ArrowLeft className="size-4" />
      </button>
      다시 초대
    </span>
  ) : editMember ? (
    `${editMember.name} 관리`
  ) : (
    '구성원 관리'
  );
  const memberManageBody = editMember ? (
    resendingMember ? (
      <div>
        <label className={labelClass} htmlFor="resend-invitation-email">
          초대 이메일
        </label>
        <Input
          id="resend-invitation-email"
          type="email"
          wrapperClassName="mt-2"
          placeholder="이메일 주소를 입력해 주세요"
          value={resendEmail}
          invalid={resendEmailInvalid}
          onChange={(event) => {
            setResendEmail(event.target.value);
            setResendEmailInvalid(false);
          }}
        />
        <p className="mt-1.5 text-xs text-muted-foreground">새 초대 링크는 발송 후 7일 동안 유효해요.</p>
      </div>
    ) : (
      <>
        <ProfileSummary
          name={editMember.name}
          badge={editMember.pending ? <Badge variant="warning">{editMember.invitationExpired ? '초대 만료' : '초대중'}</Badge> : null}
          subtitle={editMember.invitationExpired ? '만료된 초대예요.' : editMember.email}
        />
        {(editMember.id !== 'me' && editMember.role !== '소유자') || (taxEnabled && memberManageOwner) ? (
          <div className={editMember.id !== 'me' && editMember.role !== '소유자' ? 'space-y-4 border-t border-border pt-4' : 'space-y-4'}>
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
          </div>
        ) : null}
      </>
    )
  ) : null;
  const memberManageFooter =
    editMember && resendingMember ? (
      <>
        <Button type="button" variant="outline" onClick={() => setResendingMember(false)}>
          취소
        </Button>
        <Button
          type="button"
          onClick={() => {
            const email = resendEmail.trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
              setResendEmailInvalid(true);
              void dialog.alert({ title: '이메일을 확인해 주세요' });
              return;
            }
            setMembers((prev) => prev.map((member) => (member.id === editMember.id ? { ...member, email, invitationExpired: false } : member)));
            setResendingMember(false);
            setEditMember(null);
            void dialog.alert({ title: '초대 메일을 다시 보냈어요', description: '새 링크가 발송되었고 이전 링크는 사용할 수 없어요.' });
          }}
        >
          발송
        </Button>
      </>
    ) : (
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
        {editMember && editMember.pending && canConfigure ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setResendEmail(editMember.email);
              setResendEmailInvalid(false);
              setResendingMember(true);
            }}
          >
            다시 초대
          </Button>
        ) : null}
        <Button
          variant="outline"
          onClick={() => {
            setResendingMember(false);
            setEditMember(null);
          }}
        >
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
            저장
          </Button>
        ) : null}
      </>
    );
  const openLinkOverlay = (person: string) => {
    if (!canInvite()) return;
    setLinkOutsider(person);
    setLinkInviteEmail('');
    setLinkInviteRole('구성원');
  };
  const trimmedOutsiderName = draftOutsiderName.trim();
  const isDuplicateOutsiderName = Boolean(
    editOutsider && trimmedOutsiderName && (outsiders.some((person) => person !== editOutsider && person === trimmedOutsiderName) || members.some((member) => member.name === trimmedOutsiderName))
  );
  const outsiderBusinessSubView = useMemberBusinessSubView(editOutsider);
  const outsiderManageTitle = editingOutsiderProfile ? (
    <span className="flex items-center gap-1.5">
      <button
        type="button"
        aria-label="돌아가기"
        onClick={() => setEditingOutsiderProfile(false)}
        className="-ml-1 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
      >
        <ArrowLeft className="size-4" />
      </button>
      프로필 수정
    </span>
  ) : editOutsider ? (
    `${editOutsider} 관리`
  ) : (
    '미참여 구성원 관리'
  );
  const outsiderManageBody = editOutsider ? (
    editingOutsiderProfile ? (
      <div className="grid min-w-0 gap-3">
        <div className="flex justify-center">
          <ProfileAvatar name={trimmedOutsiderName || editOutsider} color={outsiderAvatarColor} variant="non-member" className="size-14 text-base" />
        </div>
        <div className="grid gap-1.5">
          <span className="text-xs font-semibold">프로필 색상</span>
          <ProfileAvatarColorPicker value={outsiderAvatarColor} onChange={setOutsiderAvatarColor} />
        </div>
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
      </div>
    ) : (
      <>
        <ProfileSummary
          name={editOutsider}
          avatarColor={outsiderAvatarColor}
          avatarVariant="non-member"
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setDraftOutsiderName(editOutsider);
                setEditingOutsiderProfile(true);
              }}
            >
              수정
            </Button>
          }
        />
        <div className="space-y-4 border-t border-border pt-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-foreground">구성원 초대</p>
              <p className="mt-0.5 text-xs text-muted-foreground break-keep">초대하면 기존 자산과 거래를 이어받아요.</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0"
              onClick={() => {
                const target = editOutsider;
                setEditingOutsiderProfile(false);
                setEditOutsider(null);
                openLinkOverlay(target);
              }}
            >
              초대
            </Button>
          </div>
          {taxEnabled ? <MemberTaxSettings owner={editOutsider} onAddBusiness={outsiderBusinessSubView.openAdd} onEditBusiness={outsiderBusinessSubView.openEdit} /> : null}
        </div>
      </>
    )
  ) : null;
  const outsiderManageFooter = editingOutsiderProfile ? (
    <>
      <Button type="button" variant="outline" onClick={() => setEditingOutsiderProfile(false)}>
        취소
      </Button>
      <Button
        type="button"
        disabled={!trimmedOutsiderName || isDuplicateOutsiderName}
        onClick={() => {
          if (!editOutsider) return;
          if (trimmedOutsiderName !== editOutsider) {
            renameMemberTaxOwner(editOutsider, trimmedOutsiderName);
            setOutsiders((prev) => prev.map((item) => (item === editOutsider ? trimmedOutsiderName : item)));
            setEditOutsider(trimmedOutsiderName);
          }
          setEditingOutsiderProfile(false);
        }}
      >
        저장
      </Button>
    </>
  ) : (
    <>
      {editOutsider ? (
        <Button
          variant="ghost"
          className="mr-auto text-destructive"
          onClick={async () => {
            const target = editOutsider;
            const reasons = [
              assets.some((item) => !item.deletedAt && item.owner === target) ? '자산' : null,
              cards.some((item) => !item.deletedAt && item.owner === target) ? '카드' : null,
              fixedIncomes.some((item) => item.owner === target) ? '고정 수입' : null,
              fixedExpenses.some((item) => item.actualUser === target) ? '고정 지출' : null
            ].filter(Boolean);
            if (reasons.length) {
              await dialog.alert({ title: '구성원을 삭제할 수 없어요', description: `연결된 ${reasons.join('·')}을 먼저 정리해 주세요.` });
              return;
            }
            if (await dialog.confirm({ title: `${target}님을 삭제할까요?`, description: '기존 거래 내역은 유지돼요.', confirmText: '삭제' })) {
              setOutsiders((prev) => prev.filter((item) => item !== target));
              setEditingOutsiderProfile(false);
              setEditOutsider(null);
            }
          }}
        >
          삭제
        </Button>
      ) : null}
      <Button
        variant="outline"
        onClick={() => {
          setEditingOutsiderProfile(false);
          setEditOutsider(null);
        }}
      >
        닫기
      </Button>
    </>
  );

  const outsiderLinkBody = linkOutsider ? (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-semibold">{linkOutsider}님을 초대해요</p>
      <p className="text-xs text-muted-foreground">초대 링크는 발송 후 7일 동안 유효해요.</p>
      <label className={labelClass} htmlFor="link-invite-email">
        이메일
      </label>
      <Input id="link-invite-email" type="email" value={linkInviteEmail} onChange={(event) => setLinkInviteEmail(event.target.value)} placeholder="이메일 주소" />
      <span className={labelClass}>역할</span>
      <Select value={linkInviteRole} onValueChange={(value) => setLinkInviteRole(value as Role)}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="구성원">구성원</SelectItem>
          <SelectItem value="관리자">관리자</SelectItem>
        </SelectContent>
      </Select>
    </div>
  ) : null;
  const outsiderLinkFooter = (
    <>
      <Button variant="outline" onClick={() => setLinkOutsider(null)}>
        취소
      </Button>
      <Button
        disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(linkInviteEmail.trim())}
        onClick={async () => {
          if (!linkOutsider) return;
          const person = linkOutsider;
          const email = linkInviteEmail.trim();
          const confirmed = await dialog.confirm({
            title: `${person}님을 초대할까요?`,
            description: `${email} 주소로 초대 메일을 보내고, 수락하면 기존 자산과 거래를 이어받아요.`,
            confirmText: '초대'
          });
          if (!confirmed) return;
          updateSettingsStore(activeLedgerId, (prev) => ({
            ...prev,
            outsiders: prev.outsiders.filter((item) => item !== person),
            expiredInvitations: prev.expiredInvitations.filter((item) => item !== person),
            members: [...prev.members, { id: crypto.randomUUID(), name: person, email, role: linkInviteRole, pending: true }]
          }));
          setLinkOutsider(null);
          void dialog.alert({ title: '초대 메일을 보냈어요', description: '초대 링크는 발송 후 7일 동안 유효해요.' });
        }}
      >
        초대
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
    title: ReactNode;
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
      <ResponsiveOverlayContent aria-describedby={undefined} preventOutsideDismiss>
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
    <DesignAppShell activeNav="settings" title="가계부 설정" mobileActions={ownerFilter(true)} desktopActions={ownerFilter(false)}>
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
            selectedOwners={activeSelectedOwners}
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
            {expiredInvitations.length > 0 && canConfigure ? (
              <NoticeBox variant="warning">
                <div className="flex items-start justify-between gap-2 sm:items-center">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                    <p className="text-xs leading-5 font-medium text-foreground break-keep">
                      <strong className="font-bold text-warning">
                        {expiredInvitations.length <= 2 ? `${expiredInvitations.join('·')}님` : `${expiredInvitations[0]}님 외 ${expiredInvitations.length - 1}명`}
                      </strong>
                      의 초대가 기간 내 수락되지 않아 만료됐어요.
                    </p>
                    {expiredInvitations.length === 1 && outsiders.includes(expiredInvitations[0]!) ? (
                      <button
                        type="button"
                        onClick={() => openLinkOverlay(expiredInvitations[0]!)}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-xs font-bold text-warning underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                      >
                        <RotateCw aria-hidden="true" className="size-3.5" />
                        <span>다시 초대</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => membersSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 text-xs font-bold text-warning underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                      >
                        <span>구성원 보기</span>
                        <ChevronRight aria-hidden="true" className="size-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="초대 만료 알림 닫기"
                    onClick={() => updateSettingsStore(activeLedgerId, (prev) => ({ ...prev, expiredInvitations: [] }))}
                    className="-my-1 -mr-1 inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-warning/80 transition-colors hover:bg-warning/15 hover:text-warning focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                </div>
              </NoticeBox>
            ) : null}
            <section className={sectionClass}>
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-base font-bold">기본 정보</h2>
                {isOwner || myRole === '관리자' ? (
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
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-muted-foreground">소유자</dt>
                  <dd className="flex min-w-0 items-center font-semibold">
                    {(() => {
                      const ownerMember = members.find((member) => member.role === '소유자');
                      return ownerMember ? <MemberAvatar name={ownerMember.name} size="sm" /> : '—';
                    })()}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-muted-foreground">생성일</dt>
                  <dd className="font-semibold tabular-nums">2026년 12월 4일</dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="shrink-0 text-muted-foreground">장부 시작월</dt>
                  <dd className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-right">
                    {firstMonth ? (
                      <Button asChild variant="link" size="sm" className="h-auto px-0 py-1 text-sm tabular-nums">
                        <Link href={buildPreviewHref('/preview/settlement', previewQuery, { month: `${firstMonth.year}-${String(firstMonth.month).padStart(2, '0')}` })}>
                          <ExternalLink aria-hidden="true" className="size-3.5" />
                          {firstMonth.year}년 {firstMonth.month}월
                        </Link>
                      </Button>
                    ) : (
                      <span className="text-muted-foreground">생성된 월 없음</span>
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-muted-foreground">기준 통화</dt>
                  <dd className="font-semibold">원 (KRW)</dd>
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
            <SettingsPlanSection ledgerId={activeLedgerId} members={members} isOwner={isOwner} />
            <SettingsMembersSection
              sectionRef={membersSectionRef}
              members={members}
              outsiders={outsiders}
              taxEnabled={taxEnabled}
              onOpenInvite={() => {
                if (canInvite()) setInviteOpen(true);
              }}
              onOpenAddOutsider={() => setOutsiderOpen(true)}
              onManageMember={(member) => {
                setEditMember(member);
                setDraftRole(member.role);
                setResendEmail(member.email);
                setResendEmailInvalid(false);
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
        existingNames={[...outsiders, ...members.map((member) => member.name)]}
        onInvite={({ name: nextName, email, role }) => {
          setMembers((prev) => [...prev, { id: `invite-${Date.now()}`, name: nextName, email, role, pending: true }]);
          void dialog.alert({ title: '초대 메일을 보냈어요', description: '초대 링크는 발송 후 7일 동안 유효해요.' });
        }}
      />
      {renderResponsiveOverlay({
        open: Boolean(editMember),
        onClose: () => {
          setResendingMember(false);
          setEditMember(null);
        },
        title: memberManageTitle,
        body: memberManageBody,
        footer: memberManageFooter,
        subView: memberBusinessSubView
      })}
      {renderResponsiveOverlay({
        open: Boolean(editOutsider),
        onClose: () => {
          setEditingOutsiderProfile(false);
          setEditOutsider(null);
        },
        title: outsiderManageTitle,
        body: outsiderManageBody,
        footer: outsiderManageFooter,
        subView: outsiderBusinessSubView
      })}
      {renderResponsiveOverlay({
        open: Boolean(linkOutsider),
        onClose: () => setLinkOutsider(null),
        title: linkOutsider ? `${linkOutsider} 초대` : '구성원 초대',
        body: outsiderLinkBody,
        footer: outsiderLinkFooter
      })}
      <OutsiderAddDialog
        open={outsiderOpen}
        onOpenChange={setOutsiderOpen}
        existingNames={[...outsiders, ...members.map((member) => member.name)]}
        onAdd={(nextName) => {
          setOutsiders((prev) => [...prev, nextName]);
        }}
      />
    </DesignAppShell>
  );
};
