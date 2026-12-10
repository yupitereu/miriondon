'use client';

import { FilterMultiSelect, PeriodPicker } from '@repo/ui-composition';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { annualSettlementQueryKey, fetchAnnualSettlement } from '../../model/annual-settlement-data';
import { getSeoulCurrentPeriod } from '../../model/monthly-settlement-data';
import { SettlementEmptyLedgerShell, SettlementErrorShell, SettlementLoadingShell, SettlementModeTabs, useSettlementLedgerShell } from '../shared/SettlementShell';

import { AnnualSettlementView } from './AnnualSettlementView';

import { MemberAvatar } from '@/entities/ledger';
import { AppShell } from '@/widgets/app-shell';

/** 연간 결산 페이지 엔트리 스크린: 가계부·연도·구성원 필터 상태와 API 조회를 조합한다. */
export const AnnualSettlementScreen = () => {
  const { profile, activeLedgerId, shellLedgers, setSelectedLedgerId } = useSettlementLedgerShell();
  const [periodYear, setPeriodYear] = useState(() => getSeoulCurrentPeriod().year);
  const [selectedOwners, setSelectedOwners] = useState<Set<string>>(() => new Set());

  const annualQuery = useQuery({
    queryKey: annualSettlementQueryKey(activeLedgerId, periodYear),
    enabled: Boolean(activeLedgerId),
    queryFn: () => fetchAnnualSettlement(activeLedgerId, periodYear)
  });

  if (profile.isPending || (Boolean(activeLedgerId) && annualQuery.isPending)) {
    return <SettlementLoadingShell title="연간 결산" mode="annual" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId} />;
  }

  if (profile.isError || (Boolean(activeLedgerId) && annualQuery.isError)) {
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
          else void annualQuery.refetch();
        }}
      />
    );
  }

  if (!activeLedgerId || !annualQuery.data) {
    return <SettlementEmptyLedgerShell title="연간 결산" mode="annual" />;
  }

  const currentYear = getSeoulCurrentPeriod().year;
  const annualData = annualQuery.data;
  const annualOwnerOptions = annualData.members.map((member) => member.name).filter(Boolean);
  const annualSelectedOwners = annualData.members.filter((member) => selectedOwners.has(member.name));
  const isAllAnnualOwners = annualSelectedOwners.length === 0 || annualSelectedOwners.length === annualData.members.length;
  const annualOwnerFilterIds = isAllAnnualOwners ? null : new Set(annualSelectedOwners.map((member) => member.id));

  const ownerFilter = (mobile: boolean) =>
    annualOwnerOptions.length > 1 ? (
      <FilterMultiSelect
        label="구성원"
        allLabel="전체 구성원"
        selected={selectedOwners}
        onChange={setSelectedOwners}
        options={annualOwnerOptions}
        renderOption={(name) => (
          <span className="inline-flex items-center gap-1.5">
            <MemberAvatar name={name} size="xs" />
            <span>{name}</span>
          </span>
        )}
        align="end"
        variant={mobile ? 'ghost' : 'outlined'}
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
      periodControl={<PeriodPicker mode="year" value={periodYear} onChange={setPeriodYear} minYear={2020} maxYear={currentYear + 1} />}
      mobileActions={tabs}
      mobilePeriodRight={ownerFilter(true)}
      desktopActions={
        <>
          {ownerFilter(false)}
          {tabs}
        </>
      }
    >
      <AnnualSettlementView ledgerId={activeLedgerId} data={annualData} selectedOwnerMemberIds={annualOwnerFilterIds} />
    </AppShell>
  );
};
