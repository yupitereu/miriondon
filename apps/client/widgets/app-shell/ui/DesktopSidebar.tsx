'use client';

import { ProfileAvatar } from '@repo/ui-composition';
import { cn } from '@repo/ui-core';
import { BookOpen, ChevronRight, Home, MessageSquarePlus, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';

import { APP_NAV_ITEMS, isRouteActive, type AppNavKey, type AppShellUserProfile } from '../model/navigation';

import { LedgerSwitcher } from './LedgerSwitcher';

import type { LedgerSummary } from '@/entities/ledger';
import { PwaInstallMenuButton } from '@/features/pwa-install';
import { BrandBetaBadge, BrandSymbol, BrandWordmark } from '@/shared/ui';

const AI_ASSISTANT_GRADIENT_CLASS = 'bg-linear-to-tr from-[hsl(306_48%_46%)] to-[hsl(210_46%_46%)] text-white dark:from-[hsl(296_52%_48%)] dark:to-[hsl(216_58%_48%)] dark:text-white';

type DesktopSidebarProps = {
  activeNav: AppNavKey;
  pathname: string | null;
  ledgers: readonly LedgerSummary[];
  currentLedger: LedgerSummary | null;
  onSelectLedger?: (ledgerId: string) => void;
  createLedgerHref: string;
  canCreateLedger?: boolean;
  profile?: AppShellUserProfile | null;
  onOpenProfile?: () => void;
  onOpenFeedback?: () => void;
  assistantOpen: boolean;
  assistantIndicator: { label: string; icon: ReactNode };
  onToggleAssistant: () => void;
};

type FullSidebarContentProps = DesktopSidebarProps & {
  onNavigate?: () => void;
  onClose?: () => void;
};

const FullSidebarContent = ({
  activeNav,
  pathname,
  ledgers,
  currentLedger,
  onSelectLedger,
  createLedgerHref,
  canCreateLedger = true,
  profile,
  onOpenProfile,
  onOpenFeedback,
  assistantOpen,
  assistantIndicator,
  onToggleAssistant,
  onNavigate,
  onClose
}: FullSidebarContentProps) => {
  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/settlement"
            onClick={onNavigate}
            aria-label="미리온돈 월간 결산으로 이동"
            className="flex w-fit items-center gap-2 rounded-lg px-1 py-1 text-left transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <BrandSymbol className="size-7 shrink-0" />
            <BrandWordmark size="md" />
          </Link>
          {onClose ? (
            <button
              type="button"
              aria-label="사이드바 접기"
              onClick={onClose}
              className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary xl:hidden"
            >
              <PanelLeftClose aria-hidden="true" className="size-5" />
            </button>
          ) : null}
        </div>

        <button
          type="button"
          aria-label={assistantIndicator.label}
          aria-expanded={assistantOpen}
          aria-controls="ai-chat-panel"
          onClick={() => {
            onNavigate?.();
            onToggleAssistant();
          }}
          className={cn(
            'flex min-h-control-md cursor-pointer items-center gap-3 rounded-xl px-3.5 text-sm font-bold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none',
            assistantOpen
              ? 'border border-primary/45 bg-primary-tint text-primary shadow-xs'
              : cn(AI_ASSISTANT_GRADIENT_CLASS, 'shadow-[0_2px_8px_-2px_hsl(var(--primary)/0.22)] ring-1 ring-white/20 hover:brightness-105')
          )}
        >
          {assistantIndicator.icon}
          <span>AI 비서 꿀이</span>
          {assistantOpen ? <X aria-hidden="true" className="ml-auto size-4 shrink-0" /> : null}
        </button>

        <LedgerSwitcher
          mode="full"
          ledgers={ledgers}
          currentLedger={currentLedger}
          onSelectLedger={(ledgerId) => {
            onSelectLedger?.(ledgerId);
            onNavigate?.();
          }}
          createLedgerHref={createLedgerHref}
          canCreateLedger={canCreateLedger}
        />

        <nav aria-label="주 메뉴" className="flex flex-col gap-1 pt-2">
          {APP_NAV_ITEMS.map((item) => {
            const NavIcon = item.icon;
            const activeSubHref = item.children?.find((sub) => isRouteActive(pathname, sub.href))?.href;
            const active = activeNav === item.key && !activeSubHref;
            return (
              <div key={item.key} className="flex flex-col gap-0.5">
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-control-md items-center gap-3 rounded-lg px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                    active
                      ? 'bg-sidebar-accent font-bold text-sidebar-accent-foreground'
                      : activeSubHref
                        ? 'font-semibold text-sidebar-accent-foreground hover:bg-sidebar-accent/60'
                        : 'text-sidebar-foreground hover:bg-sidebar-accent/60'
                  )}
                >
                  <NavIcon aria-hidden="true" className="size-5 shrink-0" />
                  <span>{item.pcLabel}</span>
                </Link>
                {item.children?.length ? (
                  <div className="ml-5 flex flex-col gap-0.5 border-l border-sidebar-border pl-2.5">
                    {item.children.map((sub) => {
                      const subActive = activeSubHref === sub.href;
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          onClick={onNavigate}
                          aria-current={subActive ? 'page' : undefined}
                          className={cn(
                            'flex min-h-8 items-center rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                            subActive ? 'bg-sidebar-accent font-bold text-sidebar-accent-foreground' : 'text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground'
                          )}
                        >
                          {sub.label}
                        </Link>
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
        <div className="flex flex-col gap-0.5">
          <Link
            href="/"
            onClick={onNavigate}
            className="flex min-h-8 items-center gap-2.5 rounded-lg px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Home aria-hidden="true" className="size-4 shrink-0" />
            <span>서비스 소개</span>
          </Link>

          <Link
            href="/guides"
            onClick={onNavigate}
            className="flex min-h-8 items-center gap-2.5 rounded-lg px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <BookOpen aria-hidden="true" className="size-4 shrink-0" />
            <span>기능 가이드</span>
          </Link>

          {onOpenFeedback ? (
            <button
              type="button"
              onClick={() => {
                onNavigate?.();
                onOpenFeedback();
              }}
              className="flex min-h-8 cursor-pointer items-center gap-2.5 rounded-lg px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <MessageSquarePlus aria-hidden="true" className="size-4 shrink-0" />
              <span>의견 · 버그 제보</span>
            </button>
          ) : null}

          <PwaInstallMenuButton variant="sidebar" onBeforeOpen={onNavigate} />
        </div>

        {profile ? (
          <div className="border-t border-sidebar-border/70 pt-2">
            <button
              type="button"
              aria-label="내 정보"
              onClick={() => {
                onNavigate?.();
                onOpenProfile?.();
              }}
              className="flex min-h-control-lg w-full cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1 text-left hover:bg-sidebar-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <ProfileAvatar name={profile.name} src={profile.avatarSrc} color={profile.avatarColor} fetchPriority={profile.avatarPriority ? 'high' : 'auto'} className="size-8 shrink-0 text-xs" />
              <span className="min-w-0 flex flex-1 flex-col">
                <span className="truncate text-xs font-bold text-sidebar-foreground">{profile.name}</span>
                <span className="truncate text-[11px] text-muted-foreground">{profile.email}</span>
              </span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
};

export const DesktopSidebar = (props: DesktopSidebarProps) => {
  const {
    activeNav,
    pathname,
    ledgers,
    currentLedger,
    onSelectLedger,
    createLedgerHref,
    canCreateLedger = true,
    profile,
    onOpenProfile,
    onOpenFeedback,
    assistantOpen,
    assistantIndicator,
    onToggleAssistant
  } = props;
  const [openPathname, setOpenPathname] = useState<string | null>(null);
  const tabletDrawerOpen = openPathname !== null && openPathname === pathname;
  const openDrawer = () => setOpenPathname(pathname ?? '');
  const closeDrawer = () => setOpenPathname(null);

  useEffect(() => {
    if (!tabletDrawerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenPathname(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [tabletDrawerOpen]);

  return (
    <>
      {/* Tablet Icon Rail (768px ~ 1279px): 2-char compact labels + expand drawer toggle */}
      <aside className="sticky top-0 hidden h-dvh w-sidebar-rail shrink-0 flex-col items-center justify-between border-r border-sidebar-border bg-sidebar py-4 md:flex xl:hidden">
        <div className="flex w-full flex-col items-center gap-3">
          <Link
            href="/settlement"
            aria-label="미리온돈 월간 결산으로 이동"
            className="inline-flex flex-col items-center justify-center gap-1 rounded-lg p-1 transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <BrandSymbol className="size-8" />
            <BrandBetaBadge className="px-1.5 py-0.5 text-[9px]" />
          </Link>

          <button
            type="button"
            aria-label="사이드바 펼치기"
            aria-expanded={tabletDrawerOpen}
            aria-controls="tablet-sidebar-drawer"
            title="사이드바 펼치기"
            onClick={openDrawer}
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-sidebar-border bg-card text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <PanelLeftOpen aria-hidden="true" className="size-4.5" />
          </button>

          <div className="w-full px-2">
            <button
              type="button"
              aria-label={assistantIndicator.label}
              aria-expanded={assistantOpen}
              aria-controls="ai-chat-panel"
              onClick={onToggleAssistant}
              className={cn(
                'flex w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-bold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none',
                assistantOpen
                  ? 'border border-primary/45 bg-primary-tint text-primary shadow-xs'
                  : cn(AI_ASSISTANT_GRADIENT_CLASS, 'shadow-[0_2px_8px_-2px_hsl(var(--primary)/0.22)] ring-1 ring-white/20 hover:brightness-105')
              )}
            >
              {assistantOpen ? <X aria-hidden="true" className="size-5" /> : assistantIndicator.icon}
              <span>{assistantOpen ? '닫기' : 'AI 비서'}</span>
            </button>
          </div>

          {currentLedger ? (
            <div className="w-full px-2">
              <LedgerSwitcher mode="rail" ledgers={ledgers} currentLedger={currentLedger} onSelectLedger={onSelectLedger} createLedgerHref={createLedgerHref} canCreateLedger={canCreateLedger} />
            </div>
          ) : null}

          <nav aria-label="주 메뉴" className="flex w-full flex-col items-center gap-1.5 px-2 pt-1">
            {APP_NAV_ITEMS.map((item) => {
              const NavIcon = item.icon;
              const active = activeNav === item.key;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex w-full flex-col items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                    active ? 'bg-sidebar-accent font-bold text-sidebar-accent-foreground' : 'text-sidebar-foreground hover:bg-sidebar-accent/50'
                  )}
                >
                  <NavIcon aria-hidden="true" className="size-5" />
                  <span>{item.compactLabel}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex w-full flex-col items-center gap-2 px-2">
          <Link
            href="/"
            aria-label="서비스 소개"
            className="flex w-full flex-col items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/50 hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Home aria-hidden="true" className="size-5 shrink-0" />
            <span>소개</span>
          </Link>

          <Link
            href="/guides"
            aria-label="기능 가이드"
            className="flex w-full flex-col items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/50 hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <BookOpen aria-hidden="true" className="size-5 shrink-0" />
            <span>가이드</span>
          </Link>

          {onOpenFeedback ? (
            <button
              type="button"
              aria-label="의견 · 버그 제보"
              onClick={onOpenFeedback}
              className="flex w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/50 hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <MessageSquarePlus aria-hidden="true" className="size-5 shrink-0" />
              <span>제보</span>
            </button>
          ) : null}

          <PwaInstallMenuButton variant="sidebar-compact" />

          {profile ? (
            <button
              type="button"
              aria-label="내 정보"
              onClick={onOpenProfile}
              className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full hover:bg-sidebar-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <ProfileAvatar name={profile.name} src={profile.avatarSrc} color={profile.avatarColor} fetchPriority={profile.avatarPriority ? 'high' : 'auto'} className="size-9 text-sm" />
            </button>
          ) : null}
        </div>
      </aside>

      {/* Tablet Overlay Backdrop (768px ~ 1279px) */}
      <div
        aria-hidden="true"
        onClick={closeDrawer}
        className={cn(
          'fixed inset-0 z-40 hidden bg-black/45 transition-opacity duration-200 motion-reduce:transition-none md:block xl:hidden',
          tabletDrawerOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        )}
      />

      {/* Full Sidebar: Tablet overlay drawer (768px ~ 1279px) + Desktop sticky sidebar (>= 1280px) */}
      <aside
        id="tablet-sidebar-drawer"
        aria-label="전체 메뉴"
        className={cn(
          'fixed inset-y-0 left-0 z-50 hidden h-dvh w-sidebar-full shrink-0 flex-col justify-between overflow-y-auto border-r border-sidebar-border bg-sidebar p-4 transition-transform duration-200 ease-out motion-reduce:transition-none md:flex xl:sticky xl:top-0 xl:z-auto xl:translate-x-0 xl:shadow-none',
          tabletDrawerOpen ? 'translate-x-0 shadow-xl' : 'pointer-events-none -translate-x-full shadow-none xl:pointer-events-auto'
        )}
      >
        <FullSidebarContent {...props} onNavigate={closeDrawer} onClose={closeDrawer} />
      </aside>
    </>
  );
};
