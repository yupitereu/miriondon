'use client';

import { FilterMultiSelect } from '@repo/ui-composition';
import { Button, Card, CardContent } from '@repo/ui-core';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, createContext, useContext, useState, type ReactNode } from 'react';

import { LEDGER_ICON_OPTIONS, ledgerSettingsQueryOptions, MemberAvatar, useLedgerMemberProfiles, useLedgerSelection, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import { useRequiredLedgerProfile } from '@/features/auth-session';
import type { LedgerSettingsResponseDto, ProfileSettingsDto } from '@/shared/types';
import { AppShell, AppShellSpinner, type AppNavKey } from '@/widgets/app-shell';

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
type SettingsTab = 'ledger' | 'members' | 'plan' | 'cards' | 'fixed' | 'fixed-income' | 'fixed-expense' | 'budget';

const SETTING_TAB_META: Record<SettingsTab, { activeNav: AppNavKey; back?: { label: string; ariaLabel: string; href: string } }> = {
  ledger: { activeNav: 'settings' },
  members: { activeNav: 'settings', back: { label: '가계부 설정', ariaLabel: '가계부 설정으로 돌아가기', href: '/settings/ledger' } },
  plan: { activeNav: 'settings', back: { label: '가계부 설정', ariaLabel: '가계부 설정으로 돌아가기', href: '/settings/ledger' } },
  cards: { activeNav: 'assets', back: { label: '자산 현황', ariaLabel: '자산 현황으로 돌아가기', href: '/assets' } },
  fixed: { activeNav: 'expenses', back: { label: '지출 내역', ariaLabel: '지출 내역으로 돌아가기', href: '/expenses' } },
  'fixed-income': { activeNav: 'income', back: { label: '수입 내역', ariaLabel: '수입 내역으로 돌아가기', href: '/income' } },
  'fixed-expense': { activeNav: 'expenses', back: { label: '지출 내역', ariaLabel: '지출 내역으로 돌아가기', href: '/expenses' } },
  budget: { activeNav: 'income', back: { label: '수입 내역', ariaLabel: '수입 내역으로 돌아가기', href: '/income' } }
};

const SETTING_TAB_TITLES: Record<SettingsTab, string> = {
  ledger: '가계부 설정',
  members: '구성원',
  plan: '플랜',
  cards: '카드',
  fixed: '고정 수입 · 지출',
  'fixed-income': '고정 수입',
  'fixed-expense': '고정 지출',
  budget: '분류 관리'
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
  const activeTab: SettingsTab =
    pathname === '/income/fixed'
      ? 'fixed-income'
      : pathname === '/expenses/fixed'
        ? 'fixed-expense'
        : ((['ledger', 'members', 'plan', 'cards', 'fixed', 'budget'] as const).find((value) => pathname === `/settings/${value}`) ?? 'ledger');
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

  const tabMeta = SETTING_TAB_META[activeTab];

  return (
    <AppShell
      activeNav={tabMeta.activeNav}
      title={SETTING_TAB_TITLES[activeTab]}
      back={tabMeta.back}
      ledgers={shellLedgers}
      ledgerId={activeLedgerId}
      onLedgerChange={setSelectedLedgerId}
      mobileActions={ownerFilter(true)}
      desktopActions={ownerFilter(false)}
    >
      <div className="flex w-full flex-col gap-5">
        <SettingsContext value={{ settings: settings.data, ledgers, selectLedger: setSelectedLedgerId, selectedOwners: activeSelectedOwners }}>
          <Fragment key={activeLedgerId}>{children}</Fragment>
        </SettingsContext>
      </div>
    </AppShell>
  );
};
