'use client';

import * as holidays from '@hyunbinseo/holidays-kr/all';
import { EXPENSE_PAYMENT_STATUS_LABELS, getKstDateParts, type ExpensePaymentStatusCode } from '@repo/domain';
import {
  PaymentStatusChip,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  type PaymentStatusChipTone,
  type PeriodMonthValue
} from '@repo/ui-composition';
import { Badge, Button, Tabs, TabsList, TabsTrigger, cn } from '@repo/ui-core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, CalendarDays, ChevronDown, ChevronRight, CreditCard, Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { MonthlySettlementAction } from './MonthlySettlementAction';

import { useAssetStates } from '@/entities/asset';
import { ledgerMonthKeysQueryOptions, ledgerSettingsQueryOptions, useLedgerMemberProfiles } from '@/entities/ledger';
import { monthlyExpensesQueryOptions, useExpenseEditorController } from '@/features/ledger-expense';
import { monthlyCardBillsQueryOptions, monthlyFundsQueryOptions } from '@/features/ledger-funds';
import { INCOME_STATUS_LABELS, monthlyIncomesQueryOptions, netIncomeRecord } from '@/features/ledger-income';
import { formatSignedWon, formatWon } from '@/shared/lib';
import type { ExpenseOccurrenceRecordDto, FundCardBillDto, IncomeRecordDto } from '@/shared/types';
import { useIncomeEditorController } from '@/widgets/income-editor';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const KOREAN_HOLIDAY_DATES = new Set(Object.values(holidays).flatMap((year) => Object.keys(year)));

type CalendarViewMode = 'transaction' | 'withdrawal';

type DayEntry =
  | { id: string; kind: 'income'; record: IncomeRecordDto; title: string; subtitle: string | null; amount: number }
  | { id: string; kind: 'expense'; record: ExpenseOccurrenceRecordDto; title: string; subtitle: string | null; amount: number }
  | { id: string; kind: 'cardBill'; bill: FundCardBillDto; title: string; subtitle: string | null; amount: number };

const EXPENSE_STATUS_CHIP_TONE: Record<ExpensePaymentStatusCode, PaymentStatusChipTone> = {
  needs_preparation: 'action',
  pending: 'waiting',
  paid: 'done'
};

const getCardBillStatusMeta = (bill: FundCardBillDto): { tone: PaymentStatusChipTone; label: string; isAllPaid: boolean; pendingAmount: number } => {
  const totalCount = bill.items.length;
  const isAllPaid = totalCount > 0 && bill.paidCount >= totalCount;
  const hasNeedsPreparation = bill.items.some((item) => item.status === 'needs_preparation');
  const pendingAmount = bill.items.reduce((sum, item) => (item.status === 'paid' ? sum : sum + item.amount), 0);

  if (isAllPaid) {
    return { tone: 'done', label: '납부 완료', isAllPaid: true, pendingAmount: 0 };
  }
  const progressSuffix = bill.paidCount > 0 ? ` (${bill.paidCount}/${totalCount} 완료)` : '';
  if (hasNeedsPreparation) {
    return { tone: 'action', label: `납부 준비${progressSuffix}`, isAllPaid: false, pendingAmount };
  }
  return { tone: 'waiting', label: `납부 대기${progressSuffix}`, isAllPaid: false, pendingAmount };
};

const formatCompactAmount = (amount: number): string => {
  const abs = Math.abs(amount);
  if (abs === 0) return '';
  if (abs >= 100_000_000) return `${(abs / 100_000_000).toFixed(abs >= 1_000_000_000 ? 0 : 1).replace(/\.0$/, '')}억`;
  if (abs >= 10_000) return `${(abs / 10_000).toFixed(abs >= 100_000 ? 0 : 1).replace(/\.0$/, '')}만`;
  return abs.toLocaleString('ko-KR');
};

const expenseNetAmount = (record: ExpenseOccurrenceRecordDto): number => {
  const gross = record.splits.reduce((sum, split) => sum + (Number(split.grossAmount) || 0), 0);
  const discount = record.splits.reduce((sum, split) => sum + (Number(split.discountAmount) || 0), 0);
  const fee = record.splits.reduce((sum, split) => sum + (Number(split.feeAmount) || 0), 0);
  const receivable = record.splits.reduce((sum, split) => sum + (Number(split.receivableShare) || 0), 0);
  return Math.max(0, gross - discount + fee - receivable);
};

const expensePaidAmount = (record: ExpenseOccurrenceRecordDto): number => {
  const gross = record.splits.reduce((sum, split) => sum + (Number(split.grossAmount) || 0), 0);
  const discount = record.splits.reduce((sum, split) => sum + (Number(split.discountAmount) || 0), 0);
  const fee = record.splits.reduce((sum, split) => sum + (Number(split.feeAmount) || 0), 0);
  return Math.max(0, gross - discount + fee);
};

type CalendarProps = { ledgerId: string; periodMonth: PeriodMonthValue; selectedOwnerMemberIds: ReadonlySet<string> | null };

/** 월별 결산에서 거래일 기준 일자별 수입·지출 흐름을 확인하는 모달. */
export const MonthlyCalendarModal = (props: CalendarProps) => {
  const { periodMonth } = props;
  const [open, setOpen] = useState(false);
  return (
    <>
      <MonthlySettlementAction action="calendar" month={periodMonth.month} onClick={() => setOpen(true)} />

      <ResponsiveOverlay open={open} onOpenChange={setOpen}>
        <ResponsiveOverlayContent size="xl" sheetClassName="h-[min(620px,85dvh)]">
          <CalendarContent {...props} />
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    </>
  );
};

const CalendarContent = ({ ledgerId, periodMonth, selectedOwnerMemberIds }: CalendarProps) => {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('transaction');
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [expandedBillId, setExpandedBillId] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const enabled = Boolean(ledgerId);
  const expensesQuery = useQuery({
    ...monthlyExpensesQueryOptions(ledgerId, periodMonth.year, periodMonth.month),
    enabled
  });

  const incomesQuery = useQuery({
    ...monthlyIncomesQueryOptions(ledgerId, periodMonth.year, periodMonth.month),
    enabled
  });

  const cardBillsQuery = useQuery({
    ...monthlyCardBillsQueryOptions(ledgerId, periodMonth.year, periodMonth.month),
    enabled
  });

  const assetStates = useAssetStates(ledgerId, enabled);
  const profiles = useLedgerMemberProfiles(ledgerId, enabled);
  const settings = useQuery({ ...ledgerSettingsQueryOptions(ledgerId), enabled });
  const months = useQuery({ ...ledgerMonthKeysQueryOptions(ledgerId), enabled });
  const createdMonthKeys = useMemo(() => new Set(months.data?.createdMonthKeys ?? []), [months.data]);
  const memberNamesById = useMemo(() => new Map(profiles.data?.profiles.map((member) => [member.id, member.name])), [profiles.data]);
  const incomeEditor = useIncomeEditorController({
    activeLedgerId: ledgerId,
    periodMonth,
    data: incomesQuery.data,
    assetStates: assetStates.data,
    fixedIncomeRules: settings.data?.recurringRules.filter((rule) => rule.kind === 'income'),
    createdMonthKeys
  });
  const expenseEditor = useExpenseEditorController({
    activeLedgerId: ledgerId,
    periodMonth,
    expenseMeta: expensesQuery.data,
    memberNamesById,
    assetStates: assetStates.data,
    createdMonthKeys,
    fixedExpenseRules: settings.data?.recurringRules.filter((rule) => rule.kind === 'expense') ?? [],
    appliedFixedExpenseRuleIds: expensesQuery.data?.expenses.flatMap((record) => (record.sourceRuleId ? [record.sourceRuleId] : [])) ?? [],
    findPrevRecord: (draft) => expensesQuery.data?.expenses.find((record) => record.id === draft.id),
    loadAdjustments: async (target) => (await queryClient.ensureQueryData(monthlyFundsQueryOptions(ledgerId, target.year, target.month))).adjustments
  });

  const monthPrefix = `${periodMonth.year}-${String(periodMonth.month).padStart(2, '0')}`;
  const daysInMonth = new Date(periodMonth.year, periodMonth.month, 0).getDate();
  const firstWeekday = new Date(periodMonth.year, periodMonth.month - 1, 1).getDay();
  const today = getKstDateParts();
  const isCurrentMonth = today.year === periodMonth.year && today.month === periodMonth.month;

  const isPastMonth = periodMonth.year < today.year || (periodMonth.year === today.year && periodMonth.month < today.month);
  const elapsedDays = isCurrentMonth ? today.day : isPastMonth ? daysInMonth : 0;

  const { byDay, latestActiveDay } = useMemo(() => {
    const map = new Map<number, { income: number; pendingIncome: number; expense: number; unpaidExpense: number; entries: DayEntry[] }>();
    let latestDay = 0;

    const getBucket = (day: number) => {
      let bucket = map.get(day);
      if (!bucket) {
        bucket = { income: 0, pendingIncome: 0, expense: 0, unpaidExpense: 0, entries: [] };
        map.set(day, bucket);
      }
      return bucket;
    };

    for (const record of incomesQuery.data?.incomes ?? []) {
      if (selectedOwnerMemberIds && !selectedOwnerMemberIds.has(record.ownerMemberId)) continue;
      const dateStr = record.paymentDate || record.budgetMonth;
      if (!dateStr?.startsWith(`${monthPrefix}-`)) continue;
      const day = Number(dateStr.slice(8, 10));
      if (!Number.isInteger(day) || day < 1 || day > daysInMonth) continue;
      const amount = netIncomeRecord(record);
      const bucket = getBucket(day);
      bucket.income += amount;
      if (record.status !== 'received') bucket.pendingIncome += amount;
      bucket.entries.push({
        id: `income-${record.id}`,
        kind: 'income',
        record,
        title: record.payer || record.title || '수입',
        subtitle: record.payer && record.title && record.title !== record.payer ? record.title : null,
        amount
      });
      if (day > latestDay) latestDay = day;
    }

    const creditCardIds = new Set((expensesQuery.data?.cards ?? []).filter((card) => card.cardType === 'credit').map((card) => card.id));

    for (const record of expensesQuery.data?.expenses ?? []) {
      if (selectedOwnerMemberIds && !selectedOwnerMemberIds.has(record.userMemberId)) continue;
      if (viewMode === 'withdrawal' && record.cardId && creditCardIds.has(record.cardId)) continue;
      const dateStr = viewMode === 'withdrawal' ? (record.scheduledOn ?? record.transactionDate) : record.transactionDate;
      if (!dateStr?.startsWith(`${monthPrefix}-`)) continue;
      const day = Number(dateStr.slice(8, 10));
      if (!Number.isInteger(day) || day < 1 || day > daysInMonth) continue;
      const amount = viewMode === 'withdrawal' ? expensePaidAmount(record) : expenseNetAmount(record);
      if (amount <= 0) continue;
      const bucket = getBucket(day);
      bucket.expense += amount;
      if (record.status !== 'paid') bucket.unpaidExpense += amount;
      bucket.entries.push({
        id: `expense-${record.id}`,
        kind: 'expense',
        record,
        title: record.merchant || record.memo || '지출',
        subtitle: record.memo && record.memo !== record.merchant ? record.memo : null,
        amount
      });
      if (day > latestDay) latestDay = day;
    }

    if (viewMode === 'withdrawal') {
      for (const bill of cardBillsQuery.data?.bills ?? []) {
        if (!bill.withdrawalDate?.startsWith(`${monthPrefix}-`)) continue;
        const day = Number(bill.withdrawalDate.slice(8, 10));
        if (!Number.isInteger(day) || day < 1 || day > daysInMonth) continue;
        const filteredItems = selectedOwnerMemberIds ? bill.items.filter((item) => selectedOwnerMemberIds.has(item.userMemberId)) : bill.items;
        const totalAmount = selectedOwnerMemberIds ? filteredItems.reduce((sum, item) => sum + item.amount, 0) : bill.totalAmount;
        if (totalAmount <= 0 || filteredItems.length === 0) continue;
        const filteredBill: FundCardBillDto = {
          ...bill,
          totalAmount,
          items: filteredItems,
          paidCount: filteredItems.filter((item) => item.status === 'paid').length,
          pendingCount: filteredItems.filter((item) => item.status !== 'paid').length
        };
        const statusMeta = getCardBillStatusMeta(filteredBill);
        const progressLabel = statusMeta.isAllPaid
          ? ' · 납부 완료'
          : filteredBill.paidCount > 0
            ? ` · ${filteredBill.paidCount}/${filteredItems.length} 완료`
            : '';
        const baseSubtitle = bill.usagePeriod ? `${bill.usagePeriod} · ${filteredItems.length}건` : `${filteredItems.length}건`;
        const bucket = getBucket(day);
        bucket.expense += totalAmount;
        bucket.unpaidExpense += statusMeta.pendingAmount;
        bucket.entries.push({
          id: `card-bill-${bill.withdrawalDate}-${bill.cardId}`,
          kind: 'cardBill',
          bill: filteredBill,
          title: `${bill.cardName} 결제대금`,
          subtitle: `${baseSubtitle}${progressLabel}`,
          amount: totalAmount
        });
        if (day > latestDay) latestDay = day;
      }
    }

    return { byDay: map, latestActiveDay: latestDay };
  }, [cardBillsQuery.data?.bills, daysInMonth, expensesQuery.data?.cards, expensesQuery.data?.expenses, incomesQuery.data?.incomes, monthPrefix, selectedOwnerMemberIds, viewMode]);

  const activeDay = selectedDay && selectedDay >= 1 && selectedDay <= daysInMonth ? selectedDay : isCurrentMonth ? today.day : latestActiveDay || 1;
  const activeBucket = byDay.get(activeDay);
  const queries = [expensesQuery, incomesQuery];
  const editorQueries = [assetStates, profiles, settings, months];
  const editorFailed = editorQueries.some((query) => query.isError && !query.data);
  const editorLoading = editorQueries.some((query) => query.isPending);
  const isLoading = queries.some((query) => query.isPending);
  const isError = queries.some((query) => query.isError && !query.data);
  const cells = useMemo(() => {
    const leading = Array.from({ length: firstWeekday }, (_, index) => ({ key: `empty-${index}`, day: null as number | null }));
    const days = Array.from({ length: daysInMonth }, (_, index) => ({ key: `day-${index + 1}`, day: index + 1 }));
    return [...leading, ...days];
  }, [daysInMonth, firstWeekday]);

  return (
    <>
      <ResponsiveOverlayHeader>
        <div className="flex items-center gap-2 pr-16">
          <ResponsiveOverlayTitle className="shrink-0">{periodMonth.month}월 수입·지출 캘린더</ResponsiveOverlayTitle>
          <Tabs
            value={viewMode}
            onValueChange={(next) => {
              if (next === 'transaction' || next === 'withdrawal') {
                setViewMode(next);
                setExpandedBillId(null);
              }
            }}
            className="w-auto shrink-0"
          >
            <TabsList aria-label="캘린더 기준 선택" className="h-auto p-0.5">
              <TabsTrigger value="transaction" className="px-2 py-0.5 text-xs">
                거래일
              </TabsTrigger>
              <TabsTrigger value="withdrawal" className="px-2 py-0.5 text-xs">
                출금일
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {viewMode === 'withdrawal' && cardBillsQuery.isFetching ? <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin text-muted-foreground" /> : null}
        </div>
        <ResponsiveOverlayDescription className="sr-only">
          {viewMode === 'transaction' ? '수입은 입금일, 지출은 거래일 기준' : '입금일·즉시 출금·신용카드 결제일 기준'}
        </ResponsiveOverlayDescription>
      </ResponsiveOverlayHeader>

      <ResponsiveOverlayBody className="gap-3.5">
        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 aria-hidden="true" className="size-5 animate-spin motion-reduce:animate-none" />
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center text-xs text-muted-foreground">
            <p>캘린더 데이터를 불러오지 못했어요.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                for (const query of queries) if (query.isError) void query.refetch();
              }}
            >
              재시도
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_19rem] lg:grid-cols-[minmax(0,1fr)_21rem]">
            <div className="min-w-0">
              <div className="mb-1 grid grid-cols-7 rounded-xl bg-muted/50 py-2 text-center text-xs font-semibold">
                {WEEKDAYS.map((label, index) => (
                  <span key={label} className={index === 0 ? 'text-expense' : index === 6 ? 'text-income' : 'text-muted-foreground'}>
                    {label}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 auto-rows-fr">
                {cells.map(({ day, key }) => {
                  if (day === null) return <div key={key} />;
                  const bucket = byDay.get(day);
                  const dateIso = `${monthPrefix}-${String(day).padStart(2, '0')}`;
                  const isHoliday = KOREAN_HOLIDAY_DATES.has(dateIso);
                  const isSelected = activeDay === day;
                  const isToday = isCurrentMonth && today.day === day;
                  const weekday = (firstWeekday + day - 1) % 7;

                  return (
                    <div key={key} className="py-0.5">
                      <button
                        type="button"
                        onClick={() => setSelectedDay(day)}
                        aria-pressed={isSelected}
                        aria-current={isToday ? 'date' : undefined}
                        aria-label={`${periodMonth.month}월 ${day}일, ${bucket ? `수입 ${formatWon(bucket.income)}, 지출 ${formatWon(bucket.expense)}` : '내역 없음'}`}
                        className={cn(
                          'flex h-full min-h-14 w-full cursor-pointer flex-col items-center rounded-xl py-1 tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-primary sm:min-h-16',
                          isSelected ? 'ring-1 ring-foreground/50 ring-inset shadow-xs' : 'hover:bg-muted/60'
                        )}
                      >
                        <span
                          className={cn(
                            'mb-1 inline-flex size-6 items-center justify-center rounded-full text-[13px]',
                            isToday
                              ? cn(
                                  'font-extrabold',
                                  isHoliday || weekday === 0
                                    ? 'bg-expense-solid text-expense-solid-foreground'
                                    : weekday === 6
                                      ? 'bg-income-solid text-income-solid-foreground'
                                      : 'bg-foreground text-background'
                                )
                              : cn(
                                  isSelected ? 'font-extrabold' : 'font-semibold',
                                  isHoliday
                                    ? 'text-expense'
                                    : day > elapsedDays && !bucket
                                      ? 'text-muted-foreground/70'
                                      : weekday === 0
                                        ? 'text-expense'
                                        : weekday === 6
                                          ? 'text-income'
                                          : 'text-foreground'
                                )
                          )}
                        >
                          {day}
                        </span>
                        <span className="flex h-[26px] flex-col items-center justify-start text-[10px] leading-[13px] font-semibold tracking-tight sm:h-[28px] sm:text-[11px] sm:leading-[14px]">
                          <span className="h-[13px] text-income sm:h-[14px]">{bucket?.income ? `+${formatCompactAmount(bucket.income)}` : ''}</span>
                          <span className="h-[13px] text-expense sm:h-[14px]">{bucket?.expense ? `−${formatCompactAmount(bucket.expense)}` : ''}</span>
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <section aria-label="선택한 날짜 내역" className="flex min-w-0 flex-col border-t border-border pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-4">
              <div aria-live="polite" className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-foreground">
                  {periodMonth.month}월 {activeDay}일 {WEEKDAYS[(firstWeekday + activeDay - 1) % 7]}요일
                </h3>
                <Badge variant="count" size="sm">
                  {activeBucket?.entries.length ?? 0}건
                </Badge>
              </div>
              <div className="mt-2 rounded-lg bg-muted/40 px-2.5 py-2 text-xs tabular-nums">
                <div className="flex flex-wrap justify-between gap-1 font-bold">
                  <span className="text-income">수입 {formatWon(activeBucket?.income ?? 0)}</span>
                  <span className="text-expense">
                    {viewMode === 'withdrawal' ? '출금' : '지출'} {formatWon(activeBucket?.expense ?? 0)}
                  </span>
                </div>
                {viewMode === 'withdrawal' &&
                activeBucket &&
                ((activeBucket.income > 0 && activeBucket.pendingIncome < activeBucket.income) ||
                  (activeBucket.expense > 0 && activeBucket.unpaidExpense < activeBucket.expense)) ? (
                  <div className="mt-1 space-y-0.5 border-t border-border/60 pt-1 text-[11px] font-medium text-muted-foreground">
                    {activeBucket.income > 0 && activeBucket.pendingIncome < activeBucket.income ? (
                      <div className="flex items-center justify-between">
                        <span>입금 예정 잔액</span>
                        <span>{formatWon(activeBucket.pendingIncome)}</span>
                      </div>
                    ) : null}
                    {activeBucket.expense > 0 && activeBucket.unpaidExpense < activeBucket.expense ? (
                      <div className="flex items-center justify-between">
                        <span>출금 예정 잔액</span>
                        <span>{formatWon(activeBucket.unpaidExpense)}</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
              {activeBucket && editorFailed ? (
                <div className="flex items-center justify-between gap-2 py-2 text-xs text-muted-foreground">
                  상세 정보를 불러오지 못했어요.
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      for (const query of editorQueries) if (query.isError) void query.refetch();
                    }}
                  >
                    재시도
                  </Button>
                </div>
              ) : null}
              <div className="mt-1 min-h-16 md:min-h-0 md:flex-[1_1_0px] md:overflow-y-auto">
                {activeBucket ? (
                  <ul key={`${viewMode}-${activeDay}`} className="divide-y divide-border/70">
                    {activeBucket.entries.map((entry) => {
                      if (entry.kind === 'cardBill') {
                        const expanded = expandedBillId === entry.id;
                        const statusMeta = getCardBillStatusMeta(entry.bill);
                        return (
                          <li key={entry.id}>
                            <button
                              type="button"
                              aria-expanded={expanded}
                              onClick={() => setExpandedBillId((prev) => (prev === entry.id ? null : entry.id))}
                              className="flex min-h-16 w-full cursor-pointer items-center gap-2 rounded-lg py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                            >
                              <span
                                className={cn(
                                  'inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-expense-tint text-expense',
                                  statusMeta.isAllPaid && 'opacity-55'
                                )}
                              >
                                <CreditCard aria-hidden="true" className="size-4" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className={cn('block truncate text-[13px] font-semibold', statusMeta.isAllPaid && 'text-foreground/60')}>{entry.title}</span>
                                {entry.subtitle ? <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{entry.subtitle}</span> : null}
                              </span>
                              <span className={cn('shrink-0 text-[13px] font-bold text-expense tabular-nums', statusMeta.isAllPaid && 'opacity-55')}>
                                {formatSignedWon(-entry.amount)}
                              </span>
                              <PaymentStatusChip tone={statusMeta.tone} label={statusMeta.label} className="size-4 [&_svg]:size-2.5" />
                              <ChevronDown aria-hidden="true" className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-180')} />
                            </button>
                            {expanded ? (
                              <ul className="mb-2 ml-9 space-y-1.5 rounded-lg bg-muted/40 px-2.5 py-2 text-[11px]">
                                {entry.bill.items.map((item) => {
                                  const isItemPaid = item.status === 'paid';
                                  return (
                                    <li key={item.id} className="flex items-center justify-between gap-2">
                                      <span className="min-w-0 truncate text-muted-foreground">
                                        <span className="mr-1 tabular-nums">{item.transactionDate.slice(5).replace('-', '.')}</span>
                                        <span className={isItemPaid ? 'text-foreground/60' : 'text-foreground'}>{item.merchant}</span>
                                        {item.installmentNo ? <span className="ml-1 text-muted-foreground">({item.installmentNo}회차)</span> : null}
                                      </span>
                                      <span className="flex shrink-0 items-center gap-1.5">
                                        <span className={cn('font-semibold text-foreground tabular-nums', isItemPaid && 'opacity-60')}>
                                          {formatWon(item.amount)}
                                        </span>
                                        <PaymentStatusChip
                                          tone={EXPENSE_STATUS_CHIP_TONE[item.status]}
                                          label={EXPENSE_PAYMENT_STATUS_LABELS[item.status]}
                                          className="size-3.5 [&_svg]:size-2"
                                        />
                                      </span>
                                    </li>
                                  );
                                })}
                              </ul>
                            ) : null}
                          </li>
                        );
                      }

                      const isIncome = entry.kind === 'income';
                      const isSettledInWithdrawal =
                        viewMode === 'withdrawal' && (isIncome ? entry.record.status === 'received' : entry.record.status === 'paid');
                      const chipTone: PaymentStatusChipTone = isIncome
                        ? entry.record.status === 'received'
                          ? 'done'
                          : 'scheduled'
                        : EXPENSE_STATUS_CHIP_TONE[entry.record.status];
                      const chipLabel = isIncome ? INCOME_STATUS_LABELS[entry.record.status] : EXPENSE_PAYMENT_STATUS_LABELS[entry.record.status];
                      return (
                        <li key={entry.id}>
                          <button
                            type="button"
                            aria-haspopup="dialog"
                            disabled={editorLoading || editorFailed}
                            onClick={() => (entry.kind === 'income' ? incomeEditor.openEdit(entry.record) : expenseEditor.openEdit(entry.record))}
                            className="flex min-h-16 w-full cursor-pointer disabled:cursor-default items-center gap-2 rounded-lg py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                          >
                            <span
                              className={cn(
                                'inline-flex size-7 shrink-0 items-center justify-center rounded-lg',
                                isIncome ? 'bg-income-tint text-income' : 'bg-expense-tint text-expense',
                                isSettledInWithdrawal && 'opacity-55'
                              )}
                            >
                              {isIncome ? <ArrowDownLeft aria-hidden="true" className="size-4" /> : <ArrowUpRight aria-hidden="true" className="size-4" />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className={cn('block truncate text-[13px] font-semibold', isSettledInWithdrawal && 'text-foreground/60')}>{entry.title}</span>
                              {entry.subtitle ? <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{entry.subtitle}</span> : null}
                            </span>
                            <span
                              className={cn(
                                'shrink-0 text-[13px] font-bold tabular-nums',
                                isIncome ? 'text-income' : 'text-expense',
                                isSettledInWithdrawal && 'opacity-55'
                              )}
                            >
                              {formatSignedWon(isIncome ? entry.amount : -entry.amount)}
                            </span>
                            <PaymentStatusChip tone={chipTone} label={chipLabel} className="size-4 [&_svg]:size-2.5" />
                            {editorLoading ? (
                              <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                            ) : (
                              !editorFailed && <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="flex min-h-16 flex-col items-center justify-center gap-2 text-xs text-muted-foreground md:h-full md:min-h-0">
                    <CalendarDays aria-hidden="true" className="size-6 text-muted-foreground/60" />
                    <p>이날은 수입·지출 내역이 없어요.</p>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </ResponsiveOverlayBody>
      {incomeEditor.overlays}
      {expenseEditor.overlays}
    </>
  );
};
