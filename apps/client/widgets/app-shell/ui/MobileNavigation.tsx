'use client';

import { ProfileAvatar } from '@repo/ui-composition';
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle, cn } from '@repo/ui-core';
import { ArrowLeft, BookOpen, ChevronDown, ChevronRight, ClipboardCheck, Home, List, Menu, MessageSquarePlus, Plus, Settings, Wallet, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import {
  APP_NAV_ITEMS,
  MOBILE_OVERFLOW_NAV_KEYS,
  MOBILE_PRIMARY_NAV_KEYS,
  isRouteActive,
  type AppNavKey,
  type AppShellBackAction,
  type AppShellUserProfile,
  type ResolvedMobilePrimaryAction
} from '../model/navigation';

import { ConfirmationCountBadge } from './ConfirmationCountBadge';
import { LedgerOptionList } from './LedgerSwitcher';

import { LedgerIcon, type LedgerSummary } from '@/entities/ledger';
import { PwaInstallMenuButton } from '@/features/pwa-install';
import { BrandSymbol, BrandWordmark } from '@/shared/ui';

const MOBILE_NAV_ACTIVE_TEXT_CLASS: Partial<Record<AppNavKey, string>> = {
  expenses: 'font-bold text-expense',
  income: 'font-bold text-income'
};

const AI_ASSISTANT_GRADIENT_CLASS = 'bg-linear-to-tr from-[hsl(306_48%_46%)] to-[hsl(210_46%_46%)] text-white dark:from-[hsl(296_52%_48%)] dark:to-[hsl(216_58%_48%)] dark:text-white';

const getMobileNavTextClass = (key: AppNavKey, active: boolean) => (active ? (MOBILE_NAV_ACTIVE_TEXT_CLASS[key] ?? 'font-bold text-primary') : 'text-muted-foreground');

type MobileHeaderProps = {
  activeNav: AppNavKey;
  title: string;
  back?: AppShellBackAction;
  periodControl?: ReactNode;
  mobileActions?: ReactNode;
  calculatorButton?: ReactNode;
  ledgers: readonly LedgerSummary[];
  currentLedger: LedgerSummary | null;
  onSelectLedger?: (ledgerId: string) => void;
  createLedgerHref: string;
  canCreateLedger?: boolean;
  confirmationCount: number;
  onOpenConfirmations?: () => void;
  moreOpen?: boolean;
  onOpenMore?: () => void;
};

export const MobileHeader = ({
  activeNav,
  title,
  back,
  periodControl,
  mobileActions,
  calculatorButton,
  ledgers,
  currentLedger,
  onSelectLedger,
  createLedgerHref,
  canCreateLedger = true,
  confirmationCount,
  onOpenConfirmations,
  moreOpen = false,
  onOpenMore
}: MobileHeaderProps) => {
  const [ledgerSheetOpen, setLedgerSheetOpen] = useState(false);
  const showConfirmations = confirmationCount > 0 && Boolean(onOpenConfirmations);
  const menuButton = onOpenMore ? (
    <button
      type="button"
      aria-label="전체 메뉴"
      aria-haspopup="dialog"
      aria-expanded={moreOpen}
      onClick={onOpenMore}
      className={cn(
        'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
        MOBILE_OVERFLOW_NAV_KEYS.includes(activeNav) ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
      )}
    >
      <Menu aria-hidden="true" className="size-4.5" />
    </button>
  ) : null;

  if (back) {
    const backLabel = back.ariaLabel ?? `${back.label} 화면으로 돌아가기`;
    const backControlClass =
      'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

    return (
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur md:hidden">
        <div className="flex h-header-mobile items-center justify-between gap-1.5 px-page-mobile">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              {back.href ? (
                <Link href={back.href} aria-label={backLabel} onClick={back.onClick} className={backControlClass}>
                  <ArrowLeft aria-hidden="true" className="size-4" />
                </Link>
              ) : (
                <button type="button" aria-label={backLabel} onClick={back.onClick} className={backControlClass}>
                  <ArrowLeft aria-hidden="true" className="size-4" />
                </button>
              )}
              <h1 className="truncate text-base font-bold tracking-tight text-foreground">{title}</h1>
            </div>
          </div>
          {periodControl || mobileActions || calculatorButton || menuButton ? (
            <div className="flex shrink-0 items-center gap-1">
              {periodControl ? <div className={cn(!mobileActions && !calculatorButton && !menuButton && '-mr-1.5')}>{periodControl}</div> : null}
              {calculatorButton}
              {mobileActions}
              {menuButton}
            </div>
          ) : null}
        </div>
      </header>
    );
  }

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur md:hidden">
        <div className="flex h-12 items-center justify-between gap-2 px-page-mobile">
          <div className="flex min-w-0 items-center gap-1.5">
            <Link
              href="/settlement"
              aria-label="미리온돈 월간 결산으로 이동"
              className="inline-flex shrink-0 items-center gap-1 rounded-md py-1 transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <BrandSymbol className="hidden size-5 shrink-0 min-[360px]:block" />
              <BrandWordmark size="sm" beta={false} />
            </Link>
            {currentLedger ? (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={ledgerSheetOpen}
                aria-label={`현재 가계부 ${currentLedger.name} · 전환 및 설정`}
                onClick={() => setLedgerSheetOpen(true)}
                className="inline-flex h-8 max-w-[160px] min-w-0 cursor-pointer items-center gap-1 rounded-full bg-muted/70 px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary min-[360px]:max-w-[200px]"
              >
                <LedgerIcon iconKey={currentLedger.iconKey} className="size-3.5 shrink-0 text-primary" />
                <span className="truncate">{currentLedger.name}</span>
                <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
              </button>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {calculatorButton}
            {showConfirmations ? (
              <button
                type="button"
                aria-label={`확인할 거래 (${confirmationCount}건)`}
                onClick={onOpenConfirmations}
                className="relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <ClipboardCheck aria-hidden="true" className="size-4.5 text-primary" />
                <ConfirmationCountBadge count={confirmationCount} placement="header" />
              </button>
            ) : null}
            {menuButton}
          </div>
        </div>
      </header>

      {currentLedger ? (
        <Sheet open={ledgerSheetOpen} onOpenChange={setLedgerSheetOpen}>
          <SheetContent side="bottom" aria-describedby={undefined}>
            <SheetHeader>
              <SheetTitle>가계부 전환 · 설정</SheetTitle>
            </SheetHeader>
            <SheetBody className="max-h-[70dvh] gap-3 overflow-y-auto pb-1">
              <div className="rounded-lg border border-border bg-card p-1.5">
                <LedgerOptionList
                  ledgers={ledgers}
                  currentLedgerId={currentLedger.id}
                  onSelectLedger={onSelectLedger}
                  onAfterAction={() => setLedgerSheetOpen(false)}
                  createLedgerHref={createLedgerHref}
                  canCreateLedger={canCreateLedger}
                />
              </div>
              {activeNav !== 'settings' ? (
                <Link
                  href="/settings/ledger"
                  className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2 text-left transition-colors hover:border-border-strong hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary">
                      <Settings aria-hidden="true" className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-foreground">가계부 설정</p>
                      <p className="truncate text-xs text-muted-foreground">가계부 관리 · 자산 · 고정 내역 · 예산</p>
                    </div>
                  </div>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              ) : null}
            </SheetBody>
          </SheetContent>
        </Sheet>
      ) : null}
    </>
  );
};

type MobileBottomNavProps = {
  activeNav: AppNavKey;
  primaryAction: ResolvedMobilePrimaryAction | null;
  assistantOpen: boolean;
  assistantIndicator: { label: string; icon: ReactNode };
  onToggleAssistant: () => void;
  ledgers: readonly LedgerSummary[];
  currentLedger: LedgerSummary | null;
  onSelectLedger?: (ledgerId: string) => void;
  createLedgerHref: string;
  canCreateLedger?: boolean;
  profile?: AppShellUserProfile | null;
  onOpenProfile?: () => void;
  onOpenFeedback?: () => void;
  moreOpen: boolean;
  onMoreOpenChange: (open: boolean) => void;
};

export const MobileBottomNav = ({
  activeNav,
  primaryAction,
  assistantOpen,
  assistantIndicator,
  onToggleAssistant,
  ledgers,
  currentLedger,
  onSelectLedger,
  createLedgerHref,
  canCreateLedger = true,
  profile,
  onOpenProfile,
  onOpenFeedback,
  moreOpen,
  onMoreOpenChange
}: MobileBottomNavProps) => {
  const pathname = usePathname();
  const [sheetLedgerMenuOpen, setSheetLedgerMenuOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  useEffect(() => {
    if (!addMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAddMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [addMenuOpen]);

  const navItemsByKey = new Map(APP_NAV_ITEMS.map((item) => [item.key, item]));
  const mobileLeftItems = MOBILE_PRIMARY_NAV_KEYS.slice(0, 2)
    .map((key) => navItemsByKey.get(key))
    .filter((item): item is (typeof APP_NAV_ITEMS)[number] => Boolean(item));
  const mobileRightItems = MOBILE_PRIMARY_NAV_KEYS.slice(2)
    .map((key) => navItemsByKey.get(key))
    .filter((item): item is (typeof APP_NAV_ITEMS)[number] => Boolean(item));

  const [expandedMenuKey, setExpandedMenuKey] = useState<AppNavKey | null>(activeNav);
  const [pendingNav, setPendingNav] = useState<{ key: AppNavKey; fromPathname: string | null } | null>(null);
  const displayActiveNav = pendingNav && pendingNav.fromPathname === pathname ? pendingNav.key : activeNav;

  const renderBottomNavLink = (item: (typeof APP_NAV_ITEMS)[number]) => {
    const NavIcon = item.icon;
    const active = displayActiveNav === item.key;
    const isPending = pendingNav?.key === item.key && pendingNav.fromPathname === pathname;
    return (
      <Link
        key={item.key}
        href={item.href}
        prefetch
        aria-current={active ? 'page' : undefined}
        onClick={() => {
          if (pathname !== item.href) {
            setPendingNav({ key: item.key, fromPathname: pathname });
          }
        }}
        className={cn(
          'flex h-full min-w-0 w-full flex-col items-center justify-center gap-0.5 rounded-md px-1 text-[11px] font-medium transition-[color,transform,opacity] duration-100 active:scale-95 active:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none',
          getMobileNavTextClass(item.key, active),
          isPending && 'opacity-80'
        )}
      >
        <NavIcon aria-hidden="true" className="size-5" />
        <span>{item.compactLabel}</span>
      </Link>
    );
  };

  const closeSheet = () => {
    onMoreOpenChange(false);
    setSheetLedgerMenuOpen(false);
  };

  return (
    <>
      {primaryAction?.kind === 'radial' ? (
        <div
          aria-hidden="true"
          onClick={() => setAddMenuOpen(false)}
          className={cn(
            'fixed inset-0 z-[35] bg-black/50 backdrop-blur-[1px] transition-opacity duration-200 md:hidden',
            addMenuOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
          )}
        />
      ) : null}

      {/* Mobile Bottom Navigation (< 768px): 자산 · 결산 · AI 비서 · 지출 · 수입 */}
      <nav
        data-calculator-boundary=""
        aria-label="하단 탭바"
        className="fixed inset-x-0 bottom-0 z-40 grid h-bottom-nav grid-cols-5 items-center border-t border-border bg-card/95 px-1 shadow-[0_-4px_12px_rgb(0_0_0/0.12)] backdrop-blur md:hidden dark:shadow-[0_-4px_12px_rgb(0_0_0/0.35)]"
      >
        {mobileLeftItems.map(renderBottomNavLink)}

        <button
          type="button"
          aria-label={assistantIndicator.label}
          aria-expanded={assistantOpen}
          aria-controls="ai-chat-panel"
          onClick={() => {
            setAddMenuOpen(false);
            onToggleAssistant();
          }}
          className="group flex min-h-control-lg w-full min-w-0 -translate-y-3.5 cursor-pointer flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <span
            className={cn(
              'inline-flex size-12 items-center justify-center rounded-full ring-2 ring-card transition-transform group-hover:scale-105 motion-reduce:transition-none',
              assistantOpen ? 'border border-primary/45 bg-primary-tint text-primary shadow-xs' : cn(AI_ASSISTANT_GRADIENT_CLASS, 'shadow-[0_4px_12px_-3px_hsl(var(--primary)/0.28)]')
            )}
          >
            {assistantOpen ? <X aria-hidden="true" className="size-5" /> : assistantIndicator.icon}
          </span>
          <span className="translate-y-0.5 whitespace-nowrap">{assistantOpen ? '닫기' : 'AI 비서'}</span>
        </button>

        {mobileRightItems.map(renderBottomNavLink)}
      </nav>

      {!assistantOpen && primaryAction ? (
        <div data-calculator-boundary="" className="fixed right-4 bottom-[calc(var(--spacing-bottom-nav)+0.75rem+env(safe-area-inset-bottom))] z-40 md:hidden">
          {primaryAction.kind === 'radial' ? (
            <>
              {addMenuOpen ? (
                <div role="menu" aria-label="추가할 내역 종류" className="absolute right-0 bottom-full mb-3 flex flex-col items-end gap-2">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAddMenuOpen(false);
                      primaryAction.onAddIncome();
                    }}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-income-solid px-4 text-sm font-bold text-income-solid-foreground shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-income"
                  >
                    <Wallet aria-hidden="true" className="size-4" />
                    수입 추가
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAddMenuOpen(false);
                      primaryAction.onAddExpense();
                    }}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-expense-solid px-4 text-sm font-bold text-expense-solid-foreground shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-expense"
                  >
                    <List aria-hidden="true" className="size-4" />
                    지출 추가
                  </button>
                </div>
              ) : null}
              <button
                type="button"
                aria-expanded={addMenuOpen}
                aria-haspopup="menu"
                aria-label={addMenuOpen ? '내역 추가 닫기' : '내역 추가 종류 선택'}
                onClick={() => setAddMenuOpen((open) => !open)}
                className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full bg-primary-solid text-primary-solid-foreground shadow-md transition-colors hover:bg-primary-solid/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <Plus aria-hidden="true" className={cn('size-5 transition-transform duration-150', addMenuOpen && 'rotate-45')} />
              </button>
            </>
          ) : (
            <button
              type="button"
              aria-label={primaryAction.label}
              onClick={primaryAction.onClick}
              className={cn(
                'inline-flex size-11 cursor-pointer items-center justify-center rounded-full shadow-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30',
                primaryAction.tone === 'income'
                  ? 'bg-income-solid text-income-solid-foreground hover:bg-income-solid/90'
                  : primaryAction.tone === 'expense'
                    ? 'bg-expense-solid text-expense-solid-foreground hover:bg-expense-solid/90'
                    : 'bg-primary-solid text-primary-solid-foreground hover:bg-primary-solid/90'
              )}
            >
              <Plus aria-hidden="true" className="size-5" />
            </button>
          )}
        </div>
      ) : null}

      {/* Mobile Whole Menu Sheet (5개 전체 메뉴) */}
      <Sheet
        open={moreOpen}
        onOpenChange={(open) => {
          onMoreOpenChange(open);
          if (open) {
            setExpandedMenuKey(activeNav);
          } else {
            setSheetLedgerMenuOpen(false);
          }
        }}
      >
        <SheetContent side="bottom" aria-describedby={undefined} data-dialog="">
          <SheetHeader>
            <SheetTitle className="flex items-center">
              <BrandWordmark size="md" />
            </SheetTitle>
          </SheetHeader>
          <SheetBody className="max-h-[72dvh] gap-4 overflow-y-auto pb-1">
            {profile || currentLedger ? (
              <div className="flex flex-col gap-2 rounded-xl bg-muted/45 p-2.5">
                {profile ? (
                  <button
                    type="button"
                    aria-label="내 정보"
                    onClick={() => {
                      closeSheet();
                      onOpenProfile?.();
                    }}
                    className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg bg-card/85 px-2.5 py-2 text-left transition-colors hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <ProfileAvatar name={profile.name} src={profile.avatarSrc} color={profile.avatarColor} fetchPriority={profile.avatarPriority ? 'high' : 'auto'} className="size-8 shrink-0 text-xs" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-bold text-foreground">{profile.name}</span>
                      <span className="truncate text-[11px] text-muted-foreground">{profile.email}</span>
                    </span>
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                ) : null}

                {currentLedger ? (
                  <div className="flex flex-col gap-1">
                    <button
                      type="button"
                      aria-expanded={sheetLedgerMenuOpen}
                      aria-label={`가계부 변경 (${currentLedger.name})`}
                      onClick={() => setSheetLedgerMenuOpen((prev) => !prev)}
                      className="inline-flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border-strong/80 bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <LedgerIcon iconKey={currentLedger.iconKey} className="size-4 shrink-0 text-primary" />
                        <span className="truncate">{currentLedger.name}</span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-foreground">
                        <span>변경</span>
                        <ChevronDown aria-hidden="true" className={cn('size-3.5 transition-transform', sheetLedgerMenuOpen && 'rotate-180')} />
                      </span>
                    </button>
                    {sheetLedgerMenuOpen ? (
                      <div className="max-h-52 overflow-y-auto rounded-lg border border-border-strong bg-card p-1.5 shadow-sm">
                        <LedgerOptionList
                          ledgers={ledgers}
                          currentLedgerId={currentLedger.id}
                          onSelectLedger={onSelectLedger}
                          onAfterAction={() => setSheetLedgerMenuOpen(false)}
                          createLedgerHref={createLedgerHref}
                          canCreateLedger={canCreateLedger}
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            <PwaInstallMenuButton variant="sheet" onBeforeOpen={closeSheet} />

            <div className="flex flex-col gap-1.5">
              <span className="px-0.5 text-[11px] font-bold text-muted-foreground">메뉴</span>
              <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-2xs">
                {APP_NAV_ITEMS.map((item) => {
                  const NavIcon = item.icon;
                  const active = activeNav === item.key;
                  const subItems =
                    item.key === 'assets'
                      ? [{ label: '자산 목록', href: item.href }, ...(item.children ?? [])]
                      : item.key === 'income'
                        ? [{ label: '수입 목록', href: item.href }, ...(item.children ?? [])]
                        : item.key === 'expenses'
                          ? [{ label: '지출 목록', href: item.href }, ...(item.children ?? [])]
                          : item.key === 'settings'
                            ? [{ label: '기본 설정', href: '/settings/ledger' }, ...(item.children ?? [])]
                            : (item.children ?? []);
                  const hasChildren = subItems.length > 0;
                  const isExpanded = hasChildren && expandedMenuKey === item.key;
                  return (
                    <div key={item.key}>
                      {hasChildren ? (
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => setExpandedMenuKey((prev) => (prev === item.key ? null : item.key))}
                          className={cn(
                            'flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
                            active && 'bg-primary-tint/35'
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-3">
                            <span
                              className={cn(
                                'inline-flex size-7 shrink-0 items-center justify-center rounded-lg',
                                active ? 'bg-primary text-primary-foreground' : 'bg-primary-tint text-primary'
                              )}
                            >
                              <NavIcon aria-hidden="true" className="size-3.5" />
                            </span>
                            <span className={cn('truncate text-sm font-bold', active ? 'text-primary' : 'text-foreground')}>{item.pcLabel}</span>
                          </span>
                          <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200', isExpanded && 'rotate-180')} />
                        </button>
                      ) : (
                        <Link
                          href={item.href}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'flex min-h-12 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
                            active ? 'bg-primary-tint/45' : 'hover:bg-accent/40'
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-3">
                            <span
                              className={cn(
                                'inline-flex size-7 shrink-0 items-center justify-center rounded-lg',
                                active ? 'bg-primary text-primary-foreground' : 'bg-primary-tint text-primary'
                              )}
                            >
                              <NavIcon aria-hidden="true" className="size-3.5" />
                            </span>
                            <span className={cn('truncate text-sm font-bold', active ? 'text-primary' : 'text-foreground')}>{item.pcLabel}</span>
                          </span>
                          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                        </Link>
                      )}
                      {hasChildren ? (
                        <div
                          aria-hidden={!isExpanded}
                          className={cn(
                            'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
                            isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                          )}
                        >
                          <div className="min-h-0 overflow-hidden" inert={!isExpanded || undefined}>
                            <div className="flex flex-col gap-0.5 border-t border-border/60 bg-muted/25 py-1.5 pr-3 pl-11">
                              {subItems.map((child) => {
                                const childActive = child.href === item.href ? pathname === child.href : isRouteActive(pathname, child.href);
                                return (
                                  <Link
                                    key={child.href}
                                    href={child.href}
                                    aria-current={childActive ? 'page' : undefined}
                                    className={cn(
                                      'flex min-h-9 items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-primary',
                                      childActive ? 'bg-primary-tint font-bold text-primary' : 'font-medium text-foreground/85 hover:bg-accent/60 hover:text-foreground'
                                    )}
                                  >
                                    <span>{child.label}</span>
                                    <ChevronRight aria-hidden="true" className={cn('size-3.5', childActive ? 'text-primary' : 'text-muted-foreground/70')} />
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="px-0.5 text-[11px] font-bold text-muted-foreground">기타</span>
              <div className="divide-y divide-border/60 overflow-hidden rounded-xl bg-muted/35">
                <Link
                  href="/"
                  className="flex min-h-10 w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Home aria-hidden="true" className="size-4 shrink-0" />
                    <span className="truncate">서비스 소개</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 opacity-70" />
                </Link>
                <Link
                  href="/guides"
                  className="flex min-h-10 w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <BookOpen aria-hidden="true" className="size-4 shrink-0" />
                    <span className="truncate">기능 가이드</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 opacity-70" />
                </Link>
                {onOpenFeedback ? (
                  <button
                    type="button"
                    onClick={() => {
                      closeSheet();
                      onOpenFeedback();
                    }}
                    className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <MessageSquarePlus aria-hidden="true" className="size-4 shrink-0" />
                      <span className="truncate">의견 · 버그 제보</span>
                    </span>
                    <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 opacity-70" />
                  </button>
                ) : null}
              </div>
            </div>
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
};
