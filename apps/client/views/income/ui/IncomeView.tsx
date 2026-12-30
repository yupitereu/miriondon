'use client';

import { INCOME_KINDS, type IncomeKind } from '@repo/domain';
import {
  EmptyState,
  FilterChipGroup,
  FilterMultiSelect,
  FilterResetButton,
  PaymentStatusChip,
  SearchFilterToolbar,
  SummaryHeroCard,
  TransactionListHeader,
  type PeriodCellStatus,
  type PeriodMonthValue
} from '@repo/ui-composition';
import { Button, Card, SearchInput, Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle, cn } from '@repo/ui-core';
import { ChevronRight, PieChart, Plus, Repeat, SlidersHorizontal, Tags } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';

import { MemberAvatar, PaymentMethodIcon, shouldShowLedgerMember, type LedgerSummary } from '@/entities/ledger';
import { INCOME_STATUS_LABELS, INCOME_STATUS_OPTIONS, IncomeKindIcon, getIncomeKindLabel, netIncomeRecord, sumIncomeItemDtos } from '@/features/ledger-income';
import { LedgerMonthPicker } from '@/features/settlement-budget';
import { formatWon } from '@/shared/lib';
import type { IncomeRecordDto, IncomesMonthlyResponseDto, LedgerMemberProfileDto } from '@/shared/types';
import { AppShell } from '@/widgets/app-shell';

const formatDate = (date: string | null) => (date ? date.slice(5).replace('-', '.') : '—');

const formatCompactWon = (amount: number) => {
  const abs = Math.abs(amount);
  if (abs >= 100_000_000) return `${(abs / 100_000_000).toFixed(abs % 100_000_000 === 0 ? 0 : 1)}억`;
  if (abs >= 10_000) return `${(abs / 10_000).toFixed(abs % 10_000 === 0 ? 0 : 1)}만`;
  return formatWon(abs);
};

const statusBadge = (status: IncomeRecordDto['status']) => (
  <PaymentStatusChip tone={status === 'received' ? 'done' : 'scheduled'} label={INCOME_STATUS_LABELS[status]} />
);

export type IncomeViewProps = {
  data: IncomesMonthlyResponseDto;
  memberProfiles: readonly LedgerMemberProfileDto[];
  periodMonth: PeriodMonthValue;
  onChangePeriodMonth: (next: PeriodMonthValue) => void;
  getMonthCellStatus?: (target: { year: number; month?: number }) => PeriodCellStatus | undefined;
  ledgers: readonly LedgerSummary[];
  activeLedgerId: string;
  onLedgerChange: (ledgerId: string) => void;
  onAddIncome: () => void;
  onEditIncome: (record: IncomeRecordDto) => void;
  onOpenFixedSettings: () => void;
  activeCategoryCount?: number;
  defaultBudgetTotal?: number;
  fixedIncomeCount?: number;
  fixedIncomeTotal?: number;
  highlightedIncomeId?: string | null;
  overlays?: ReactNode;
};

export const IncomeView = ({
  data,
  memberProfiles,
  periodMonth,
  onChangePeriodMonth,
  getMonthCellStatus,
  ledgers,
  activeLedgerId,
  onLedgerChange,
  onAddIncome,
  onEditIncome,
  onOpenFixedSettings,
  activeCategoryCount,
  defaultBudgetTotal,
  fixedIncomeCount,
  fixedIncomeTotal = 0,
  highlightedIncomeId,
  overlays
}: IncomeViewProps) => {
  const [search, setSearch] = useState('');
  const [kinds, setKinds] = useState<Set<string>>(() => new Set());
  const [owners, setOwners] = useState<Set<string>>(() => new Set());
  const [statuses, setStatuses] = useState<Set<string>>(() => new Set());
  const [filterOpen, setFilterOpen] = useState(false);

  const memberById = useMemo(() => new Map(memberProfiles.map((member) => [member.id, member])), [memberProfiles]);
  const accountById = useMemo(() => new Map(data.depositAccounts.map((account) => [account.id, account])), [data.depositAccounts]);
  const ownerOptions = useMemo(() => memberProfiles.map((member) => member.name).filter(Boolean), [memberProfiles]);

  const renderOwnerOption = (option: string): ReactNode => {
    const member = memberProfiles.find((item) => item.name === option);
    return member ? <MemberAvatar ledgerId={activeLedgerId} memberId={member.id} size="xs" variant="compact" /> : <span>{option}</span>;
  };

  const renderKindOption = (option: string): ReactNode => (
    <span className="inline-flex items-center gap-1.5">
      <IncomeKindIcon kind={option as IncomeKind} size="xs" withChip decorative />
      <span>{option}</span>
    </span>
  );

  const renderStatusOption = (option: string): ReactNode => (
    <span className="inline-flex items-center gap-1.5">
      <PaymentStatusChip tone={option === '입금 완료' ? 'done' : 'scheduled'} label={option} decorative className="size-4 [&_svg]:size-2.5" />
      <span>{option}</span>
    </span>
  );

  const activeMemberIds = useMemo(() => memberProfiles.map((member) => member.id), [memberProfiles]);
  const monthIncomes = data.incomes;
  const showMemberColumn = memberProfiles.length > 1 || monthIncomes.some((record) => shouldShowLedgerMember(activeMemberIds, record.ownerMemberId));

  const filters = [
    { label: '분류', options: INCOME_KINDS, selected: kinds, onChange: setKinds, renderOption: renderKindOption },
    ...(showMemberColumn ? [{ label: '구성원', options: ownerOptions, selected: owners, onChange: setOwners, renderOption: renderOwnerOption }] : []),
    { label: '입금 상태', options: INCOME_STATUS_OPTIONS, selected: statuses, onChange: setStatuses, renderOption: renderStatusOption }
  ];

  const filterCount = kinds.size + owners.size + statuses.size;
  const query = search.trim().toLowerCase();
  const activeFilters = Boolean(query || filterCount);

  const visibleIncomes = useMemo(
    () =>
      monthIncomes
        .filter((record) => {
          const kindLabel = getIncomeKindLabel(record.incomeType);
          const ownerName = memberById.get(record.ownerMemberId)?.name ?? '';
          const statusLabel = INCOME_STATUS_LABELS[record.status];
          return (
            (!kinds.size || kinds.has(kindLabel)) &&
            (!owners.size || owners.has(ownerName)) &&
            (!statuses.size || statuses.has(statusLabel)) &&
            (!query || [record.title, record.payer ?? ''].some((value) => value.toLowerCase().includes(query)))
          );
        })
        .sort((a, b) => (b.paymentDate ?? '').localeCompare(a.paymentDate ?? '')),
    [monthIncomes, kinds, owners, statuses, query, memberById]
  );

  const completed = visibleIncomes.filter((record) => record.status === 'received').reduce((sum, record) => sum + netIncomeRecord(record), 0);
  const planned = visibleIncomes.filter((record) => record.status === 'pending').reduce((sum, record) => sum + netIncomeRecord(record), 0);
  const paymentTotal = visibleIncomes.reduce((sum, record) => sum + sumIncomeItemDtos(record.payments), 0);
  const deductionTotal = visibleIncomes.reduce((sum, record) => sum + sumIncomeItemDtos(record.deductions), 0);
  const recurringTotal = visibleIncomes.filter((record) => record.recurring).reduce((sum, record) => sum + netIncomeRecord(record), 0);

  const monthIncomeTotal = monthIncomes.reduce((sum, record) => sum + netIncomeRecord(record), 0);
  const monthlyBudgetTotal = data.monthlyBudgetTotal;
  const budgetDiff = typeof monthlyBudgetTotal === 'number' ? monthIncomeTotal - monthlyBudgetTotal : null;
  const budgetMobileValue =
    budgetDiff === null
      ? `${periodMonth.month}월 배분`
      : monthIncomeTotal === 0 && monthlyBudgetTotal === 0
        ? '수입 없음'
        : budgetDiff === 0
          ? '수입 일치'
          : budgetDiff > 0
            ? `추가 배정 ${formatCompactWon(budgetDiff)}`
            : `초과 배정 ${formatCompactWon(-budgetDiff)}`;
  const budgetDesktopValue =
    budgetDiff === null
      ? `${periodMonth.month}월 예산 조정`
      : monthIncomeTotal === 0 && monthlyBudgetTotal === 0
        ? '수입 없음'
        : budgetDiff === 0
          ? '수입과 일치'
          : budgetDiff > 0
            ? `추가 배정 ${formatWon(budgetDiff)}`
            : `초과 배정 ${formatWon(-budgetDiff)}`;
  const defaultBudgetDiff =
    typeof defaultBudgetTotal === 'number' && typeof fixedIncomeCount === 'number' && fixedIncomeCount > 0 ? fixedIncomeTotal - defaultBudgetTotal : null;
  const categoryMobileValue =
    defaultBudgetDiff === null
      ? activeCategoryCount == null
        ? '기본 예산'
        : `${activeCategoryCount}개`
      : defaultBudgetDiff === 0
        ? '예산 일치'
        : defaultBudgetDiff > 0
          ? `추가 배정 ${formatCompactWon(defaultBudgetDiff)}`
          : `초과 배정 ${formatCompactWon(-defaultBudgetDiff)}`;
  const categoryDesktopValue =
    defaultBudgetDiff === null
      ? activeCategoryCount == null
        ? '분류·기본 예산'
        : `분류 ${activeCategoryCount}개`
      : defaultBudgetDiff === 0
        ? '고정 수입과 일치'
        : defaultBudgetDiff > 0
          ? `추가 배정 ${formatWon(defaultBudgetDiff)}`
          : `초과 배정 ${formatWon(-defaultBudgetDiff)}`;
  const fixedMobileValue = fixedIncomeCount == null ? '반복 설정' : fixedIncomeCount === 0 ? '0건' : `${fixedIncomeCount}건(${formatCompactWon(fixedIncomeTotal)})`;
  const fixedDesktopValue = fixedIncomeCount == null ? '반복 수입 설정' : fixedIncomeCount === 0 ? '등록 없음' : `${fixedIncomeCount}건(${formatWon(fixedIncomeTotal)})`;

  const summaryGroups = [
    [
      { label: '지급 총액', amount: paymentTotal },
      { label: '공제 총액', amount: deductionTotal }
    ],
    [
      { label: '입금 완료', amount: completed },
      { label: '입금 예정', amount: planned }
    ],
    [{ label: '고정 수입', amount: recurringTotal }]
  ];

  const resetFilters = () => {
    setKinds(new Set());
    setOwners(new Set());
    setStatuses(new Set());
  };

  const resetSearch = () => {
    setSearch('');
    resetFilters();
  };

  return (
    <AppShell
      activeNav="income"
      title="수입 내역"
      ledgers={ledgers}
      ledgerId={activeLedgerId}
      onLedgerChange={onLedgerChange}
      periodControl={<LedgerMonthPicker value={periodMonth} onChange={onChangePeriodMonth} getCellStatus={getMonthCellStatus} />}
      overlays={overlays}
    >
      <SummaryHeroCard
        variant="hero-income"
        aria-label={activeFilters ? '검색 결과 수입 요약' : '월별 수입 요약'}
        title="실수령액 합계"
        action={
          activeFilters ? <span className="rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-3 py-0.5 text-[11px] font-semibold text-hero-foreground">검색 결과</span> : null
        }
        value={visibleIncomes.length ? formatWon(completed + planned) : '—'}
        mobileSummary={(summaryGroups[1] ?? []).map(({ label, amount }) => ({
          label,
          value: visibleIncomes.length ? formatWon(amount) : '—'
        }))}
        groups={summaryGroups.map((group, index) => ({
          key: group.map(({ label }) => label).join('-'),
          hideOnMobileDetails: index === 1,
          items: group.map(({ label, amount }) => ({
            label,
            value: visibleIncomes.length ? formatWon(amount) : '—'
          }))
        }))}
      />

      <section aria-label="수입 세부 관리 이동" className="grid grid-cols-3 gap-2 md:gap-3">
        <Link
          href="/settings/budget"
          className="group flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-positive/20 bg-linear-to-b from-positive-tint/35 to-card p-2.5 text-left transition-colors hover:border-positive/45 hover:from-positive-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary md:flex-row md:items-center md:gap-2.5 md:p-3.5"
        >
          <div className="flex w-full items-center justify-between gap-1 md:hidden">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-positive-tint text-positive ring-1 ring-inset ring-positive/15">
              <Tags aria-hidden="true" className="size-3.5" />
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-positive" />
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:gap-3">
            <span className="hidden size-9 shrink-0 items-center justify-center rounded-lg bg-positive-tint text-positive ring-1 ring-inset ring-positive/15 md:inline-flex">
              <Tags aria-hidden="true" className="size-4" />
            </span>
            <div className="min-w-0 flex flex-col gap-0.5">
              <span className="truncate text-xs font-bold text-foreground md:text-sm">분류·기본 예산</span>
              <span className="text-[11px] font-semibold leading-snug text-positive tabular-nums break-keep md:hidden">{categoryMobileValue}</span>
              <span className="hidden truncate text-xs font-semibold text-positive tabular-nums md:inline">{categoryDesktopValue}</span>
            </div>
          </div>
          <ChevronRight aria-hidden="true" className="hidden size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-positive md:block" />
        </Link>

        <Link
          href={`/income/budget?month=${periodMonth.year}-${String(periodMonth.month).padStart(2, '0')}`}
          className="group flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-income/20 bg-linear-to-b from-income-tint/35 to-card p-2.5 text-left transition-colors hover:border-income/45 hover:from-income-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary md:flex-row md:items-center md:gap-2.5 md:p-3.5"
        >
          <div className="flex w-full items-center justify-between gap-1 md:hidden">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-income-tint text-income ring-1 ring-inset ring-income/15">
              <PieChart aria-hidden="true" className="size-3.5" />
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-income" />
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:gap-3">
            <span className="hidden size-9 shrink-0 items-center justify-center rounded-lg bg-income-tint text-income ring-1 ring-inset ring-income/15 md:inline-flex">
              <PieChart aria-hidden="true" className="size-4" />
            </span>
            <div className="min-w-0 flex flex-col gap-0.5">
              <span className="truncate text-xs font-bold text-foreground md:text-sm">{periodMonth.month}월 예산</span>
              <span className="text-[11px] font-semibold leading-snug text-income tabular-nums break-keep md:hidden">{budgetMobileValue}</span>
              <span className="hidden truncate text-xs font-semibold text-income tabular-nums md:inline">{budgetDesktopValue}</span>
            </div>
          </div>
          <ChevronRight aria-hidden="true" className="hidden size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-income md:block" />
        </Link>

        <button
          type="button"
          onClick={onOpenFixedSettings}
          className="group flex min-w-0 cursor-pointer flex-col justify-between gap-2 rounded-xl border border-warning/25 bg-linear-to-b from-warning-tint/35 to-card p-2.5 text-left transition-colors hover:border-warning/50 hover:from-warning-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary md:flex-row md:items-center md:gap-2.5 md:p-3.5"
        >
          <div className="flex w-full items-center justify-between gap-1 md:hidden">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-warning-tint text-warning ring-1 ring-inset ring-warning/20">
              <Repeat aria-hidden="true" className="size-3.5" />
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-warning" />
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:gap-3">
            <span className="hidden size-9 shrink-0 items-center justify-center rounded-lg bg-warning-tint text-warning ring-1 ring-inset ring-warning/20 md:inline-flex">
              <Repeat aria-hidden="true" className="size-4" />
            </span>
            <div className="min-w-0 flex flex-col gap-0.5">
              <span className="truncate text-xs font-bold text-foreground md:text-sm">고정 수입</span>
              <span className="text-[11px] font-semibold leading-snug text-warning tabular-nums break-keep md:hidden">{fixedMobileValue}</span>
              <span className="hidden truncate text-xs font-semibold text-warning tabular-nums md:inline">{fixedDesktopValue}</span>
            </div>
          </div>
          <ChevronRight aria-hidden="true" className="hidden size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-warning md:block" />
        </button>
      </section>

      <SearchFilterToolbar
        ariaLabel="수입 검색 및 필터"
        search={<SearchInput size="md" value={search} onValueChange={setSearch} placeholder="내역 검색" aria-label="수입 내역 검색" wrapperClassName="min-w-0 flex-1" />}
        mobileAction={
          <button
            type="button"
            aria-label={filterCount > 0 ? `상세 검색 ${filterCount}개 선택됨` : '상세 검색'}
            onClick={() => setFilterOpen(true)}
            className={cn(
              'inline-flex min-h-control-md shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs transition-colors md:hidden',
              filterCount > 0 ? 'border-primary bg-primary-tint font-bold text-primary' : 'border-border bg-card font-semibold text-foreground hover:bg-muted/40'
            )}
          >
            <SlidersHorizontal className="size-4 shrink-0" />
            <span className="hidden min-[360px]:inline">상세 검색</span>
            {filterCount > 0 ? (
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-extrabold text-primary-foreground tabular-nums">{filterCount}</span>
            ) : null}
          </button>
        }
        filters={
          <>
            {filters.map((filter) => (
              <FilterMultiSelect key={filter.label} {...filter} />
            ))}
            {activeFilters ? <FilterResetButton onClick={resetSearch} /> : null}
          </>
        }
        filtersClassName="md:gap-2"
      />

      <Card padding="none" className="gap-0 overflow-hidden" aria-label="수입 목록">
        <TransactionListHeader
          title="수입 목록"
          count={visibleIncomes.length}
          trailing={
            <Button variant="income" size="sm" onClick={onAddIncome}>
              <Plus className="size-4" /> 추가
            </Button>
          }
        />
        {visibleIncomes.length ? (
          <>
            <div className="md:hidden">
              {Array.from(
                visibleIncomes.reduce((groups, record) => {
                  const dateLabel = formatDate(record.paymentDate);
                  const list = groups.get(dateLabel) ?? [];
                  list.push(record);
                  groups.set(dateLabel, list);
                  return groups;
                }, new Map<string, IncomeRecordDto[]>())
              ).map(([dateLabel, dateItems]) => (
                <section key={dateLabel} aria-label={`${dateLabel} 수입 내역`} className="border-t border-border-strong/60 first:border-t-0">
                  <div className="border-b border-border/60 bg-muted/70 px-list-x py-1.5 text-xs font-bold text-foreground/75 tabular-nums">{dateLabel}</div>
                  <ul className="divide-y divide-border">
                    {dateItems.map((record) => {
                      const owner = memberById.get(record.ownerMemberId);
                      const depositAccount = accountById.get(record.assetId);
                      const depositAccountName = depositAccount?.name ?? null;
                      const depositAccountKind = depositAccount?.subtype === 'cash' ? 'cash' : 'account';
                      return (
                        <li key={record.id}>
                          <button
                            type="button"
                            onClick={() => onEditIncome(record)}
                            data-highlighted={record.id === highlightedIncomeId || undefined}
                            className={cn(
                              'flex min-h-21 w-full cursor-pointer items-center gap-3 px-list-x py-list-y text-left transition-colors duration-500 hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-primary',
                              record.id === highlightedIncomeId && 'bg-primary-tint/70 ring-1 ring-inset ring-primary/25'
                            )}
                          >
                            <IncomeKindIcon kind={record.incomeType} size="sm" withChip />
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <span className="truncate text-sm font-bold text-foreground">{record.payer || record.title}</span>
                              {record.payer && record.title && record.title !== record.payer ? <span className="truncate text-xs leading-snug text-muted-foreground">{record.title}</span> : null}
                              <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] font-medium leading-tight text-muted-foreground">
                                {owner && shouldShowLedgerMember(activeMemberIds, record.ownerMemberId) ? (
                                  <MemberAvatar ledgerId={activeLedgerId} memberId={owner.id} size="xs" variant="avatar" />
                                ) : depositAccountName ? (
                                  <PaymentMethodIcon kind={depositAccountKind} assetKind={depositAccount?.kind} />
                                ) : null}
                                <span className="truncate">{depositAccountName ?? '—'}</span>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <strong className="shrink-0 text-sm font-extrabold text-income tabular-nums">{formatWon(netIncomeRecord(record))}</strong>
                              {statusBadge(record.status)}
                              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/60" />
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead className="bg-muted/30">
                  <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                    <th scope="col" className="w-14 px-2 py-3 text-center font-medium text-muted-foreground whitespace-nowrap lg:w-16">
                      입금일
                    </th>
                    <th scope="col" className="w-14 px-2 py-3 text-center font-medium text-muted-foreground whitespace-nowrap xl:w-28">
                      분류
                    </th>
                    <th scope="col" className="px-3 py-3 text-left font-medium text-muted-foreground">
                      내용
                    </th>
                    <th scope="col" className="w-32 px-3 py-3 text-left font-medium text-muted-foreground whitespace-nowrap lg:w-36 xl:w-44">
                      입금 계좌
                    </th>
                    {showMemberColumn ? (
                      <th scope="col" className="w-14 px-2 py-3 text-center font-medium text-muted-foreground whitespace-nowrap xl:w-24">
                        구성원
                      </th>
                    ) : null}
                    <th scope="col" className="w-24 px-3 py-3 text-right font-medium text-muted-foreground whitespace-nowrap lg:w-28">
                      실수령액
                    </th>
                    <th scope="col" className="w-12 py-3 pr-4 pl-2 text-center font-medium text-muted-foreground whitespace-nowrap lg:w-16">
                      상태
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleIncomes.map((record) => {
                    const kindLabel = getIncomeKindLabel(record.incomeType);
                    const owner = memberById.get(record.ownerMemberId);
                    const depositAccount = accountById.get(record.assetId);
                    const depositAccountName = depositAccount?.name ?? null;
                    const depositAccountKind = depositAccount?.subtype === 'cash' ? 'cash' : 'account';
                    return (
                      <tr
                        key={record.id}
                        onClick={() => onEditIncome(record)}
                        data-highlighted={record.id === highlightedIncomeId || undefined}
                        className={cn('cursor-pointer transition-colors duration-500 hover:bg-muted/40', record.id === highlightedIncomeId && 'bg-primary-tint/70 ring-1 ring-inset ring-primary/25')}
                      >
                        <td className="px-2 py-4 text-center text-xs font-semibold text-foreground/70 tabular-nums whitespace-nowrap">{formatDate(record.paymentDate)}</td>
                        <td className="px-2 py-4 text-center align-middle text-xs font-medium text-foreground whitespace-nowrap">
                          <span className="inline-flex justify-center xl:hidden">
                            <IncomeKindIcon kind={record.incomeType} size="xs" withChip />
                          </span>
                          <div className="hidden items-center justify-center gap-1.5 xl:inline-flex">
                            <IncomeKindIcon kind={record.incomeType} size="xs" withChip decorative />
                            <span>{kindLabel}</span>
                          </div>
                        </td>
                        <td className="min-w-0 px-3 py-4">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="block truncate font-bold text-foreground">{record.payer || record.title}</span>
                            {record.payer && record.title && record.title !== record.payer ? <span className="truncate text-xs text-muted-foreground">{record.title}</span> : null}
                          </div>
                        </td>
                        <td className="min-w-0 px-3 py-4">
                          <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
                            {depositAccountName ? <PaymentMethodIcon kind={depositAccountKind} assetKind={depositAccount?.kind} /> : null}
                            <span className="truncate">{depositAccountName ?? '—'}</span>
                          </p>
                        </td>
                        {showMemberColumn ? (
                          <td className="px-2 py-4 text-center whitespace-nowrap">
                            {owner ? (
                              <>
                                <span className="inline-flex justify-center xl:hidden">
                                  <MemberAvatar ledgerId={activeLedgerId} memberId={owner.id} size="xs" variant="avatar" />
                                </span>
                                <span className="hidden justify-center xl:inline-flex">
                                  <MemberAvatar ledgerId={activeLedgerId} memberId={owner.id} size="xs" variant="compact" />
                                </span>
                              </>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                        ) : null}
                        <td className="px-3 py-4 text-right whitespace-nowrap tabular-nums">
                          <strong className="font-extrabold text-income">{formatWon(netIncomeRecord(record))}</strong>
                        </td>
                        <td className="py-4 pr-4 pl-2 text-center whitespace-nowrap">{statusBadge(record.status)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <EmptyState
            title={monthIncomes.length ? '조건에 맞는 수입이 없어요' : '이 달에 등록된 수입이 없어요'}
            actions={
              monthIncomes.length ? (
                <Button variant="outline" size="sm" onClick={resetSearch}>
                  필터 초기화
                </Button>
              ) : undefined
            }
          />
        )}
      </Card>

      <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
        <SheetContent side="bottom" aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle>상세 검색</SheetTitle>
          </SheetHeader>
          <SheetBody className="gap-4">
            {filters.map((filter) => (
              <FilterChipGroup key={filter.label} {...filter} />
            ))}
          </SheetBody>
          <SheetFooter className="grid grid-cols-3 gap-2">
            <Button variant="outline" disabled={!filterCount} onClick={resetFilters}>
              초기화
            </Button>
            <Button className="col-span-2 tabular-nums" onClick={() => setFilterOpen(false)}>
              {visibleIncomes.length}건 보기
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </AppShell>
  );
};
