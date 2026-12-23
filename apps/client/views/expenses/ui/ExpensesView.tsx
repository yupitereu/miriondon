'use client';

import { CATEGORY_NATURE_LABELS, EXPENSE_PAYMENT_STATUS_LABELS, EXPENSE_PAYMENT_STATUS_OPTIONS, type ExpensePaymentStatusLabel } from '@repo/domain';
import {
  EmptyState,
  FilterChipGroup,
  FilterMultiSelect,
  FilterResetButton,
  PaymentStatusChip,
  PeriodPicker,
  type PaymentStatusChipTone,
  SearchFilterToolbar,
  SummaryHeroCard,
  TransactionListHeader,
  mergeFilterOptions,
  type PeriodCellStatus,
  type PeriodMonthValue
} from '@repo/ui-composition';
import { Badge, Button, Card, SearchInput, Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, Tooltip, TooltipContent, TooltipTrigger, cn } from '@repo/ui-core';
import { CalendarRange, ChevronRight, HandCoins, Plus, Repeat, Settings, SlidersHorizontal, WalletCards } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';

import { CategoryIcon, MemberAvatar, type CategoryIconKey, type LedgerSummary } from '@/entities/ledger';
import { getCategoryChipToneClass, getCategoryColorValue } from '@/features/ledger-budget';
import { formatWon } from '@/shared/lib';
import type { ExpenseOccurrenceRecordDto, ExpensesMonthlyResponseDto, LedgerMemberProfileDto } from '@/shared/types';
import { AppShell } from '@/widgets/app-shell';

type ExpenseKind = 'regular' | 'fixed' | 'installment';

const EXPENSE_KIND_LABELS: Record<ExpenseKind, string> = {
  regular: '일반',
  installment: '할부',
  fixed: '고정'
};

const KIND_FILTER_OPTIONS = ['일반', '할부', '고정'] as const;

const STATUS_CHIP_TONE: Record<ExpensePaymentStatusLabel, PaymentStatusChipTone> = {
  '납부 준비': 'action',
  '납부 대기': 'waiting',
  '납부 완료': 'done'
};

const renderExpenseStatus = (statusLabel: ExpensePaymentStatusLabel) => <PaymentStatusChip tone={STATUS_CHIP_TONE[statusLabel]} label={statusLabel} />;

type ExpenseRowViewModel = {
  record: ExpenseOccurrenceRecordDto;
  kind: ExpenseKind;
  dateLabel: string;
  categories: string[];
  savingLivingAmount: number;
  installmentLabel?: string;
  paymentMethodLabel: string;
  userMemberId: string;
  userName: string;
  statusLabel: ExpensePaymentStatusLabel;
  actualPaidAmount: number;
  livingAmount: number;
  uncollectedAmount: number;
  recoveryTargetTotal: number;
  approvedForMonth: number;
  monthlyDiscount: number;
  beforeDiscountAmount: number;
};

const renderExpenseAmount = ({ livingAmount, actualPaidAmount, recoveryTargetTotal }: ExpenseRowViewModel) => (
  <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
    <span className="text-sm font-extrabold text-expense">{formatWon(livingAmount)}</span>
    {recoveryTargetTotal > 0 ? (
      <div className="flex flex-col items-end text-[11px] font-medium leading-tight text-muted-foreground">
        <span>실결제 {formatWon(actualPaidAmount)}</span>
        <span>회수 총액 {formatWon(recoveryTargetTotal)}</span>
      </div>
    ) : null}
  </div>
);

const formatDateLabel = (date: string) => (date.length >= 10 ? `${date.slice(5, 7)}.${date.slice(8, 10)}` : '—');

const renderExpenseKindBadges = (kind: ExpenseKind, installmentLabel?: string, showFixed = true) => (
  <>
    {installmentLabel ? (
      <Badge variant="neutral" className="shrink-0 tabular-nums" aria-label={`할부 ${installmentLabel}회차`}>
        {installmentLabel}
      </Badge>
    ) : null}
    {showFixed && kind === 'fixed' ? (
      <Badge variant="neutral" className="shrink-0 gap-1">
        <Repeat aria-hidden="true" className="size-3" />
        고정
      </Badge>
    ) : null}
  </>
);

export type ExpensesViewProps = {
  data: ExpensesMonthlyResponseDto;
  memberProfiles: readonly LedgerMemberProfileDto[];
  periodMonth: PeriodMonthValue;
  onChangePeriodMonth: (next: PeriodMonthValue) => void;
  getMonthCellStatus?: (target: { year: number; month?: number }) => PeriodCellStatus | undefined;
  ledgers: readonly LedgerSummary[];
  activeLedgerId: string;
  onLedgerChange: (ledgerId: string) => void;
  onAddExpense: () => void;
  onEditExpense: (record: ExpenseOccurrenceRecordDto) => void;
  overlays?: ReactNode;
};

/** 월별 지출 요약, 3종 관리 이동 카드, 다중 필터 및 지출 목록을 렌더링한다. */
export const ExpensesView = ({
  data,
  memberProfiles,
  periodMonth,
  onChangePeriodMonth,
  getMonthCellStatus,
  ledgers,
  activeLedgerId,
  onLedgerChange,
  onAddExpense,
  onEditExpense,
  overlays
}: ExpensesViewProps) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKinds, setSelectedKinds] = useState<Set<string>>(() => new Set());
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(() => new Set());
  const [selectedMethods, setSelectedMethods] = useState<Set<string>>(() => new Set());
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(() => new Set());
  const [selectedStatuses, setSelectedStatuses] = useState<Set<string>>(() => new Set());
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const categoryById = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const categoryByName = useMemo(() => new Map(data.categories.map((c) => [c.name, c])), [data.categories]);
  const cardById = useMemo(() => new Map(data.cards.map((c) => [c.id, c])), [data.cards]);
  const accountById = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts]);
  const memberById = useMemo(() => new Map(memberProfiles.map((m) => [m.id, m])), [memberProfiles]);

  const rows = useMemo<ExpenseRowViewModel[]>(() => {
    const viewedMonthPrefix = `${periodMonth.year}-${String(periodMonth.month).padStart(2, '0')}`;
    return data.expenses.map((record) => {
      const isInstallment = record.installmentNo !== null;
      const kind: ExpenseKind = isInstallment ? 'installment' : record.sourceKind === 'recurring' ? 'fixed' : 'regular';
      const installmentLabel = isInstallment && record.installmentTotalCount ? `${record.installmentNo}/${record.installmentTotalCount}` : undefined;
      const categoryItems = record.splits.map((s) => categoryById.get(s.categoryId)).filter((c): c is NonNullable<typeof c> => Boolean(c));
      const categoryNames = Array.from(new Set(categoryItems.map((c) => c.name)));
      const card = record.cardId ? cardById.get(record.cardId) : undefined;
      const asset = record.assetId ? accountById.get(record.assetId) : undefined;
      const paymentMethodLabel = card ? card.displayName : (asset?.name ?? '결제 수단');
      const userName = memberById.get(record.userMemberId)?.name ?? '구성원';
      const statusLabel = EXPENSE_PAYMENT_STATUS_LABELS[record.status];

      const approved = Number(record.approvedAmount) || 0;
      const totalDiscount = Number(record.cardDiscount) || 0;
      const months = Math.max(2, record.installmentTotalCount ?? 3);
      const round = record.installmentNo ?? 1;
      const monthlyDiscount = isInstallment ? Math.floor(totalDiscount / months) + (round === 1 ? totalDiscount % months : 0) : totalDiscount;
      const payable = Number(record.payableAmount) || 0;
      const recoveryTargetTotal = record.recoveries.reduce((sum, rec) => sum + (Number(rec.targetAmount) || 0), 0);
      const uncollectedAmount = record.recoveries.reduce((sum, rec) => sum + Math.max(0, (Number(rec.targetAmount) || 0) - (Number(rec.receivedAmount) || 0)), 0);
      const livingAmount = payable - recoveryTargetTotal;
      const rawSavingSplitTotal = record.splits.reduce((sum, split) => {
        if (!categoryById.get(split.categoryId)?.isSavings) return sum;
        const splitNet = (Number(split.grossAmount) || 0) - (Number(split.discountAmount) || 0) + (Number(split.feeAmount) || 0);
        return sum + splitNet;
      }, 0);
      const savingLivingAmount =
        livingAmount <= 0 || rawSavingSplitTotal <= 0
          ? 0
          : recoveryTargetTotal > 0 && payable > 0
            ? Math.min(livingAmount, Math.round((rawSavingSplitTotal * livingAmount) / payable))
            : Math.min(livingAmount, rawSavingSplitTotal);
      const isApprovalMonth = record.transactionDate.startsWith(viewedMonthPrefix);

      return {
        record,
        kind,
        dateLabel: formatDateLabel(record.transactionDate),
        categories: categoryNames.length > 0 ? categoryNames : ['기타'],
        savingLivingAmount,
        installmentLabel,
        paymentMethodLabel,
        userMemberId: record.userMemberId,
        userName,
        statusLabel,
        actualPaidAmount: payable,
        livingAmount,
        uncollectedAmount,
        recoveryTargetTotal,
        approvedForMonth: !isInstallment || isApprovalMonth ? approved : 0,
        monthlyDiscount,
        beforeDiscountAmount: payable + monthlyDiscount
      };
    });
  }, [data.expenses, periodMonth.year, periodMonth.month, categoryById, cardById, accountById, memberById]);

  const prepareCount = rows.filter((item) => item.record.status === 'needs_preparation').length;
  const totalUncollected = rows.reduce((sum, item) => sum + item.uncollectedAmount, 0);

  const categoryOptions = useMemo(
    () =>
      mergeFilterOptions(
        data.categories.filter((c) => c.status === 'active').map((c) => c.name),
        rows.flatMap((item) => item.categories)
      ),
    [data.categories, rows]
  );

  const methodOptions = useMemo(
    () =>
      mergeFilterOptions(
        [...data.cards.filter((c) => c.status === 'active').map((c) => c.displayName), ...data.accounts.filter((a) => a.status === 'active').map((a) => a.name)],
        rows.map((item) => item.paymentMethodLabel)
      ),
    [data.cards, data.accounts, rows]
  );

  const userOptions = useMemo(
    () =>
      mergeFilterOptions(
        data.members.map((m) => memberById.get(m.id)?.name ?? '').filter(Boolean),
        rows.map((item) => item.userName)
      ),
    [data.members, memberById, rows]
  );

  const selectedFilterCount = selectedKinds.size + selectedCategories.size + selectedMethods.size + selectedUsers.size + selectedStatuses.size;
  const hasActiveFilters = searchQuery.trim().length > 0 || selectedFilterCount > 0;

  const renderCategoryChip = (categoryName: string, size: 'xs' | 'sm' = 'xs'): ReactNode => {
    const meta = categoryByName.get(categoryName);
    const colorValue = meta ? getCategoryColorValue(meta.color) : undefined;
    const chipSize = size === 'xs' ? 'size-5' : 'size-6';
    return (
      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
        {colorValue ? (
          <span aria-hidden="true" className={cn('inline-flex shrink-0 items-center justify-center rounded-full', chipSize, getCategoryChipToneClass(colorValue))} style={{ backgroundColor: colorValue }}>
            <CategoryIcon name={categoryName} iconKey={meta?.iconKey as CategoryIconKey | undefined} size="xs" />
          </span>
        ) : (
          <CategoryIcon name={categoryName} iconKey={meta?.iconKey as CategoryIconKey | undefined} size="xs" withChip />
        )}
        <span className="truncate">{categoryName}</span>
      </span>
    );
  };

  const renderCategoryOption = (option: string): ReactNode => renderCategoryChip(option, 'xs');

  const renderCategoryIconStack = (categories: readonly string[]): ReactNode => {
    const visible = categories.slice(0, 3);
    const extraCount = categories.length - visible.length;
    const label = categories.join(', ');
    return (
      <Tooltip delayDuration={120}>
        <TooltipTrigger asChild onClick={(event) => event.stopPropagation()}>
          <span role="img" aria-label={label} className="inline-flex shrink-0 items-center">
            <span className="flex items-center -space-x-1.5">
              {visible.map((categoryName) => {
                const meta = categoryByName.get(categoryName);
                const colorValue = meta ? getCategoryColorValue(meta.color) : undefined;
                return colorValue ? (
                  <span
                    key={categoryName}
                    aria-hidden="true"
                    className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-full ring-2 ring-card', getCategoryChipToneClass(colorValue))}
                    style={{ backgroundColor: colorValue }}
                  >
                    <CategoryIcon name={categoryName} iconKey={meta?.iconKey as CategoryIconKey | undefined} size="xs" />
                  </span>
                ) : (
                  <CategoryIcon key={categoryName} name={categoryName} iconKey={meta?.iconKey as CategoryIconKey | undefined} size="sm" withChip className="rounded-full ring-2 ring-card" />
                );
              })}
              {extraCount > 0 ? (
                <span aria-hidden="true" className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-bold text-muted-foreground ring-2 ring-card tabular-nums">
                  +{extraCount}
                </span>
              ) : null}
            </span>
            <span className="sr-only">{label}</span>
          </span>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    );
  };

  const renderUserOption = (option: string): ReactNode => {
    const member = memberProfiles.find((m) => m.name === option);
    return member ? <MemberAvatar ledgerId={activeLedgerId} memberId={member.id} size="xs" variant="compact" /> : <span>{option}</span>;
  };

  const filterGroups = [
    { key: 'kind', label: '구분', options: KIND_FILTER_OPTIONS, selected: selectedKinds, onChange: setSelectedKinds },
    { key: 'category', label: '지출 분류', options: categoryOptions, selected: selectedCategories, onChange: setSelectedCategories, renderOption: renderCategoryOption },
    { key: 'method', label: '결제 수단', options: methodOptions, selected: selectedMethods, onChange: setSelectedMethods },
    { key: 'user', label: '실사용자', options: userOptions, selected: selectedUsers, onChange: setSelectedUsers, renderOption: renderUserOption },
    { key: 'status', label: '납부 상태', options: EXPENSE_PAYMENT_STATUS_OPTIONS, selected: selectedStatuses, onChange: setSelectedStatuses }
  ] as const;

  const handleResetDetailFilters = () => {
    setSelectedKinds(new Set());
    setSelectedCategories(new Set());
    setSelectedMethods(new Set());
    setSelectedUsers(new Set());
    setSelectedStatuses(new Set());
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    handleResetDetailFilters();
  };

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows
      .filter((item) => {
        if (selectedKinds.size > 0 && !selectedKinds.has(EXPENSE_KIND_LABELS[item.kind])) return false;
        if (selectedCategories.size > 0 && !item.categories.some((cat) => selectedCategories.has(cat))) return false;
        if (selectedMethods.size > 0 && !selectedMethods.has(item.paymentMethodLabel)) return false;
        if (selectedUsers.size > 0 && !selectedUsers.has(item.userName)) return false;
        if (selectedStatuses.size > 0 && !selectedStatuses.has(item.statusLabel)) return false;
        if (!q) return true;
        return [item.record.merchant, item.record.memo ?? ''].some((field) => field.toLowerCase().includes(q));
      })
      .sort((a, b) => b.record.transactionDate.localeCompare(a.record.transactionDate));
  }, [rows, selectedKinds, selectedCategories, selectedMethods, selectedUsers, selectedStatuses, searchQuery]);

  const livingExpenseTotal = filteredExpenses.reduce((sum, item) => sum + item.livingAmount, 0);
  const savingLivingTotal = filteredExpenses.reduce((sum, item) => sum + item.savingLivingAmount, 0);
  const consumptionLivingTotal = livingExpenseTotal - savingLivingTotal;
  const paidExpenseTotal = filteredExpenses.reduce((sum, item) => sum + item.actualPaidAmount, 0);
  const expenseDetails = filteredExpenses.reduce(
    (totals, item) => ({
      approved: totals.approved + item.approvedForMonth,
      beforeDiscount: totals.beforeDiscount + item.beforeDiscountAmount,
      discount: totals.discount + item.monthlyDiscount,
      recovery: totals.recovery + item.recoveryTargetTotal
    }),
    { approved: 0, beforeDiscount: 0, discount: 0, recovery: 0 }
  );

  const navCards = [
    {
      href: '/funds',
      label: '납부 관리',
      mobileValue: `준비 필요 ${prepareCount}건`,
      desktopValue: `준비 필요 ${prepareCount}건`,
      icon: WalletCards,
      iconClass: 'bg-primary-tint text-primary',
      valueClass: 'text-primary'
    },
    {
      href: '/installments',
      label: '할부 현황',
      mobileValue: `진행중 ${data.activeInstallmentCount}건`,
      desktopValue: `진행중 ${data.activeInstallmentCount}건`,
      icon: CalendarRange,
      iconClass: 'bg-muted text-foreground',
      valueClass: 'text-muted-foreground'
    },
    {
      href: '/receivables',
      label: '1/N 정산',
      mobileValue: formatWon(totalUncollected),
      desktopValue: `미회수 ${formatWon(totalUncollected)}`,
      icon: HandCoins,
      iconClass: 'bg-positive-tint text-positive',
      valueClass: 'text-positive'
    }
  ] as const;

  return (
    <AppShell
      activeNav="expenses"
      title="지출 내역"
      ledgers={ledgers}
      ledgerId={activeLedgerId}
      onLedgerChange={onLedgerChange}
      periodControl={<PeriodPicker mode="month" valueWeight="semibold" value={periodMonth} onChange={onChangePeriodMonth} getCellStatus={getMonthCellStatus} />}
      mobilePeriodInTitle
      overlays={overlays}
    >
      <SummaryHeroCard
        variant="hero-expense"
        aria-label={hasActiveFilters ? '검색 결과 지출 요약' : '월별 지출 요약'}
        title="생활비 지출 합계"
        action={
          hasActiveFilters ? <span className="rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-3 py-0.5 text-[11px] font-semibold text-hero-foreground">검색 결과</span> : null
        }
        helpLabel="생활비 지출 안내"
        helpText="지출 금액은 실결제액에서 회수 대상액을 뺀 값이에요. 아직 받지 못한 금액도 회수 대상액에 포함돼요."
        value={filteredExpenses.length ? formatWon(livingExpenseTotal) : '—'}
        subContent={
          filteredExpenses.length && savingLivingTotal > 0 ? (
            <p className="text-xs text-hero-foreground/85 tabular-nums">
              {CATEGORY_NATURE_LABELS.consumption} {formatWon(consumptionLivingTotal)} · {CATEGORY_NATURE_LABELS.saving_investment} {formatWon(savingLivingTotal)}
            </p>
          ) : null
        }
        mobileSummary={[
          { label: '실결제 합계', value: filteredExpenses.length ? formatWon(paidExpenseTotal) : '—' },
          { label: '회수 대상 금액', value: filteredExpenses.length ? formatWon(expenseDetails.recovery) : '—' }
        ]}
        groups={[
          {
            key: 'payment-approved',
            items: [
              {
                label: '결제 금액',
                value: filteredExpenses.length ? formatWon(expenseDetails.beforeDiscount) : '—',
                helpLabel: '결제 금액 안내',
                helpText: '일시불과 이번 달 할부금을 할인 전 기준으로 합산해요. 할부 이자·수수료도 포함돼요.'
              },
              {
                label: '승인 금액',
                value: filteredExpenses.length ? formatWon(expenseDetails.approved) : '—',
                helpLabel: '할부 금액 안내',
                helpText: filteredExpenses.some((item) => item.kind === 'installment') ? '할부는 승인된 달에만 전체 금액을 합산해요.' : undefined
              }
            ]
          },
          {
            key: 'discount-recovery',
            items: [
              { label: '할인 금액', value: filteredExpenses.length ? formatWon(expenseDetails.discount) : '—' },
              { label: '회수 대상 금액', value: filteredExpenses.length ? formatWon(expenseDetails.recovery) : '—', hideOnMobileDetails: true }
            ]
          },
          {
            key: 'actual-paid',
            hideOnMobileDetails: true,
            items: [{ label: '실결제 합계', value: filteredExpenses.length ? formatWon(paidExpenseTotal) : '—' }]
          }
        ]}
      />

      {/* 상단 3종 지출 관리 이동 카드 */}
      <section aria-label="지출 세부 관리 이동" className="grid grid-cols-3 gap-2 md:gap-3">
        {navCards.map((item) => {
          const NavIcon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="group flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-border-strong bg-card p-2.5 text-left shadow-xs transition-all hover:border-primary/50 hover:bg-accent/35 active:scale-[0.99] md:flex-row md:items-center md:gap-2 md:p-3 lg:gap-3 lg:p-4"
            >
              <div className="flex w-full items-center justify-between gap-1 md:hidden">
                <span className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-lg', item.iconClass)}>
                  <NavIcon className="size-3.5" />
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </div>

              <div className="flex min-w-0 flex-1 items-center gap-2 lg:gap-3">
                <span className={cn('hidden size-8 shrink-0 items-center justify-center rounded-xl md:inline-flex lg:size-10', item.iconClass)}>
                  <NavIcon className="size-4 lg:size-5" />
                </span>
                <div className="min-w-0 flex flex-col gap-0.5">
                  <span className="truncate text-xs font-bold text-foreground md:text-sm">{item.label}</span>
                  <span className={cn('text-[11px] font-semibold leading-snug break-keep tabular-nums md:hidden', item.valueClass)}>{item.mobileValue}</span>
                  <span className={cn('hidden truncate text-xs font-semibold tabular-nums md:inline', item.valueClass)}>{item.desktopValue}</span>
                </div>
              </div>

              <span className="hidden size-6 shrink-0 items-center justify-center rounded-full bg-muted/80 text-muted-foreground transition-colors group-hover:bg-primary-tint group-hover:text-primary md:inline-flex lg:size-7">
                <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5 lg:size-4" />
              </span>
            </Link>
          );
        })}
      </section>

      <SearchFilterToolbar
        ariaLabel="검색 및 상세 검색"
        search={<SearchInput size="md" value={searchQuery} onValueChange={setSearchQuery} placeholder="내역 검색" aria-label="내역 검색" wrapperClassName="min-w-0 flex-1" />}
        mobileAction={
          <button
            type="button"
            aria-label={selectedFilterCount > 0 ? `상세 검색 ${selectedFilterCount}개 선택됨` : '상세 검색'}
            onClick={() => setMobileFilterOpen(true)}
            className={cn(
              'inline-flex min-h-control-md shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-xs transition-colors md:hidden',
              selectedFilterCount > 0 ? 'border-primary bg-primary-tint font-bold text-primary' : 'border-border-strong bg-card font-semibold text-foreground hover:bg-accent/40'
            )}
          >
            <SlidersHorizontal className="size-4 shrink-0" />
            <span className="hidden min-[360px]:inline">상세 검색</span>
            {selectedFilterCount > 0 ? (
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-extrabold text-primary-foreground tabular-nums">
                {selectedFilterCount}
              </span>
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
                onChange={group.onChange}
                renderOption={'renderOption' in group ? group.renderOption : undefined}
              />
            ))}
            {hasActiveFilters ? <FilterResetButton onClick={handleResetFilters} /> : null}
          </>
        }
      />

      <Card padding="none" className="gap-0 overflow-hidden" aria-label="지출 목록">
        <TransactionListHeader
          title="지출 목록"
          count={filteredExpenses.length}
          trailing={
            <>
              <Button asChild variant="outline" size="sm" aria-label="고정 지출 설정" className="relative px-3 after:absolute after:-inset-y-1.5 after:inset-x-0">
                <Link href="/settings/fixed#fixed-expense">
                  <Settings />
                  <span className="md:hidden">고정</span>
                  <span className="hidden md:inline">고정 지출</span>
                </Link>
              </Button>
              <Button variant="expense" size="sm" onClick={onAddExpense}>
                <Plus className="size-4" /> 추가
              </Button>
            </>
          }
        />

        {filteredExpenses.length === 0 ? (
          <EmptyState
            description={rows.length === 0 ? '이번 달 지출 내역이 없어요. 지출을 추가하거나 꿀이에게 카드 내역을 첨부해 보세요.' : '조건에 맞는 지출 내역이 없어요.'}
            actions={
              rows.length === 0 ? undefined : (
                <Button variant="outline" size="md" onClick={handleResetFilters}>
                  필터 초기화
                </Button>
              )
            }
            className="p-6 md:py-10"
          />
        ) : (
          <>
            {/* Mobile Date-Grouped Rows (< 768px) */}
            <div className="md:hidden">
              {Array.from(
                filteredExpenses.reduce((groups, item) => {
                  const list = groups.get(item.dateLabel) ?? [];
                  list.push(item);
                  groups.set(item.dateLabel, list);
                  return groups;
                }, new Map<string, ExpenseRowViewModel[]>())
              ).map(([dateLabel, dateItems]) => (
                <section key={dateLabel} aria-label={`${dateLabel} 지출 내역`} className="border-t border-border-strong/60 first:border-t-0">
                  <div className="border-b border-border/60 bg-muted/70 px-list-x py-1.5 text-xs font-bold text-foreground/75 tabular-nums">{dateLabel}</div>
                  <div className="divide-y divide-border">
                    {dateItems.map((item) => (
                      <button
                        key={item.record.id}
                        type="button"
                        onClick={() => onEditExpense(item.record)}
                        className="flex min-h-21 w-full cursor-pointer items-center gap-3 px-list-x py-list-y text-left transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        {renderCategoryIconStack(item.categories)}
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-foreground">{item.record.merchant}</span>
                            {renderExpenseKindBadges(item.kind, item.installmentLabel, false)}
                          </div>
                          {item.record.memo ? <span className="truncate text-xs leading-snug text-muted-foreground">{item.record.memo}</span> : null}
                          <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] font-medium leading-tight text-muted-foreground">
                            <MemberAvatar ledgerId={activeLedgerId} memberId={item.userMemberId} size="xs" variant="avatar" />
                            <span className="truncate">{item.paymentMethodLabel}</span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {renderExpenseAmount(item)}
                          {renderExpenseStatus(item.statusLabel)}
                          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/60" />
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>

            {/* Tablet / PC Table (>= 768px) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                    <th scope="col" className="w-16 px-2 py-3 text-center font-medium whitespace-nowrap">
                      날짜
                    </th>
                    <th scope="col" className="w-28 px-2 py-3 text-center font-medium whitespace-nowrap">
                      분류
                    </th>
                    <th scope="col" className="px-3 py-3 text-left font-medium">
                      내역
                    </th>
                    <th scope="col" className="w-36 px-3 py-3 text-left font-medium whitespace-nowrap lg:w-44">
                      지출 수단 · 구성원
                    </th>
                    <th scope="col" className="w-28 px-3 py-3 text-right font-medium whitespace-nowrap">
                      지출 금액
                    </th>
                    <th scope="col" className="w-16 py-3 pl-2 pr-4 text-center font-medium whitespace-nowrap">
                      상태
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredExpenses.map((item) => (
                    <tr key={item.record.id} onClick={() => onEditExpense(item.record)} className="cursor-pointer transition-colors hover:bg-muted/40">
                      <td className="px-2 py-4 text-center text-xs font-semibold text-foreground/70 tabular-nums whitespace-nowrap">{item.dateLabel}</td>
                      <td className="px-2 py-4 text-center align-middle text-xs font-medium text-foreground">
                        <div className="flex flex-col items-start gap-1 pl-1">
                          {item.categories.map((category) => (
                            <span key={category} className="inline-flex max-w-full min-w-0">
                              {renderCategoryChip(category, 'xs')}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="min-w-0 px-3 py-4">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-bold text-foreground">{item.record.merchant}</span>
                            {renderExpenseKindBadges(item.kind, item.installmentLabel)}
                          </div>
                          {item.record.memo ? <span className="truncate text-xs text-muted-foreground">{item.record.memo}</span> : null}
                        </div>
                      </td>
                      <td className="min-w-0 px-3 py-4">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <p className="truncate text-xs font-medium text-foreground">{item.paymentMethodLabel}</p>
                          <div className="flex min-w-0 items-center gap-1.5">
                            <MemberAvatar ledgerId={activeLedgerId} memberId={item.userMemberId} size="xs" variant="compact" />
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-4 text-right tabular-nums whitespace-nowrap">{renderExpenseAmount(item)}</td>
                      <td className="py-4 pl-2 pr-4 text-center whitespace-nowrap">{renderExpenseStatus(item.statusLabel)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* Mobile Detail Search Sheet */}
      <Sheet open={mobileFilterOpen} onOpenChange={setMobileFilterOpen}>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>상세 검색</SheetTitle>
            <SheetDescription>분류·결제 수단·실사용자·납부 상태를 선택해 좁혀 볼 수 있어요.</SheetDescription>
          </SheetHeader>
          <SheetBody className="max-h-[60dvh] gap-4 overflow-y-auto pb-1">
            {filterGroups.map((group) => (
              <FilterChipGroup
                key={group.key}
                label={group.label}
                options={group.options}
                selected={group.selected}
                onChange={group.onChange}
                renderOption={'renderOption' in group ? group.renderOption : undefined}
              />
            ))}
          </SheetBody>
          <SheetFooter className="grid grid-cols-3 gap-2">
            <Button type="button" variant="outline" size="md" disabled={selectedFilterCount === 0} onClick={handleResetDetailFilters}>
              초기화
            </Button>
            <Button type="button" variant="primary" size="md" className="col-span-2 tabular-nums" onClick={() => setMobileFilterOpen(false)}>
              {filteredExpenses.length}건 보기
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </AppShell>
  );
};
