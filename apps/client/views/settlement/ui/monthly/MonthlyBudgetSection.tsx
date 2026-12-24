'use client';

import { CATEGORY_NATURE_LABELS } from '@repo/domain';
import type { PeriodMonthValue } from '@repo/ui-composition';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Badge, Card, CardContent, CardHeader, CardTitle, ProgressBar, Tabs, TabsList, TabsTrigger, cn } from '@repo/ui-core';
import type { CSSProperties, ReactNode } from 'react';

import type { CategoryBudgetItem, SettlementDailyPoint } from '../../model/monthly-settlement-data';

import { CategoryIconChip, getCategoryColorValue } from '@/features/ledger-budget';
import { formatChartWon, formatSignedWon, formatWon } from '@/shared/lib';

const tableWon = (amount: number) => formatWon(amount).replace(/원$/, '');

export const MonthlyBudgetSection = ({
  periodMonth,
  previousMonth,
  budgetNatureFilter,
  onChangeBudgetNatureFilter,
  sectionCategoryBudgets,
  isAllOwners,
  hasSelectedOwners,
  selectedOwnerSummary,
  filteredPrevExpenseTotal,
  dailyCumulativeCurrent,
  dailyCumulativePrevious,
  referenceDay,
  initialCarryoverAction
}: {
  periodMonth: PeriodMonthValue;
  previousMonth: PeriodMonthValue;
  budgetNatureFilter: 'all' | 'consumption' | 'saving';
  onChangeBudgetNatureFilter: (next: 'all' | 'consumption' | 'saving') => void;
  sectionCategoryBudgets: CategoryBudgetItem[];
  isAllOwners: boolean;
  hasSelectedOwners: boolean;
  selectedOwnerSummary: string;
  filteredPrevExpenseTotal: number;
  dailyCumulativeCurrent: SettlementDailyPoint[];
  dailyCumulativePrevious: SettlementDailyPoint[];
  referenceDay: number;
  initialCarryoverAction?: ReactNode;
}) => {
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
  const expenseSameDayDiff = !isFutureMonth && isAllOwners && activePrevSeries.length > 0 && sectionTotals.filteredSpent !== 0 ? currCompareAmount - prevCompareAmount : null;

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
    <Card>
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

      <CardContent>
        <div>
          <div>
            {currPoints.length > 0 || plannedPoints.length > 0 ? (
              <div className="mb-4 border-b border-border pb-4">
                {expenseSameDayDiff !== null && prevPoints.length > 0 ? (
                  <div className="mb-2 text-xs tabular-nums">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                      <span className="font-semibold text-muted-foreground">
                        {isMonthEndComparison ? `${previousMonth.month}월 전체 대비` : `전월 동기(${previousMonth.month}.1~${prevReferenceDay}) 대비`}
                      </span>
                      <span className={cn('font-bold', expenseSameDayDiff < 0 ? 'text-positive' : expenseSameDayDiff > 0 ? 'text-expense' : 'text-foreground')}>
                        {expenseSameDayDiff === 0 ? '동일' : formatSignedWon(expenseSameDayDiff)}
                      </span>
                    </div>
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
                      <line x1="0" y1={padTop + plotH / 2} x2="1200" y2={padTop + plotH / 2} stroke="hsl(var(--border))" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
                      <line x1="0" y1={zeroLineY} x2="1200" y2={zeroLineY} stroke="hsl(var(--border-strong))" strokeWidth="1" vectorEffect="non-scaling-stroke" />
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
              <span className="flex min-w-0 items-baseline gap-1.5 text-sm font-bold text-foreground">
                <span className="shrink-0 whitespace-nowrap">{budgetNatureFilter === 'consumption' ? '소비성 지출 합계' : budgetNatureFilter === 'saving' ? '저축성 지출 합계' : '지출 합계'}</span>
                {hasSelectedOwners ? <span className="truncate text-xs font-medium text-muted-foreground">({selectedOwnerSummary})</span> : null}
              </span>
              <span data-calculator-value={sectionTotals.filteredSpent} className="text-lg font-extrabold whitespace-nowrap text-expense tabular-nums">{tableWon(sectionTotals.filteredSpent)}</span>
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
                <div className="mt-3 space-y-1.5 text-sm tabular-nums">
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">월 예산</span>
                    <span data-calculator-value={sectionTotals.budget} className="font-semibold">{tableWon(sectionTotals.budget)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">전월 이월</span>
                    <span data-calculator-value={sectionTotals.carryOver} className="font-semibold">{tableWon(sectionTotals.carryOver)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="font-semibold text-foreground">{sectionRemainingTotal < 0 ? '초과 금액' : '남은 예산'}</span>
                    <span data-calculator-value={Math.abs(sectionRemainingTotal)} className={cn('font-bold', sectionRemainingTotal < 0 && 'text-destructive')}>{tableWon(Math.abs(sectionRemainingTotal))}</span>
                  </div>
                </div>
              </>
            ) : null}
          </div>

          <Accordion type="single" collapsible className="mt-3 border-t border-border">
            <AccordionItem value="categories" className="border-b-0">
              <AccordionTrigger className="min-h-11 gap-2 py-2 text-sm font-semibold text-primary hover:no-underline">
                <span className="inline-flex items-center gap-2">
                  <span>분류별 내역</span>
                  {isAllOwners && sectionExceededCategories > 0 ? (
                    <Badge size="sm" variant="destructive" className="tabular-nums">
                      예산 초과 {sectionExceededCategories}개
                    </Badge>
                  ) : null}
                </span>
              </AccordionTrigger>
              <AccordionContent className="[&>div]:pb-0">
                <div className="pt-2">
                  {sectionCategoryBudgets.length === 0 ? (
                    <p className="py-4 text-center text-xs text-muted-foreground">해당 조건의 분류가 없어요.</p>
                  ) : (
                    <>
                      <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-background px-list-x md:hidden">
                        {sectionCategoryBudgets.map((item, index) => {
                          const available = item.budget + item.carryOver;
                          const remaining = available - item.spent;
                          const pct = available > 0 ? Math.round((item.spent / available) * 100) : null;
                          const isOver = remaining < 0;
                          const colorValue = getCategoryColorValue(item.color, index);

                          return (
                            <div key={item.id} className="flex flex-col gap-section-gap py-4">
                              <div className="flex items-start justify-between gap-3">
                                <span className="inline-flex min-w-0 items-center gap-2 text-sm font-bold text-foreground">
                                  <CategoryIconChip name={item.name} iconKey={item.iconKey} color={colorValue} />
                                  <span className="truncate">{item.name}</span>
                                  {item.nature === 'saving' ? (
                                    <Badge size="sm" variant="income" className="shrink-0">
                                      {CATEGORY_NATURE_LABELS.saving_investment}
                                    </Badge>
                                  ) : null}
                                </span>
                                <span data-calculator-value={item.filteredSpent} className="text-sm font-bold tabular-nums text-expense">{tableWon(item.filteredSpent)}</span>
                              </div>
                              {isAllOwners ? (
                                <div className="space-y-1.5">
                                  <div className="flex justify-between gap-2 text-xs text-muted-foreground">
                                    <span>소진율 (예산 + 이월 대비 지출)</span>
                                    <span className="tabular-nums">{pct === null ? '—' : `${pct}%`}</span>
                                  </div>
                                  {pct !== null ? (
                                    <ProgressBar
                                      aria-label={`${item.name} 예산과 이월 대비 지출 소진율`}
                                      value={pct}
                                      className="[&>div]:bg-[var(--category-color)]"
                                      style={{ '--category-color': colorValue } as CSSProperties}
                                    />
                                  ) : null}
                                </div>
                              ) : null}
                              {isAllOwners ? (
                                <dl className="space-y-1.5 text-xs tabular-nums">
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">예산</dt>
                                    <dd data-calculator-value={item.budget}>{tableWon(item.budget)}</dd>
                                  </div>
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">전월 이월</dt>
                                    <dd data-calculator-value={item.carryOver}>{tableWon(item.carryOver)}</dd>
                                  </div>
                                  <div className="flex justify-between gap-3">
                                    <dt className="font-semibold text-foreground">{isOver ? '초과 금액' : '남은 예산'}</dt>
                                    <dd data-calculator-value={Math.abs(remaining)} className={cn('text-[13px] font-semibold text-foreground', isOver && 'text-destructive')}>{tableWon(Math.abs(remaining))}</dd>
                                  </div>
                                </dl>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>

                      <div className="hidden md:block">
                        <table className="w-full border-collapse text-sm">
                          <thead>
                            <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                              <th className="py-2 pr-3 text-left font-medium whitespace-nowrap">분류</th>
                              {isAllOwners ? <th className="px-2 py-2 text-right font-medium whitespace-nowrap">월 예산</th> : null}
                              {isAllOwners ? <th className="px-2 py-2 text-right font-medium whitespace-nowrap">전월 이월</th> : null}
                              <th className="px-2 py-2 text-right font-medium whitespace-nowrap">{hasSelectedOwners ? `${selectedOwnerSummary} 지출` : '지출'}</th>
                              {isAllOwners ? <th className="w-20 px-2 py-2 text-left font-medium whitespace-nowrap lg:w-32">소진율</th> : null}
                              {isAllOwners ? <th className="py-2 pl-2 text-right font-medium whitespace-nowrap">남은 예산</th> : null}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {sectionCategoryBudgets.map((item, index) => {
                              const available = item.budget + item.carryOver;
                              const remaining = available - item.spent;
                              const pct = available > 0 ? Math.round((item.spent / available) * 100) : 0;
                              const isOver = remaining < 0;
                              const colorValue = getCategoryColorValue(item.color, index);

                              return (
                                <tr key={item.id}>
                                  <td className="py-3 pr-3 font-semibold text-foreground whitespace-nowrap">
                                    <span className="inline-flex items-center gap-2">
                                      <CategoryIconChip name={item.name} iconKey={item.iconKey} color={colorValue} />
                                      <span className="whitespace-nowrap">{item.name}</span>
                                      {item.nature === 'saving' ? (
                                        <Badge size="sm" variant="income" className="hidden shrink-0 lg:inline-flex">
                                          {CATEGORY_NATURE_LABELS.saving_investment}
                                        </Badge>
                                      ) : null}
                                    </span>
                                  </td>
                                  {isAllOwners ? <td data-calculator-value={item.budget} className="px-2 py-3 text-right whitespace-nowrap tabular-nums text-foreground">{tableWon(item.budget)}</td> : null}
                                  {isAllOwners ? <td data-calculator-value={item.carryOver} className="px-2 py-3 text-right font-medium whitespace-nowrap tabular-nums text-foreground">{tableWon(item.carryOver)}</td> : null}
                                  <td data-calculator-value={item.filteredSpent} className="px-2 py-3 text-right whitespace-nowrap tabular-nums text-expense">{tableWon(item.filteredSpent)}</td>
                                  {isAllOwners ? (
                                    <td className="px-2 py-3">
                                      <ProgressBar value={pct} className="[&>div]:bg-[var(--category-color)]" style={{ '--category-color': colorValue } as CSSProperties} />
                                    </td>
                                  ) : null}
                                  {isAllOwners ? (
                                    <td data-calculator-value={remaining} className={cn('py-3 pl-2 text-right font-bold whitespace-nowrap tabular-nums', isOver ? 'text-destructive' : 'text-foreground')}>{tableWon(remaining)}</td>
                                  ) : null}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </CardContent>
    </Card>
  );
};
