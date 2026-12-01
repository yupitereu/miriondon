'use client';

import { ResponsiveOverlay, ResponsiveOverlayBody, ResponsiveOverlayContent, ResponsiveOverlayFooter, ResponsiveOverlayHeader, ResponsiveOverlayTitle, dialog } from '@repo/ui-composition';
import { Badge, Button, Checkbox, Input, NoticeBox, NumberInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { ArrowLeft, ArrowRight, Check, Landmark, Plus, Settings2, Trash2, Users, Wallet } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';

import { MemberInviteDialog, OutsiderAddDialog } from '@/previews/settings/MemberInviteDialogs';
import { SettingsMembersSection } from '@/previews/settings/SettingsMembersSection';
import { type SettingsMember, type SettingsRole } from '@/previews/settings/settings-store';
import { MiriondonSymbol, MiriondonWordmark } from '@/shared/BrandLogo';
import { LedgerIconPicker } from '@/shared/LedgerIconPicker';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { MemberTaxSettings, useMemberBusinessSubView } from '@/shared/MemberTaxSettings';
import { formatWon } from '@/shared/design-format';
import { addDesignLedger, setOnboardingChecklistOpen, setTaxRecordingEnabled, type LedgerIconKey } from '@/shared/design-ledger-settings';
import { DESIGN_PROFILE_EMAIL, DESIGN_PROFILE_NAME, normalizeMemberBaseName, useAllMemberTaxStatuses, usePersonalBusinesses, usePersonalProfile } from '@/shared/design-personal-businesses';
import { showValidationAlert } from '@/shared/design-validation';

const subscribeNoop = () => () => {};
const getClientSearch = () => window.location.search;
const getServerSearch = () => '';

type QuickLivingAsset = {
  id: string;
  kind: '일반계좌' | '현금';
  name: string;
  owner: string;
  institution?: string;
  memo?: string;
  balance: number;
};

const ONBOARDING_STEPS = [
  {
    key: 'basic',
    label: '기본 정보',
    title: '가계부 기본 정보를 설정해요',
    description: '가계부 이름과 아이콘을 정하고, 세무정보 기록 여부를 선택해 주세요.',
    icon: Settings2
  },
  {
    key: 'members',
    label: '구성원',
    title: '함께 쓸 구성원을 초대해요',
    description: '혼자 쓰신다면 바로 넘어가도 돼요.',
    icon: Users
  },
  {
    key: 'living-account',
    label: '생활비 계좌',
    title: '생활비로 쓸 계좌나 현금을 등록해요',
    description: '생활비로 사용하는 계좌나 현금을 1개 이상 등록하면 바로 시작할 수 있어요. 카드·고정 내역·예산은 시작 후 가이드에서 차근차근 설정해요.',
    icon: Wallet
  }
] as const;

const INITIAL_ONBOARDING_MEMBERS: SettingsMember[] = [{ id: 'me', name: DESIGN_PROFILE_NAME, email: DESIGN_PROFILE_EMAIL, role: '소유자' }];

const sectionClass = 'rounded-xl border border-border bg-card p-4 sm:p-5';

export const OnboardingPreview = () => {
  const router = useRouter();
  const search = useSyncExternalStore(subscribeNoop, getClientSearch, getServerSearch);
  const [step, setStep] = useState(0);

  // Step 1: 기본 정보
  const [ledgerName, setLedgerName] = useState('우리집 가계부');
  const [iconKey, setIconKey] = useState<LedgerIconKey>('home');
  const [taxEnabled, setTaxEnabled] = useState(false);

  // Step 2: 구성원
  const [members, setMembers] = useState<SettingsMember[]>(INITIAL_ONBOARDING_MEMBERS);
  const [outsiders, setOutsiders] = useState<string[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [outsiderOpen, setOutsiderOpen] = useState(false);
  const [editMember, setEditMember] = useState<SettingsMember | null>(null);
  const [draftRole, setDraftRole] = useState<SettingsRole>('구성원');
  const [editOutsider, setEditOutsider] = useState<string | null>(null);

  // Step 3: 생활비 계좌 · 현금 빠른 등록
  const [livingAssets, setLivingAssets] = useState<QuickLivingAsset[]>([]);
  const [assetKind, setAssetKind] = useState<'일반계좌' | '현금'>('일반계좌');
  const [assetOwner, setAssetOwner] = useState(DESIGN_PROFILE_NAME);
  const [assetName, setAssetName] = useState('');
  const [assetNameInvalid, setAssetNameInvalid] = useState(false);
  const [assetInstitution, setAssetInstitution] = useState('');
  const [assetMemo, setAssetMemo] = useState('');
  const [assetBalance, setAssetBalance] = useState<number | null>(null);

  const personalProfile = usePersonalProfile();
  const memberTaxStatuses = useAllMemberTaxStatuses();
  const allBusinesses = usePersonalBusinesses();
  const manageTaxOwner = editMember ? (editMember.id === 'me' ? DESIGN_PROFILE_NAME : editMember.name) : editOutsider;
  const taxSubView = useMemberBusinessSubView(manageTaxOwner);

  const participants = members.filter((member) => !member.pending);
  const pending = members.filter((member) => member.pending);
  const orderedMembers = [...participants, ...pending];
  const ownerNames = orderedMembers.map((member) => member.name);
  const resolvedAssetOwner = ownerNames.includes(assetOwner) ? assetOwner : (ownerNames[0] ?? DESIGN_PROFILE_NAME);

  const isOwnerTaxUnset = (ownerKey: string) => {
    const taxStatus = ownerKey === DESIGN_PROFILE_NAME ? personalProfile.taxStatus : (memberTaxStatuses[ownerKey] ?? memberTaxStatuses[normalizeMemberBaseName(ownerKey)]);
    const activeBusinessCount = allBusinesses.filter((business) => business.owner === ownerKey && business.active).length;
    return taxStatus === undefined && activeBusinessCount === 0;
  };
  const unsetTaxMembers = taxEnabled
    ? [...orderedMembers.map((member) => ({ display: member.name, key: member.id === 'me' ? DESIGN_PROFILE_NAME : member.name })), ...outsiders.map((person) => ({ display: person, key: person }))]
        .filter((entry) => isOwnerTaxUnset(entry.key))
        .map((entry) => entry.display)
    : [];

  const currentStep = ONBOARDING_STEPS[step] ?? ONBOARDING_STEPS[0];
  const isAddingFromExistingLedger = new URLSearchParams(search).get('entry') === 'add';
  const showHeaderBack = step > 0 || isAddingFromExistingLedger;
  const canProceedBasic = ledgerName.trim().length > 0;
  const canProceedMembers = !taxEnabled || unsetTaxMembers.length === 0;
  const hasLivingAsset = livingAssets.length > 0;
  const canProceedCurrentStep = (step !== 0 || canProceedBasic) && (step !== 1 || canProceedMembers) && (step !== 2 || hasLivingAsset);
  const isLastStep = step === ONBOARDING_STEPS.length - 1;

  const handleAddQuickAsset = () => {
    const trimmed = assetName.trim();
    if (!trimmed) {
      setAssetNameInvalid(true);
      void showValidationAlert([`${assetKind === '현금' ? '현금 이름' : '계좌명'}을 입력해 주세요.`]);
      return;
    }
    setAssetNameInvalid(false);
    setLivingAssets((prev) => [
      ...prev,
      {
        id: `quick-asset-${Date.now()}`,
        kind: assetKind,
        name: trimmed,
        owner: resolvedAssetOwner,
        institution: assetKind === '일반계좌' ? assetInstitution.trim() || undefined : undefined,
        memo: assetMemo.trim() || undefined,
        balance: Math.max(0, Math.trunc(assetBalance ?? 0))
      }
    ]);
    setAssetName('');
    setAssetInstitution('');
    setAssetMemo('');
    setAssetBalance(null);
  };

  const handleFinish = async () => {
    const trimmed = ledgerName.trim();
    if (!trimmed || !hasLivingAsset) return;
    addDesignLedger({ name: trimmed, iconKey });
    setTaxRecordingEnabled(taxEnabled);
    setOnboardingChecklistOpen(true);

    await dialog.alert({
      title: `'${trimmed}' 준비를 마쳤어요`,
      description: '이제 미리온돈과 함께 자산을 체계적으로 관리해 보세요!'
    });
    const nextParams = new URLSearchParams(search);
    nextParams.delete('entry');
    const nextQuery = nextParams.toString();
    router.push(nextQuery ? `/preview/settlement?${nextQuery}` : '/preview/settlement');
  };

  const handleNext = () => {
    if (!canProceedCurrentStep) return;
    if (isLastStep) {
      void handleFinish();
      return;
    }
    setStep((prev) => Math.min(ONBOARDING_STEPS.length - 1, prev + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePrev = () => {
    if (step === 0) {
      if (isAddingFromExistingLedger) router.back();
      return;
    }
    setStep((prev) => Math.max(0, prev - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelInvite = async (member: SettingsMember) => {
    const linkedAssetCount = livingAssets.filter((item) => item.owner === member.name).length;
    if (linkedAssetCount > 0) {
      await dialog.alert({
        title: '초대를 바로 취소할 수 없어요',
        description: `${member.name}님 명의로 등록된 생활비 자산 ${linkedAssetCount}건이 있어요. 먼저 삭제한 뒤 초대를 취소해 주세요.`
      });
      return;
    }
    setMembers((prev) => prev.filter((item) => item.id !== member.id));
  };

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      {/* 상단 고정 헤더 + 3단계 스테퍼 */}
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto w-full max-w-3xl px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {showHeaderBack ? (
                <button
                  type="button"
                  aria-label={step === 0 ? '뒤로가기' : '이전 단계'}
                  onClick={handlePrev}
                  className="-ml-1.5 inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  <ArrowLeft aria-hidden="true" className="size-4.5" />
                </button>
              ) : null}
              <MiriondonSymbol className="size-7 shrink-0" />
              <MiriondonWordmark size="md" />
              <Badge variant="wine" className="ml-1">
                초기 설정
              </Badge>
            </div>

            <span className="text-xs font-bold text-primary tabular-nums">
              {step + 1} / {ONBOARDING_STEPS.length}
            </span>
          </div>

          {/* 모바일 프로그레스 바 */}
          <div className="mt-2.5 md:hidden">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${((step + 1) / ONBOARDING_STEPS.length) * 100}%` }} />
            </div>
            <p className="mt-1.5 text-[11px] font-bold text-primary">
              {step + 1}단계 · {currentStep.label}
            </p>
          </div>

          {/* 태블릿·PC 3단계 가로 스테퍼 */}
          <ol aria-label="온보딩 진행 단계" className="mt-3 hidden grid-cols-3 gap-2 md:grid">
            {ONBOARDING_STEPS.map((item, index) => {
              const isCurrent = index === step;
              const isCompleted = index < step;
              const canJump = index < step || (index > 0 && canProceedBasic && (index <= 1 || canProceedMembers));
              return (
                <li key={item.key} aria-current={isCurrent ? 'step' : undefined}>
                  <button
                    type="button"
                    disabled={!canJump && !isCurrent}
                    onClick={() => {
                      if (canJump) {
                        setStep(index);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    className={cn(
                      'flex w-full items-center gap-2 border-t-2 pt-2 text-left text-xs font-bold transition-colors',
                      isCurrent
                        ? 'border-primary text-primary'
                        : isCompleted
                          ? 'cursor-pointer border-primary/60 text-foreground hover:text-primary'
                          : canJump
                            ? 'cursor-pointer border-border text-muted-foreground hover:border-border-strong hover:text-foreground'
                            : 'border-border text-muted-foreground/60'
                    )}
                  >
                    <span
                      className={cn(
                        'grid size-5 shrink-0 place-items-center rounded-full text-[11px] tabular-nums',
                        isCurrent ? 'bg-primary text-primary-foreground' : isCompleted ? 'bg-primary-tint text-primary' : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {isCompleted ? <Check aria-hidden="true" className="size-3" /> : index + 1}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </header>

      {/* 단계 본문 */}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 pb-28 sm:px-6 sm:py-8 sm:pb-28">
        <div className="space-y-1">
          <h1 className="text-lg font-extrabold tracking-tight text-foreground break-keep sm:text-xl">{currentStep.title}</h1>
          <p className="text-xs leading-relaxed text-muted-foreground break-keep sm:text-sm">{currentStep.description}</p>
        </div>

        {/* Step 1: 가계부 기본 정보 & 세무정보 기록 여부 */}
        {step === 0 ? (
          <section className={cn(sectionClass, 'space-y-5')}>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="onboarding-ledger-name" className="text-sm font-semibold text-foreground">
                이름
              </label>
              <Input id="onboarding-ledger-name" maxLength={30} placeholder="예: 우리집 가계부" value={ledgerName} onChange={(event) => setLedgerName(event.target.value)} />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-foreground">아이콘</span>
              <LedgerIconPicker value={iconKey} onChange={setIconKey} className="sm:max-w-md" buttonClassName="h-11" />
            </div>

            <div className="border-t border-border pt-4">
              <Checkbox
                label="세무정보 기록하기"
                description="추후 업데이트 예정인 연말정산·종합소득세 신고 기능에서 활용할 정보를 미리 기록해 둘 수 있어요. 활성화하면 다음 단계에서 구성원별 세무 구분을 설정할 수 있어요."
                checked={taxEnabled}
                onCheckedChange={(checked) => setTaxEnabled(checked === true)}
              />
            </div>
          </section>
        ) : null}

        {/* Step 2: 구성원 설정 (가계부 관리와 동일 컴포넌트 공유) */}
        {step === 1 ? (
          <div className="space-y-4">
            {taxEnabled && unsetTaxMembers.length > 0 ? (
              <NoticeBox variant="warning">
                세무정보 기록하기를 사용 중이에요. <strong>{unsetTaxMembers.join(', ')}</strong>의 세무 설정을 완료해야 다음 단계로 넘어갈 수 있어요.
              </NoticeBox>
            ) : null}
            <SettingsMembersSection
              members={members}
              outsiders={outsiders}
              taxEnabled={taxEnabled}
              showHeading={false}
              emptyOutsiderText="가계부에 가입하지 않은 가족·지인을 실사용자나 정산 상대로 기록할 때 추가할 수 있어요."
              onOpenInvite={() => setInviteOpen(true)}
              onOpenAddOutsider={() => setOutsiderOpen(true)}
              onManageMember={(member) => {
                setEditOutsider(null);
                setEditMember(member);
                setDraftRole(member.role);
              }}
              onManageOutsider={(person) => {
                setEditMember(null);
                setEditOutsider(person);
              }}
            />
          </div>
        ) : null}

        {/* Step 3: 생활비 계좌 · 현금 1분 빠른 등록 */}
        {step === 2 ? (
          <div className="space-y-4">
            {!hasLivingAsset ? <NoticeBox variant="warning">생활비로 사용하는 계좌나 현금을 1개 이상 등록하면 바로 가계부를 시작할 수 있어요.</NoticeBox> : null}

            <section className={cn(sectionClass, 'space-y-4')}>
              <div className="flex items-center gap-1.5">
                <Landmark aria-hidden="true" className="size-4 text-primary" />
                <h2 className="text-sm font-bold text-foreground">생활비 계좌 · 현금 빠른 추가</h2>
              </div>

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  handleAddQuickAsset();
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-foreground">구분</span>
                    <Select value={assetKind} onValueChange={(next) => setAssetKind(next as '일반계좌' | '현금')}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="일반계좌">일반계좌 (입출금)</SelectItem>
                        <SelectItem value="현금">현금</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-foreground">소유자</span>
                    <Select value={resolvedAssetOwner} onValueChange={setAssetOwner}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ownerNames.map((ownerName) => (
                          <SelectItem key={ownerName} value={ownerName}>
                            {ownerName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="quick-asset-name" className="text-xs font-semibold text-foreground">
                      {assetKind === '현금' ? '현금 이름' : '계좌명'}
                    </label>
                    <Input
                      id="quick-asset-name"
                      maxLength={30}
                      placeholder={assetKind === '현금' ? '예: 지갑 현금' : '예: 국민 생활비 통장'}
                      value={assetName}
                      invalid={assetNameInvalid}
                      onChange={(event) => {
                        setAssetName(event.target.value);
                        if (assetNameInvalid) setAssetNameInvalid(false);
                      }}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="quick-asset-balance" className="text-xs font-semibold text-foreground">
                      현재 잔액 (선택)
                    </label>
                    <NumberInput id="quick-asset-balance" placeholder="0" suffix="원" value={assetBalance} onValueChange={setAssetBalance} />
                  </div>

                  {assetKind === '일반계좌' ? (
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="quick-asset-institution" className="text-xs font-semibold text-foreground">
                        금융기관 (선택)
                      </label>
                      <Input id="quick-asset-institution" maxLength={30} placeholder="예: 국민은행" value={assetInstitution} onChange={(event) => setAssetInstitution(event.target.value)} />
                    </div>
                  ) : null}

                  <div className={cn('flex flex-col gap-1.5', assetKind === '현금' && 'sm:col-span-2')}>
                    <label htmlFor="quick-asset-memo" className="text-xs font-semibold text-foreground">
                      용도 · 메모 (선택)
                    </label>
                    <Input id="quick-asset-memo" maxLength={80} placeholder="예: 급여 입금 · 생활비 주 계좌" value={assetMemo} onChange={(event) => setAssetMemo(event.target.value)} />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button type="submit" variant={hasLivingAsset ? 'secondary' : 'primary'} size="md">
                    <Plus className="size-4" /> 추가
                  </Button>
                </div>
              </form>
            </section>

            <section className={sectionClass}>
              <div className="mb-3 flex items-center gap-1.5">
                <h2 className="text-sm font-bold text-foreground">등록한 생활비 자산</h2>
                <Badge variant="count" className="tabular-nums">
                  {livingAssets.length}
                </Badge>
              </div>
              {livingAssets.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-5 text-center text-xs text-muted-foreground break-keep">
                  위에서 주 생활비 계좌나 현금을 1개 이상 추가해 주세요.
                </p>
              ) : (
                <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                  {livingAssets.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="truncate text-sm font-bold text-foreground">{item.name}</strong>
                          <Badge variant="wine">생활비</Badge>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <MemberAvatar name={item.owner} size="xs" mode="icon-hover" />
                          <span>{item.owner}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.kind}</span>
                          {item.institution ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{item.institution}</span>
                            </>
                          ) : null}
                        </div>
                        {item.memo ? <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{item.memo}</p> : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-sm font-bold text-foreground tabular-nums">{formatWon(item.balance)}</span>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          aria-label={`${item.name} 삭제`}
                          className="text-muted-foreground hover:bg-destructive-tint hover:text-destructive"
                          onClick={() => setLivingAssets((prev) => prev.filter((entry) => entry.id !== item.id))}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-3 text-xs text-muted-foreground break-keep">
                보유 자산(예적금·투자·대출)·카드, 고정 수입·지출, 분류 예산은 가계부를 시작한 뒤 결산 상단의 <strong>시작 가이드</strong>에서 이어서 설정할 수 있어요.
              </p>
            </section>
          </div>
        ) : null}
      </main>

      {/* 하단 고정 액션 바 */}
      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-end px-4 py-3 sm:px-6">
          <Button type="button" variant="primary" size="lg" className="min-h-11 w-full sm:w-auto sm:min-w-36" disabled={!canProceedCurrentStep} onClick={handleNext}>
            {isLastStep ? '가계부 시작하기' : '다음'}
            {!isLastStep ? <ArrowRight aria-hidden="true" className="size-4" /> : null}
          </Button>
        </div>
      </footer>

      <MemberInviteDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        namePlaceholder="예: 영숙"
        onInvite={({ name, email, role }) => {
          setMembers((prev) => [...prev, { id: `invite-${Date.now()}`, name, email, role, pending: true }]);
        }}
      />

      <OutsiderAddDialog
        open={outsiderOpen}
        onOpenChange={setOutsiderOpen}
        existingNames={outsiders}
        onAdd={(name) => {
          setOutsiders((prev) => [...prev, name]);
        }}
      />

      {/* 구성원 · 미참여 관리 모달 */}
      <ResponsiveOverlay
        open={Boolean(editMember || editOutsider)}
        onOpenChange={(open) => {
          if (!open) {
            taxSubView.reset();
            setEditMember(null);
            setEditOutsider(null);
          }
        }}
      >
        {editMember || editOutsider ? (
          <ResponsiveOverlayContent>
            {taxSubView.editing ? (
              <>
                <ResponsiveOverlayHeader>
                  <ResponsiveOverlayTitle>{taxSubView.titleContent}</ResponsiveOverlayTitle>
                </ResponsiveOverlayHeader>
                <ResponsiveOverlayBody>{taxSubView.bodyContent}</ResponsiveOverlayBody>
                <ResponsiveOverlayFooter>{taxSubView.footerContent}</ResponsiveOverlayFooter>
              </>
            ) : editMember ? (
              <>
                <ResponsiveOverlayHeader>
                  <ResponsiveOverlayTitle>{editMember.name} 관리</ResponsiveOverlayTitle>
                </ResponsiveOverlayHeader>
                <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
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
                  {editMember.pending ? (
                    <div>
                      <span className="text-sm font-semibold text-foreground">역할</span>
                      <Select value={draftRole} onValueChange={(next) => setDraftRole(next as SettingsRole)}>
                        <SelectTrigger className="mt-2">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="구성원">구성원</SelectItem>
                          <SelectItem value="관리자">관리자</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                  {taxEnabled && manageTaxOwner ? <MemberTaxSettings owner={manageTaxOwner} onAddBusiness={taxSubView.openAdd} onEditBusiness={taxSubView.openEdit} /> : null}
                </ResponsiveOverlayBody>
                <ResponsiveOverlayFooter>
                  {editMember.pending ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="mr-auto text-destructive"
                      onClick={() => {
                        void handleCancelInvite(editMember).then(() => setEditMember(null));
                      }}
                    >
                      초대 취소
                    </Button>
                  ) : null}
                  <Button type="button" variant="outline" onClick={() => setEditMember(null)}>
                    닫기
                  </Button>
                  {editMember.pending ? (
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => {
                        setMembers((prev) => prev.map((item) => (item.id === editMember.id ? { ...item, role: draftRole } : item)));
                        setEditMember(null);
                      }}
                    >
                      저장
                    </Button>
                  ) : null}
                </ResponsiveOverlayFooter>
              </>
            ) : editOutsider ? (
              <>
                <ResponsiveOverlayHeader>
                  <ResponsiveOverlayTitle>{editOutsider} 관리</ResponsiveOverlayTitle>
                </ResponsiveOverlayHeader>
                <ResponsiveOverlayBody sheetClassName="gap-4" dialogClassName="gap-4">
                  <div className="flex items-center gap-3">
                    <MemberAvatar name={`${editOutsider} (미참여)`} size="md" mode="icon-hover" className="!size-9 !text-sm" />
                    <p className="text-sm font-bold">{editOutsider}</p>
                  </div>
                  {taxEnabled ? <MemberTaxSettings owner={editOutsider} onAddBusiness={taxSubView.openAdd} onEditBusiness={taxSubView.openEdit} /> : null}
                </ResponsiveOverlayBody>
                <ResponsiveOverlayFooter>
                  <Button
                    type="button"
                    variant="ghost"
                    className="mr-auto text-destructive"
                    onClick={() => {
                      setOutsiders((prev) => prev.filter((item) => item !== editOutsider));
                      setEditOutsider(null);
                    }}
                  >
                    삭제
                  </Button>
                  <Button type="button" variant="primary" onClick={() => setEditOutsider(null)}>
                    닫기
                  </Button>
                </ResponsiveOverlayFooter>
              </>
            ) : null}
          </ResponsiveOverlayContent>
        ) : null}
      </ResponsiveOverlay>
    </div>
  );
};
