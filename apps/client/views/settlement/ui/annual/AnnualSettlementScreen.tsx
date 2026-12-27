'use client';

import { PeriodPicker } from '@repo/ui-composition';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { annualSettlementQueryKey, fetchAnnualFixedExpenses, fetchAnnualSettlement } from '../../model/annual-settlement-data';
import { getSeoulCurrentPeriod } from '../../model/monthly-settlement-data';
import { SettlementOnboardingChecklist } from '../shared/SettlementOnboardingChecklist';
import { SettlementEmptyLedgerShell, SettlementErrorShell, SettlementLoadingShell, SettlementModeTabs, getSettlementOwnerFilters, useSettlementLedgerShell } from '../shared/SettlementShell';

import { AnnualSettlementNotice } from './AnnualSettlementNotice';
import { AnnualSettlementView } from './AnnualSettlementView';

import { ledgerSettingsQueryKey, useLedgerMemberProfiles, useLedgerSelection } from '@/entities/ledger';
import type { LedgerSettingsResponseDto } from '@/shared/types';
import { AppShell } from '@/widgets/app-shell';

/** 연간 결산 페이지 엔트리 스크린: 가계부·연도·구성원 필터 상태와 API 조회를 조합한다. */
export const AnnualSettlementScreen = ({ initialYear }: { initialYear?: number }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { profile, activeLedgerId, shellLedgers, setSelectedLedgerId } = useSettlementLedgerShell();
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
  const [periodYear, setPeriodYear] = useState(() => initialYear ?? useLedgerSelection.getState().selectedPeriod?.year ?? getSeoulCurrentPeriod().year);
  const [selectedOwners, setSelectedOwners] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const handlePopState = () => {
      const value = new URLSearchParams(window.location.search).get('year');
      const year = value && /^(20\d{2}|2100)$/.test(value) ? Number(value) : getSeoulCurrentPeriod().year;
      setPeriodYear(year);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handlePeriodYearChange = (year: number) => {
    setPeriodYear(year);
    const params = new URLSearchParams(window.location.search);
    params.set('year', String(year));
    params.delete('month');
    router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  };

  const annualQuery = useQuery({
    queryKey: annualSettlementQueryKey(activeLedgerId, periodYear),
    enabled: Boolean(activeLedgerId),
    queryFn: async () => {
      const requestedYear = await fetchAnnualSettlement(activeLedgerId, periodYear);
      if (!requestedYear.availableYears.length || requestedYear.availableYears.includes(periodYear)) return requestedYear;
      const latestAvailableYear = requestedYear.availableYears[requestedYear.availableYears.length - 1];
      return latestAvailableYear === undefined ? requestedYear : fetchAnnualSettlement(activeLedgerId, latestAvailableYear);
    }
  });

  const currentYear = getSeoulCurrentPeriod().year;
  const members = memberProfiles.data?.profiles ?? [];
  const annualSelectedOwners = members.filter((member) => selectedOwners.has(member.id));
  const isAllAnnualOwners = annualSelectedOwners.length === 0 || annualSelectedOwners.length === members.length;
  const settingsKey = ledgerSettingsQueryKey(activeLedgerId);
  const settingsState = queryClient.getQueryState<LedgerSettingsResponseDto>(settingsKey);
  const cachedSettings = settingsState?.isInvalidated ? undefined : settingsState?.data;
  const fixedExpenseQuery = useQuery({
    queryKey: [...settingsKey, 'annual-fixed-expenses'],
    enabled: Boolean(activeLedgerId) && (annualQuery.data?.year ?? periodYear) >= currentYear && isAllAnnualOwners,
    staleTime: 30_000,
    queryFn: () => fetchAnnualFixedExpenses(activeLedgerId),
    initialData: () =>
      cachedSettings
        ? {
            rules: cachedSettings.recurringRules
              .filter((rule) => rule.kind === 'expense' && rule.status === 'active')
              .map((rule) => {
                const amount = Math.max(0, Number(rule.amount) || 0);
                const discountAmount = Math.max(0, Number(rule.discountAmount) || 0);
                return {
                  id: rule.id,
                  title: rule.title?.trim() || rule.payer?.trim() || '고정 지출',
                  day: rule.day,
                  amount,
                  discountAmount,
                  monthlyAmount: Math.max(0, amount - discountAmount)
                };
              })
              .filter((rule) => rule.monthlyAmount > 0)
              .sort((a, b) => a.day - b.day || b.monthlyAmount - a.monthlyAmount)
          }
        : undefined,
    initialDataUpdatedAt: settingsState?.dataUpdatedAt
  });

  const fallbackYearControl = <PeriodPicker mode="year" value={periodYear} onChange={handlePeriodYearChange} disabled valueWeight="semibold" />;

  if (profile.isPending || (Boolean(activeLedgerId) && (annualQuery.isPending || memberProfiles.isPending))) {
    return <SettlementLoadingShell title="연간 결산" mode="annual" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId} periodControl={fallbackYearControl} />;
  }

  if (profile.isError || (Boolean(activeLedgerId) && (annualQuery.isError || memberProfiles.isError))) {
    return (
      <SettlementErrorShell
        title="연간 결산"
        mode="annual"
        ledgers={shellLedgers}
        ledgerId={activeLedgerId}
        onLedgerChange={setSelectedLedgerId}
        periodControl={fallbackYearControl}
        message="연간 결산을 불러오지 못했어요."
        onRetry={() => {
          if (profile.isError) void profile.refetch();
          else if (annualQuery.isError) void annualQuery.refetch();
          else void memberProfiles.refetch();
        }}
      />
    );
  }

  if (!activeLedgerId || !annualQuery.data || !memberProfiles.data) {
    return <SettlementEmptyLedgerShell title="연간 결산" mode="annual" />;
  }

  const annualData = annualQuery.data;
  const availableYears = annualData.availableYears;
  const minAvailableYear = availableYears[0] ?? currentYear;
  const maxAvailableYear = availableYears[availableYears.length - 1] ?? currentYear;
  const annualOwnerOptions = members.map((member) => member.id);
  const annualOwnerFilterIds = isAllAnnualOwners ? null : new Set(annualSelectedOwners.map((member) => member.id));
  const fixedExpenseRules = annualData.year >= currentYear && isAllAnnualOwners ? (fixedExpenseQuery.data?.rules ?? []).map((rule) => ({ ...rule, annualAmount: rule.monthlyAmount * 12 })) : [];

  const ownerFilters = getSettlementOwnerFilters(activeLedgerId, annualOwnerOptions, selectedOwners, setSelectedOwners);

  const tabs = <SettlementModeTabs mode="annual" />;
  const settlementActions = (
    <>
      {ownerFilters.desktop}
      {tabs}
    </>
  );

  return (
    <AppShell
      activeNav="settlement"
      title="연간 결산"
      ledgers={shellLedgers}
      ledgerId={activeLedgerId}
      onLedgerChange={(id) => {
        setSelectedLedgerId(id);
        setSelectedOwners(new Set());
      }}
      topNotice={annualOwnerFilterIds === null ? <AnnualSettlementNotice data={annualData} /> : null}
      periodControl={
        <PeriodPicker
          mode="year"
          value={annualData.year}
          onChange={handlePeriodYearChange}
          minYear={minAvailableYear}
          maxYear={maxAvailableYear}
          availableYears={availableYears}
          disabled={!availableYears.length}
          valueWeight="semibold"
        />
      }
      mobileTitleAction={tabs}
      mobileActions={ownerFilters.mobile}
      desktopActions={settlementActions}
    >
      <SettlementOnboardingChecklist ledgerId={activeLedgerId} hasCards={annualData.hasCards} onboarding={annualData.onboarding} />
      <AnnualSettlementView data={annualData} selectedOwnerMemberIds={annualOwnerFilterIds} fixedExpenseRules={fixedExpenseRules} />
    </AppShell>
  );
};
