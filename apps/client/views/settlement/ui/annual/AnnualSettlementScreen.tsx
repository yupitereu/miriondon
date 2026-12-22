'use client';

import { FilterMultiSelect, PeriodPicker } from '@repo/ui-composition';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { annualSettlementQueryKey, fetchAnnualSettlement } from '../../model/annual-settlement-data';
import { getSeoulCurrentPeriod } from '../../model/monthly-settlement-data';
import { SettlementOnboardingChecklist } from '../shared/SettlementOnboardingChecklist';
import { SettlementEmptyLedgerShell, SettlementErrorShell, SettlementLoadingShell, SettlementModeTabs, useSettlementLedgerShell } from '../shared/SettlementShell';

import { AnnualSettlementNotice } from './AnnualSettlementNotice';
import { AnnualSettlementView } from './AnnualSettlementView';

import { MemberAvatar, useLedgerMemberProfiles } from '@/entities/ledger';
import { AppShell } from '@/widgets/app-shell';

/** 연간 결산 페이지 엔트리 스크린: 가계부·연도·구성원 필터 상태와 API 조회를 조합한다. */
export const AnnualSettlementScreen = ({ initialYear }: { initialYear?: number }) => {
  const router = useRouter();
  const { profile, activeLedgerId, shellLedgers, setSelectedLedgerId } = useSettlementLedgerShell();
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
  const [periodYear, setPeriodYear] = useState(() => initialYear ?? getSeoulCurrentPeriod().year);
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

  if (profile.isPending || (Boolean(activeLedgerId) && (annualQuery.isPending || memberProfiles.isPending))) {
    return <SettlementLoadingShell title="연간 결산" mode="annual" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId} />;
  }

  if (profile.isError || (Boolean(activeLedgerId) && (annualQuery.isError || memberProfiles.isError))) {
    return (
      <SettlementErrorShell
        title="연간 결산"
        mode="annual"
        ledgers={shellLedgers}
        ledgerId={activeLedgerId}
        onLedgerChange={setSelectedLedgerId}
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

  const currentYear = getSeoulCurrentPeriod().year;
  const annualData = annualQuery.data;
  const availableYears = annualData.availableYears;
  const minAvailableYear = availableYears[0] ?? currentYear;
  const maxAvailableYear = availableYears[availableYears.length - 1] ?? currentYear;
  const members = memberProfiles.data.profiles;
  const annualOwnerOptions = members.map((member) => member.name).filter(Boolean);
  const annualSelectedOwners = members.filter((member) => selectedOwners.has(member.name));
  const isAllAnnualOwners = annualSelectedOwners.length === 0 || annualSelectedOwners.length === members.length;
  const annualOwnerFilterIds = isAllAnnualOwners ? null : new Set(annualSelectedOwners.map((member) => member.id));

  const ownerFilter = (mobile: boolean) =>
    annualOwnerOptions.length > 1 ? (
      <FilterMultiSelect
        label="구성원"
        allLabel="전체 구성원"
        selected={selectedOwners}
        onChange={setSelectedOwners}
        options={annualOwnerOptions}
        renderOption={(name) => {
          const member = members.find((item) => item.name === name);
          return member ? <MemberAvatar ledgerId={activeLedgerId} memberId={member.id} size="xs" variant="compact" /> : <span>{name}</span>;
        }}
        align="end"
        variant="ghost"
        className={mobile ? '-mr-2 min-h-9 max-w-none' : undefined}
      />
    ) : null;

  const tabs = <SettlementModeTabs mode="annual" />;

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
      topNotice={isAllAnnualOwners ? <AnnualSettlementNotice data={annualData} /> : null}
      beforePeriodRow={<SettlementOnboardingChecklist ledgerId={activeLedgerId} hasCards={annualData.hasCards} onboarding={annualData.onboarding} />}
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
      desktopPeriodRow={
        <>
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
          {ownerFilter(false)}
        </>
      }
      mobileActions={tabs}
      mobilePeriodRight={ownerFilter(true)}
      desktopActions={tabs}
    >
      <AnnualSettlementView data={annualData} selectedOwnerMemberIds={annualOwnerFilterIds} />
    </AppShell>
  );
};
