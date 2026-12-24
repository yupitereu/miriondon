'use client';

import { ProfileAvatar } from '@repo/ui-composition';
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle, cn } from '@repo/ui-core';
import { ArrowLeft, ChevronDown, ChevronRight, ClipboardCheck, Home, List, Menu, MessageSquarePlus, Plus, RefreshCw, Settings, Wallet, X } from 'lucide-react';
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

const AI_ASSISTANT_GRADIENT_CLASS = 'bg-linear-to-tr from-[hsl(306_48%_46%)] to-[hsl(210_46%_46%)] text-white dark:from-primary dark:to-brand-secondary dark:text-primary-foreground';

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
  onOpenConfirmations
}: MobileHeaderProps) => {
  const [ledgerSheetOpen, setLedgerSheetOpen] = useState(false);
  const showConfirmations = confirmationCount > 0 && Boolean(onOpenConfirmations);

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
          {periodControl || mobileActions || calculatorButton ? (
            <div className="flex shrink-0 items-center gap-1.5">
              {periodControl ? <div className={cn(!mobileActions && !calculatorButton && '-mr-1.5')}>{periodControl}</div> : null}
              {calculatorButton}
              {mobileActions}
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
            {activeNav !== 'settings' ? (
              <Link
                href="/settings/ledger"
                aria-label="가계부 설정"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Settings aria-hidden="true" className="size-4.5" />
              </Link>
            ) : null}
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
                  onClick={() => setLedgerSheetOpen(false)}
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
  onOpenFeedback
}: MobileBottomNavProps) => {
  const pathname = usePathname();
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [sheetLedgerMenuOpen, setSheetLedgerMenuOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [isStandalonePwa, setIsStandalonePwa] = useState(false);

  useEffect(() => {
    const displayMode = window.matchMedia('(display-mode: standalone)');
    const updateStandaloneMode = () => {
      const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
      setIsStandalonePwa(displayMode.matches || iosStandalone);
    };
    updateStandaloneMode();
    displayMode.addEventListener('change', updateStandaloneMode);
    return () => displayMode.removeEventListener('change', updateStandaloneMode);
  }, []);

  useEffect(() => {
    if (!addMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAddMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [addMenuOpen]);

  const mobileLeftItems = APP_NAV_ITEMS.filter((item) => MOBILE_PRIMARY_NAV_KEYS.slice(0, 2).includes(item.key));
  const mobileRightItem = APP_NAV_ITEMS.find((item) => item.key === MOBILE_PRIMARY_NAV_KEYS[2]);

  const closeSheet = () => {
    setMobileMoreOpen(false);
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

      {/* Mobile Bottom Navigation (< 768px): 결산 · 지출 · AI 비서 · 수입 · 전체 */}
      <nav
        data-calculator-boundary=""
        aria-label="하단 탭바"
        className="fixed inset-x-0 bottom-0 z-40 flex h-bottom-nav items-center justify-around gap-0.5 border-t border-border bg-card/95 px-1.5 shadow-[0_-4px_12px_rgb(0_0_0/0.12)] backdrop-blur md:hidden dark:shadow-[0_-4px_12px_rgb(0_0_0/0.35)]"
      >
        {mobileLeftItems.map((item) => {
          const NavIcon = item.icon;
          const active = activeNav === item.key;
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-w-11 flex-col items-center justify-center gap-0.5 rounded-md py-1 text-[11px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                getMobileNavTextClass(item.key, active)
              )}
            >
              <NavIcon aria-hidden="true" className="size-5" />
              <span>{item.compactLabel}</span>
            </Link>
          );
        })}

        <button
          type="button"
          aria-label={assistantIndicator.label}
          aria-expanded={assistantOpen}
          aria-controls="ai-chat-panel"
          onClick={() => {
            setAddMenuOpen(false);
            onToggleAssistant();
          }}
          className="group flex min-h-control-lg min-w-12 -translate-y-3.5 cursor-pointer flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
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

        {mobileRightItem ? (
          <Link
            href={mobileRightItem.href}
            aria-current={activeNav === mobileRightItem.key ? 'page' : undefined}
            className={cn(
              'flex min-w-11 flex-col items-center justify-center gap-0.5 rounded-md py-1 text-[11px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
              getMobileNavTextClass(mobileRightItem.key, activeNav === mobileRightItem.key)
            )}
          >
            <mobileRightItem.icon aria-hidden="true" className="size-5" />
            <span>{mobileRightItem.compactLabel}</span>
          </Link>
        ) : null}

        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={mobileMoreOpen}
          onClick={() => setMobileMoreOpen(true)}
          className={cn(
            'flex min-w-11 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md py-1 text-[11px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
            MOBILE_OVERFLOW_NAV_KEYS.includes(activeNav) ? 'font-bold text-primary' : 'text-muted-foreground'
          )}
        >
          <Menu aria-hidden="true" className="size-5" />
          <span>전체</span>
        </button>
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
                    className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-income px-4 text-sm font-bold text-income-foreground shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-income"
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
                    className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-expense px-4 text-sm font-bold text-expense-foreground shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-expense"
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
                className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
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
                  ? 'bg-income text-income-foreground hover:bg-income/90'
                  : primaryAction.tone === 'expense'
                    ? 'bg-expense text-expense-foreground hover:bg-expense/90'
                    : 'bg-primary text-primary-foreground hover:bg-primary/90'
              )}
            >
              <Plus aria-hidden="true" className="size-5" />
            </button>
          )}
        </div>
      ) : null}

      {/* Mobile Whole Menu Sheet (5개 전체 메뉴) */}
      <Sheet
        open={mobileMoreOpen}
        onOpenChange={(open) => {
          setMobileMoreOpen(open);
          if (!open) {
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
          <SheetBody className="max-h-[70dvh] gap-3 overflow-y-auto pb-1">
            {profile ? (
              <button
                type="button"
                aria-label="내 정보"
                onClick={() => {
                  closeSheet();
                  onOpenProfile?.();
                }}
                className="flex min-h-control-lg cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <ProfileAvatar name={profile.name} src={profile.avatarSrc} color={profile.avatarColor} fetchPriority={profile.avatarPriority ? 'high' : 'auto'} className="size-8 shrink-0 text-xs" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{profile.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{profile.email}</span>
                </span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ) : null}

            {currentLedger ? (
              <div className="flex flex-col gap-1.5 border-b border-border pb-3">
                <span className="px-0.5 text-[11px] font-bold text-muted-foreground">가계부 선택</span>
                <button
                  type="button"
                  aria-expanded={sheetLedgerMenuOpen}
                  aria-label={`가계부 변경 (${currentLedger.name})`}
                  onClick={() => setSheetLedgerMenuOpen((prev) => !prev)}
                  className="inline-flex min-h-control-md w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border-strong bg-card px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <LedgerIcon iconKey={currentLedger.iconKey} className="size-4 shrink-0 text-primary" />
                    <span className="truncate">{currentLedger.name}</span>
                  </span>
                  <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform', sheetLedgerMenuOpen && 'rotate-180')} />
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

            <div className="flex flex-col gap-2">
              <span className="px-0.5 text-[11px] font-bold text-muted-foreground">메뉴</span>
              {APP_NAV_ITEMS.map((item) => {
                const NavIcon = item.icon;
                const active = activeNav === item.key;
                const hasChildren = Boolean(item.children?.length);
                const parentActive = active && (!hasChildren || !item.children?.some((child) => isRouteActive(pathname, child.href)));
                if (!hasChildren) {
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      onClick={closeSheet}
                      className={cn(
                        'flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                        active ? 'border-primary bg-primary-tint/50' : 'border-border bg-card hover:border-border-strong hover:bg-accent/40'
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-lg', active ? 'bg-primary text-primary-foreground' : 'bg-primary-tint text-primary')}>
                          <NavIcon aria-hidden="true" className="size-4" />
                        </span>
                        <span className="truncate text-sm font-bold text-foreground">{item.pcLabel}</span>
                      </div>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </Link>
                  );
                }
                return (
                  <div key={item.key} className={cn('overflow-hidden rounded-xl border bg-card', active ? 'border-primary/60' : 'border-border')}>
                    <Link
                      href={item.href}
                      aria-current={parentActive ? 'page' : undefined}
                      onClick={closeSheet}
                      className={cn(
                        'flex min-h-12 w-full items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                        parentActive ? 'bg-primary-tint/50' : 'hover:bg-accent/40'
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-lg', parentActive ? 'bg-primary text-primary-foreground' : 'bg-primary-tint text-primary')}>
                          <NavIcon aria-hidden="true" className="size-4" />
                        </span>
                        <span className="truncate text-sm font-bold text-foreground">{item.pcLabel}</span>
                      </div>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </Link>
                    <div
                      className={cn(
                        'grid gap-1.5 border-t border-border/70 bg-muted/25 px-2.5 py-2',
                        item.children?.length === 1 ? 'grid-cols-1' : item.children?.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
                      )}
                    >
                      {item.children?.map((child) => {
                        const childActive = isRouteActive(pathname, child.href);
                        return (
                          <Link
                            key={child.href}
                            href={child.href}
                            aria-current={childActive ? 'page' : undefined}
                            onClick={closeSheet}
                            className={cn(
                              'flex min-h-9 items-center justify-center rounded-lg border px-1.5 text-center text-[11px] leading-tight transition-colors break-keep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                              childActive ? 'border-primary/50 bg-primary-tint font-bold text-primary' : 'border-border bg-card font-medium text-foreground hover:bg-accent/40'
                            )}
                          >
                            {child.label}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 border-t border-border pt-3">
              {isStandalonePwa ? (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2 text-left transition-colors hover:border-border-strong hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <RefreshCw aria-hidden="true" className="size-4" />
                    </span>
                    <span className="truncate text-sm font-bold text-foreground">화면 새로고침</span>
                  </div>
                </button>
              ) : null}
              <Link
                href="/"
                onClick={closeSheet}
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2 text-left transition-colors hover:border-border-strong hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <Home aria-hidden="true" className="size-4" />
                  </span>
                  <span className="truncate text-sm font-bold text-foreground">서비스 소개</span>
                </div>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </Link>
              {onOpenFeedback ? (
                <button
                  type="button"
                  onClick={() => {
                    closeSheet();
                    onOpenFeedback();
                  }}
                  className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2 text-left transition-colors hover:border-border-strong hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <MessageSquarePlus aria-hidden="true" className="size-4" />
                    </span>
                    <span className="truncate text-sm font-bold text-foreground">의견 · 버그 제보</span>
                  </div>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                </button>
              ) : null}

              <PwaInstallMenuButton variant="sheet" onBeforeOpen={closeSheet} />
            </div>
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
};
