'use client';

import { ProfileAvatar, dialog } from '@repo/ui-composition';
import { Button, Popover, PopoverContent, PopoverTrigger, Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle, cn } from '@repo/ui-core';
import { ArrowLeft, Check, ChevronDown, ChevronRight, ClipboardCheck, Landmark, LayoutGrid, List, Menu, Plus, Settings, Sparkles, Wallet, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import { AiChatPanel, resetAiChatForLedger, useAiChat } from '@/shared/AiChatPanel';
import { MiriondonSymbol, MiriondonWordmark } from '@/shared/BrandLogo';
import { PersonalProfileOverlay } from '@/shared/PersonalProfileOverlay';
import { TransactionConfirmationModal } from '@/shared/TransactionConfirmationModal';
import { LedgerIcon, findDesignLedger, setActiveLedgerId, useActiveLedgerId, useDesignLedgers } from '@/shared/design-ledger-settings';
import { usePersonalProfile } from '@/shared/design-personal-businesses';
import { getDesignPlan } from '@/shared/design-plan';
import { useConfirmationItems } from '@/shared/design-transaction-confirmation';

export type AppNavKey = 'settlement' | 'expenses' | 'income' | 'assets' | 'settings';

type NavSubItem = {
  label: string;
  href: string;
};

type NavItem = {
  key: AppNavKey;
  pcLabel: string;
  compactLabel: string;
  icon: typeof LayoutGrid;
  href?: string;
  children?: readonly NavSubItem[];
};

const NAV_ITEMS: NavItem[] = [
  { key: 'settlement', pcLabel: '결산', compactLabel: '결산', icon: LayoutGrid, href: '/preview/settlement' },
  {
    key: 'expenses',
    pcLabel: '지출 내역',
    compactLabel: '지출',
    icon: List,
    href: '/preview/expenses',
    children: [
      { label: '납부 관리', href: '/preview/funds' },
      { label: '할부 현황', href: '/preview/installments' },
      { label: '1/N 정산', href: '/preview/receivables' }
    ]
  },
  { key: 'income', pcLabel: '수입 내역', compactLabel: '수입', icon: Wallet, href: '/preview/income' },
  { key: 'assets', pcLabel: '자산 현황', compactLabel: '자산', icon: Landmark, href: '/preview/assets' },
  { key: 'settings', pcLabel: '가계부 설정', compactLabel: '설정', icon: Settings, href: '/preview/settings/assets' }
];

const MOBILE_PRIMARY_NAV_KEYS: AppNavKey[] = ['settlement', 'expenses', 'income'];
const MOBILE_OVERFLOW_NAV_KEYS: AppNavKey[] = ['assets', 'settings'];

type DesignAppShellMobilePrimaryAction = {
  label: string;
  tone?: 'primary' | 'expense' | 'income';
  onClick: () => void;
};

const MOBILE_NAV_ACTIVE_TEXT_CLASS: Partial<Record<AppNavKey, string>> = {
  expenses: 'font-bold text-expense',
  income: 'font-bold text-income'
};

const AI_ASSISTANT_GRADIENT_CLASS = 'bg-linear-to-tr from-[hsl(306_48%_46%)] to-[hsl(210_46%_46%)] text-white dark:from-primary dark:to-brand-secondary dark:text-primary-foreground';

const getMobileNavTextClass = (key: AppNavKey, active: boolean) => (active ? (MOBILE_NAV_ACTIVE_TEXT_CLASS[key] ?? 'font-bold text-primary') : 'text-muted-foreground');

const ConfirmationCountBadge = ({ count, placement = 'inline' }: { count: number; placement?: 'inline' | 'compact' | 'header' }) =>
  count > 0 ? (
    <span
      className={cn(
        'pointer-events-none inline-flex items-center justify-center rounded-full bg-primary font-bold leading-none text-primary-foreground tabular-nums',
        placement === 'compact'
          ? 'absolute -top-1.5 -right-2.5 h-4 min-w-4 px-1 text-[10px]'
          : placement === 'header'
            ? 'absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 text-[10px]'
            : 'h-5 min-w-5 px-1.5 text-[11px]'
      )}
    >
      {count}
    </span>
  ) : null;

export type DesignAppShellBackAction = {
  label: string;
  ariaLabel?: string;
  onClick: () => void;
};

type DesignAppShellProps = {
  activeNav: AppNavKey;
  title: string;
  back?: DesignAppShellBackAction;
  topNotice?: ReactNode;
  beforePeriodRow?: ReactNode;
  periodControl?: ReactNode;
  desktopPeriodRow?: ReactNode;
  mobilePeriodInTitle?: boolean;
  mobilePeriodRight?: ReactNode;
  actions?: ReactNode;
  mobileActions?: ReactNode;
  desktopActions?: ReactNode;
  onAddExpense?: () => void;
  mobilePrimaryAction?: DesignAppShellMobilePrimaryAction;
  ledgerId?: string;
  onLedgerChange?: (ledgerId: string) => void;
  mainClassName?: string;
  children: ReactNode;
};

export const DesignAppShell = ({
  activeNav,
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
  mobilePrimaryAction,
  ledgerId: controlledLedgerId,
  onLedgerChange,
  mainClassName,
  children
}: DesignAppShellProps) => {
  const router = useRouter();
  const pathname = usePathname();
  const ledgers = useDesignLedgers();
  const activeLedgerId = useActiveLedgerId();
  const [railLedgerMenuOpen, setRailLedgerMenuOpen] = useState(false);
  const [sidebarLedgerMenuOpen, setSidebarLedgerMenuOpen] = useState(false);
  const [sheetLedgerMenuOpen, setSheetLedgerMenuOpen] = useState(false);
  const [mobileLedgerSheetOpen, setMobileLedgerSheetOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const { open: chatOpen, setOpen: setChatOpen } = useAiChat();
  const [profileOpen, setProfileOpen] = useState(false);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const profile = usePersonalProfile();
  const confirmationItems = useConfirmationItems();

  const ledgerId = controlledLedgerId ?? activeLedgerId;
  const currentLedger = findDesignLedger(ledgers, ledgerId);

  useEffect(() => {
    resetAiChatForLedger(ledgerId);
  }, [ledgerId]);

  const handleSelectLedger = (nextId: string) => {
    if (onLedgerChange) {
      onLedgerChange(nextId);
    } else {
      setActiveLedgerId(nextId);
    }
    setRailLedgerMenuOpen(false);
    setSidebarLedgerMenuOpen(false);
    setSheetLedgerMenuOpen(false);
    setMobileLedgerSheetOpen(false);
  };

  const navigateToHref = (href: string) => {
    setMobileMoreOpen(false);
    if (window.location.pathname === href) {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    params.delete('tab');
    params.delete('openBudget');
    const query = params.toString();
    router.push(query ? `${href}?${query}` : href);
  };

  const handleNavClick = async (key: AppNavKey) => {
    setMobileMoreOpen(false);
    const item = NAV_ITEMS.find((entry) => entry.key === key);
    if (key === activeNav && (!item?.href || window.location.pathname === item.href)) {
      return;
    }

    if (item?.href) {
      navigateToHref(item.href);
      return;
    }

    await dialog.alert({
      title: `${item?.pcLabel ?? ''} 화면 시안`,
      description: `"${item?.pcLabel ?? ''}" 화면 시안은 다음 단계에서 추가할 수 있습니다.`
    });
  };

  const handleOpenCreateLedger = async () => {
    setRailLedgerMenuOpen(false);
    setSidebarLedgerMenuOpen(false);
    setSheetLedgerMenuOpen(false);
    setMobileLedgerSheetOpen(false);
    setMobileMoreOpen(false);
    if (ledgers.some((ledger) => ledger.role.startsWith('소유자') && (getDesignPlan(ledger.id).plan === '무료' || getDesignPlan(ledger.id).trial))) {
      void dialog.alert({
        title: '무료 가계부는 1개만 만들 수 있어요',
        description: '새 가계부를 만들려면 기존 가계부를 유료 플랜으로 전환해 주세요.'
      });
      return;
    }
    const confirmed = await dialog.confirm({
      title: '새 가계부를 만들까요?',
      description: '새 가계부 생성 화면으로 이동해요.',
      confirmText: '만들기',
      cancelText: '취소'
    });
    if (!confirmed) return;
    const params = new URLSearchParams(window.location.search);
    params.set('entry', 'add');
    router.push(`/preview/onboarding?${params.toString()}`);
  };

  const renderLedgerOptions = () => (
    <div className="flex flex-col gap-1">
      {ledgers.map((ledger) => {
        const selected = ledger.id === ledgerId;
        return (
          <button
            key={ledger.id}
            type="button"
            onClick={() => handleSelectLedger(ledger.id)}
            className={cn('flex min-h-control-md cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent', selected && 'bg-primary-tint text-primary')}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-md', selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
                <LedgerIcon iconKey={ledger.iconKey} className="size-3.5" />
              </span>
              <span className="truncate text-sm font-semibold">{ledger.name}</span>
            </div>
            {selected ? <Check className="size-4 shrink-0 text-primary" /> : null}
          </button>
        );
      })}
      <div className="mt-1 border-t border-border pt-1">
        <button
          type="button"
          onClick={handleOpenCreateLedger}
          className="flex min-h-control-md w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm font-semibold text-primary transition-colors hover:bg-primary-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-primary-tint text-primary">
            <Plus aria-hidden="true" className="size-3.5" />
          </span>
          <span>가계부 추가하기</span>
        </button>
      </div>
    </div>
  );

  const renderLedgerSwitcher = (mode: 'rail' | 'full') => {
    const open = mode === 'rail' ? railLedgerMenuOpen : sidebarLedgerMenuOpen;
    const setOpen = mode === 'rail' ? setRailLedgerMenuOpen : setSidebarLedgerMenuOpen;

    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          {mode === 'rail' ? (
            <button
              type="button"
              aria-label={`가계부 변경 (${currentLedger.name})`}
              title={`${currentLedger.name} · 가계부 변경`}
              className="flex w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-border-strong bg-card px-1.5 py-1.5 text-center text-[10px] font-bold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
            >
              <LedgerIcon iconKey={currentLedger.iconKey} className="size-4 shrink-0 text-primary" />
              <span className="w-full leading-tight break-keep break-words">{currentLedger.name}</span>
            </button>
          ) : (
            <button
              type="button"
              aria-label={`가계부 변경 (${currentLedger.name})`}
              className="inline-flex min-h-control-md w-full items-center justify-between gap-2 rounded-md border border-border-strong bg-card px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
            >
              <span className="flex min-w-0 items-center gap-2">
                <LedgerIcon iconKey={currentLedger.iconKey} className="size-4 shrink-0 text-primary" />
                <span className="truncate">{currentLedger.name}</span>
              </span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
            </button>
          )}
        </PopoverTrigger>
        <PopoverContent side={mode === 'rail' ? 'right' : 'bottom'} align="start" sideOffset={mode === 'rail' ? 8 : 4} className="w-56 p-1.5">
          {renderLedgerOptions()}
        </PopoverContent>
      </Popover>
    );
  };

  const mobileLeftItems = NAV_ITEMS.filter((item) => MOBILE_PRIMARY_NAV_KEYS.slice(0, 2).includes(item.key));
  const mobileRightItem = NAV_ITEMS.find((item) => item.key === MOBILE_PRIMARY_NAV_KEYS[2]);
  const primaryAction =
    pathname === '/preview/expenses' && onAddExpense ? { label: '지출 추가', tone: 'expense' as const, onClick: onAddExpense } : pathname === '/preview/income' ? mobilePrimaryAction : null;
  const isSubPage = Boolean(back);
  const resolvedMobileActions = mobileActions ?? actions;
  const resolvedDesktopActions = desktopActions ?? actions;

  const mobileSubPageTitleGroup = (
    <div className="flex min-w-0 items-center gap-1.5">
      {back ? (
        <button
          type="button"
          aria-label={back.ariaLabel ?? `${back.label} 화면으로 돌아가기`}
          onClick={back.onClick}
          className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
        </button>
      ) : null}
      <h1 className="truncate text-base font-bold tracking-tight text-foreground">{title}</h1>
    </div>
  );

  const mobilePeriodRow =
    periodControl || mobilePeriodRight ? (
      <div className="flex min-h-8 items-center justify-between gap-2">
        <div className="-ml-1.5 flex min-w-0 items-center">{periodControl}</div>
        {mobilePeriodRight ? <div className="flex shrink-0 items-center gap-1.5">{mobilePeriodRight}</div> : null}
      </div>
    ) : null;

  const desktopTitleGroup = (
    <div className={cn('flex min-w-0 items-center', isSubPage ? 'gap-2.5' : 'gap-2 lg:gap-3')}>
      {back ? (
        <Button type="button" variant="ghost" size="sm" onClick={back.onClick} className="gap-1 px-2 text-muted-foreground">
          <ArrowLeft className="size-4" />
          <span>{back.label}</span>
        </Button>
      ) : null}
      <h1 className={cn('text-lg font-bold tracking-tight text-foreground', periodControl && !desktopPeriodRow ? 'shrink-0 whitespace-nowrap' : 'truncate')}>{title}</h1>
      {!desktopPeriodRow ? periodControl : null}
    </div>
  );

  return (
    <div className="flex min-h-dvh bg-background text-foreground">
      {/* Tablet Icon Rail (768px ~ 1023px): 2-char compact labels */}
      <aside className="sticky top-0 hidden h-dvh w-sidebar-rail shrink-0 flex-col items-center justify-between border-r border-sidebar-border bg-sidebar py-4 md:flex lg:hidden">
        <div className="flex w-full flex-col items-center gap-3">
          <button
            type="button"
            aria-label="미리온돈 월간 결산으로 이동"
            onClick={() => void handleNavClick('settlement')}
            className="inline-flex cursor-pointer items-center justify-center rounded-lg p-1 transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <MiriondonSymbol className="size-8" />
          </button>

          <div className="w-full px-2">
            <button
              type="button"
              aria-label={chatOpen ? 'AI 비서 꿀이 닫기' : 'AI 비서 꿀이 열기'}
              aria-expanded={chatOpen}
              aria-controls="ai-chat-panel"
              onClick={() => setChatOpen(!chatOpen)}
              className={cn(
                'flex w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-bold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none',
                chatOpen
                  ? 'border border-primary/45 bg-primary-tint text-primary shadow-xs'
                  : cn(AI_ASSISTANT_GRADIENT_CLASS, 'shadow-[0_2px_8px_-2px_hsl(var(--primary)/0.22)] ring-1 ring-white/20 hover:brightness-105')
              )}
            >
              {chatOpen ? <X className="size-5" /> : <Sparkles className="size-5" />}
              <span>{chatOpen ? '닫기' : 'AI 비서'}</span>
            </button>
          </div>

          <div className="w-full px-2">{renderLedgerSwitcher('rail')}</div>

          <nav aria-label="주 메뉴" className="flex w-full flex-col items-center gap-1.5 px-2 pt-1">
            {NAV_ITEMS.map((item) => {
              const NavIcon = item.icon;
              const active = activeNav === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => void handleNavClick(item.key)}
                  className={cn(
                    'flex w-full flex-col items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium transition-colors',
                    active ? 'bg-sidebar-accent font-bold text-sidebar-accent-foreground' : 'text-sidebar-foreground hover:bg-sidebar-accent/50'
                  )}
                >
                  <NavIcon className="size-5" />
                  <span>{item.compactLabel}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex w-full flex-col items-center gap-2 px-2">
          {confirmationItems.length > 0 ? (
            <button
              type="button"
              aria-label={`확인할 거래 (${confirmationItems.length}건)`}
              onClick={() => setConfirmationOpen(true)}
              className="flex w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="relative inline-flex">
                <ClipboardCheck className="size-5 text-primary" />
                <ConfirmationCountBadge count={confirmationItems.length} placement="compact" />
              </span>
              <span>확인</span>
            </button>
          ) : null}

          <button
            type="button"
            aria-label="내 정보"
            onClick={() => setProfileOpen(true)}
            className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full hover:bg-sidebar-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ProfileAvatar name={profile.name} src={profile.avatarSrc} color={profile.avatarColor} className="size-9 text-sm" />
          </button>
        </div>
      </aside>

      {/* PC Full Sidebar (>= 1024px): full descriptive labels */}
      <aside className="sticky top-0 hidden h-dvh w-sidebar-full shrink-0 flex-col justify-between border-r border-sidebar-border bg-sidebar p-4 lg:flex">
        <div className="flex flex-col gap-3">
          <button
            type="button"
            aria-label="미리온돈 월간 결산으로 이동"
            onClick={() => void handleNavClick('settlement')}
            className="flex w-fit cursor-pointer items-center gap-2 rounded-lg px-1 py-1 text-left transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <MiriondonSymbol className="size-7 shrink-0" />
            <MiriondonWordmark size="md" />
          </button>

          <button
            type="button"
            aria-label={chatOpen ? 'AI 비서 꿀이 닫기' : 'AI 비서 꿀이 열기'}
            aria-expanded={chatOpen}
            aria-controls="ai-chat-panel"
            onClick={() => setChatOpen(!chatOpen)}
            className={cn(
              'flex min-h-control-md cursor-pointer items-center gap-3 rounded-xl px-3.5 text-sm font-bold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none',
              chatOpen
                ? 'border border-primary/45 bg-primary-tint text-primary shadow-xs'
                : cn(AI_ASSISTANT_GRADIENT_CLASS, 'shadow-[0_2px_8px_-2px_hsl(var(--primary)/0.22)] ring-1 ring-white/20 hover:brightness-105')
            )}
          >
            <Sparkles className="size-5 shrink-0" />
            <span>AI 비서 꿀이</span>
            {chatOpen ? <X className="ml-auto size-4 shrink-0" /> : null}
          </button>

          {renderLedgerSwitcher('full')}

          <nav aria-label="주 메뉴" className="flex flex-col gap-1 pt-2">
            {NAV_ITEMS.map((item) => {
              const NavIcon = item.icon;
              const activeSubHref = item.children?.find((sub) => pathname === sub.href)?.href;
              const active = activeNav === item.key && !activeSubHref;
              return (
                <div key={item.key} className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() => void handleNavClick(item.key)}
                    className={cn(
                      'flex min-h-control-md items-center gap-3 rounded-lg px-3.5 text-sm font-medium transition-colors',
                      active
                        ? 'bg-sidebar-accent font-bold text-sidebar-accent-foreground'
                        : activeSubHref
                          ? 'font-semibold text-sidebar-accent-foreground hover:bg-sidebar-accent/60'
                          : 'text-sidebar-foreground hover:bg-sidebar-accent/60'
                    )}
                  >
                    <NavIcon className="size-5 shrink-0" />
                    <span>{item.pcLabel}</span>
                  </button>
                  {item.children?.length ? (
                    <div className="ml-5 flex flex-col gap-0.5 border-l border-sidebar-border pl-2.5">
                      {item.children.map((sub) => {
                        const subActive = pathname === sub.href;
                        return (
                          <button
                            key={sub.href}
                            type="button"
                            onClick={() => navigateToHref(sub.href)}
                            className={cn(
                              'flex min-h-8 items-center rounded-md px-2.5 text-xs font-medium transition-colors',
                              subActive ? 'bg-sidebar-accent font-bold text-sidebar-accent-foreground' : 'text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground'
                            )}
                          >
                            {sub.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-2">
          {confirmationItems.length > 0 ? (
            <button
              type="button"
              onClick={() => setConfirmationOpen(true)}
              className="flex min-h-control-md cursor-pointer items-center gap-3 rounded-lg px-3.5 text-sm font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <ClipboardCheck className="size-5 shrink-0 text-primary" />
              <span>확인할 거래</span>
              <span className="ml-auto">
                <ConfirmationCountBadge count={confirmationItems.length} />
              </span>
            </button>
          ) : null}

          <div className="border-t border-sidebar-border/70 pt-2">
            <button
              type="button"
              aria-label="내 정보"
              onClick={() => setProfileOpen(true)}
              className="flex min-h-control-lg w-full cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1 text-left hover:bg-sidebar-accent/60"
            >
              <ProfileAvatar name={profile.name} src={profile.avatarSrc} color={profile.avatarColor} className="size-8 shrink-0 text-xs" />
              <span className="min-w-0 flex flex-1 flex-col">
                <span className="truncate text-xs font-bold text-sidebar-foreground">{profile.name}</span>
                <span className="truncate text-[11px] text-muted-foreground">{profile.email}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(var(--spacing-bottom-nav)+env(safe-area-inset-bottom))] md:pb-0">
        {/* Mobile Header (< 768px) */}
        {isSubPage ? (
          <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur md:hidden">
            <div className="flex h-header-mobile items-center justify-between gap-1.5 px-page-mobile">
              <div className="min-w-0 flex-1">{mobileSubPageTitleGroup}</div>
              {(mobilePeriodInTitle && periodControl) || resolvedMobileActions ? (
                <div className="flex shrink-0 items-center gap-1.5">
                  {mobilePeriodInTitle && periodControl ? <div className={cn(!resolvedMobileActions && '-mr-1.5')}>{periodControl}</div> : null}
                  {resolvedMobileActions}
                </div>
              ) : null}
            </div>
          </header>
        ) : (
          <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur md:hidden">
            <div className="flex h-12 items-center justify-between gap-2 px-page-mobile">
              <div className="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  aria-label="미리온돈 월간 결산으로 이동"
                  onClick={() => void handleNavClick('settlement')}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md py-1 transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <MiriondonSymbol className="hidden size-5 shrink-0 min-[360px]:block" />
                  <MiriondonWordmark size="sm" />
                </button>
                {currentLedger ? (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={mobileLedgerSheetOpen}
                    aria-label={`현재 가계부 ${currentLedger.name} · 전환 및 설정`}
                    onClick={() => setMobileLedgerSheetOpen(true)}
                    className="inline-flex h-8 max-w-[160px] min-w-0 cursor-pointer items-center gap-1 rounded-full bg-muted/70 px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary min-[360px]:max-w-[200px]"
                  >
                    <LedgerIcon iconKey={currentLedger.iconKey} className="size-3.5 shrink-0 text-primary" />
                    <span className="truncate">{currentLedger.name}</span>
                    <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                  </button>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {confirmationItems.length > 0 ? (
                  <button
                    type="button"
                    aria-label={`확인할 거래 (${confirmationItems.length}건)`}
                    onClick={() => setConfirmationOpen(true)}
                    className="relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <ClipboardCheck className="size-4.5 text-primary" />
                    <ConfirmationCountBadge count={confirmationItems.length} placement="header" />
                  </button>
                ) : null}
                {activeNav !== 'settings' ? (
                  <button
                    type="button"
                    aria-label="가계부 설정"
                    onClick={() => void handleNavClick('settings')}
                    className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <Settings aria-hidden="true" className="size-4.5" />
                  </button>
                ) : null}
              </div>
            </div>
          </header>
        )}
        {currentLedger ? (
          <Sheet open={mobileLedgerSheetOpen} onOpenChange={setMobileLedgerSheetOpen}>
            <SheetContent side="bottom" aria-describedby={undefined}>
              <SheetHeader>
                <SheetTitle>가계부 전환 · 설정</SheetTitle>
              </SheetHeader>
              <SheetBody className="max-h-[70dvh] gap-3 overflow-y-auto pb-1">
                <div className="rounded-lg border border-border bg-card p-1.5">{renderLedgerOptions()}</div>
                {activeNav !== 'settings' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileLedgerSheetOpen(false);
                      void handleNavClick('settings');
                    }}
                    className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2 text-left transition-colors hover:border-border-strong hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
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
                  </button>
                ) : null}
              </SheetBody>
            </SheetContent>
          </Sheet>
        ) : null}

        {/* Tablet & PC Header (>= 768px) — 사이드바(236px) + 본문(1684px) = 1920px(FHD 100% · UHD 50%) */}
        <header className="sticky top-0 z-30 hidden h-header-desktop border-b border-border bg-card/95 backdrop-blur md:block">
          <div className="flex h-full w-full max-w-[1684px] items-center justify-between gap-4 px-page-tablet lg:px-page-desktop">
            <div className="flex min-w-0 items-center gap-4">{desktopTitleGroup}</div>
            {resolvedDesktopActions ? <div className="flex shrink-0 items-center gap-2">{resolvedDesktopActions}</div> : null}
          </div>
        </header>

        <main className={cn('flex w-full max-w-[1684px] flex-1 flex-col gap-stack-mobile p-page-mobile md:p-page-tablet lg:gap-stack-desktop lg:p-page-desktop', mainClassName)}>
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
          {children}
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
              <a
                href="/preview/terms"
                onClick={(event) => {
                  event.preventDefault();
                  navigateToHref('/preview/terms');
                }}
                className="inline-flex min-h-8 items-center transition-colors hover:text-foreground"
              >
                이용약관
              </a>
              <a
                href="/preview/privacy"
                onClick={(event) => {
                  event.preventDefault();
                  navigateToHref('/preview/privacy');
                }}
                className="inline-flex min-h-8 items-center font-medium text-foreground/85 transition-colors hover:text-primary"
              >
                개인정보 처리방침
              </a>
              <a href="mailto:miriondon.support@gmail.com" className="inline-flex min-h-8 items-center transition-colors hover:text-foreground">
                문의하기
              </a>
            </nav>
          </div>
        </footer>
      </div>

      {!chatOpen && primaryAction ? (
        <div className="fixed right-4 bottom-[calc(var(--spacing-bottom-nav)+0.75rem+env(safe-area-inset-bottom))] z-30 md:hidden">
          <button
            type="button"
            aria-label={primaryAction.label}
            onClick={primaryAction.onClick}
            className={cn(
              'inline-flex size-11 cursor-pointer items-center justify-center rounded-full shadow-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30',
              primaryAction.tone === 'income' ? 'bg-income text-income-foreground hover:bg-income/90' : 'bg-expense text-expense-foreground hover:bg-expense/90'
            )}
          >
            <Plus className="size-5" />
          </button>
        </div>
      ) : null}

      <AiChatPanel ledgerName={currentLedger.name} placement="sidebar" />

      {/* Mobile Bottom Navigation: 결산 · 지출 · AI 비서 · 수입 · 전체 */}
      <nav
        aria-label="하단 탭바"
        className="fixed inset-x-0 bottom-0 z-40 flex h-bottom-nav items-center justify-around gap-0.5 border-t border-border bg-card/95 px-1.5 shadow-[0_-4px_12px_rgb(0_0_0/0.12)] backdrop-blur md:hidden dark:shadow-[0_-4px_12px_rgb(0_0_0/0.35)]"
      >
        {mobileLeftItems.map((item) => {
          const NavIcon = item.icon;
          const active = activeNav === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => void handleNavClick(item.key)}
              className={cn('flex min-w-11 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium', getMobileNavTextClass(item.key, active))}
            >
              <NavIcon className="size-5" />
              <span>{item.compactLabel}</span>
            </button>
          );
        })}

        <button
          type="button"
          aria-label={chatOpen ? 'AI 비서 꿀이 닫기' : 'AI 비서 꿀이 열기'}
          aria-expanded={chatOpen}
          aria-controls="ai-chat-panel"
          onClick={() => setChatOpen(!chatOpen)}
          className="group flex min-h-control-lg min-w-12 -translate-y-3.5 cursor-pointer flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <span
            className={cn(
              'inline-flex size-12 items-center justify-center rounded-full ring-2 ring-card transition-transform group-hover:scale-105 motion-reduce:transition-none',
              chatOpen ? 'border border-primary/45 bg-primary-tint text-primary shadow-xs' : cn(AI_ASSISTANT_GRADIENT_CLASS, 'shadow-[0_4px_12px_-3px_hsl(var(--primary)/0.28)]')
            )}
          >
            {chatOpen ? <X className="size-5" /> : <Sparkles className="size-5" />}
          </span>
          <span className="translate-y-0.5 whitespace-nowrap">{chatOpen ? '닫기' : 'AI 비서'}</span>
        </button>

        {mobileRightItem ? (
          <button
            type="button"
            onClick={() => void handleNavClick(mobileRightItem.key)}
            className={cn('flex min-w-11 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium', getMobileNavTextClass(mobileRightItem.key, activeNav === mobileRightItem.key))}
          >
            <mobileRightItem.icon className="size-5" />
            <span>{mobileRightItem.compactLabel}</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className={cn(
            'flex min-w-11 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium',
            MOBILE_OVERFLOW_NAV_KEYS.includes(activeNav) ? 'font-bold text-primary' : 'text-muted-foreground'
          )}
        >
          <Menu className="size-5" />
          <span>전체</span>
        </button>
      </nav>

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
        <SheetContent side="bottom" aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle className="flex items-center">
              <MiriondonWordmark size="md" />
            </SheetTitle>
          </SheetHeader>
          <SheetBody className="max-h-[70dvh] gap-3 overflow-y-auto pb-1">
            <button
              type="button"
              aria-label="내 정보"
              onClick={() => {
                setMobileMoreOpen(false);
                setSheetLedgerMenuOpen(false);
                setProfileOpen(true);
              }}
              className="flex min-h-control-lg cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2 text-left hover:bg-accent"
            >
              <ProfileAvatar name={profile.name} src={profile.avatarSrc} color={profile.avatarColor} className="size-8 shrink-0 text-xs" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold">{profile.name}</span>
                <span className="truncate text-xs text-muted-foreground">{profile.email}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
            <div className="flex flex-col gap-1.5 border-b border-border pb-3">
              <span className="px-0.5 text-[11px] font-bold text-muted-foreground">가계부 선택</span>
              <button
                type="button"
                aria-expanded={sheetLedgerMenuOpen}
                aria-label={`가계부 변경 (${currentLedger.name})`}
                onClick={() => setSheetLedgerMenuOpen((prev) => !prev)}
                className="inline-flex min-h-control-md w-full items-center justify-between gap-2 rounded-lg border border-border-strong bg-card px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <LedgerIcon iconKey={currentLedger.iconKey} className="size-4 shrink-0 text-primary" />
                  <span className="truncate">{currentLedger.name}</span>
                </span>
                <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', sheetLedgerMenuOpen && 'rotate-180')} />
              </button>
              {sheetLedgerMenuOpen ? <div className="max-h-52 overflow-y-auto rounded-lg border border-border-strong bg-card p-1.5 shadow-sm">{renderLedgerOptions()}</div> : null}
            </div>

            <div className="flex flex-col gap-2">
              <span className="px-0.5 text-[11px] font-bold text-muted-foreground">메뉴</span>
              {NAV_ITEMS.map((item) => {
                const NavIcon = item.icon;
                const active = activeNav === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => void handleNavClick(item.key)}
                    className={cn(
                      'flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left transition-colors',
                      active ? 'border-primary bg-primary-tint/50' : 'border-border bg-card hover:border-border-strong hover:bg-accent/40'
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-lg', active ? 'bg-primary text-primary-foreground' : 'bg-primary-tint text-primary')}>
                        <NavIcon className="size-4" />
                      </span>
                      <span className="truncate text-sm font-bold text-foreground">{item.pcLabel}</span>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                );
              })}
            </div>
          </SheetBody>
        </SheetContent>
      </Sheet>
      {profileOpen ? <PersonalProfileOverlay onClose={() => setProfileOpen(false)} /> : null}
      <TransactionConfirmationModal open={confirmationOpen} onOpenChange={setConfirmationOpen} />
    </div>
  );
};
