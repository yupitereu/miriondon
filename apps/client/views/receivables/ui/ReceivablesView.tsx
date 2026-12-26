'use client';

import {
  EmptyState,
  FilterChipGroup,
  FilterMultiSelect,
  FilterResetButton,
  ProfileAvatar,
  SearchFilterToolbar,
  SummaryHeroCard,
  TransactionListHeader,
  type PeriodMonthValue,
  type ProfileAvatarColor
} from '@repo/ui-composition';
import { Badge, Button, Card, Checkbox, SearchInput, Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, Tabs, TabsList, TabsTrigger, cn } from '@repo/ui-core';
import { ChevronDown, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import { PaymentMethodIcon, type LedgerSummary } from '@/entities/ledger';
import {
  BulkReceiveDialog,
  formatDepositAccountsSummary,
  getEntryDisplayName,
  getEntryPersonKey,
  getReceivableTotals,
  getRecordDepositAccounts,
  isDateWithinRecentRange,
  type ReceivableTabKey
} from '@/features/ledger-receivables';
import { apiAssetUrl } from '@/shared/api';
import { useAssistantReview, formatWon, useStoredJson } from '@/shared/lib';
import type { BulkReceiveReceivablesRequest, LedgerMemberProfileDto, ReceivableEntryDto, ReceivableRecordDto, ReceivablesResponseDto } from '@/shared/types';
import { AppShell } from '@/widgets/app-shell';

const DEFAULT_RECEIVABLES_SUMMARY_OPEN: Record<ReceivableTabKey, boolean> = {
  waiting: true,
  completed: false
};

const parseReceivablesSummaryOpen = (parsed: unknown): Record<ReceivableTabKey, boolean> | null => {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  return {
    waiting: typeof record.waiting === 'boolean' ? record.waiting : DEFAULT_RECEIVABLES_SUMMARY_OPEN.waiting,
    completed: typeof record.completed === 'boolean' ? record.completed : DEFAULT_RECEIVABLES_SUMMARY_OPEN.completed
  };
};

const TAB_ITEMS: ReadonlyArray<{ key: ReceivableTabKey; label: string }> = [
  { key: 'waiting', label: '정산 대기' },
  { key: 'completed', label: '정산 완료' }
];

const EMPTY_STATE_COPY: Record<ReceivableTabKey, { title: string; description: string }> = {
  waiting: {
    title: '정산 대기 내역이 없어요',
    description: '조건을 초기화하거나 지출 상세에서 1/N 정산을 등록해 관리해 보세요.'
  },
  completed: {
    title: '정산 완료된 내역이 없어요',
    description: '정산 대기에서 전액 입금 처리한 거래가 여기에 모여요.'
  }
};

type PersonBadgeDescriptor = {
  personKey: string;
  displayName: string;
  profile: LedgerMemberProfileDto | null;
};

const PersonChip = ({
  person,
  size = 'sm',
  showLabel = true,
  showNameOnHover = false,
  labelClassName
}: {
  person: PersonBadgeDescriptor;
  size?: 'xs' | 'sm';
  showLabel?: boolean;
  showNameOnHover?: boolean;
  labelClassName?: string;
}) => {
  const sizeClass = size === 'xs' ? 'size-4 text-[9px]' : 'size-5 text-[10px]';
  const avatar = (
    <ProfileAvatar
      name={person.displayName}
      src={apiAssetUrl(person.profile?.avatarSrc)}
      color={(person.profile?.avatarColor as ProfileAvatarColor | undefined) ?? undefined}
      variant={person.profile && !person.profile.isNonMember ? 'member' : 'non-member'}
      showNameOnHover={showNameOnHover}
      className={sizeClass}
    />
  );

  if (!showLabel) return avatar;

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {avatar}
      <span className={cn('min-w-0 truncate', labelClassName)}>{person.displayName}</span>
    </span>
  );
};

export type ReceivablesViewProps = {
  data: ReceivablesResponseDto;
  memberProfiles: readonly LedgerMemberProfileDto[];
  initialTab?: ReceivableTabKey;
  currentPeriod: PeriodMonthValue;
  ledgers: LedgerSummary[];
  activeLedgerId: string;
  onLedgerChange: (ledgerId: string) => void;
  onEditRecord: (record: ReceivableRecordDto) => void;
  onConfirmBulkReceive: (payload: BulkReceiveReceivablesRequest) => Promise<void> | void;
  isBulkReceivePending?: boolean;
  overlays?: ReactNode;
};

/** 1/N 정산 화면의 요약, 정산 대기/완료 탭, 상대별 현황 및 일괄 회수 처리를 렌더링한다. */
export const ReceivablesView = ({
  data,
  memberProfiles,
  initialTab,
  currentPeriod,
  ledgers,
  activeLedgerId,
  onLedgerChange,
  onEditRecord,
  onConfirmBulkReceive,
  isBulkReceivePending = false,
  overlays
}: ReceivablesViewProps) => {
  const [activeTab, setActiveTab] = useState<ReceivableTabKey>(() => (initialTab === 'completed' ? 'completed' : 'waiting'));
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPeople, setSelectedPeople] = useState<Set<string>>(() => new Set());
  const [selectedDepositAccounts, setSelectedDepositAccounts] = useState<Set<string>>(() => new Set());
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());

  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [summaryOpenByTab, setSummaryOpenByTab] = useStoredJson<Record<ReceivableTabKey, boolean>>(
    activeLedgerId ? `miriondon:receivables:summary-open:${activeLedgerId}` : '',
    DEFAULT_RECEIVABLES_SUMMARY_OPEN,
    parseReceivablesSummaryOpen
  );
  const [bulkDialogState, setBulkDialogState] = useState<{ open: boolean; nonce: number }>({ open: false, nonce: 0 });

  const isCompletedTab = activeTab === 'completed';

  const memberProfilesById = useMemo(() => new Map(memberProfiles.map((m) => [m.id, m])), [memberProfiles]);

  const getVisiblePeopleDescriptors = useMemo(
    () =>
      (entries: readonly ReceivableEntryDto[], tab: ReceivableTabKey): PersonBadgeDescriptor[] => {
        const sourceEntries = tab === 'waiting' ? entries.filter((entry) => Math.max(0, Number(entry.targetAmount) || 0) > Math.max(0, Number(entry.receivedAmount) || 0)) : entries;
        const targetEntries = sourceEntries.length > 0 ? sourceEntries : entries;
        const seen = new Map<string, PersonBadgeDescriptor>();
        for (const entry of targetEntries) {
          const personKey = getEntryPersonKey(entry);
          if (!seen.has(personKey)) {
            seen.set(personKey, {
              personKey,
              displayName: getEntryDisplayName(entry, memberProfilesById),
              profile: entry.counterpartyMemberId ? (memberProfilesById.get(entry.counterpartyMemberId) ?? null) : null
            });
          }
        }
        return Array.from(seen.values());
      },
    [memberProfilesById]
  );

  const waitingRecords = useMemo(() => data.records.filter((record) => !getReceivableTotals(record).isCompleted), [data.records]);
  const completedRecords = useMemo(() => data.records.filter((record) => getReceivableTotals(record).isCompleted), [data.records]);

  const recentCompletedRecords = useMemo(() => completedRecords.filter((record) => isDateWithinRecentRange(record.transactionDate, currentPeriod, 3)), [completedRecords, currentPeriod]);

  const countByTab: Record<ReceivableTabKey, number> = {
    waiting: waitingRecords.length,
    completed: recentCompletedRecords.length
  };

  const totalWaitingUncollected = useMemo(() => waitingRecords.reduce((sum, record) => sum + getReceivableTotals(record).uncollectedTotal, 0), [waitingRecords]);
  const partialSummary = useMemo(
    () =>
      waitingRecords.reduce(
        (acc, record) => {
          const totals = getReceivableTotals(record);
          if (totals.isPartiallyReceived) {
            acc.count += 1;
            acc.receivedAmount += totals.receivedTotal;
          }
          return acc;
        },
        { count: 0, receivedAmount: 0 }
      ),
    [waitingRecords]
  );

  const tabBaseRecords = useMemo(() => (isCompletedTab ? recentCompletedRecords : waitingRecords), [isCompletedTab, recentCompletedRecords, waitingRecords]);

  const personDescriptorByName = useMemo(() => {
    const map = new Map<string, PersonBadgeDescriptor>();
    for (const record of tabBaseRecords) {
      for (const desc of getVisiblePeopleDescriptors(record.entries, activeTab)) {
        if (!map.has(desc.displayName)) {
          map.set(desc.displayName, desc);
        }
      }
    }
    return map;
  }, [tabBaseRecords, activeTab, getVisiblePeopleDescriptors]);

  const personOptions = useMemo(() => Array.from(personDescriptorByName.keys()), [personDescriptorByName]);
  const activeSelectedPeople = useMemo(() => new Set(Array.from(selectedPeople).filter((person) => personOptions.includes(person))), [selectedPeople, personOptions]);

  const depositAccountOptions = useMemo(() => Array.from(new Set(tabBaseRecords.flatMap((record) => getRecordDepositAccounts(record.entries)))), [tabBaseRecords]);
  const activeSelectedDepositAccounts = useMemo(
    () => new Set(Array.from(selectedDepositAccounts).filter((account) => depositAccountOptions.includes(account))),
    [selectedDepositAccounts, depositAccountOptions]
  );

  const visibleRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return tabBaseRecords.filter((record) => {
      const visiblePeople = getVisiblePeopleDescriptors(record.entries, activeTab).map((p) => p.displayName);
      if (activeSelectedPeople.size > 0 && !visiblePeople.some((person) => activeSelectedPeople.has(person))) {
        return false;
      }
      if (activeSelectedDepositAccounts.size > 0 && !getRecordDepositAccounts(record.entries).some((account) => activeSelectedDepositAccounts.has(account))) {
        return false;
      }
      if (!q) return true;
      const peopleText = visiblePeople.join(' ');
      const depositText = getRecordDepositAccounts(record.entries).join(' ');
      return [record.merchant, record.memo, record.paymentMethod, record.yearMonth, peopleText, depositText].some((field) => field.toLowerCase().includes(q));
    });
  }, [tabBaseRecords, activeTab, searchQuery, activeSelectedPeople, activeSelectedDepositAccounts, getVisiblePeopleDescriptors]);

  const [reviewEntryId, setReviewEntryId] = useState<string | null>(null);
  useAssistantReview(activeLedgerId, ['receive'], ({ targetId }) => {
    if (!targetId || !waitingRecords.some((record) => record.entries.some((entry) => entry.id === targetId))) return;
    setReviewEntryId(targetId);
    setBulkDialogState((prev) => ({ open: true, nonce: prev.nonce + 1 }));
  });

  const selectedRecords = useMemo(() => visibleRecords.filter((record) => !excludedIds.has(record.id)), [visibleRecords, excludedIds]);

  const summarySourceRecords = isCompletedTab ? visibleRecords : selectedRecords;
  const personSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        person: PersonBadgeDescriptor;
        targetAmount: number;
        receivedAmount: number;
        amount: number;
        count: number;
      }
    >();
    for (const record of summarySourceRecords) {
      const countedForRecord = new Set<string>();
      for (const entry of record.entries) {
        const target = Math.max(0, Number(entry.targetAmount) || 0);
        const received = Math.max(0, Math.min(target, Number(entry.receivedAmount) || 0));
        const remaining = target - received;
        const matchValue = isCompletedTab ? received : remaining;
        if (matchValue <= 0) continue;

        const personKey = getEntryPersonKey(entry);
        const displayName = getEntryDisplayName(entry, memberProfilesById);
        const profile = entry.counterpartyMemberId ? (memberProfilesById.get(entry.counterpartyMemberId) ?? null) : null;
        const current = map.get(personKey);

        if (current) {
          current.targetAmount += target;
          current.receivedAmount += received;
          current.amount += remaining;
          if (!countedForRecord.has(personKey)) {
            current.count += 1;
            countedForRecord.add(personKey);
          }
        } else {
          map.set(personKey, {
            person: { personKey, displayName, profile },
            targetAmount: target,
            receivedAmount: received,
            amount: remaining,
            count: 1
          });
          countedForRecord.add(personKey);
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => (isCompletedTab ? b.receivedAmount - a.receivedAmount : b.amount - a.amount));
  }, [summarySourceRecords, isCompletedTab, memberProfilesById]);

  const personSummaryTitle = isCompletedTab ? '상대별 회수 완료 현황' : '상대별 미회수 현황';
  const personSummaryTotal = useMemo(() => personSummary.reduce((sum, item) => sum + (isCompletedTab ? item.receivedAmount : item.amount), 0), [personSummary, isCompletedTab]);
  const isSummaryOpen = summaryOpenByTab[activeTab];

  const detailFilterCount = activeSelectedPeople.size + activeSelectedDepositAccounts.size;
  const hasActiveFilters = searchQuery.trim().length > 0 || detailFilterCount > 0;

  const renderPersonOption = (option: string): ReactNode => {
    const desc = personDescriptorByName.get(option) ?? { personKey: option, displayName: option, profile: null };
    return <PersonChip person={desc} size="xs" labelClassName="text-xs font-medium text-muted-foreground" />;
  };

  const renderDepositAccountOption = (option: string): ReactNode => {
    const matchedAccount = data.accounts.find((account) => account.name === option);
    return (
      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
        <PaymentMethodIcon kind={matchedAccount?.isCash || matchedAccount?.subtype === 'cash' ? 'cash' : 'account'} />
        <span className="truncate">{option}</span>
      </span>
    );
  };

  const filterGroups = [
    { key: 'person', label: '정산 대상', options: personOptions, selected: activeSelectedPeople, onChange: setSelectedPeople, renderOption: renderPersonOption },
    { key: 'depositAccount', label: '입금 계좌', options: depositAccountOptions, selected: activeSelectedDepositAccounts, onChange: setSelectedDepositAccounts, renderOption: renderDepositAccountOption }
  ];

  const handleTabChange = (nextTab: ReceivableTabKey) => {
    setActiveTab(nextTab);
    setExcludedIds(new Set());
  };

  const handleResetDetailFilters = () => {
    setSelectedPeople(new Set());
    setSelectedDepositAccounts(new Set());
    setExcludedIds(new Set());
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    handleResetDetailFilters();
  };

  const handleToggleItem = (id: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleSelectAllVisible = (checked: boolean) => {
    if (checked) {
      setExcludedIds(new Set());
      return;
    }
    setExcludedIds(new Set(visibleRecords.map((item) => item.id)));
  };

  const handleConfirmBulkReceiveSubmit = async (payload: BulkReceiveReceivablesRequest) => {
    try {
      await onConfirmBulkReceive(payload);
      setExcludedIds(new Set());
      setBulkDialogState((prev) => ({ ...prev, open: false }));
    } catch {
      setBulkDialogState((prev) => ({ ...prev, open: false }));
    }
  };

  return (
    <AppShell
      activeNav="expenses"
      title="1/N 정산"
      back={{ label: '지출 내역', ariaLabel: '지출 내역으로 돌아가기', href: '/expenses' }}
      ledgers={ledgers}
      ledgerId={activeLedgerId}
      onLedgerChange={onLedgerChange}
      overlays={overlays}
    >
      {/* Top Hero Summary */}
      <SummaryHeroCard
        variant="hero-positive"
        aria-label="1/N 정산 현황 요약"
        title="전체 정산 대기 금액"
        helpLabel="정산 대기 금액 기준 안내"
        helpText="더치페이·대신 결제·경비 청구 등 돌려받을 금액 합계예요. 1/N 정산은 수입에 중복 집계되지 않아요."
        value={formatWon(totalWaitingUncollected)}
        items={[
          { label: '정산 대기', value: `${waitingRecords.length}건` },
          { label: '부분 정산', value: `${partialSummary.count}건` },
          { label: '부분 정산 완료', value: formatWon(partialSummary.receivedAmount) }
        ]}
      />

      {/* Status Tabs */}
      <Tabs variant="segment" value={activeTab} onValueChange={(value) => handleTabChange(value as typeof activeTab)}>
        <TabsList aria-label="회수 상태 탭" indicatorClassName="rounded-lg shadow-sm" className="grid min-h-0 grid-cols-2 gap-0 rounded-xl bg-muted p-1">
          {TAB_ITEMS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <TabsTrigger
                key={tab.key}
                value={tab.key}
                onClick={() => handleTabChange(tab.key)}
                className="flex min-h-control-md items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold text-muted-foreground hover:text-foreground data-[state=active]:text-primary data-[state=active]:shadow-sm md:text-sm"
              >
                <span className="truncate">{tab.label}</span>
                <span
                  className={cn(
                    'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold tabular-nums',
                    active ? 'bg-primary text-primary-foreground' : 'bg-background/80 text-muted-foreground'
                  )}
                >
                  {countByTab[tab.key]}
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      {/* Active Tab Person Summary / Statistics */}
      {activeTab === 'waiting' || visibleRecords.length > 0 ? (
        <Card padding="none" className="gap-0 overflow-hidden" aria-label={personSummaryTitle}>
          <div className="flex min-h-11 items-center justify-between gap-2 transition-colors hover:bg-muted/35">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 py-list-y pl-4 md:pl-4">
              <button
                type="button"
                aria-expanded={isSummaryOpen}
                onClick={() => setSummaryOpenByTab((prev) => ({ ...prev, [activeTab]: !prev[activeTab] }))}
                className="flex min-w-0 cursor-pointer items-center text-left text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <span className="break-keep">{personSummaryTitle}</span>
              </button>
              {activeTab === 'waiting' && selectedRecords.length > 0 && selectedRecords.length < visibleRecords.length ? (
                <Badge variant="wine" className="tabular-nums">
                  선택 {selectedRecords.length}건 기준
                </Badge>
              ) : null}
            </div>

            <button
              type="button"
              aria-expanded={isSummaryOpen}
              aria-label={`${personSummaryTitle} ${isSummaryOpen ? '접기' : '펼치기'}`}
              onClick={() => setSummaryOpenByTab((prev) => ({ ...prev, [activeTab]: !prev[activeTab] }))}
              className={cn(
                'flex min-h-11 flex-1 cursor-pointer items-center justify-end gap-1.5 py-list-y pr-4 pl-2 text-xs font-extrabold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 md:pr-4 md:text-sm',
                isCompletedTab ? 'text-foreground' : 'text-positive'
              )}
            >
              <span>{formatWon(personSummaryTotal)}</span>
              <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform', isSummaryOpen && 'rotate-180')} />
            </button>
          </div>

          <div
            aria-hidden={!isSummaryOpen}
            className={cn(
              'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
              isSummaryOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
            )}
          >
            <div className="min-h-0 overflow-hidden" inert={!isSummaryOpen || undefined}>
              <div className="border-t border-border">
              {personSummary.length === 0 ? (
                <p className="px-4 py-5 text-center text-xs text-muted-foreground">선택된 내역 없음</p>
              ) : activeTab === 'waiting' ? (
                <>
                  {/* Mobile Compact List (< 768px) */}
                  <ul className="divide-y divide-border md:hidden">
                    {personSummary.map((item) => (
                      <li key={item.person.personKey} className="flex items-center justify-between gap-2 px-list-x py-list-y">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <PersonChip person={item.person} size="sm" labelClassName="text-xs font-bold text-foreground" />
                          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{item.count}건</span>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
                          <span className="text-xs font-extrabold text-positive">{formatWon(item.amount)}</span>
                          {item.receivedAmount > 0 ? <span className="text-[11px] text-muted-foreground">완료 {formatWon(item.receivedAmount)}</span> : null}
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Tablet / PC Table (>= 768px) */}
                  <table className="hidden w-full table-fixed border-collapse text-sm md:table">
                    <thead className="bg-muted/45 text-xs text-muted-foreground">
                      <tr className="border-b border-border">
                        <th scope="col" className="px-4 py-list-y text-left font-medium">
                          정산 대상
                        </th>
                        <th scope="col" className="w-24 px-2 py-list-y text-center font-medium whitespace-nowrap">
                          대기 건수
                        </th>
                        <th scope="col" className="w-28 px-2 py-list-y text-right font-medium whitespace-nowrap lg:w-32">
                          총액
                        </th>
                        <th scope="col" className="w-28 px-2 py-list-y text-right font-medium whitespace-nowrap lg:w-32">
                          회수액
                        </th>
                        <th scope="col" className="w-28 py-list-y pr-4 pl-2 text-right font-medium whitespace-nowrap lg:w-36">
                          미회수액
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {personSummary.map((item) => (
                        <tr key={item.person.personKey}>
                          <td className="px-4 py-list-y">
                            <PersonChip person={item.person} size="sm" labelClassName="text-xs font-bold text-foreground" />
                          </td>
                          <td className="px-2 py-list-y text-center text-xs text-muted-foreground tabular-nums whitespace-nowrap">{item.count}건</td>
                          <td className="px-2 py-list-y text-right text-xs font-medium text-foreground tabular-nums whitespace-nowrap">{formatWon(item.targetAmount)}</td>
                          <td className="px-2 py-list-y text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">{formatWon(item.receivedAmount)}</td>
                          <td className="py-list-y pr-4 pl-2 text-right text-xs font-extrabold text-positive tabular-nums whitespace-nowrap">{formatWon(item.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : (
                <>
                  {/* Mobile Compact List (< 768px) */}
                  <ul className="divide-y divide-border md:hidden">
                    {personSummary.map((item) => (
                      <li key={item.person.personKey} className="flex items-center justify-between gap-2 px-list-x py-list-y text-xs tabular-nums">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <PersonChip person={item.person} size="sm" labelClassName="text-xs font-bold text-foreground" />
                          <span className="shrink-0 text-[11px] text-muted-foreground">{item.count}건</span>
                        </div>
                        <span className="shrink-0 font-extrabold text-foreground">{formatWon(item.receivedAmount)}</span>
                      </li>
                    ))}
                  </ul>

                  {/* Tablet / PC Table (>= 768px) */}
                  <table className="hidden w-full border-collapse text-xs md:table lg:text-sm">
                    <thead className="bg-muted/30 text-xs text-muted-foreground">
                      <tr className="border-b border-border">
                        <th scope="col" className="px-4 py-list-y text-left font-medium">
                          정산 대상
                        </th>
                        <th scope="col" className="w-24 px-3 py-list-y text-center font-medium whitespace-nowrap">
                          건수
                        </th>
                        <th scope="col" className="px-4 py-list-y text-right font-medium whitespace-nowrap">
                          회수 완료 금액
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border tabular-nums">
                      {personSummary.map((item) => (
                        <tr key={item.person.personKey}>
                          <td className="px-4 py-list-y">
                            <PersonChip person={item.person} size="sm" labelClassName="text-xs font-bold text-foreground" />
                          </td>
                          <td className="px-3 py-list-y text-center text-muted-foreground whitespace-nowrap">{item.count}건</td>
                          <td className="px-4 py-list-y text-right font-extrabold text-foreground whitespace-nowrap">{formatWon(item.receivedAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
            </div>
          </div>
        </Card>
      ) : null}

      {/* Search & Filters */}
      <SearchFilterToolbar
        ariaLabel="회수 내역 검색 및 상세 필터"
        search={<SearchInput size="md" value={searchQuery} onValueChange={setSearchQuery} placeholder="내역 검색" aria-label="내역 검색" wrapperClassName="min-w-0 flex-1" />}
        mobileAction={
          <button
            type="button"
            aria-label={detailFilterCount > 0 ? `상세 검색 ${detailFilterCount}개 선택됨` : '상세 검색'}
            onClick={() => setMobileFilterOpen(true)}
            className={cn(
              'inline-flex min-h-control-md shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-xs transition-colors md:hidden',
              detailFilterCount > 0 ? 'border-primary bg-primary-tint font-bold text-primary' : 'border-border bg-card font-semibold text-foreground hover:bg-muted/40'
            )}
          >
            <SlidersHorizontal className="size-4 shrink-0" />
            <span className="hidden min-[360px]:inline">상세 검색</span>
            {detailFilterCount > 0 ? (
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-extrabold text-primary-foreground tabular-nums">{detailFilterCount}</span>
            ) : null}
          </button>
        }
        filters={
          <>
            {filterGroups.map((group) => (
              <FilterMultiSelect
                key={group.key}
                label={group.label}
                options={group.options}
                selected={group.selected}
                renderOption={group.renderOption}
                onChange={(next) => {
                  group.onChange(next);
                  setExcludedIds(new Set());
                }}
              />
            ))}
            {hasActiveFilters ? <FilterResetButton onClick={handleResetFilters} /> : null}
          </>
        }
      />

      {/* Receivables List / Table Card */}
      <Card padding="none" className="gap-0 overflow-hidden">
        <TransactionListHeader
          title={activeTab === 'waiting' ? '회수 대기 내역' : '회수 완료 내역'}
          count={visibleRecords.length}
          trailing={isCompletedTab ? <span className="text-xs font-medium text-muted-foreground">최근 3개월</span> : undefined}
          mobileLeading={
            activeTab === 'waiting' && visibleRecords.length > 0 ? (
              <Checkbox
                id="receivable-mobile-select-all"
                aria-label="전체 선택"
                checked={visibleRecords.length > 0 && selectedRecords.length === visibleRecords.length}
                onCheckedChange={(checked) => handleToggleSelectAllVisible(checked === true)}
              />
            ) : undefined
          }
        />

        {visibleRecords.length === 0 ? (
          <EmptyState
            title={EMPTY_STATE_COPY[activeTab].title}
            description={EMPTY_STATE_COPY[activeTab].description}
            actions={
              hasActiveFilters ? (
                <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                  필터 초기화
                </Button>
              ) : undefined
            }
            className="p-6 md:py-10"
          />
        ) : (
          <>
            {/* Mobile Date-Grouped Rows (< 768px) */}
            <div className="md:hidden">
              {Array.from(
                visibleRecords.reduce((groups, record) => {
                  const list = groups.get(record.dateLabel) ?? [];
                  list.push(record);
                  groups.set(record.dateLabel, list);
                  return groups;
                }, new Map<string, typeof visibleRecords>())
              ).map(([dateLabel, dateItems]) => (
                <section key={dateLabel} aria-label={`${dateLabel} 정산 내역`} className="border-t border-border-strong/60 first:border-t-0">
                  <div className="border-b border-border/60 bg-muted/70 px-list-x py-1.5 text-xs font-bold text-foreground/75 tabular-nums">{dateLabel}</div>
                  <div className="divide-y divide-border">
                    {dateItems.map((record) => {
                      const totals = getReceivableTotals(record);
                      const checked = !excludedIds.has(record.id);
                      const peopleDescriptors = getVisiblePeopleDescriptors(record.entries, activeTab);
                      const depositSummary = formatDepositAccountsSummary(record.entries);

                      return (
                        <div key={record.id} className="flex min-h-21 items-center transition-colors hover:bg-muted/35">
                          {activeTab === 'waiting' ? (
                            <div className="shrink-0 pl-list-x -mr-1">
                              <Checkbox checked={checked} aria-label={`${record.merchant} 선택`} onCheckedChange={() => handleToggleItem(record.id)} />
                            </div>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => onEditRecord(record)}
                            className="flex min-h-21 min-w-0 flex-1 cursor-pointer items-center gap-3 px-list-x py-list-y text-left focus-visible:outline-2 focus-visible:outline-primary"
                          >
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate text-sm font-bold text-foreground">{record.merchant}</span>
                                <Badge variant="neutral" className="shrink-0">
                                  {record.categoryLabel}
                                </Badge>
                              </div>
                              {record.memo ? <span className="truncate text-xs leading-snug text-muted-foreground">{record.memo}</span> : null}
                              <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] font-medium leading-tight text-muted-foreground">
                                <span className="inline-flex min-w-0 flex-wrap items-center gap-1">
                                  {peopleDescriptors.map((person) => (
                                    <PersonChip key={person.personKey} person={person} size="xs" showLabel={false} showNameOnHover />
                                  ))}
                                </span>
                                <span className="truncate">{depositSummary}</span>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <span className={cn('shrink-0 text-sm font-extrabold tabular-nums', activeTab === 'waiting' ? 'text-positive' : 'text-foreground')}>
                                {formatWon(activeTab === 'waiting' ? totals.uncollectedTotal : totals.receivedTotal)}
                              </span>
                              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/60" />
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>

            {/* Tablet / PC Table (>= 768px) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead className="bg-muted/30">
                  <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                    {activeTab === 'waiting' ? (
                      <th className="w-12 py-0 pl-1 pr-0 text-left">
                        <Checkbox
                          aria-label="전체 선택"
                          checked={visibleRecords.length > 0 && selectedRecords.length === visibleRecords.length}
                          disabled={visibleRecords.length === 0}
                          onCheckedChange={(checked) => handleToggleSelectAllVisible(checked === true)}
                        />
                      </th>
                    ) : null}
                    <th className="w-16 px-2 py-3 text-center font-medium whitespace-nowrap">거래일</th>
                    <th className="px-3 py-3 text-left font-medium">내역</th>
                    <th className="w-24 px-2 py-3 text-center font-medium whitespace-nowrap lg:w-28">정산 대상</th>
                    <th className="hidden px-2 py-3 text-left font-medium whitespace-nowrap lg:table-cell lg:w-40">입금 계좌</th>
                    <th className="w-32 px-2 py-3 text-right font-medium whitespace-nowrap lg:w-36">총액 · 회수액</th>
                    <th className="w-28 py-3 pl-2 pr-4 text-right font-medium whitespace-nowrap lg:w-32">{activeTab === 'waiting' ? '미회수액' : '회수액'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleRecords.map((record) => {
                    const totals = getReceivableTotals(record);
                    const checked = !excludedIds.has(record.id);
                    const peopleDescriptors = getVisiblePeopleDescriptors(record.entries, activeTab);
                    const depositSummary = formatDepositAccountsSummary(record.entries);

                    return (
                      <tr key={record.id} onClick={() => onEditRecord(record)} className="cursor-pointer transition-colors hover:bg-muted/35">
                        {activeTab === 'waiting' ? (
                          <td className="py-1 pl-1 pr-0" onClick={(e) => e.stopPropagation()}>
                            <Checkbox checked={checked} aria-label={`${record.merchant} 선택`} onCheckedChange={() => handleToggleItem(record.id)} />
                          </td>
                        ) : null}
                        <td className="px-2 py-4 text-center text-xs font-semibold text-foreground/70 tabular-nums whitespace-nowrap">{record.dateLabel}</td>
                        <td className="min-w-0 px-3 py-4">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate font-bold text-foreground">{record.merchant}</span>
                            <span className="truncate text-xs text-muted-foreground">
                              <span className="lg:hidden">{depositSummary} · </span>
                              {record.memo || record.categoryLabel}
                            </span>
                          </div>
                        </td>
                        <td className="px-2 py-4 text-center whitespace-nowrap">
                          <span className="inline-flex flex-wrap items-center justify-center gap-1">
                            {peopleDescriptors.map((person) => (
                              <PersonChip key={person.personKey} person={person} size="sm" showLabel={false} showNameOnHover />
                            ))}
                          </span>
                        </td>
                        <td className="hidden px-2 py-4 text-xs text-muted-foreground whitespace-nowrap lg:table-cell">
                          <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
                            {depositSummary && depositSummary !== '미지정' && depositSummary !== '—' ? (
                              <PaymentMethodIcon
                                kind={(() => {
                                  const matched = data.accounts.find((account) => account.name === depositSummary);
                                  return matched?.isCash || matched?.subtype === 'cash' ? 'cash' : 'account';
                                })()}
                              />
                            ) : null}
                            <span className="truncate">{depositSummary}</span>
                          </span>
                        </td>
                        <td className="px-2 py-4 text-right text-xs tabular-nums whitespace-nowrap">
                          <span className="block font-semibold text-foreground">{formatWon(totals.targetTotal)}</span>
                          <span className="block text-[11px] text-muted-foreground">회수 {formatWon(totals.receivedTotal)}</span>
                        </td>
                        <td className={cn('py-4 pl-2 pr-4 text-right font-extrabold tabular-nums whitespace-nowrap', activeTab === 'waiting' ? 'text-positive' : 'text-foreground')}>
                          {formatWon(activeTab === 'waiting' ? totals.uncollectedTotal : totals.receivedTotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Bottom Selection Action Bar */}
        {visibleRecords.length > 0 && activeTab === 'waiting' ? (
          <div className="flex flex-col gap-section-gap border-t border-border bg-muted/40 p-4 md:flex-row md:items-center md:justify-end">
            <div className="flex md:shrink-0 md:items-center">
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={selectedRecords.length === 0 || isBulkReceivePending}
                onClick={() => {
                  setReviewEntryId(null);
                  setBulkDialogState((prev) => ({ open: true, nonce: prev.nonce + 1 }));
                }}
                className="w-full md:w-auto"
              >
                회수 완료
              </Button>
            </div>
          </div>
        ) : null}

        {visibleRecords.length > 0 && activeTab === 'completed' ? (
          <div className="border-t border-border bg-muted/25 px-list-x py-list-y text-xs text-muted-foreground md:px-4">
            거래를 클릭하면 지출 상세에서 상대별 받은 금액과 입금 계좌 기록을 확인·정정할 수 있어요.
          </div>
        ) : null}
      </Card>

      {/* Mobile Detail Filter Sheet */}
      <Sheet open={mobileFilterOpen} onOpenChange={setMobileFilterOpen}>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>상세 검색</SheetTitle>
            <SheetDescription>
              {isCompletedTab ? '최근 3개월 회수 완료 내역을 정산 대상과 입금 계좌로 좁혀 볼 수 있어요.' : '정산 대상과 입금 계좌로 대기 중인 회수 내역을 좁혀 볼 수 있어요.'}
            </SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-5 py-4">
            {filterGroups.map((group) => (
              <FilterChipGroup
                key={group.key}
                label={group.label}
                mode="multi"
                options={group.options}
                selected={group.selected}
                renderOption={group.renderOption}
                onChange={(next) => {
                  group.onChange(next);
                  setExcludedIds(new Set());
                }}
              />
            ))}
          </SheetBody>
          <SheetFooter className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" size="lg" onClick={handleResetDetailFilters}>
              초기화
            </Button>
            <Button type="button" variant="primary" size="lg" onClick={() => setMobileFilterOpen(false)}>
              적용
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Bulk Receive Confirmation Modal */}
      <BulkReceiveDialog
        key={bulkDialogState.nonce}
        open={bulkDialogState.open}
        onOpenChange={(open) => setBulkDialogState((prev) => ({ ...prev, open }))}
        records={
          reviewEntryId
            ? waitingRecords
                .filter((record) => record.entries.some((entry) => entry.id === reviewEntryId))
                .map((record) => ({ ...record, entries: record.entries.filter((entry) => entry.id === reviewEntryId) }))
            : selectedRecords
        }
        accounts={data.accounts}
        memberProfilesById={memberProfilesById}
        isPending={isBulkReceivePending}
        onConfirm={(payload) => void handleConfirmBulkReceiveSubmit(payload)}
      />
    </AppShell>
  );
};
