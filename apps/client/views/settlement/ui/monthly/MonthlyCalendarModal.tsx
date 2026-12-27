'use client';

import { getKstDateParts } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  type PeriodMonthValue
} from '@repo/ui-composition';
import { Badge, Button, cn } from '@repo/ui-core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, CalendarDays, ChevronRight, Leaf, Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { MonthlySettlementAction } from './MonthlySettlementAction';

import { useAssetStates } from '@/entities/asset';
import { ledgerMonthKeysQueryOptions, ledgerSettingsQueryOptions, useLedgerMemberProfiles } from '@/entities/ledger';
import { monthlyExpensesQueryOptions, useExpenseEditorController } from '@/features/ledger-expense';
import { monthlyFundsQueryOptions } from '@/features/ledger-funds';
import { monthlyIncomesQueryOptions, netIncomeRecord } from '@/features/ledger-income';
import { formatSignedWon, formatWon } from '@/shared/lib';
import type { ExpenseOccurrenceRecordDto, IncomeRecordDto } from '@/shared/types';
import { useIncomeEditorController } from '@/widgets/income-editor';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

type DayEntry =
  | { id: string; kind: 'income'; record: IncomeRecordDto; title: string; subtitle: string; amount: number; statusLabel: string }
  | { id: string; kind: 'expense'; record: ExpenseOccurrenceRecordDto; title: string; subtitle: string; amount: number; statusLabel: string };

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

const incomeStatusLabel = (status: IncomeRecordDto['status']) => (status === 'received' ? '입금 완료' : '입금 예정');
const expenseStatusLabel = (status: ExpenseOccurrenceRecordDto['status']) => (status === 'paid' ? '납부 완료' : status === 'pending' ? '납부 대기' : '납부 준비');

type CalendarProps = { ledgerId: string; periodMonth: PeriodMonthValue; selectedOwnerMemberIds: ReadonlySet<string> | null };

/** 월별 결산에서 거래일 기준 일자별 수입·지출 흐름을 확인하는 모달. */
export const MonthlyCalendarModal = (props: CalendarProps) => {
  const { periodMonth } = props;
  const [open, setOpen] = useState(false);
  return (
    <>
      <MonthlySettlementAction action="calendar" month={periodMonth.month} onClick={() => setOpen(true)} />

      <ResponsiveOverlay open={open} onOpenChange={setOpen}>
        <ResponsiveOverlayContent size="xl">
          <CalendarContent {...props} />
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    </>
  );
};

const CalendarContent = ({ ledgerId, periodMonth, selectedOwnerMemberIds }: CalendarProps) => {
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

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
    const map = new Map<number, { income: number; expense: number; entries: DayEntry[] }>();
    let latestDay = 0;

    const getBucket = (day: number) => {
      let bucket = map.get(day);
      if (!bucket) {
        bucket = { income: 0, expense: 0, entries: [] };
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
      bucket.entries.push({
        id: `income-${record.id}`,
        kind: 'income',
        record,
        title: record.title || record.payer || '수입',
        subtitle: record.payer && record.payer !== record.title ? record.payer : incomeStatusLabel(record.status),
        amount,
        statusLabel: incomeStatusLabel(record.status)
      });
      if (day > latestDay) latestDay = day;
    }

    for (const record of expensesQuery.data?.expenses ?? []) {
      if (selectedOwnerMemberIds && !selectedOwnerMemberIds.has(record.userMemberId)) continue;
      const dateStr = record.transactionDate;
      if (!dateStr?.startsWith(`${monthPrefix}-`)) continue;
      const day = Number(dateStr.slice(8, 10));
      if (!Number.isInteger(day) || day < 1 || day > daysInMonth) continue;
      const amount = expenseNetAmount(record);
      const bucket = getBucket(day);
      bucket.expense += amount;
      bucket.entries.push({
        id: `expense-${record.id}`,
        kind: 'expense',
        record,
        title: record.merchant || record.memo || '지출',
        subtitle: record.memo && record.memo !== record.merchant ? record.memo : expenseStatusLabel(record.status),
        amount,
        statusLabel: expenseStatusLabel(record.status)
      });
      if (day > latestDay) latestDay = day;
    }

    return { byDay: map, latestActiveDay: latestDay };
  }, [daysInMonth, expensesQuery.data?.expenses, incomesQuery.data?.incomes, monthPrefix, selectedOwnerMemberIds]);

  const activeDay = selectedDay && selectedDay >= 1 && selectedDay <= daysInMonth ? selectedDay : isCurrentMonth ? today.day : latestActiveDay || 1;
  const activeBucket = byDay.get(activeDay);
  const EmptyIcon = activeDay <= elapsedDays ? Leaf : CalendarDays;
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
        <ResponsiveOverlayTitle>{periodMonth.month}월 수입·지출 캘린더</ResponsiveOverlayTitle>
        <ResponsiveOverlayDescription className="flex flex-wrap items-center gap-x-3">
          <span>수입은 입금일, 지출은 거래일 기준</span>
          {elapsedDays > 0 && (
            <span className="inline-flex items-center gap-1 text-positive">
              <Leaf aria-hidden="true" className="size-3.5" />
              무지출
            </span>
          )}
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
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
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
                  const isNoSpend = day <= elapsedDays && !bucket?.expense;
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
                        aria-label={`${periodMonth.month}월 ${day}일, ${bucket ? `수입 ${formatWon(bucket.income)}, 지출 ${formatWon(bucket.expense)}` : '내역 없음'}${isNoSpend ? ', 무지출' : ''}`}
                        className={cn(
                          'flex h-full min-h-14 w-full cursor-pointer flex-col items-center rounded-xl py-1 tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-primary sm:min-h-16',
                          isSelected ? 'ring-1 ring-foreground/50 ring-inset shadow-xs' : 'hover:bg-muted/60'
                        )}
                      >
                        <span
                          className={cn(
                            'relative mb-1 inline-flex h-5 items-center justify-center text-[13px]',
                            isSelected ? 'font-extrabold' : 'font-semibold',
                            day > elapsedDays && !bucket ? 'text-muted-foreground/70' : weekday === 0 ? 'text-expense' : weekday === 6 ? 'text-income' : 'text-foreground'
                          )}
                        >
                          {day}
                          {isToday && <span aria-hidden="true" className="absolute top-0.5 -right-1.5 size-1 rounded-full bg-foreground" />}
                        </span>
                        <span className="flex flex-col items-center text-[10px] leading-[1.3] font-semibold tracking-tight sm:text-[11px]">
                          {!!bucket?.income && <span className="text-income">+{formatCompactAmount(bucket.income)}</span>}
                          {isNoSpend && <Leaf aria-hidden="true" className="size-3.5 fill-positive/15 text-positive" />}
                          {!!bucket?.expense && <span className="text-expense">−{formatCompactAmount(bucket.expense)}</span>}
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
              {activeBucket ? (
                <>
                  <div className="mt-2 flex flex-wrap justify-between gap-1 rounded-lg bg-muted/40 px-2.5 py-2 text-xs font-bold tabular-nums">
                    <span className="text-income">수입 {formatWon(activeBucket.income)}</span>
                    <span className="text-expense">지출 {formatWon(activeBucket.expense)}</span>
                  </div>
                  {editorFailed && (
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
                  )}
                  <ul key={activeDay} className="mt-1 divide-y divide-border/70 md:flex-[1_1_0px] md:overflow-y-auto">
                    {activeBucket.entries.map((entry) => {
                      const isIncome = entry.kind === 'income';
                      return (
                        <li key={entry.id}>
                          <button
                            type="button"
                            aria-haspopup="dialog"
                            disabled={editorLoading || editorFailed}
                            onClick={() => (entry.kind === 'income' ? incomeEditor.openEdit(entry.record) : expenseEditor.openEdit(entry.record))}
                            className="flex w-full cursor-pointer disabled:cursor-default items-center gap-2 rounded-lg text-left py-3 transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                          >
                            <span className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-lg', isIncome ? 'bg-income-tint text-income' : 'bg-expense-tint text-expense')}>
                              {isIncome ? <ArrowDownLeft aria-hidden="true" className="size-4" /> : <ArrowUpRight aria-hidden="true" className="size-4" />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center justify-between gap-1 text-[13px] font-semibold">
                                <span className="truncate">{entry.title}</span>
                                <span className={cn('shrink-0 font-bold tabular-nums', isIncome ? 'text-income' : 'text-expense')}>{formatSignedWon(isIncome ? entry.amount : -entry.amount)}</span>
                              </span>
                              <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                                {entry.statusLabel}
                                {entry.subtitle !== entry.statusLabel && ` · ${entry.subtitle}`}
                              </span>
                            </span>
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
                </>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                  <EmptyIcon aria-hidden="true" className={cn('size-6', activeDay <= elapsedDays ? 'text-positive' : 'text-muted-foreground/60')} />
                  <p>이날은 수입·지출 내역이 없어요.</p>
                </div>
              )}
            </section>
          </div>
        )}
      </ResponsiveOverlayBody>
      {incomeEditor.overlays}
      {expenseEditor.overlays}
    </>
  );
};
