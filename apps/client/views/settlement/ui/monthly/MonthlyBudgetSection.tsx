'use client';

import { CATEGORY_NATURE_LABELS, getKstDateParts } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  type PeriodMonthValue
} from '@repo/ui-composition';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, ProgressBar, Tabs, TabsList, TabsTrigger, cn } from '@repo/ui-core';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, ChevronDown, ChevronRight, LayoutGrid, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useMemo, useState, type CSSProperties, type ReactNode } from 'react';

import type { CategoryBudgetItem, SettlementDailyPoint } from '../../model/monthly-settlement-data';
import { AnimatedCollapse } from '../shared/AnimatedCollapse';

import { CategoryIconChip, getCategoryColorValue } from '@/features/ledger-budget';
import { monthlyExpensesQueryOptions } from '@/features/ledger-expense';
import { formatChartWon, formatSignedWon, formatWon } from '@/shared/lib';

const tableWon = (amount: number) => formatWon(amount);

export const MonthlyBudgetSection = ({
  ledgerId,
  plannedSpent,
  periodMonth,
  previousMonth,
  budgetNatureFilter,
  onChangeBudgetNatureFilter,
  sectionCategoryBudgets,
  isAllOwners,
  hasSelectedOwners,
  selectedOwnerSummary,
  selectedOwnerMemberIds,
  filteredPrevExpenseTotal,
  dailyCumulativeCurrent,
  dailyCumulativePrevious,
  referenceDay,
  initialCarryoverAction
}: {
  ledgerId: string;
  plannedSpent: number;
  periodMonth: PeriodMonthValue;
  previousMonth: PeriodMonthValue;
  budgetNatureFilter: 'all' | 'consumption' | 'saving';
  onChangeBudgetNatureFilter: (next: 'all' | 'consumption' | 'saving') => void;
  sectionCategoryBudgets: CategoryBudgetItem[];
  isAllOwners: boolean;
  hasSelectedOwners: boolean;
  selectedOwnerSummary: string;
  selectedOwnerMemberIds: ReadonlySet<string>;
  filteredPrevExpenseTotal: number;
  dailyCumulativeCurrent: SettlementDailyPoint[];
  dailyCumulativePrevious: SettlementDailyPoint[];
  referenceDay: number;
  initialCarryoverAction?: ReactNode;
}) => {
  const [plannedModalOpen, setPlannedModalOpen] = useState(false);
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<string[]>([]);

  const needsPlannedQuery = plannedSpent > 0 && isAllOwners;
  const plannedExpensesQuery = useQuery({
    ...monthlyExpensesQueryOptions(ledgerId, periodMonth.year, periodMonth.month),
    enabled: (plannedModalOpen || categoriesModalOpen || needsPlannedQuery) && Boolean(ledgerId)
  });

  const categoryExpensesById = useMemo(() => {
    const map = new Map<string, Array<{ id: string; dateLabel: string; merchant: string; memo: string | null; amount: number }>>();
    const data = plannedExpensesQuery.data;
    if (!data) return map;
    for (const item of data.expenses) {
      if (!isAllOwners && !selectedOwnerMemberIds.has(item.userMemberId)) continue;
      const dateLabel = item.transactionDate.length >= 10 ? `${item.transactionDate.slice(5, 7)}.${item.transactionDate.slice(8, 10)}` : '—';
      for (const split of item.splits) {
        const gross = Number(split.grossAmount) || 0;
        const discount = Number(split.discountAmount) || 0;
        const fee = Number(split.feeAmount) || 0;
        const receivable = Number(split.receivableShare) || 0;
        const amount = gross - discount + fee - receivable;
        const bucket = map.get(split.categoryId) ?? [];
        bucket.push({
          id: `${item.id}:${split.id}`,
          dateLabel,
          merchant: item.merchant || item.memo || '지출',
          memo: item.memo && item.memo !== item.merchant ? item.memo : null,
          amount
        });
        map.set(split.categoryId, bucket);
      }
    }
    for (const [categoryId, rows] of map.entries()) {
      map.set(
        categoryId,
        rows.sort((a, b) => b.amount - a.amount)
      );
    }
    return map;
  }, [isAllOwners, plannedExpensesQuery.data, selectedOwnerMemberIds]);

  const toggleCategoryExpand = (categoryId: string) => {
    setExpandedCategoryIds((current) => (current.includes(categoryId) ? current.filter((id) => id !== categoryId) : [...current, categoryId]));
  };

  const renderCategoryExpenseList = (categoryId: string) => {
    if (plannedExpensesQuery.isPending) {
      return (
        <div className="flex items-center justify-center py-4 text-muted-foreground">
          <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
        </div>
      );
    }
    if (plannedExpensesQuery.isError) {
      return <p className="py-3 text-center text-xs text-muted-foreground">지출 내역을 불러오지 못했어요.</p>;
    }
    const rows = categoryExpensesById.get(categoryId) ?? [];
    if (rows.length === 0) {
      return <p className="py-3 text-center text-xs text-muted-foreground">이 분류에 기록된 지출 내역이 없어요.</p>;
    }
    return (
      <div className="overflow-hidden rounded-lg border border-border/80 bg-background/70">
        <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-2 border-b border-border/70 bg-muted/40 px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
          <span>날짜</span>
          <span>내용</span>
          <span className="text-right">금액</span>
        </div>
        <ul className="divide-y divide-border/70">
          {rows.map((row) => (
            <li key={row.id} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 text-xs">
              <span className="font-semibold text-muted-foreground tabular-nums">{row.dateLabel}</span>
              <div className="min-w-0">
                <p className="truncate font-semibold text-foreground">{row.merchant}</p>
                {row.memo ? <p className="truncate text-[11px] text-muted-foreground">{row.memo}</p> : null}
              </div>
              <span className="text-right font-bold text-expense tabular-nums whitespace-nowrap">{tableWon(row.amount)}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  const todayKst = getKstDateParts();
  const todayKey = `${todayKst.year}-${String(todayKst.month).padStart(2, '0')}-${String(todayKst.day).padStart(2, '0')}`;
  const periodMonthKey = `${periodMonth.year}-${String(periodMonth.month).padStart(2, '0')}`;

  const plannedExpenseItems = useMemo(() => {
    const data = plannedExpensesQuery.data;
    if (!data) return [];
    const categoryById = new Map(data.categories.map((cat) => [cat.id, cat]));
    const cardById = new Map(data.cards.map((card) => [card.id, card.displayName]));
    const accountById = new Map(data.accounts.map((acc) => [acc.id, acc.name]));
    return data.expenses
      .filter((item) => item.transactionDate > todayKey)
      .sort((a, b) => a.transactionDate.localeCompare(b.transactionDate))
      .flatMap((item) => {
        const payable = Number(item.payableAmount) || 0;
        const recovery = item.recoveries.reduce((sum, rec) => sum + (Number(rec.targetAmount) || 0), 0);
        const livingAmount = payable - recovery;
        let amount = livingAmount;
        if (budgetNatureFilter !== 'all') {
          const wantSavings = budgetNatureFilter === 'saving';
          const matchedSplitNet = item.splits.reduce((sum, split) => {
            const isSaving = Boolean(categoryById.get(split.categoryId)?.isSavings);
            if (isSaving !== wantSavings) return sum;
            return sum + ((Number(split.grossAmount) || 0) - (Number(split.discountAmount) || 0) + (Number(split.feeAmount) || 0));
          }, 0);
          if (matchedSplitNet <= 0 || livingAmount <= 0) return [];
          amount = recovery > 0 && payable > 0 ? Math.min(livingAmount, Math.round((matchedSplitNet * livingAmount) / payable)) : Math.min(livingAmount, matchedSplitNet);
          if (amount <= 0) return [];
        }
        const method = item.cardId ? (cardById.get(item.cardId) ?? '카드') : item.assetId ? (accountById.get(item.assetId) ?? '계좌') : '결제 수단';
        return [
          {
            id: item.id,
            dateLabel: `${item.transactionDate.slice(5, 7)}.${item.transactionDate.slice(8, 10)}`,
            merchant: item.merchant,
            method,
            livingAmount: amount
          }
        ];
      });
  }, [plannedExpensesQuery.data, todayKey, budgetNatureFilter]);

  const filteredPlannedSpent = useMemo(() => plannedExpenseItems.reduce((sum, item) => sum + item.livingAmount, 0), [plannedExpenseItems]);
  const displayedPlannedSpent = budgetNatureFilter === 'all' ? plannedSpent : filteredPlannedSpent;
  const showPlannedTile = isAllOwners && plannedSpent > 0 && (budgetNatureFilter === 'all' || plannedExpensesQuery.isPending || filteredPlannedSpent > 0);
  const plannedFilterLabel = budgetNatureFilter === 'consumption' ? '소비성 ' : budgetNatureFilter === 'saving' ? '저축성 ' : '';

  const sectionTotals = sectionCategoryBudgets.reduce(
    (acc, item) => ({
      budget: acc.budget + item.budget,
      carryOver: acc.carryOver + item.carryOver,
      spent: acc.spent + item.spent,
      filteredSpent: acc.filteredSpent + item.filteredSpent
    }),
    { budget: 0, carryOver: 0, spent: 0, filteredSpent: 0 }
  );
  const sectionRemainingTotal = sectionTotals.budget + sectionTotals.carryOver - sectionTotals.spent;
  const sectionTotalAvailable = sectionTotals.budget + sectionTotals.carryOver;
  const sectionTotalUsage = sectionTotalAvailable > 0 ? Math.round((sectionTotals.spent / sectionTotalAvailable) * 100) : null;
  const sectionExceededCategories = sectionCategoryBudgets.filter((item) => item.spent > item.budget + item.carryOver).length;
  const sortedSectionCategoryBudgets = useMemo(() => {
    if (!isAllOwners) return sectionCategoryBudgets;
    return [...sectionCategoryBudgets].sort((a, b) => {
      const aOver = a.spent > a.budget + a.carryOver ? 1 : 0;
      const bOver = b.spent > b.budget + b.carryOver ? 1 : 0;
      return bOver - aOver;
    });
  }, [isAllOwners, sectionCategoryBudgets]);

  const currMonthLastDay = new Date(periodMonth.year, periodMonth.month, 0).getDate();
  const prevMonthLastDay = new Date(previousMonth.year, previousMonth.month, 0).getDate();
  const isFutureMonth = referenceDay === 0;
  const prevReferenceDay = isFutureMonth ? prevMonthLastDay : referenceDay >= currMonthLastDay ? prevMonthLastDay : Math.min(referenceDay, prevMonthLastDay);
  const isMonthEndComparison = !isFutureMonth && (referenceDay >= currMonthLastDay || prevReferenceDay >= prevMonthLastDay);

  const pickPointAmount = (pt: SettlementDailyPoint) => (budgetNatureFilter === 'consumption' ? pt.consumptionAmount : budgetNatureFilter === 'saving' ? pt.savingAmount : pt.amount);
  const filteredCurrSeries = dailyCumulativeCurrent.map((pt) => ({ day: pt.day, amount: pickPointAmount(pt) }));
  const filteredPrevSeries = dailyCumulativePrevious.map((pt) => ({ day: pt.day, amount: pickPointAmount(pt) }));
  const activeCurrSeries = filteredCurrSeries.some((pt) => pt.amount !== 0) ? filteredCurrSeries : [];
  const activePrevSeries = filteredPrevSeries.some((pt) => pt.amount !== 0) ? filteredPrevSeries : [];

  const confirmedCurrSeries = isFutureMonth ? [] : activeCurrSeries.filter((pt) => pt.day <= referenceDay);
  const refAmount = confirmedCurrSeries[confirmedCurrSeries.length - 1]?.amount ?? 0;
  let lastPlannedDay = referenceDay;
  if (referenceDay < currMonthLastDay) {
    let prevAmt = refAmount;
    for (const pt of activeCurrSeries) {
      if (pt.day <= referenceDay) continue;
      if (pt.amount !== prevAmt) {
        lastPlannedDay = pt.day;
        prevAmt = pt.amount;
      }
    }
  }
  const plannedCurrSeries = lastPlannedDay > referenceDay ? activeCurrSeries.filter((pt) => pt.day >= (isFutureMonth ? 1 : referenceDay) && pt.day <= lastPlannedDay) : [];
  const hasPlannedSeries = plannedCurrSeries.length > (isFutureMonth ? 0 : 1);

  const prevCompareAmount =
    activePrevSeries.length > 0 ? (activePrevSeries.find((pt) => pt.day === prevReferenceDay)?.amount ?? activePrevSeries[activePrevSeries.length - 1]?.amount ?? 0) : filteredPrevExpenseTotal;
  const currCompareAmount = !isMonthEndComparison && confirmedCurrSeries.length > 0 ? refAmount : sectionTotals.filteredSpent;
  const expenseSameDayDiff = !isFutureMonth && activePrevSeries.length > 0 && sectionTotals.filteredSpent !== 0 ? currCompareAmount - prevCompareAmount : null;

  const lineAmounts = [...activePrevSeries, ...confirmedCurrSeries, ...plannedCurrSeries].map((point) => point.amount);
  const minLineVal = Math.min(0, ...lineAmounts);
  const maxLineVal = Math.max(0, ...lineAmounts);
  const lineRange = maxLineVal - minLineVal || 1;
  const padTop = 18;
  const padBottom = 10;
  const plotH = 100 - padTop - padBottom;
  const toXPct = (day: number) => 2 + ((day - 1) / Math.max(1, currMonthLastDay - 1)) * 96;
  const toX = (day: number) => toXPct(day) * 12;
  const toY = (val: number) => padTop + plotH - ((val - minLineVal) / lineRange) * plotH;
  const zeroLineY = toY(0);

  const prevPoints = activePrevSeries.map((pt) => ({
    day: pt.day,
    amount: pt.amount,
    x: toX(Math.min(pt.day, currMonthLastDay)),
    xPct: toXPct(Math.min(pt.day, currMonthLastDay)),
    y: toY(pt.amount)
  }));
  const currPoints = confirmedCurrSeries.map((pt) => ({
    day: pt.day,
    amount: pt.amount,
    x: toX(pt.day),
    xPct: toXPct(pt.day),
    y: toY(pt.amount)
  }));
  const plannedPoints = plannedCurrSeries.map((pt) => ({
    day: pt.day,
    amount: pt.amount,
    x: toX(pt.day),
    xPct: toXPct(pt.day),
    y: toY(pt.amount)
  }));
  const lastCurr = currPoints[currPoints.length - 1];
  const lastPlanned = hasPlannedSeries ? plannedPoints[plannedPoints.length - 1] : undefined;
  const showLastCurrLabel = Boolean(lastCurr && (!lastPlanned || lastPlanned.xPct - lastCurr.xPct >= 14));
  const lastPrev = prevPoints[prevPoints.length - 1];
  const prevRefPoint = !isFutureMonth && !isMonthEndComparison ? prevPoints.find((p) => p.day === prevReferenceDay) : undefined;
  const prevComparePoint = prevRefPoint ?? lastPrev;
  const pointAlignClass = (xPct: number) => (xPct > 88 ? '-translate-x-full' : xPct < 12 ? 'translate-x-0' : '-translate-x-1/2');
  const tickClassForDay = (day: number) => {
    if (day === 1 || day === currMonthLastDay) return 'inline';
    const nearEnd = day >= currMonthLastDay - 1;
    const onMobile = day === 15;
    const onSm = !nearEnd && day % 5 === 0;
    const onMd = !nearEnd && (day - 1) % 3 === 0;
    const onLg = !nearEnd && day % 2 === 1;
    return cn(onMobile ? 'inline' : 'hidden', onSm ? 'sm:inline' : 'sm:hidden', onMd ? 'md:inline' : 'md:hidden', onLg ? 'lg:inline' : 'lg:hidden', 'xl:inline');
  };
  const dotVisibleClass = (day: number, isEnd: boolean) => {
    if (isEnd || day === 1 || day === currMonthLastDay) return 'block';
    const nearEnd = day >= currMonthLastDay - 1;
    const onMobile = day === 15;
    const onSm = !nearEnd && day % 5 === 0;
    const onMd = !nearEnd && (day - 1) % 3 === 0;
    const onLg = !nearEnd && day % 2 === 1;
    return cn(onMobile ? 'block' : 'hidden', onSm ? 'sm:block' : 'sm:hidden', onMd ? 'md:block' : 'md:hidden', onLg ? 'lg:block' : 'lg:hidden', 'xl:block');
  };

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <CardTitle className="order-1">예산 · 지출</CardTitle>
          <div className="order-3 w-full sm:order-2 sm:w-auto">
            <Tabs variant="segment" value={budgetNatureFilter} onValueChange={(value) => onChangeBudgetNatureFilter(value as 'all' | 'consumption' | 'saving')} className="w-full sm:w-auto">
              <TabsList
                aria-label="분류 유형 필터"
                indicatorClassName="rounded-full"
                className="grid min-h-0 w-full grid-cols-3 gap-0 rounded-full bg-muted p-0.5 text-xs font-semibold sm:inline-flex sm:w-auto sm:items-center sm:text-[11px]"
              >
                {(
                  [
                    { id: 'all', label: '전체' },
                    { id: 'consumption', label: CATEGORY_NATURE_LABELS.consumption },
                    { id: 'saving', label: CATEGORY_NATURE_LABELS.saving_investment }
                  ] as const
                ).map((tab) => (
                  <TabsTrigger
                    key={tab.id}
                    value={tab.id}
                    className="min-h-8 rounded-full px-3 py-0.5 text-xs text-muted-foreground hover:text-foreground data-[state=active]:text-foreground sm:min-h-0 sm:text-[11px]"
                  >
                    {tab.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
          {initialCarryoverAction ? <div className="order-2 ml-auto flex flex-wrap items-center justify-end gap-2 sm:order-3">{initialCarryoverAction}</div> : null}
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col">
        <div className="flex flex-1 flex-col">
          <div>
            {currPoints.length > 0 || plannedPoints.length > 0 ? (
              <div className="mb-4 border-b border-border pb-4">
                {expenseSameDayDiff !== null && prevPoints.length > 0 ? (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-lg bg-muted/40 px-3 py-2 text-xs tabular-nums">
                    <span className="font-medium text-muted-foreground">
                      {isMonthEndComparison ? `${previousMonth.month}월 전체 대비` : `전월 동기(${previousMonth.month}.1~${prevReferenceDay}) 대비`}
                    </span>
                    <span className={cn('font-extrabold', expenseSameDayDiff < 0 ? 'text-positive' : expenseSameDayDiff > 0 ? 'text-expense' : 'text-foreground')}>
                      {expenseSameDayDiff === 0 ? '동일' : formatSignedWon(expenseSameDayDiff)}
                    </span>
                  </div>
                ) : null}
                <div className="mt-2">
                  <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                    {prevPoints.length > 0 ? (
                      <span className="inline-flex items-center gap-1">
                        <span aria-hidden="true" className="inline-block h-0.5 w-3 border-t border-dashed border-muted-foreground/70" />
                        {previousMonth.month}월 누적{lastPrev ? ` (${formatChartWon(lastPrev.amount)})` : ''}
                      </span>
                    ) : null}
                    {currPoints.length > 0 ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-expense">
                        <span aria-hidden="true" className="inline-block size-2 rounded-full bg-expense" />
                        {periodMonth.month}월 {hasPlannedSeries ? '확정' : '누적'}
                        {!isMonthEndComparison ? ` (~${referenceDay}일)` : ''}
                      </span>
                    ) : null}
                    {lastPlanned ? (
                      <span className="inline-flex items-center gap-1 font-medium text-expense/80">
                        <span aria-hidden="true" className="inline-block h-0.5 w-3 border-t-2 border-dashed border-expense/65" />
                        {isFutureMonth ? `${periodMonth.month}월 예정` : '예정 포함'} (~{lastPlanned.day}일)
                      </span>
                    ) : null}
                  </div>
                  <div className="relative h-24 w-full md:h-28" role="img" aria-label={prevPoints.length > 0 ? '전월 대비 누적 지출 추이 그래프' : '이번 달 누적 지출 추이 그래프'}>
                    <svg viewBox="0 0 1200 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
                      <defs>
                        <linearGradient id="monthly-expense-area-grad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="hsl(var(--expense))" stopOpacity="0.24" />
                          <stop offset="100%" stopColor="hsl(var(--expense))" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      <line x1="0" y1={padTop + plotH / 2} x2="1200" y2={padTop + plotH / 2} stroke="hsl(var(--border))" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
                      <line x1="0" y1={zeroLineY} x2="1200" y2={zeroLineY} stroke="hsl(var(--border-strong))" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                      {currPoints.length > 1 ? (
                        <polygon
                          fill="url(#monthly-expense-area-grad)"
                          points={`${currPoints[0]!.x.toFixed(1)},${zeroLineY.toFixed(1)} ${currPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} ${currPoints[currPoints.length - 1]!.x.toFixed(1)},${zeroLineY.toFixed(1)}`}
                        />
                      ) : null}
                      {prevPoints.length > 0 ? (
                        <polyline
                          fill="none"
                          stroke="hsl(var(--muted-foreground) / 0.5)"
                          strokeWidth="2"
                          strokeDasharray="5 4"
                          vectorEffect="non-scaling-stroke"
                          points={prevPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                        />
                      ) : null}
                      {plannedPoints.length > 1 ? (
                        <polyline
                          fill="none"
                          stroke="hsl(var(--expense) / 0.65)"
                          strokeWidth="2"
                          strokeDasharray="4 3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                          points={plannedPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                        />
                      ) : null}
                      {currPoints.length > 1 ? (
                        <polyline
                          fill="none"
                          stroke="hsl(var(--expense))"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                          points={currPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                        />
                      ) : null}
                    </svg>
                    {prevPoints.length > 0
                      ? prevPoints.map((p) => {
                          const isRef = Boolean(prevRefPoint && p.day === prevRefPoint.day);
                          const isLast = p.day === prevMonthLastDay;
                          return (
                            <span
                              key={`prev-${p.day}`}
                              aria-hidden="true"
                              className={cn(
                                'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full',
                                isRef ? 'size-2 bg-muted-foreground' : 'size-1.5 bg-muted-foreground/55',
                                dotVisibleClass(p.day, isLast || isRef)
                              )}
                              style={{ left: `${p.xPct}%`, top: `${p.y}%` }}
                            />
                          );
                        })
                      : null}
                    {currPoints.map((p) => {
                      const isLast = Boolean(lastCurr && p.day === lastCurr.day);
                      return (
                        <span
                          key={`curr-${p.day}`}
                          aria-hidden="true"
                          className={cn(
                            'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-expense',
                            isLast ? 'size-2.5 bg-expense' : 'size-1.5 bg-card',
                            dotVisibleClass(p.day, isLast)
                          )}
                          style={{ left: `${p.xPct}%`, top: `${p.y}%` }}
                        />
                      );
                    })}
                    {hasPlannedSeries
                      ? (isFutureMonth ? plannedPoints : plannedPoints.slice(1)).map((p) => {
                          const isLast = Boolean(lastPlanned && p.day === lastPlanned.day);
                          return (
                            <span
                              key={`planned-${p.day}`}
                              aria-hidden="true"
                              className={cn(
                                'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-card',
                                isLast ? 'size-2.5 border-2 border-expense' : 'size-1.5 border-[1.5px] border-expense/65',
                                dotVisibleClass(p.day, isLast)
                              )}
                              style={{ left: `${p.xPct}%`, top: `${p.y}%` }}
                            />
                          );
                        })
                      : null}
                    {showLastCurrLabel && lastCurr ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          'pointer-events-none absolute -mt-1.5 -translate-y-full rounded bg-card/85 px-1 text-[10px] leading-tight font-bold whitespace-nowrap text-expense tabular-nums',
                          pointAlignClass(lastCurr.xPct)
                        )}
                        style={{ left: `${lastCurr.xPct}%`, top: `${lastCurr.y}%` }}
                      >
                        {formatChartWon(lastCurr.amount)}
                      </span>
                    ) : null}
                    {lastPlanned ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          'pointer-events-none absolute -mt-1.5 -translate-y-full rounded bg-card/85 px-1 text-[10px] leading-tight font-semibold whitespace-nowrap text-expense/80 tabular-nums',
                          pointAlignClass(lastPlanned.xPct)
                        )}
                        style={{ left: `${lastPlanned.xPct}%`, top: `${lastPlanned.y}%` }}
                      >
                        {formatChartWon(lastPlanned.amount)}
                      </span>
                    ) : null}
                    {prevComparePoint ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          'pointer-events-none absolute mt-1.5 rounded bg-card/85 px-1 text-[10px] leading-tight font-semibold whitespace-nowrap text-muted-foreground tabular-nums',
                          pointAlignClass(prevComparePoint.xPct)
                        )}
                        style={{ left: `${prevComparePoint.xPct}%`, top: `${prevComparePoint.y}%` }}
                      >
                        {formatChartWon(prevComparePoint.amount)}
                      </span>
                    ) : null}
                  </div>
                  <div aria-hidden="true" className="relative mt-1.5 h-4 text-[10px] text-muted-foreground tabular-nums">
                    {Array.from({ length: currMonthLastDay }, (_, idx) => idx + 1).map((day) => (
                      <span
                        key={day}
                        className={cn('absolute whitespace-nowrap', day === 1 ? 'left-0' : day === currMonthLastDay ? 'right-0' : '-translate-x-1/2', tickClassForDay(day))}
                        style={day === 1 || day === currMonthLastDay ? undefined : { left: `${toXPct(day)}%` }}
                      >
                        {day === 1 ? '1일' : day === currMonthLastDay ? `${currMonthLastDay}일` : day}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-bold whitespace-nowrap text-foreground">
                {budgetNatureFilter === 'consumption' ? '소비성 지출 합계' : budgetNatureFilter === 'saving' ? '저축성 지출 합계' : '지출 합계'}
              </span>
              <span data-calculator-value={sectionTotals.filteredSpent} className="text-lg font-extrabold whitespace-nowrap text-expense tabular-nums">
                {tableWon(sectionTotals.filteredSpent)}
              </span>
            </div>

            {isAllOwners ? (
              <>
                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      소진율 <span className="whitespace-nowrap">(예산 + 이월 대비 지출)</span>
                    </span>
                    <span className="font-semibold tabular-nums">{sectionTotalUsage === null ? '—' : `${sectionTotalUsage}%`}</span>
                  </div>
                  {sectionTotalUsage !== null ? <ProgressBar aria-label="예산과 이월 대비 지출 소진율" value={sectionTotalUsage} variant={sectionRemainingTotal < 0 ? 'over' : 'expense'} /> : null}
                </div>
                <dl className="mt-3.5 grid grid-cols-3 divide-x divide-border/70 rounded-xl bg-muted/40 py-2.5 text-center tabular-nums">
                  <div className="px-2">
                    <dt className="text-[11px] font-medium text-muted-foreground">월 예산</dt>
                    <dd data-calculator-value={sectionTotals.budget} className="mt-0.5 truncate text-xs font-bold text-foreground sm:text-sm">
                      {tableWon(sectionTotals.budget)}
                    </dd>
                  </div>
                  <div className="px-2">
                    <dt className="text-[11px] font-medium text-muted-foreground">전월 이월</dt>
                    <dd data-calculator-value={sectionTotals.carryOver} className={cn('mt-0.5 truncate text-xs font-bold sm:text-sm', sectionTotals.carryOver < 0 ? 'text-destructive' : 'text-foreground')}>
                      {tableWon(sectionTotals.carryOver)}
                    </dd>
                  </div>
                  <div className="px-2">
                    <dt className="text-[11px] font-medium text-muted-foreground">남은 예산</dt>
                    <dd
                      data-calculator-value={sectionRemainingTotal}
                      className={cn('mt-0.5 truncate text-xs font-extrabold sm:text-sm', sectionRemainingTotal < 0 ? 'text-destructive' : 'text-primary')}
                    >
                      {tableWon(sectionRemainingTotal)}
                    </dd>
                  </div>
                </dl>
              </>
            ) : null}
          </div>

          {/* 상세 조회 2열 카드형 액션 타일 (남은 예정 지출 · 분류별 내역) */}
          <div className={cn('mt-3.5 grid gap-2.5', showPlannedTile ? 'grid-cols-2' : 'grid-cols-1')}>
            {showPlannedTile ? (
              <button
                type="button"
                onClick={() => setPlannedModalOpen(true)}
                className="group flex cursor-pointer flex-col justify-between gap-2.5 rounded-xl border border-expense/20 bg-linear-to-b from-expense-tint/35 to-card p-3.5 text-left transition-colors hover:border-expense/45 hover:from-expense-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-expense-tint text-expense ring-1 ring-inset ring-expense/15">
                    <CalendarClock aria-hidden="true" className="size-4" />
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-expense" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate text-xs font-semibold text-muted-foreground">남은 {plannedFilterLabel}예정 지출</p>
                  <p className="truncate text-base font-extrabold text-expense tabular-nums">
                    {budgetNatureFilter !== 'all' && plannedExpensesQuery.isPending ? '—' : tableWon(displayedPlannedSpent)}
                  </p>
                  <p className="truncate text-[11px] font-medium text-muted-foreground tabular-nums">{plannedExpensesQuery.data ? `${plannedExpenseItems.length}건 목록 보기` : '목록 보기'}</p>
                </div>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setCategoriesModalOpen(true)}
              className={cn(
                'group flex cursor-pointer flex-col justify-between gap-2.5 rounded-xl border bg-linear-to-b to-card p-3.5 text-left transition-colors active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary',
                isAllOwners && sectionExceededCategories > 0
                  ? 'border-destructive/20 from-destructive-tint/35 hover:border-destructive/45 hover:from-destructive-tint/55'
                  : 'border-primary/20 from-primary-tint/35 hover:border-primary/45 hover:from-primary-tint/55'
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span
                  className={cn(
                    'inline-flex size-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset',
                    isAllOwners && sectionExceededCategories > 0
                      ? 'bg-destructive-tint text-destructive ring-destructive/15'
                      : 'bg-primary-tint text-primary ring-primary/15'
                  )}
                >
                  <LayoutGrid aria-hidden="true" className="size-4" />
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className={cn(
                    'size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5',
                    isAllOwners && sectionExceededCategories > 0 ? 'group-hover:text-destructive' : 'group-hover:text-primary'
                  )}
                />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="truncate text-xs font-bold text-foreground">분류별 내역</p>
                {isAllOwners && sectionExceededCategories > 0 ? (
                  <p className="truncate text-base font-extrabold text-destructive tabular-nums">예산 초과 {sectionExceededCategories}개</p>
                ) : (
                  <p className="truncate text-base font-extrabold text-primary tabular-nums">{isAllOwners ? '예산 내 사용 중' : `${sectionCategoryBudgets.length}개 분류`}</p>
                )}
                <p className="truncate text-[11px] font-medium text-muted-foreground tabular-nums">전체 {sectionCategoryBudgets.length}개 분류 목록 보기</p>
              </div>
            </button>
          </div>
        </div>
      </CardContent>

      <ResponsiveOverlay open={categoriesModalOpen} onOpenChange={setCategoriesModalOpen}>
        <ResponsiveOverlayContent size="xl">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>{periodMonth.month}월 분류별 내역</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>
              {isAllOwners && sectionExceededCategories > 0 ? `예산을 초과한 분류가 ${sectionExceededCategories}개 있어요.` : `총 ${sectionCategoryBudgets.length}개 분류의 예산과 지출 현황이에요.`}
            </ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            {sectionCategoryBudgets.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">해당 조건의 분류가 없어요.</p>
            ) : (() => {
              const consumptionRows = sortedSectionCategoryBudgets.filter((item) => item.nature !== 'saving');
              const savingRows = sortedSectionCategoryBudgets.filter((item) => item.nature === 'saving');
              const categorySections = [
                ...(consumptionRows.length > 0 ? [{ key: 'consumption' as const, label: CATEGORY_NATURE_LABELS.consumption, rows: consumptionRows }] : []),
                ...(savingRows.length > 0 ? [{ key: 'saving' as const, label: CATEGORY_NATURE_LABELS.saving_investment, rows: savingRows }] : [])
              ];
              const hasMultipleSections = categorySections.length > 1;
              const colSpan = 3 + (isAllOwners ? 4 : 0);
              const summarizeMonthlyRows = (rows: typeof sortedSectionCategoryBudgets) => {
                const sectionBudget = rows.reduce((acc, row) => acc + row.budget, 0);
                const sectionCarryOver = rows.reduce((acc, row) => acc + row.carryOver, 0);
                const sectionSpent = rows.reduce((acc, row) => acc + row.spent, 0);
                const sectionFilteredSpent = rows.reduce((acc, row) => acc + row.filteredSpent, 0);
                const sectionAvailable = sectionBudget + sectionCarryOver;
                const sectionRemaining = sectionAvailable - sectionSpent;
                const sectionUsage = sectionAvailable > 0 ? Math.round((sectionSpent / sectionAvailable) * 100) : null;
                return { budget: sectionBudget, carryOver: sectionCarryOver, filteredSpent: sectionFilteredSpent, remaining: sectionRemaining, usage: sectionUsage };
              };

              return (
              <>
                <div className="flex shrink-0 flex-col gap-4 md:hidden">
                  {categorySections.map((section) => {
                    const sectionSummary = summarizeMonthlyRows(section.rows);
                    const isSaving = section.key === 'saving';
                    return (
                      <section key={section.key} className="overflow-hidden rounded-xl border border-border bg-card">
                        {hasMultipleSections ? (
                          <div
                            className={cn(
                              'flex items-center justify-between gap-2 border-b border-border px-list-x py-2.5 tabular-nums',
                              isSaving ? 'bg-income-tint/45' : 'bg-expense-tint/45'
                            )}
                          >
                            <div className="flex items-center gap-1.5">
                              <h3 className={cn('text-xs font-extrabold', isSaving ? 'text-income' : 'text-expense')}>{section.label}</h3>
                              <Badge size="sm" variant={isSaving ? 'income' : 'expense'}>
                                {section.rows.length}
                              </Badge>
                            </div>
                            <span className="text-xs font-bold text-expense">{tableWon(sectionSummary.filteredSpent)}</span>
                          </div>
                        ) : null}
                        <div className="flex flex-col divide-y divide-border">
                          {section.rows.map((item, index) => {
                            const available = item.budget + item.carryOver;
                            const remaining = available - item.spent;
                            const pct = available > 0 ? Math.round((item.spent / available) * 100) : null;
                            const isOver = isAllOwners && remaining < 0;
                            const isExpanded = expandedCategoryIds.includes(item.id);
                            const colorValue = getCategoryColorValue(item.color, index);

                            return (
                              <div key={item.id} className={cn('flex flex-col px-list-x py-3.5', isOver && 'bg-destructive-tint/45')}>
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() => toggleCategoryExpand(item.id)}
                                  className="flex w-full cursor-pointer flex-col gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                                >
                                  <div className="flex w-full items-center justify-between gap-2">
                                    <span className="inline-flex min-w-0 items-center gap-2 text-sm font-bold text-foreground">
                                      <CategoryIconChip name={item.name} iconKey={item.iconKey} color={colorValue} />
                                      <span className="truncate">{item.name}</span>
                                      {!hasMultipleSections && item.nature === 'saving' ? (
                                        <Badge size="sm" variant="income" className="shrink-0">
                                          {CATEGORY_NATURE_LABELS.saving_investment}
                                        </Badge>
                                      ) : null}
                                      {isOver ? (
                                        <Badge size="sm" variant="destructive" className="shrink-0">
                                          초과
                                        </Badge>
                                      ) : null}
                                    </span>
                                    <span className="inline-flex shrink-0 items-center gap-1.5">
                                      <span data-calculator-value={item.filteredSpent} className="text-sm font-bold tabular-nums text-expense">
                                        {tableWon(item.filteredSpent)}
                                      </span>
                                      <ChevronDown aria-hidden="true" className={cn('size-4 text-muted-foreground transition-transform', isExpanded && 'rotate-180')} />
                                    </span>
                                  </div>
                                {isAllOwners ? (
                                  <div className="space-y-1">
                                    <div className="flex justify-between gap-2 text-xs text-muted-foreground">
                                      <span>소진율</span>
                                      <span className={cn('tabular-nums', isOver && 'font-bold text-destructive')}>{pct === null ? '—' : isOver ? `${pct}% 초과` : `${pct}%`}</span>
                                    </div>
                                    {pct !== null ? (
                                      <ProgressBar
                                        aria-label={`${item.name} 예산과 이월 대비 지출 소진율`}
                                        value={pct}
                                        variant={isOver ? 'over' : 'default'}
                                        className={isOver ? undefined : '[&>div]:bg-[var(--category-color)]'}
                                        style={isOver ? undefined : ({ '--category-color': colorValue } as CSSProperties)}
                                      />
                                    ) : null}
                                  </div>
                                ) : null}
                                {isAllOwners ? (
                                  <dl className="grid grid-cols-3 gap-1.5 rounded-lg bg-muted/40 px-2.5 py-2 text-center tabular-nums">
                                    <div className="min-w-0">
                                      <dt className="text-[10px] font-medium text-muted-foreground">월 예산</dt>
                                      <dd data-calculator-value={item.budget} className="mt-0.5 truncate text-xs font-semibold text-foreground">
                                        {tableWon(item.budget)}
                                      </dd>
                                    </div>
                                    <div className="min-w-0">
                                      <dt className="text-[10px] font-medium text-muted-foreground">전월 이월</dt>
                                      <dd data-calculator-value={item.carryOver} className={cn('mt-0.5 truncate text-xs font-semibold', item.carryOver < 0 ? 'text-destructive' : 'text-foreground')}>
                                        {tableWon(item.carryOver)}
                                      </dd>
                                    </div>
                                    <div className="min-w-0">
                                      <dt className={cn('text-[10px] font-medium', isOver ? 'text-destructive' : 'text-muted-foreground')}>남은 예산</dt>
                                      <dd data-calculator-value={remaining} className={cn('mt-0.5 truncate text-xs font-bold', isOver ? 'text-destructive' : 'text-primary')}>
                                        {tableWon(remaining)}
                                      </dd>
                                    </div>
                                  </dl>
                                ) : null}
                                </button>
                                <AnimatedCollapse open={isExpanded}>
                                  <div className="pt-3">{renderCategoryExpenseList(item.id)}</div>
                                </AnimatedCollapse>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>

                <div className="hidden md:block">
                  <table className="w-full border-collapse text-sm">
                    <thead className="sticky top-0 z-10 bg-card">
                      <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                        <th className="py-2 pr-3 text-left font-medium whitespace-nowrap">분류</th>
                        {isAllOwners ? <th className="px-3 py-2 text-right font-medium whitespace-nowrap">월 예산</th> : null}
                        {isAllOwners ? <th className="px-3 py-2 text-right font-medium whitespace-nowrap">전월 이월</th> : null}
                        <th className="px-3 py-2 text-right font-medium whitespace-nowrap">{hasSelectedOwners ? `${selectedOwnerSummary} 지출` : '지출'}</th>
                        {isAllOwners ? <th className="w-36 px-3 py-2 text-left font-medium whitespace-nowrap">소진율</th> : null}
                        {isAllOwners ? <th className="py-2 pl-3 text-right font-medium whitespace-nowrap">남은 예산</th> : null}
                        <th aria-hidden="true" className="w-7 py-2 pl-2" />
                      </tr>
                    </thead>
                    {categorySections.map((section, sectionIndex) => {
                      const sectionSummary = summarizeMonthlyRows(section.rows);
                      const isSaving = section.key === 'saving';
                      return (
                        <tbody key={section.key} className="divide-y divide-border">
                          {hasMultipleSections && sectionIndex > 0 ? (
                            <tr aria-hidden="true" className="border-0">
                              <td colSpan={colSpan} className="h-5 border-0 bg-transparent p-0" />
                            </tr>
                          ) : null}
                          {hasMultipleSections ? (
                            <tr className={cn('border-y border-border-strong/60 border-l-4', isSaving ? 'border-l-income bg-income-tint/45' : 'border-l-expense bg-expense-tint/45')}>
                              <th scope="colgroup" colSpan={colSpan} className="px-3 py-2 text-left text-xs font-extrabold">
                                <span className="inline-flex items-center gap-1.5">
                                  <span className={isSaving ? 'text-income' : 'text-expense'}>{section.label}</span>
                                  <Badge size="sm" variant={isSaving ? 'income' : 'expense'}>
                                    {section.rows.length}
                                  </Badge>
                                </span>
                              </th>
                            </tr>
                          ) : null}
                          {section.rows.map((item, index) => {
                            const available = item.budget + item.carryOver;
                            const remaining = available - item.spent;
                            const pct = available > 0 ? Math.round((item.spent / available) * 100) : null;
                            const isOver = isAllOwners && remaining < 0;
                            const isExpanded = expandedCategoryIds.includes(item.id);
                            const colorValue = getCategoryColorValue(item.color, index);

                            return (
                              <Fragment key={item.id}>
                                <tr
                                  role="button"
                                  tabIndex={0}
                                  aria-expanded={isExpanded}
                                  onClick={() => toggleCategoryExpand(item.id)}
                                  onKeyDown={(event) => {
                                    if (event.key !== 'Enter' && event.key !== ' ') return;
                                    event.preventDefault();
                                    toggleCategoryExpand(item.id);
                                  }}
                                  className={cn('cursor-pointer transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary', isOver && 'bg-destructive-tint/35')}
                                >
                                  <td className="py-3 pl-2 pr-3 font-semibold text-foreground whitespace-nowrap">
                                    <span className="inline-flex items-center gap-2">
                                      <CategoryIconChip name={item.name} iconKey={item.iconKey} color={colorValue} />
                                      <span className="whitespace-nowrap">{item.name}</span>
                                      {!hasMultipleSections && item.nature === 'saving' ? (
                                        <Badge size="sm" variant="income" className="shrink-0">
                                          {CATEGORY_NATURE_LABELS.saving_investment}
                                        </Badge>
                                      ) : null}
                                      {isOver ? (
                                        <Badge size="sm" variant="destructive" className="shrink-0">
                                          초과
                                        </Badge>
                                      ) : null}
                                    </span>
                                  </td>
                                {isAllOwners ? (
                                  <td data-calculator-value={item.budget} className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-foreground">
                                    {tableWon(item.budget)}
                                  </td>
                                ) : null}
                                {isAllOwners ? (
                                  <td data-calculator-value={item.carryOver} className={cn('px-3 py-3 text-right font-medium whitespace-nowrap tabular-nums', item.carryOver < 0 ? 'text-destructive' : 'text-foreground')}>
                                    {tableWon(item.carryOver)}
                                  </td>
                                ) : null}
                                <td data-calculator-value={item.filteredSpent} className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-expense">
                                  {tableWon(item.filteredSpent)}
                                </td>
                                {isAllOwners ? (
                                  <td className="px-3 py-3">
                                    {pct !== null ? (
                                      <div className="flex items-center gap-2">
                                        <ProgressBar
                                          value={pct}
                                          variant={isOver ? 'over' : 'default'}
                                          className={cn('flex-1', !isOver && '[&>div]:bg-[var(--category-color)]')}
                                          style={isOver ? undefined : ({ '--category-color': colorValue } as CSSProperties)}
                                        />
                                        <span className={cn('w-9 text-right text-xs tabular-nums', isOver ? 'font-bold text-destructive' : 'text-muted-foreground')}>{pct}%</span>
                                      </div>
                                    ) : (
                                      <span className="text-xs text-muted-foreground">—</span>
                                    )}
                                  </td>
                                ) : null}
                                {isAllOwners ? (
                                  <td data-calculator-value={remaining} className={cn('py-3 pl-3 text-right font-bold whitespace-nowrap tabular-nums', isOver ? 'text-destructive' : 'text-primary')}>
                                    {tableWon(remaining)}
                                  </td>
                                ) : null}
                                <td className="py-3 pl-2 pr-2 text-right">
                                  <ChevronDown aria-hidden="true" className={cn('inline-block size-4 text-muted-foreground transition-transform', isExpanded && 'rotate-180')} />
                                </td>
                              </tr>
                              <tr className={cn('bg-muted/20', !isExpanded && 'border-0')}>
                                <td colSpan={colSpan} className="border-0 p-0">
                                  <AnimatedCollapse open={isExpanded}>
                                    <div className="px-3 py-2.5">{renderCategoryExpenseList(item.id)}</div>
                                  </AnimatedCollapse>
                                </td>
                              </tr>
                              </Fragment>
                            );
                          })}
                          {hasMultipleSections ? (
                            <tr className="border-t border-border-strong/50 bg-muted/25 text-xs font-bold">
                              <th scope="row" className="py-2.5 pr-3 pl-3 text-left text-muted-foreground whitespace-nowrap">
                                {section.label} 소계
                              </th>
                              {isAllOwners ? (
                                <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums text-foreground">{tableWon(sectionSummary.budget)}</td>
                              ) : null}
                              {isAllOwners ? (
                                <td className={cn('px-3 py-2.5 text-right whitespace-nowrap tabular-nums', sectionSummary.carryOver < 0 ? 'text-destructive' : 'text-foreground')}>{tableWon(sectionSummary.carryOver)}</td>
                              ) : null}
                              <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums text-expense">{tableWon(sectionSummary.filteredSpent)}</td>
                              {isAllOwners ? (
                                <td className={cn('px-3 py-2.5 text-right whitespace-nowrap tabular-nums', sectionSummary.usage !== null && sectionSummary.usage > 100 ? 'text-destructive' : 'text-muted-foreground')}>
                                  {sectionSummary.usage === null ? '—' : `${sectionSummary.usage}%`}
                                </td>
                              ) : null}
                              {isAllOwners ? (
                                <td className={cn('py-2.5 pl-3 text-right whitespace-nowrap tabular-nums', sectionSummary.remaining < 0 ? 'text-destructive' : 'text-primary')}>
                                  {tableWon(sectionSummary.remaining)}
                                </td>
                              ) : null}
                              <td aria-hidden="true" />
                            </tr>
                          ) : null}
                        </tbody>
                      );
                    })}
                    <tfoot>
                      <tr className="border-t-2 border-border-strong font-bold">
                        <th scope="row" className="py-3 pr-3 text-left text-foreground whitespace-nowrap">
                          합계
                        </th>
                        {isAllOwners ? (
                          <td data-calculator-value={sectionTotals.budget} className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-foreground">
                            {tableWon(sectionTotals.budget)}
                          </td>
                        ) : null}
                        {isAllOwners ? (
                          <td data-calculator-value={sectionTotals.carryOver} className={cn('px-3 py-3 text-right whitespace-nowrap tabular-nums', sectionTotals.carryOver < 0 ? 'text-destructive' : 'text-foreground')}>
                            {tableWon(sectionTotals.carryOver)}
                          </td>
                        ) : null}
                        <td data-calculator-value={sectionTotals.filteredSpent} className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-expense">
                          {tableWon(sectionTotals.filteredSpent)}
                        </td>
                        {isAllOwners ? (
                          <td
                            className={cn(
                              'px-3 py-3 text-right text-xs whitespace-nowrap tabular-nums',
                              sectionTotalUsage !== null && sectionTotalUsage > 100 ? 'text-destructive' : 'text-muted-foreground'
                            )}
                          >
                            {sectionTotalUsage === null ? '—' : `${sectionTotalUsage}%`}
                          </td>
                        ) : null}
                        {isAllOwners ? (
                          <td
                            data-calculator-value={sectionRemainingTotal}
                            className={cn('py-3 pl-3 text-right whitespace-nowrap tabular-nums', sectionRemainingTotal < 0 ? 'text-destructive' : 'text-primary')}
                          >
                            {tableWon(sectionRemainingTotal)}
                          </td>
                        ) : null}
                        <td aria-hidden="true" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
              );
            })()}
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline" size="md">
              <Link href={`/income/budget?month=${periodMonthKey}`}>
                월 예산 수정
              </Link>
            </Button>
            <Button type="button" variant="primary" size="md" onClick={() => setCategoriesModalOpen(false)}>
              닫기
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>

      <ResponsiveOverlay open={plannedModalOpen} onOpenChange={setPlannedModalOpen}>
        <ResponsiveOverlayContent>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>
              {periodMonth.month}월 남은 {plannedFilterLabel}예정 지출
            </ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>오늘 이후 예정된 지출 내역이에요. 이번 달 지출 합계에 미리 반영되어 있어요.</ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody className="space-y-3">
            {plannedExpensesQuery.isPending ? (
              <div className="flex items-center justify-center py-8 text-muted-foreground">
                <Loader2 aria-hidden="true" className="size-5 animate-spin motion-reduce:animate-none" />
              </div>
            ) : plannedExpensesQuery.isError ? (
              <div className="flex flex-col items-center gap-2 py-6 text-center text-xs text-muted-foreground">
                <p>예정 지출 목록을 불러오지 못했어요.</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void plannedExpensesQuery.refetch()}>
                  다시 불러오기
                </Button>
              </div>
            ) : plannedExpenseItems.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">남은 예정 지출이 없어요.</p>
            ) : (
              <>
                <div className="flex items-center justify-between rounded-lg bg-muted/45 px-3 py-2 text-xs tabular-nums">
                  <span className="font-semibold text-muted-foreground">총 {plannedExpenseItems.length}건</span>
                  <span className="text-sm font-extrabold text-expense">{tableWon(plannedExpenseItems.reduce((sum, item) => sum + item.livingAmount, 0))}</span>
                </div>
                <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                  {plannedExpenseItems.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="shrink-0 font-semibold text-muted-foreground tabular-nums">{item.dateLabel}</span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{item.merchant}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{item.method}</p>
                        </div>
                      </div>
                      <span className="shrink-0 font-bold text-expense/80 tabular-nums">{tableWon(item.livingAmount)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline" size="md">
              <Link href={`/expenses?month=${periodMonthKey}`}>
                지출 내역 보기
              </Link>
            </Button>
            <Button type="button" variant="primary" size="md" onClick={() => setPlannedModalOpen(false)}>
              닫기
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    </Card>
  );
};
