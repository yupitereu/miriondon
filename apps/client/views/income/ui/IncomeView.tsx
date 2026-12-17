'use client';

import { INCOME_KINDS } from '@repo/domain';
import {
  EmptyState,
  FilterChipGroup,
  FilterMultiSelect,
  FilterResetButton,
  PeriodPicker,
  SearchFilterToolbar,
  SummaryHeroCard,
  TransactionListHeader,
  TransactionMobileRow,
  type PeriodCellStatus,
  type PeriodMonthValue
} from '@repo/ui-composition';
import { Badge, Button, Card, SearchInput, Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle, Tooltip, TooltipContent, TooltipTrigger, cn } from '@repo/ui-core';
import { Plus, Repeat, Settings, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import { MemberAvatar, type LedgerSummary } from '@/entities/ledger';
import { INCOME_STATUS_LABELS, INCOME_STATUS_OPTIONS, getIncomeKindLabel, netIncomeRecord, sumIncomeItemDtos } from '@/features/ledger-income';
import { formatWon } from '@/shared/lib';
import type { IncomeRecordDto, IncomesMonthlyResponseDto, LedgerMemberProfileDto } from '@/shared/types';
import { AppShell } from '@/widgets/app-shell';

const formatDate = (date: string | null) => (date ? date.slice(5).replace('-', '.') : '—');

const statusBadge = (status: IncomeRecordDto['status']) => <Badge variant={status === 'received' ? 'positive' : 'wine'}>{INCOME_STATUS_LABELS[status]}</Badge>;

const recurringIcon = (recurring: boolean) =>
  recurring ? (
    <Tooltip delayDuration={120}>
      <TooltipTrigger asChild onClick={(event) => event.stopPropagation()}>
        <span role="img" aria-label="고정 수입" className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Repeat aria-hidden="true" className="size-3" />
        </span>
      </TooltipTrigger>
      <TooltipContent>고정 수입</TooltipContent>
    </Tooltip>
  ) : null;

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

  const filters = [
    { label: '분류', options: INCOME_KINDS, selected: kinds, onChange: setKinds },
    { label: '구성원', options: ownerOptions, selected: owners, onChange: setOwners, renderOption: renderOwnerOption },
    { label: '입금 상태', options: INCOME_STATUS_OPTIONS, selected: statuses, onChange: setStatuses }
  ];

  const filterCount = kinds.size + owners.size + statuses.size;
  const query = search.trim().toLowerCase();
  const activeFilters = Boolean(query || filterCount);

  const monthIncomes = data.incomes;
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
      periodControl={<PeriodPicker mode="month" valueWeight="semibold" value={periodMonth} onChange={onChangePeriodMonth} getCellStatus={getMonthCellStatus} />}
      mobilePeriodInTitle
      overlays={overlays}
    >
      {monthIncomes.length > 0 ? (
        <SummaryHeroCard
          variant="hero-income"
          aria-label={activeFilters ? '검색 결과 수입 요약' : '월별 수입 요약'}
          title="실수령액 합계"
          action={
            activeFilters ? <span className="rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-2.5 py-0.5 text-[11px] font-semibold text-hero-foreground">검색 결과</span> : null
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
      ) : null}

      <SearchFilterToolbar
        ariaLabel="수입 검색 및 필터"
        search={<SearchInput size="md" value={search} onValueChange={setSearch} placeholder="내역 검색" aria-label="수입 내역 검색" wrapperClassName="min-w-0 flex-1" />}
        mobileAction={
          <button
            type="button"
            aria-label={filterCount > 0 ? `상세 검색 ${filterCount}개 선택됨` : '상세 검색'}
            onClick={() => setFilterOpen(true)}
            className={cn(
              'inline-flex min-h-control-md shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors md:hidden',
              filterCount > 0 ? 'border-primary bg-primary-tint font-bold text-primary' : 'border-border-strong bg-card font-semibold text-foreground hover:bg-accent/40'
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
            <>
              <Button variant="outline" size="sm" aria-label="고정 수입 설정" className="relative px-2.5 after:absolute after:-inset-y-1.5 after:inset-x-0" onClick={onOpenFixedSettings}>
                <Settings />
                <span className="md:hidden">고정</span>
                <span className="hidden md:inline">고정 수입</span>
              </Button>
              <Button variant="income" size="sm" onClick={onAddIncome}>
                <Plus className="size-4" /> 추가
              </Button>
            </>
          }
        />
        {visibleIncomes.length ? (
          <>
            <ul className="divide-y divide-border md:hidden">
              {visibleIncomes.map((record) => {
                const kindLabel = getIncomeKindLabel(record.incomeType);
                const owner = memberById.get(record.ownerMemberId);
                const depositAccountName = accountById.get(record.assetId)?.name ?? null;
                return (
                  <li key={record.id}>
                    <TransactionMobileRow
                      onClick={() => onEditIncome(record)}
                      date={<span className="text-xs font-medium text-muted-foreground tabular-nums">{formatDate(record.paymentDate)}</span>}
                      category={<span className="truncate text-xs font-medium text-muted-foreground">{kindLabel}</span>}
                      content={
                        <div className="min-w-0 flex flex-col gap-0.5">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-foreground">{record.title}</span>
                            {recurringIcon(record.recurring)}
                          </div>
                          {record.payer && record.title !== record.payer ? <span className="truncate text-xs text-muted-foreground">{record.payer}</span> : null}
                        </div>
                      }
                      amount={<strong className="shrink-0 text-sm font-extrabold text-income tabular-nums">{formatWon(netIncomeRecord(record))}</strong>}
                      metadata={
                        <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                          {owner ? <MemberAvatar ledgerId={activeLedgerId} memberId={owner.id} size="xs" variant="avatar" /> : null}
                          <span className="truncate">{depositAccountName ?? '—'}</span>
                        </div>
                      }
                      status={statusBadge(record.status)}
                    />
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                    <th scope="col" className="w-16 px-2 py-3 text-center font-medium text-muted-foreground whitespace-nowrap">
                      입금일
                    </th>
                    <th scope="col" className="w-24 px-2 py-3 text-center font-medium text-muted-foreground whitespace-nowrap">
                      분류
                    </th>
                    <th scope="col" className="px-3 py-3 text-left font-medium text-muted-foreground">
                      내용
                    </th>
                    <th scope="col" className="w-36 px-3 py-3 text-left font-medium text-muted-foreground whitespace-nowrap lg:w-44">
                      입금 계좌 · 구성원
                    </th>
                    <th scope="col" className="w-24 px-3 py-3 text-center font-medium text-muted-foreground whitespace-nowrap">
                      입금 상태
                    </th>
                    <th scope="col" className="w-28 py-3 pr-4 pl-2 text-right font-medium text-muted-foreground whitespace-nowrap">
                      실수령액
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleIncomes.map((record) => {
                    const kindLabel = getIncomeKindLabel(record.incomeType);
                    const owner = memberById.get(record.ownerMemberId);
                    const depositAccountName = accountById.get(record.assetId)?.name ?? null;
                    return (
                      <tr key={record.id} onClick={() => onEditIncome(record)} className="cursor-pointer transition-colors hover:bg-muted/40">
                        <td className="px-2 py-3.5 text-center text-xs text-muted-foreground tabular-nums whitespace-nowrap">{formatDate(record.paymentDate)}</td>
                        <td className="px-2 py-3.5 text-center align-middle text-xs font-medium text-foreground whitespace-nowrap">{kindLabel}</td>
                        <td className="min-w-0 px-3 py-3.5">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate font-bold text-foreground">{record.title}</span>
                              {recurringIcon(record.recurring)}
                            </div>
                            {record.payer && record.title !== record.payer ? <span className="truncate text-xs text-muted-foreground">{record.payer}</span> : null}
                          </div>
                        </td>
                        <td className="min-w-0 px-3 py-3.5">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <p className="truncate text-xs font-medium text-foreground">{depositAccountName ?? '—'}</p>
                            {owner ? (
                              <div className="flex min-w-0 items-center gap-1.5">
                                <MemberAvatar ledgerId={activeLedgerId} memberId={owner.id} size="xs" variant="avatar" />
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-center whitespace-nowrap">{statusBadge(record.status)}</td>
                        <td className="py-3.5 pr-4 pl-2 text-right whitespace-nowrap tabular-nums">
                          <strong className="font-extrabold text-income">{formatWon(netIncomeRecord(record))}</strong>
                        </td>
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
