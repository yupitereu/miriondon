'use client';

import { dialog, toast, PROFILE_AVATAR_COLORS, type ProfileAvatarColor } from '@repo/ui-composition';
import { Button, cn } from '@repo/ui-core';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import {
  DEFAULT_CREATE_LEDGER_HREF,
  resolveActiveNav,
  type AppNavKey,
  type AppShellMobilePrimaryAction,
  type AppShellProps,
  type AppShellUserProfile,
  type ResolvedMobilePrimaryAction
} from '../model/navigation';
import { useTransactionConfirmations } from '../model/useTransactionConfirmations';

import { AiChatPanel, useAssistantIndicator } from './AiChatPanel';
import { DesktopSidebar } from './DesktopSidebar';
import { FeedbackOverlay } from './FeedbackOverlay';
import { CalculatorButton, FloatingCalculator } from './FloatingCalculator';
import { MobileBottomNav, MobileHeader } from './MobileNavigation';
import { TransactionConfirmationModal } from './TransactionConfirmationModal';

import { useLedgerMemberProfiles } from '@/entities/ledger';
import { useCachedLedgerProfile, useCachedSession, useLogout, useProfileAvatarHints } from '@/features/auth-session';
import { SignupPassBanner, useSignupPassNotice } from '@/features/ledger-plan';
import { PersonalProfileOverlay, useDefaultLedgerSave } from '@/features/personal-profile';
import { PwaInstallBanner } from '@/features/pwa-install';
import { apiAssetUrl } from '@/shared/api';
import { useAssistantReview } from '@/shared/lib';
import type { AiChatEntrySource } from '@/shared/ui';

const OpenAssistantContext = createContext<((source?: AiChatEntrySource) => void) | null>(null);

export const useOpenAssistant = () => useContext(OpenAssistantContext);

const resolveMobilePrimaryAction = ({
  activeNav,
  mobilePrimaryAction,
  onAddExpense,
  onAddIncome
}: {
  activeNav: AppNavKey;
  mobilePrimaryAction?: AppShellMobilePrimaryAction | null;
  onAddExpense?: () => void;
  onAddIncome?: () => void;
}): ResolvedMobilePrimaryAction | null => {
  if (mobilePrimaryAction === null) return null;
  if (mobilePrimaryAction) {
    return {
      kind: 'direct',
      label: mobilePrimaryAction.label,
      tone: mobilePrimaryAction.tone ?? 'primary',
      onClick: mobilePrimaryAction.onClick
    };
  }
  if (activeNav === 'expenses') {
    return onAddExpense ? { kind: 'direct', label: '지출 추가', tone: 'expense', onClick: onAddExpense } : null;
  }
  if (onAddExpense && onAddIncome) {
    return {
      kind: 'radial',
      label: '내역 추가',
      tone: 'primary',
      onAddExpense,
      onAddIncome
    };
  }
  if (onAddExpense) {
    return { kind: 'direct', label: '지출 추가', tone: 'expense', onClick: onAddExpense };
  }
  if (onAddIncome) {
    return { kind: 'direct', label: '수입 추가', tone: 'income', onClick: onAddIncome };
  }
  return null;
};

export const AppShell = ({
  activeNav: controlledActiveNav,
  title,
  back,
  topNotice,
  beforePeriodRow,
  periodControl,
  desktopPeriodRow,
  mobilePeriodInTitle = false,
  mobilePeriodRight,
  actions,
  mobileActions,
  desktopActions,
  onAddExpense,
  onAddIncome,
  mobilePrimaryAction,
  ledgers = [],
  ledgerId,
  onLedgerChange,
  createLedgerHref = DEFAULT_CREATE_LEDGER_HREF,
  profile,
  onOpenProfile,
  confirmationCount: suppliedCount,
  onOpenConfirmations: suppliedOpen,
  disableConfirmationAutoOpen = false,
  overlays,
  mainClassName,
  children
}: AppShellProps) => {
  const pathname = usePathname();
  const router = useRouter();
  const [profileOpen, setProfileOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantSource, setAssistantSource] = useState<AiChatEntrySource | null>(null);
  const avatarHints = useProfileAvatarHints();
  const cachedAvatarSrc = avatarHints.profileHint?.avatarSrc ? apiAssetUrl(avatarHints.profileHint.avatarSrc) : undefined;
  const initialAvatarColor = PROFILE_AVATAR_COLORS.find(({ id }) => id === avatarHints.profileHint?.avatarColor)?.id;

  const openAssistant = useCallback((source?: AiChatEntrySource) => {
    setAssistantSource(source ?? null);
    setAssistantOpen(true);
  }, []);

  const toggleAssistant = () => {
    setAssistantOpen((open) => {
      const next = !open;
      if (next) setAssistantSource(null);
      return next;
    });
  };

  const useSessionProfile = profile === undefined;
  const session = useCachedSession(useSessionProfile);
  const ledgerProfile = useCachedLedgerProfile(useSessionProfile && Boolean(session.data));
  const { logout, confirmAndLogout } = useLogout({
    onSuccess: () => {
      setProfileOpen(false);
      router.replace('/auth');
    }
  });

  const resolvedProfile: AppShellUserProfile | null =
    profile !== undefined
      ? profile
      : session.data && !logout.isSuccess
        ? {
            name: session.data.displayName?.trim() || '내 정보',
            email: session.data.email ?? '',
            avatarSrc: ledgerProfile.isSuccess ? (apiAssetUrl(ledgerProfile.data.avatarSrc) ?? null) : (cachedAvatarSrc ?? null),
            avatarColor: (ledgerProfile.data?.avatarColor as ProfileAvatarColor | undefined) ?? initialAvatarColor,
            avatarPriority: true
          }
        : null;
  const resolvedOnOpenProfile = onOpenProfile ?? (useSessionProfile && session.data ? () => setProfileOpen(true) : undefined);

  const activeNav = controlledActiveNav ?? resolveActiveNav(pathname);
  const currentLedger = (ledgerId ? ledgers.find((item) => item.id === ledgerId) : undefined) ?? ledgers[0] ?? null;
  const confirmations = useTransactionConfirmations(useSessionProfile && suppliedCount === undefined ? currentLedger?.id : undefined, {
    autoOpen: !disableConfirmationAutoOpen
  });
  const confirmationMemberProfiles = useLedgerMemberProfiles(confirmations.data ? currentLedger?.id : undefined);
  const confirmationCount = suppliedCount ?? confirmations.count;
  const defaultLedgerSave = useDefaultLedgerSave();
  useAssistantReview(currentLedger?.id, ['ledgerDefault', 'confirmTransactions'], async ({ kind, value }) => {
    if (kind === 'confirmTransactions') return (suppliedOpen ?? confirmations.open)();
    if (!currentLedger || defaultLedgerSave.isPending) return;
    const next = value === 'last' ? null : currentLedger.id;
    const label = next === null ? '마지막으로 본 가계부' : currentLedger.name;
    if (ledgerProfile.data?.defaultLedgerId === next) return void dialog.alert({ title: '이미 기본 진입 가계부로 설정되어 있어요.' });
    if (await dialog.confirm({ title: '기본 진입 가계부를 변경할까요?', description: `다음에 앱을 열면 ‘${label}’부터 보여드려요.`, confirmText: '변경' })) {
      defaultLedgerSave.mutate(next, { onSuccess: () => toast({ title: '기본 진입 가계부를 변경했어요.' }) });
    }
  });

  const onOpenConfirmations = suppliedOpen ?? confirmations.open;
  const assistantIndicator = useAssistantIndicator(currentLedger?.id, assistantOpen, openAssistant);
  const canCreateLedger = ledgerProfile.data?.canCreateLedger ?? true;
  const currentProfileLedger = currentLedger ? ledgerProfile.data?.ledgers.find((item) => item.id === currentLedger.id) : undefined;
  const isNonOwnerLedger = currentProfileLedger?.role !== undefined && currentProfileLedger.role !== 'owner';
  const signupPassNotice = useSignupPassNotice({
    passes: isNonOwnerLedger ? undefined : ledgerProfile.data?.passes,
    pathname
  });

  const isSubPage = Boolean(back);
  const resolvedMobileActions = mobileActions ?? actions;
  const calculatorScope = currentLedger && session.data?.id ? session.data.id + ':' + currentLedger.id : undefined;
  const calculator = useRef<(() => void) | null>(null);
  const calculatorButton = <CalculatorButton onClick={() => calculator.current?.()} />;
  const resolvedDesktopActions = desktopActions ?? actions;
  const primaryAction = resolveMobilePrimaryAction({
    activeNav,
    mobilePrimaryAction,
    onAddExpense,
    onAddIncome
  });

  useEffect(() => {
    if (!assistantOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAssistantOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [assistantOpen]);

  const mobilePeriodRow =
    periodControl || mobilePeriodRight ? (
      <div className="flex min-h-8 items-center justify-between gap-2">
        <div className="-ml-1.5 flex min-w-0 items-center">{periodControl}</div>
        {mobilePeriodRight ? <div className="flex shrink-0 items-center gap-1.5">{mobilePeriodRight}</div> : null}
      </div>
    ) : null;

  return (
    <div className="flex min-h-dvh bg-background text-foreground">
      <DesktopSidebar
        activeNav={activeNav}
        pathname={pathname}
        ledgers={ledgers}
        currentLedger={currentLedger}
        onSelectLedger={onLedgerChange}
        createLedgerHref={createLedgerHref}
        canCreateLedger={canCreateLedger}
        profile={resolvedProfile}
        onOpenProfile={resolvedOnOpenProfile}
        onOpenFeedback={() => setFeedbackOpen(true)}
        confirmationCount={confirmationCount}
        onOpenConfirmations={onOpenConfirmations}
        assistantOpen={assistantOpen}
        assistantIndicator={assistantIndicator}
        onToggleAssistant={toggleAssistant}
      />

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(var(--spacing-bottom-nav)+env(safe-area-inset-bottom))] md:pb-0">
        <MobileHeader
          activeNav={activeNav}
          title={title}
          back={back}
          periodControl={periodControl}
          mobilePeriodInTitle={mobilePeriodInTitle}
          calculatorButton={calculatorButton}
          mobileActions={resolvedMobileActions}
          ledgers={ledgers}
          currentLedger={currentLedger}
          onSelectLedger={onLedgerChange}
          createLedgerHref={createLedgerHref}
          canCreateLedger={canCreateLedger}
          confirmationCount={confirmationCount}
          onOpenConfirmations={onOpenConfirmations}
        />

        {/* Tablet & PC Header (>= 768px) — 사이드바(236px) + 본문(1684px) = 1920px(FHD 100% · UHD 50%) */}
        <header className="sticky top-0 z-30 hidden h-header-desktop border-b border-border bg-card/95 backdrop-blur md:block">
          <div className="flex h-full w-full max-w-[1684px] items-center justify-between gap-4 px-page-tablet lg:px-page-desktop">
            <div className="flex min-w-0 items-center gap-4">
              <div className={cn('flex min-w-0 items-center', isSubPage ? 'gap-2.5' : 'gap-2 lg:gap-3')}>
                {back ? (
                  back.href ? (
                    <Button asChild variant="ghost" size="sm" className="gap-1 px-2 text-muted-foreground">
                      <Link href={back.href} aria-label={back.ariaLabel} onClick={back.onClick}>
                        <ArrowLeft aria-hidden="true" className="size-4" />
                        <span>{back.label}</span>
                      </Link>
                    </Button>
                  ) : (
                    <Button type="button" variant="ghost" size="sm" aria-label={back.ariaLabel} onClick={back.onClick} className="gap-1 px-2 text-muted-foreground">
                      <ArrowLeft aria-hidden="true" className="size-4" />
                      <span>{back.label}</span>
                    </Button>
                  )
                ) : null}
                <h1 className={cn('text-lg font-bold tracking-tight text-foreground', periodControl && !desktopPeriodRow ? 'shrink-0 whitespace-nowrap' : 'truncate')}>{title}</h1>
                {!desktopPeriodRow ? periodControl : null}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {calculatorButton}
              {resolvedDesktopActions}
            </div>
          </div>
        </header>

        <main className={cn('flex w-full max-w-[1684px] flex-1 flex-col gap-stack-mobile p-page-mobile md:p-page-tablet lg:gap-stack-desktop lg:p-page-desktop', mainClassName)}>
          {signupPassNotice.canShow && signupPassNotice.pass ? (
            <SignupPassBanner
              pass={signupPassNotice.pass}
              isUrgent={signupPassNotice.isUrgent}
              hasOwnedLedger
              onOpenProfile={resolvedOnOpenProfile}
              onDismiss={signupPassNotice.dismiss}
            />
          ) : (
            <PwaInstallBanner />
          )}
          {topNotice}
          {beforePeriodRow ? (
            <>
              {!isSubPage && !mobilePeriodInTitle ? (
                <div className="-mb-1.5 md:hidden">
                  <div className="flex min-h-9 items-center justify-between gap-2">
                    <h1 className="min-w-0 truncate text-lg font-bold tracking-tight text-foreground">{title}</h1>
                    {resolvedMobileActions ? <div className="flex shrink-0 items-center gap-1.5">{resolvedMobileActions}</div> : null}
                  </div>
                </div>
              ) : null}
              {beforePeriodRow}
              {!mobilePeriodInTitle && mobilePeriodRow ? <div className="md:hidden">{mobilePeriodRow}</div> : null}
            </>
          ) : isSubPage ? (
            !mobilePeriodInTitle && mobilePeriodRow ? (
              <div className="-mb-1.5 md:hidden">{mobilePeriodRow}</div>
            ) : null
          ) : mobilePeriodInTitle ? (
            <div className="-mb-1 flex flex-col gap-2 md:hidden">
              <div className="flex min-h-9 items-center justify-between gap-2">
                <h1 className="min-w-0 truncate text-lg font-bold tracking-tight text-foreground">{title}</h1>
                {periodControl ? <div className="-mr-1.5 flex shrink-0 items-center">{periodControl}</div> : null}
              </div>
              {resolvedMobileActions ? <div className="flex flex-wrap items-center justify-end gap-2">{resolvedMobileActions}</div> : null}
            </div>
          ) : (
            <div className="-mb-1.5 flex flex-col gap-1 md:hidden">
              <div className="flex min-h-9 items-center justify-between gap-2">
                <h1 className="min-w-0 truncate text-lg font-bold tracking-tight text-foreground">{title}</h1>
                {resolvedMobileActions ? <div className="flex shrink-0 items-center gap-1.5">{resolvedMobileActions}</div> : null}
              </div>
              {mobilePeriodRow}
            </div>
          )}
          {desktopPeriodRow ? <div className="hidden items-center justify-between gap-3 md:flex">{desktopPeriodRow}</div> : null}
          <OpenAssistantContext value={openAssistant}>{children}</OpenAssistantContext>
        </main>
        <footer className="w-full shrink-0 border-t border-border bg-muted/45 text-xs text-muted-foreground">
          <div className="flex w-full max-w-[1684px] flex-col gap-3 px-page-mobile py-5 md:flex-row md:items-center md:justify-between md:gap-6 md:px-page-tablet lg:px-page-desktop">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] leading-relaxed text-muted-foreground/85">
              <span className="font-semibold text-foreground/80">© 미리온돈</span>
              <span aria-hidden="true" className="text-border">
                |
              </span>
              <span>대표자 한민구</span>
              <span aria-hidden="true" className="text-border">
                |
              </span>
              <span>사업자등록번호 123-45-67890</span>
              <span aria-hidden="true" className="text-border">
                |
              </span>
              <span>통신판매업 신고번호 제2026-서울강남-0001호</span>
            </div>
            <nav aria-label="푸터 링크" className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1">
              <Link href="/terms" className="inline-flex min-h-8 items-center transition-colors hover:text-foreground">
                이용약관
              </Link>
              <Link href="/privacy" className="inline-flex min-h-8 items-center font-medium text-foreground/85 transition-colors hover:text-primary">
                개인정보 처리방침
              </Link>
              <a href="mailto:miriondon.support@gmail.com" className="inline-flex min-h-8 items-center transition-colors hover:text-foreground">
                문의하기
              </a>
            </nav>
          </div>
        </footer>
      </div>

      <MobileBottomNav
        activeNav={activeNav}
        primaryAction={primaryAction}
        assistantOpen={assistantOpen}
        assistantIndicator={assistantIndicator}
        onToggleAssistant={toggleAssistant}
        ledgers={ledgers}
        currentLedger={currentLedger}
        onSelectLedger={onLedgerChange}
        createLedgerHref={createLedgerHref}
        canCreateLedger={canCreateLedger}
        profile={resolvedProfile}
        onOpenProfile={resolvedOnOpenProfile}
        onOpenFeedback={() => setFeedbackOpen(true)}
      />

      {useSessionProfile && !onOpenProfile && session.data ? (
        <PersonalProfileOverlay open={profileOpen} onOpenChange={setProfileOpen} user={session.data} onLogout={() => void confirmAndLogout()} logoutPending={logout.isPending} />
      ) : null}

      <OpenAssistantContext value={openAssistant}>{overlays}</OpenAssistantContext>
      {confirmations.data ? (
        <TransactionConfirmationModal
          key={confirmations.data.items.map((item) => item.token).join()}
          data={confirmations.data}
          memberProfiles={confirmationMemberProfiles.data?.profiles}
          selectAll={confirmations.selectAll}
          pending={confirmations.pending}
          onClose={confirmations.close}
          onDismissForToday={confirmations.isAutoOpened ? confirmations.dismissForToday : undefined}
          onSave={confirmations.save}
        />
      ) : null}
      <FloatingCalculator key={'calculator-' + calculatorScope} scope={calculatorScope} trigger={calculator} />
      <FeedbackOverlay open={feedbackOpen} pathname={pathname} onOpenChange={setFeedbackOpen} />
      <AiChatPanel key={currentLedger?.id} open={assistantOpen} entrySource={assistantSource} onClose={() => setAssistantOpen(false)} ledgerId={currentLedger?.id} ledgerName={currentLedger?.name} />
    </div>
  );
};
