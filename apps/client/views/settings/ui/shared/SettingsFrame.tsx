'use client';

import { FilterMultiSelect } from '@repo/ui-composition';
import { Button, Card, CardContent, cn } from '@repo/ui-core';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronRight, CreditCard, Repeat, Tags } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, createContext, useContext, useState, type ReactNode } from 'react';

import { LEDGER_ICON_OPTIONS, ledgerSettingsQueryOptions, MemberAvatar, useLedgerMemberProfiles, useLedgerSelection, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import { useRequiredLedgerProfile } from '@/features/auth-session';
import { PwaInstallMenuButton } from '@/features/pwa-install';
import type { LedgerSettingsResponseDto, ProfileSettingsDto } from '@/shared/types';
import { AppShell, AppShellSpinner } from '@/widgets/app-shell';

type SettingsData = {
  settings: LedgerSettingsResponseDto;
  ledgers: ProfileSettingsDto['ledgers'];
  selectLedger: (id: string | null) => void;
  selectedOwners: Set<string>;
};
const SettingsContext = createContext<SettingsData | null>(null);

export const useSettingsData = () => {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('Settings views must be rendered within SettingsFrame.');
  return context;
};
const SETTING_SUB_MENU = [
  {
    value: 'cards',
    label: '카드',
    icon: CreditCard,
    cardClass: 'border-income/20 bg-linear-to-b from-income-tint/35 to-card hover:border-income/45 hover:from-income-tint/55',
    iconClass: 'bg-income-tint text-income ring-1 ring-inset ring-income/15',
    chevronClass: 'group-hover:text-income'
  },
  {
    value: 'fixed',
    label: '고정 수입 · 지출',
    icon: Repeat,
    cardClass: 'border-warning/25 bg-linear-to-b from-warning-tint/35 to-card hover:border-warning/50 hover:from-warning-tint/55',
    iconClass: 'bg-warning-tint text-warning ring-1 ring-inset ring-warning/20',
    chevronClass: 'group-hover:text-warning'
  },
  {
    value: 'budget',
    label: '분류 · 예산',
    icon: Tags,
    cardClass: 'border-positive/20 bg-linear-to-b from-positive-tint/35 to-card hover:border-positive/45 hover:from-positive-tint/55',
    iconClass: 'bg-positive-tint text-positive ring-1 ring-inset ring-positive/15',
    chevronClass: 'group-hover:text-positive'
  }
] as const;

const SETTING_TAB_TITLES: Record<'ledger' | 'cards' | 'fixed' | 'budget', string> = {
  ledger: '가계부 설정',
  cards: '카드',
  fixed: '고정 수입 · 지출',
  budget: '분류 · 예산'
};
export const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';
const resolveRole = (value: string): LedgerSummary['role'] => (value === 'owner' ? '소유자' : value === 'admin' ? '관리자' : '구성원');
const toLedgerSummary = (ledger: ProfileSettingsDto['ledgers'][number], active?: LedgerSettingsResponseDto['ledger']): LedgerSummary => ({
  id: ledger.id,
  name: active?.id === ledger.id ? active.name : ledger.name,
  iconKey: resolveIconKey(active?.id === ledger.id ? active.icon : ledger.icon),
  role: active?.id === ledger.id ? resolveRole(active.role) : '구성원'
});

export const SettingsFrame = ({ children }: { children: ReactNode }) => {
  const pathname = usePathname();
  const activeTab = (['ledger', 'cards', 'fixed', 'budget'] as const).find((value) => pathname === `/settings/${value}`) ?? 'ledger';
  const isSubPage = activeTab !== 'ledger';
  const profile = useRequiredLedgerProfile();
  const { selectedLedgerId, selectLedger: setSelectedLedgerId } = useLedgerSelection();
  const [selectedOwners, setSelectedOwners] = useState<Set<string>>(() => new Set());
  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = ledgers.find((ledger) => ledger.id === selectedLedgerId)?.id ?? profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '';
  const settings = useQuery(ledgerSettingsQueryOptions(activeLedgerId));
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
  const shellLedgers = ledgers.map((ledger) => toLedgerSummary(ledger, settings.data?.ledger));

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
      <AppShell activeNav="settings" title="가계부 설정" disableConfirmationAutoOpen>
        <AppShellSpinner />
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

  if (settings.isError || memberProfiles.isError) {
    return (
      <AppShell activeNav="settings" title="가계부 설정" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId}>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">가계부 설정을 불러오지 못했어요.</p>
            <Button variant="outline" onClick={() => (settings.isError ? void settings.refetch() : void memberProfiles.refetch())}>
              다시 불러오기
            </Button>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  if (settings.isPending || memberProfiles.isPending || !settings.data || !memberProfiles.data) {
    return (
      <AppShell activeNav="settings" title="가계부 설정" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId} disableConfirmationAutoOpen>
        <AppShellSpinner />
      </AppShell>
    );
  }

  const owners = new Map(memberProfiles.data.profiles.map((profile) => [profile.id, { id: profile.id, name: profile.name, pending: profile.isNonMember }]));
  const ownerIds = Array.from(owners.keys());
  const activeSelectedOwners = new Set(ownerIds.filter((id) => selectedOwners.has(id)));
  const ownerFilter = (mobile: boolean) =>
    activeTab === 'cards' && ownerIds.length > 1 ? (
      <FilterMultiSelect
        label="구성원"
        options={ownerIds}
        selected={activeSelectedOwners}
        onChange={setSelectedOwners}
        renderOption={(id) => {
          const owner = owners.get(id);
          return owner ? <MemberAvatar ledgerId={activeLedgerId} memberId={owner.id} size="xs" /> : <span className="truncate">소유자 확인 필요</span>;
        }}
        align="end"
        variant={mobile ? 'ghost' : 'outlined'}
        className={mobile ? '-mr-2 min-h-9 max-w-none' : undefined}
      />
    ) : null;

  const cardCount = settings.data.cards.length;
  const fixedRuleCount = settings.data.recurringRules.length;
  const categoryCount = settings.data.categories.length;
  const navCards = SETTING_SUB_MENU.map((item) => {
    const mobileValue = item.value === 'cards' ? `${cardCount}장` : item.value === 'fixed' ? `${fixedRuleCount}건` : `${categoryCount}개`;
    const desktopValue = item.value === 'cards' ? `등록 ${cardCount}장` : item.value === 'fixed' ? `등록 ${fixedRuleCount}건` : `분류 ${categoryCount}개`;
    return { ...item, href: `/settings/${item.value}`, mobileValue, desktopValue };
  });

  return (
    <AppShell
      activeNav="settings"
      title={SETTING_TAB_TITLES[activeTab]}
      back={isSubPage ? { label: '가계부 설정', ariaLabel: '가계부 설정으로 돌아가기', href: '/settings/ledger' } : undefined}
      ledgers={shellLedgers}
      ledgerId={activeLedgerId}
      onLedgerChange={setSelectedLedgerId}
      mobileActions={ownerFilter(true)}
      desktopActions={ownerFilter(false)}
    >
      <div className="flex w-full flex-col gap-5">
        {!isSubPage ? (
          <section aria-label="가계부 세부 설정 이동" className="grid grid-cols-3 gap-2 md:gap-3">
            {navCards.map((item) => {
              const NavIcon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'group flex min-w-0 flex-col justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary md:flex-row md:items-center md:gap-2.5 md:p-3.5',
                    item.cardClass
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-1 md:hidden">
                    <span className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-lg', item.iconClass)}>
                      <NavIcon aria-hidden="true" className="size-3.5" />
                    </span>
                    <ChevronRight aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5', item.chevronClass)} />
                  </div>

                  <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:gap-3">
                    <span className={cn('hidden size-9 shrink-0 items-center justify-center rounded-lg md:inline-flex', item.iconClass)}>
                      <NavIcon aria-hidden="true" className="size-4" />
                    </span>
                    <div className="min-w-0 flex flex-col gap-0.5">
                      <span className="truncate text-xs font-bold text-foreground md:text-sm">{item.label}</span>
                      <span className="text-[11px] font-semibold leading-snug text-muted-foreground break-keep tabular-nums md:hidden">{item.mobileValue}</span>
                      <span className="hidden truncate text-xs font-semibold text-muted-foreground tabular-nums md:inline">{item.desktopValue}</span>
                    </div>
                  </div>

                  <ChevronRight aria-hidden="true" className={cn('hidden size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 md:block', item.chevronClass)} />
                </Link>
              );
            })}
          </section>
        ) : null}

        <SettingsContext value={{ settings: settings.data, ledgers, selectLedger: setSelectedLedgerId, selectedOwners: activeSelectedOwners }}>
          <Fragment key={activeLedgerId}>{children}</Fragment>
        </SettingsContext>

        <PwaInstallMenuButton variant="card" />
      </div>
    </AppShell>
  );
};
