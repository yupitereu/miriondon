'use client';

import { FilterMultiSelect } from '@repo/ui-composition';
import { Button, Card, CardContent, Tabs, TabsList, TabsTrigger, cn } from '@repo/ui-core';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronRight, CreditCard, Repeat, Settings2, Tags } from 'lucide-react';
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
const SETTING_MENU = [
  { value: 'ledger', label: '가계부 관리', icon: Settings2 },
  { value: 'assets', label: '자산 · 카드', icon: CreditCard },
  { value: 'fixed', label: '고정 수입 · 지출', icon: Repeat },
  { value: 'budget', label: '분류 · 예산', icon: Tags }
] as const;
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
  const activeTab = SETTING_MENU.find(({ value }) => pathname === `/settings/${value}`)?.value ?? 'ledger';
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
    activeTab === 'assets' && ownerIds.length > 1 ? (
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

  return (
    <AppShell
      activeNav="settings"
      title="가계부 설정"
      ledgers={shellLedgers}
      ledgerId={activeLedgerId}
      onLedgerChange={setSelectedLedgerId}
      mobileActions={ownerFilter(true)}
      desktopActions={ownerFilter(false)}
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

        <SettingsContext value={{ settings: settings.data, ledgers, selectLedger: setSelectedLedgerId, selectedOwners: activeSelectedOwners }}>
          <Fragment key={activeLedgerId}>{children}</Fragment>
        </SettingsContext>

        <PwaInstallMenuButton variant="card" />
      </div>
    </AppShell>
  );
};
