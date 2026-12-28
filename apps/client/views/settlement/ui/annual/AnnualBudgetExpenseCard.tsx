'use client';

import { CATEGORY_NATURE_LABELS } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, ProgressBar, Switch, cn } from '@repo/ui-core';
import { CalendarClock, ChevronDown, ChevronRight, LayoutGrid, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useMemo, useState, type CSSProperties } from 'react';

import type { AnnualSettlementBudgetItem, AnnualSettlementExpenseItem } from '../../model/annual-settlement-data';
import { AnimatedCollapse } from '../shared/AnimatedCollapse';

import { CategoryIconChip } from '@/features/ledger-budget';
import { formatChartWon, formatSignedWon, formatWon } from '@/shared/lib';

const months = Array.from({ length: 12 }, (_, index) => index + 1);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const amountText = (amount: number | null) => (amount === null ? '—' : formatWon(amount));

export type AnnualBudgetCategoryRow = {
  id: string;
  name: string;
  nature?: 'consumption' | 'saving';
  color: string;
  iconKey?: string;
  budget: number | null;
  spent: number;
  avg: number;
  pct: number | null;
  yoyDiff: number | null;
};

export type AnnualFixedExpenseRule = {
  id: string;
  title: string;
  day: number;
  monthlyAmount: number;
  annualAmount: number;
};

/** 디자인 앱 규격의 연간 예산·지출 카드(전년 대비 누적 지출 SVG 차트, 소진율 바, 고정 지출 연 환산 시뮬레이션, 분류별 내역). */
export const AnnualBudgetExpenseCard = ({
  year,
  isAll,
  hasPrevYearData,
  hasPrevExpenseRecords,
  yoyScopeLabel,
  yoyExpenseDiff,
  comparisonThroughMonth,
  createdMonths,
  activeMonthCount,
  totalBudget,
  expenseTotal,
  comparableExpenses,
  prevAllMonthExpenses,
  budgets = [],
  categoryRows,
  fixedExpenseRules = []
}: {
  year: number;
  isAll: boolean;
  hasPrevYearData: boolean;
  hasPrevExpenseRecords: boolean;
  yoyScopeLabel: string;
  yoyExpenseDiff: number | null;
  comparisonThroughMonth: number;
  createdMonths: number[];
  activeMonthCount: number;
  totalBudget: number | null;
  expenseTotal: number | null;
  comparableExpenses: AnnualSettlementExpenseItem[];
  prevAllMonthExpenses: AnnualSettlementExpenseItem[];
  budgets?: AnnualSettlementBudgetItem[];
  categoryRows: AnnualBudgetCategoryRow[];
  fixedExpenseRules?: AnnualFixedExpenseRule[];
}) => {
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<string[]>([]);
  const [fixedSimModalOpen, setFixedSimModalOpen] = useState(false);
  const [disabledRuleIds, setDisabledRuleIds] = useState<Set<string>>(() => new Set());

  const monthlyBreakdownByCategoryId = useMemo(() => {
    const sortedMonths = [...new Set(createdMonths)].sort((a, b) => a - b);
    const spentMap = new Map<string, Map<number, number>>();
    for (const item of comparableExpenses) {
      let byMonth = spentMap.get(item.categoryId);
      if (!byMonth) {
        byMonth = new Map<number, number>();
        spentMap.set(item.categoryId, byMonth);
      }
      byMonth.set(item.month, (byMonth.get(item.month) ?? 0) + item.amount);
    }
    const budgetMap = new Map<string, Map<number, number>>();
    for (const budget of budgets) {
      let byMonth = budgetMap.get(budget.categoryId);
      if (!byMonth) {
        byMonth = new Map<number, number>();
        budgetMap.set(budget.categoryId, byMonth);
      }
      byMonth.set(budget.month, (byMonth.get(budget.month) ?? 0) + budget.amount + budget.initialCarry);
    }
    const result = new Map<string, Array<{ month: number; spent: number; budget: number | null; remaining: number | null }>>();
    for (const row of categoryRows) {
      const catSpent = spentMap.get(row.id);
      const catBudget = budgetMap.get(row.id);
      const entries = sortedMonths
        .map((month) => {
          const spent = catSpent?.get(month) ?? 0;
          const budget = isAll && catBudget?.has(month) ? (catBudget.get(month) ?? 0) : null;
          return { month, spent, budget, remaining: budget !== null ? budget - spent : null };
        })
        .filter((entry) => entry.spent > 0 || (entry.budget !== null && entry.budget > 0));
      result.set(row.id, entries);
    }
    return result;
  }, [budgets, categoryRows, comparableExpenses, createdMonths, isAll]);

  const toggleCategoryExpand = (categoryId: string) => {
    setExpandedCategoryIds((current) => (current.includes(categoryId) ? current.filter((id) => id !== categoryId) : [...current, categoryId]));
  };

  const renderMonthlyBreakdown = (categoryId: string) => {
    const entries = monthlyBreakdownByCategoryId.get(categoryId) ?? [];
    if (entries.length === 0) {
      return <p className="py-3 text-center text-xs text-muted-foreground">표시할 월별 합산 내역이 없어요.</p>;
    }
    const showBudgetCols = isAll && entries.some((entry) => entry.budget !== null);
    const gridClass = showBudgetCols
      ? 'grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1fr)_1rem] sm:grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_1rem]'
      : 'grid-cols-[2.75rem_minmax(0,1fr)_1rem]';

    return (
      <div className="overflow-hidden rounded-lg border border-border/80 bg-background/70">
        <div className={cn('grid items-center gap-2 border-b border-border/70 bg-muted/40 px-3 py-1.5 text-[11px] font-medium text-muted-foreground', gridClass)}>
          <span>월</span>
          {showBudgetCols ? <span className="hidden text-right sm:block">예산</span> : null}
          <span className="text-right">지출</span>
          {showBudgetCols ? <span className="text-right">남은 예산</span> : null}
          <span aria-hidden="true" />
        </div>
        <ul className="divide-y divide-border/70">
          {entries.map((entry) => {
            const monthKey = `${year}-${String(entry.month).padStart(2, '0')}`;
            const isOver = entry.remaining !== null && entry.remaining < 0;
            return (
              <li key={entry.month}>
              <Link
                href={`/settlement/monthly?month=${monthKey}`}
                className={cn('grid items-center gap-2 px-3 py-2 text-xs tabular-nums transition-colors hover:bg-muted/40', gridClass)}
              >
                  <span className="font-bold text-foreground">{entry.month}월</span>
                  {showBudgetCols ? <span className="hidden text-right text-foreground sm:block">{entry.budget !== null ? formatWon(entry.budget) : '—'}</span> : null}
                  <span className="text-right font-bold text-expense">{formatWon(entry.spent)}</span>
                  {showBudgetCols ? (
                    <span className={cn('text-right font-semibold', entry.remaining === null ? 'text-muted-foreground' : isOver ? 'text-destructive' : 'text-primary')}>
                      {entry.remaining !== null ? formatWon(entry.remaining) : '—'}
                    </span>
                  ) : null}
                  <ChevronRight aria-hidden="true" className="size-3.5 justify-self-end text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  const fixedMonthlyTotal = fixedExpenseRules.reduce((sumVal, rule) => sumVal + rule.monthlyAmount, 0);
  const fixedAnnualTotal = fixedMonthlyTotal * 12;
  const simulatedMonthlySaved = fixedExpenseRules.reduce((sumVal, rule) => (disabledRuleIds.has(rule.id) ? sumVal + rule.monthlyAmount : sumVal), 0);
  const simulatedAnnualSaved = simulatedMonthlySaved * 12;
  const simulatedMonthlyRemaining = fixedMonthlyTotal - simulatedMonthlySaved;
  const simulatedAnnualRemaining = fixedAnnualTotal - simulatedAnnualSaved;
  const showFixedAnnualTile = isAll && fixedExpenseRules.length > 0;

  const toggleRule = (id: string) => {
    setDisabledRuleIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const totalSpentVal = expenseTotal ?? 0;
  const totalUsagePct = isAll && totalBudget && totalBudget > 0 ? Math.round((totalSpentVal / totalBudget) * 100) : null;
  const totalRemaining = isAll && totalBudget !== null ? totalBudget - totalSpentVal : null;
  const exceededCategories = categoryRows.filter((row) => row.budget !== null && row.spent > row.budget).length;
  const sortedCategoryRows = useMemo(() => {
    if (!isAll) return categoryRows;
    return [...categoryRows].sort((a, b) => {
      const aOver = a.budget !== null && a.spent > a.budget ? 1 : 0;
      const bOver = b.budget !== null && b.spent > b.budget ? 1 : 0;
      return bOver - aOver;
    });
  }, [isAll, categoryRows]);
  const consumptionRows = sortedCategoryRows.filter((row) => row.nature !== 'saving');
  const savingRows = sortedCategoryRows.filter((row) => row.nature === 'saving');
  const categorySections = [
    ...(consumptionRows.length > 0 ? [{ key: 'consumption' as const, label: CATEGORY_NATURE_LABELS.consumption, rows: consumptionRows }] : []),
    ...(savingRows.length > 0 ? [{ key: 'saving' as const, label: CATEGORY_NATURE_LABELS.saving_investment, rows: savingRows }] : [])
  ];
  const hasMultipleSections = categorySections.length > 1;
  const summarizeRows = (rows: AnnualBudgetCategoryRow[]) => {
    const budgetRows = rows.filter((row) => row.budget !== null);
    const sectionBudget = budgetRows.length > 0 ? sum(budgetRows.map((row) => row.budget ?? 0)) : null;
    const sectionSpent = sum(rows.map((row) => row.spent));
    const sectionAvg = Math.round(sectionSpent / activeMonthCount);
    const sectionRemaining = isAll && sectionBudget !== null ? sectionBudget - sectionSpent : null;
    const sectionPct = isAll && sectionBudget && sectionBudget > 0 ? Math.round((sectionSpent / sectionBudget) * 100) : null;
    const yoyRows = rows.filter((row) => row.yoyDiff !== null);
    const sectionYoy = yoyRows.length > 0 ? sum(yoyRows.map((row) => row.yoyDiff ?? 0)) : null;
    return { budget: sectionBudget, spent: sectionSpent, avg: sectionAvg, remaining: sectionRemaining, pct: sectionPct, yoy: sectionYoy };
  };

  const prevCumulativePoints = months.reduce<{ running: number; items: Array<{ month: number; amount: number }> }>(
    (acc, month) => {
      const monthSum = sum(prevAllMonthExpenses.filter((entry) => entry.month === month).map((entry) => entry.amount));
      const running = acc.running + monthSum;
      acc.items.push({ month, amount: running });
      return { running, items: acc.items };
    },
    { running: 0, items: [] }
  ).items;

  const currCumulativePoints = months
    .filter((month) => month <= comparisonThroughMonth)
    .reduce<{ running: number; items: Array<{ month: number; amount: number }> }>(
      (acc, month) => {
        const monthSum = sum(comparableExpenses.filter((entry) => entry.month === month).map((entry) => entry.amount));
        const running = acc.running + monthSum;
        if (createdMonths.includes(month) || comparableExpenses.some((entry) => entry.month === month)) {
          acc.items.push({ month, amount: running });
        }
        return { running, items: acc.items };
      },
      { running: 0, items: [] }
    ).items;

  const maxLineVal = Math.max(prevCumulativePoints[prevCumulativePoints.length - 1]?.amount ?? 0, currCumulativePoints[currCumulativePoints.length - 1]?.amount ?? 0, 1);
  const padTop = 18;
  const padBottom = 10;
  const plotH = 100 - padTop - padBottom;
  const toX = (month: number) => 50 + (month - 1) * 100;
  const toXPct = (month: number) => (toX(month) / 1200) * 100;
  const toY = (val: number) => padTop + plotH - (val / maxLineVal) * plotH;

  const prevCoords = prevCumulativePoints.map((pt) => ({ month: pt.month, amount: pt.amount, x: toX(pt.month), xPct: toXPct(pt.month), y: toY(pt.amount) }));
  const currCoords = currCumulativePoints.map((pt) => ({ month: pt.month, amount: pt.amount, x: toX(pt.month), xPct: toXPct(pt.month), y: toY(pt.amount) }));
  const lastCurr = currCoords[currCoords.length - 1];
  const lastPrev = prevCoords[prevCoords.length - 1];
  const prevRefCoord = comparisonThroughMonth < 12 ? prevCoords.find((p) => p.month === comparisonThroughMonth) : undefined;
  const prevCompareCoord = prevRefCoord ?? lastPrev;
  const pointAlignClass = (xPct: number) => (xPct > 88 ? '-translate-x-full' : xPct < 12 ? 'translate-x-0' : '-translate-x-1/2');

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex-row flex-wrap items-baseline justify-between gap-2 pb-3">
        <CardTitle>{isAll ? '연간 예산 · 지출' : '연간 지출'}</CardTitle>
        {hasPrevYearData ? <span className="text-xs text-muted-foreground">{yoyScopeLabel}</span> : null}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {totalBudget === null && expenseTotal === null && !hasPrevExpenseRecords ? (
          <p className="py-4 text-center text-sm text-muted-foreground">{isAll ? '기록된 연간 예산 · 지출 내역이 없어요.' : '선택한 구성원의 연간 지출 내역이 없어요.'}</p>
        ) : (
          <div className="flex flex-1 flex-col">
            {totalSpentVal > 0 ? (
              <div className="mb-4 flex flex-1 flex-col border-b border-border pb-4">
                {yoyExpenseDiff !== null ? (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-lg bg-muted/40 px-3 py-2 text-xs tabular-nums">
                    <span className="font-medium text-muted-foreground">{comparisonThroughMonth < 12 ? `전년 동기(${year - 1}.1~${comparisonThroughMonth}월) 대비` : `${year - 1}년 대비`}</span>
                    <span className={cn('font-extrabold', yoyExpenseDiff < 0 ? 'text-positive' : yoyExpenseDiff > 0 ? 'text-expense' : 'text-foreground')}>
                      {yoyExpenseDiff === 0 ? '동일' : formatSignedWon(yoyExpenseDiff)}
                    </span>
                  </div>
                ) : null}

                <div className="mt-2">
                  <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                    {hasPrevExpenseRecords ? (
                      <span className="inline-flex items-center gap-1">
                        <span aria-hidden="true" className="inline-block h-0.5 w-3 border-t border-dashed border-muted-foreground/70" />
                        {year - 1}년 누적{lastPrev ? ` (${formatChartWon(lastPrev.amount)})` : ''}
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-1 font-semibold text-expense">
                      <span aria-hidden="true" className="inline-block size-2 rounded-full bg-expense" />
                      {year}년 누적{comparisonThroughMonth < 12 ? ` (~${comparisonThroughMonth}월)` : ''}
                    </span>
                  </div>
                  <div className="relative h-24 w-full md:h-28" role="img" aria-label={hasPrevExpenseRecords ? '전년 대비 누적 지출 추이 그래프' : '올해 누적 지출 추이 그래프'}>
                    <svg viewBox="0 0 1200 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
                      <defs>
                        <linearGradient id="annual-expense-area-grad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="hsl(var(--expense))" stopOpacity="0.24" />
                          <stop offset="100%" stopColor="hsl(var(--expense))" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      <line x1="0" y1={padTop + plotH / 2} x2="1200" y2={padTop + plotH / 2} stroke="hsl(var(--border))" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
                      <line x1="0" y1={padTop + plotH} x2="1200" y2={padTop + plotH} stroke="hsl(var(--border-strong))" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                      {currCoords.length > 1 ? (
                        <polygon
                          fill="url(#annual-expense-area-grad)"
                          points={`${currCoords[0]!.x.toFixed(1)},${(padTop + plotH).toFixed(1)} ${currCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} ${currCoords[currCoords.length - 1]!.x.toFixed(1)},${(padTop + plotH).toFixed(1)}`}
                        />
                      ) : null}
                      {hasPrevExpenseRecords ? (
                        <polyline
                          fill="none"
                          stroke="hsl(var(--muted-foreground) / 0.5)"
                          strokeWidth="2"
                          strokeDasharray="5 4"
                          vectorEffect="non-scaling-stroke"
                          points={prevCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                        />
                      ) : null}
                      <polyline
                        fill="none"
                        stroke="hsl(var(--expense))"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                        points={currCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                      />
                    </svg>
                    {hasPrevExpenseRecords
                      ? prevCoords.map((p) => {
                          const isRef = Boolean(prevRefCoord && p.month === prevRefCoord.month);
                          return (
                            <span
                              key={`prev-${p.month}`}
                              aria-hidden="true"
                              className={cn('pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full', isRef ? 'size-2 bg-muted-foreground' : 'size-1.5 bg-muted-foreground/55')}
                              style={{ left: `${p.xPct}%`, top: `${p.y}%` }}
                            />
                          );
                        })
                      : null}
                    {currCoords.map((p) => {
                      const isLast = lastCurr && p.month === lastCurr.month;
                      return (
                        <span
                          key={`curr-${p.month}`}
                          aria-hidden="true"
                          className={cn('pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-expense', isLast ? 'size-2.5 bg-expense' : 'size-2 bg-card')}
                          style={{ left: `${p.xPct}%`, top: `${p.y}%` }}
                        />
                      );
                    })}
                    {lastCurr ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          'pointer-events-none absolute -translate-y-full -mt-1.5 rounded bg-card/85 px-1 text-[10px] leading-tight font-bold whitespace-nowrap text-expense tabular-nums',
                          pointAlignClass(lastCurr.xPct)
                        )}
                        style={{ left: `${lastCurr.xPct}%`, top: `${lastCurr.y}%` }}
                      >
                        {formatChartWon(lastCurr.amount)}
                      </span>
                    ) : null}
                    {hasPrevYearData && prevCompareCoord ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          'pointer-events-none absolute mt-1.5 rounded bg-card/85 px-1 text-[10px] leading-tight font-semibold whitespace-nowrap text-muted-foreground tabular-nums',
                          pointAlignClass(prevCompareCoord.xPct)
                        )}
                        style={{ left: `${prevCompareCoord.xPct}%`, top: `${prevCompareCoord.y}%` }}
                      >
                        {formatChartWon(prevCompareCoord.amount)}
                      </span>
                    ) : null}
                  </div>
                  <div aria-hidden="true" className="mt-1.5 grid grid-cols-12 gap-1 text-center text-[10px] text-muted-foreground tabular-nums sm:text-xs">
                    {months.map((m) => (
                      <span key={m} className="whitespace-nowrap">
                        {m}
                        <span className="hidden sm:inline">월</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="mt-auto">
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <span className="text-sm font-bold text-foreground">지출 합계</span>
                <span className="text-lg font-extrabold text-expense">{amountText(expenseTotal)}</span>
              </div>
              {isAll && totalBudget !== null ? (
                <>
                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>연간 예산 대비 소진율</span>
                      <span className="font-semibold tabular-nums">{totalUsagePct === null ? '—' : `${totalUsagePct}%`}</span>
                    </div>
                    {totalUsagePct !== null ? (
                      <ProgressBar aria-label="연간 예산 대비 지출 소진율" value={totalUsagePct} variant={totalRemaining !== null && totalRemaining < 0 ? 'over' : 'expense'} />
                    ) : null}
                  </div>
                  <dl className="mt-3.5 grid grid-cols-2 divide-x divide-border/70 rounded-xl bg-muted/40 py-2.5 text-center tabular-nums">
                    <div className="px-2">
                      <dt className="text-[11px] font-medium text-muted-foreground">연간 예산 (이월 제외)</dt>
                      <dd className="mt-0.5 truncate text-xs font-bold text-foreground sm:text-sm">{formatWon(totalBudget)}</dd>
                    </div>
                    <div className="px-2">
                      <dt className="text-[11px] font-medium text-muted-foreground">남은 예산</dt>
                      <dd className={cn('mt-0.5 truncate text-xs font-extrabold sm:text-sm', totalRemaining !== null && totalRemaining < 0 ? 'text-destructive' : 'text-primary')}>
                        {totalRemaining !== null ? formatWon(totalRemaining) : '—'}
                      </dd>
                    </div>
                  </dl>
                </>
              ) : null}

              <div className={cn('mt-3.5 grid gap-2.5', showFixedAnnualTile ? 'grid-cols-2' : 'grid-cols-1')}>
                {showFixedAnnualTile ? (
                  <button
                    type="button"
                    onClick={() => setFixedSimModalOpen(true)}
                    className="group flex cursor-pointer flex-col justify-between gap-2.5 rounded-xl border border-expense/20 bg-linear-to-b from-expense-tint/35 to-card p-3.5 text-left transition-colors hover:border-expense/45 hover:from-expense-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-expense-tint text-expense ring-1 ring-inset ring-expense/15">
                        <CalendarClock aria-hidden="true" className="size-4" />
                      </span>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-expense" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate text-xs font-semibold text-muted-foreground">고정 지출 연 환산</p>
                      <p className="truncate text-base font-extrabold text-expense tabular-nums">{formatWon(fixedAnnualTotal)}</p>
                      <p className="truncate text-[11px] font-medium text-muted-foreground tabular-nums">{fixedExpenseRules.length}건 시뮬레이션</p>
                    </div>
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => setCategoriesModalOpen(true)}
                  className={cn(
                    'group flex cursor-pointer flex-col justify-between gap-2.5 rounded-xl border bg-linear-to-b to-card p-3.5 text-left transition-colors active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary',
                    isAll && exceededCategories > 0
                      ? 'border-destructive/20 from-destructive-tint/35 hover:border-destructive/45 hover:from-destructive-tint/55'
                      : 'border-primary/20 from-primary-tint/35 hover:border-primary/45 hover:from-primary-tint/55'
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      className={cn(
                        'inline-flex size-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset',
                        isAll && exceededCategories > 0 ? 'bg-destructive-tint text-destructive ring-destructive/15' : 'bg-primary-tint text-primary ring-primary/15'
                      )}
                    >
                      <LayoutGrid aria-hidden="true" className="size-4" />
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className={cn(
                        'size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5',
                        isAll && exceededCategories > 0 ? 'group-hover:text-destructive' : 'group-hover:text-primary'
                      )}
                    />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-xs font-semibold text-muted-foreground">분류별 내역</p>
                    {isAll && exceededCategories > 0 ? (
                      <p className="truncate text-base font-extrabold text-destructive tabular-nums">예산 초과 {exceededCategories}개</p>
                    ) : (
                      <p className="truncate text-base font-extrabold text-primary tabular-nums">{isAll ? '예산 내 사용 중' : `${categoryRows.length}개 분류`}</p>
                    )}
                    <p className="truncate text-[11px] font-medium text-muted-foreground tabular-nums">전체 {categoryRows.length}개 분류 목록 보기</p>
                  </div>
                </button>
              </div>
            </div>
          </div>
        )}
      </CardContent>

      <ResponsiveOverlay open={fixedSimModalOpen} onOpenChange={setFixedSimModalOpen}>
        <ResponsiveOverlayContent size="lg">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>고정 지출 연 환산 시뮬레이션</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>현재 등록된 활성 고정 지출 기준(월 합계 × 12)이에요. 스위치를 꺼보면 연간 절감액을 확인할 수 있으며 실제 설정은 바뀌지 않아요.</ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>
          <div className="shrink-0 rounded-xl border border-border/80 bg-muted/35 p-3.5 tabular-nums">
            <div className="grid grid-cols-2 divide-x divide-border/70 text-center">
              <div className="px-2">
                <p className="text-[11px] font-medium text-muted-foreground">한 달</p>
                <p className="mt-0.5 text-sm font-extrabold text-foreground sm:text-base">{formatWon(simulatedMonthlyRemaining)}</p>
              </div>
              <div className="px-2">
                <p className="text-[11px] font-medium text-muted-foreground">일 년</p>
                <p className="mt-0.5 text-sm font-extrabold text-expense sm:text-base">{formatWon(simulatedAnnualRemaining)}</p>
              </div>
            </div>
            {simulatedAnnualSaved > 0 ? (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-xs">
                <span className="font-bold text-positive">
                  {disabledRuleIds.size}건을 끄면 일 년에 {formatWon(simulatedAnnualSaved)} 줄어요
                </span>
                <button type="button" onClick={() => setDisabledRuleIds(new Set())} className="inline-flex cursor-pointer items-center gap-1 font-semibold text-muted-foreground hover:text-foreground">
                  <RotateCcw aria-hidden="true" className="size-3" />
                  초기화
                </button>
              </div>
            ) : null}
          </div>
          <ResponsiveOverlayBody>
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {fixedExpenseRules.map((rule) => {
                const isOff = disabledRuleIds.has(rule.id);
                return (
                  <li key={rule.id} className={cn('flex items-center justify-between gap-3 px-3.5 py-3 transition-colors', isOff && 'bg-muted/25')}>
                    <div className="min-w-0 flex-1">
                      <p className={cn('truncate text-sm font-semibold', isOff ? 'text-muted-foreground line-through' : 'text-foreground')}>{rule.title}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                        매월 {rule.day}일 · 연 {formatWon(rule.annualAmount)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className={cn('text-sm font-bold tabular-nums', isOff ? 'text-muted-foreground line-through' : 'text-expense')}>{formatWon(rule.monthlyAmount)}</span>
                      <Switch checked={!isOff} onCheckedChange={() => toggleRule(rule.id)} aria-label={`${rule.title} 시뮬레이션 포함`} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline" size="md">
              <Link href="/expenses/fixed">
                고정 지출 설정
              </Link>
            </Button>
            <Button type="button" variant="primary" size="md" onClick={() => setFixedSimModalOpen(false)}>
              닫기
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>

      <ResponsiveOverlay open={categoriesModalOpen} onOpenChange={setCategoriesModalOpen}>
        <ResponsiveOverlayContent size="xl">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>{year}년 분류별 내역</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>
              {isAll && exceededCategories > 0 ? `연간 예산을 초과한 분류가 ${exceededCategories}개 있어요.` : `총 ${categoryRows.length}개 분류의 연간 ${isAll ? '예산과 지출' : '지출'} 현황이에요.`}
            </ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            <div className="flex shrink-0 flex-col gap-4 md:hidden">
              {categorySections.map((section) => {
                const sectionSummary = summarizeRows(section.rows);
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
                        <span className="text-xs font-bold text-expense">{formatWon(sectionSummary.spent)}</span>
                      </div>
                    ) : null}
                    <div className="flex flex-col divide-y divide-border">
                      {section.rows.map((row) => {
                        const isOver = isAll && row.budget !== null && row.spent > row.budget;
                        const isExpanded = expandedCategoryIds.includes(row.id);
                        const showBudget = isAll && row.budget !== null;
                        const remaining = showBudget && row.budget !== null ? row.budget - row.spent : null;
                        const showYoy = row.yoyDiff !== null;
                        const metricCount = 1 + (showBudget ? 2 : 0) + (showYoy ? 1 : 0);
                        return (
                          <div key={row.id} className={cn('flex flex-col px-list-x py-3.5', isOver && 'bg-destructive-tint/45')}>
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() => toggleCategoryExpand(row.id)}
                              className="flex w-full cursor-pointer flex-col gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            >
                              <div className="flex w-full items-center justify-between gap-2">
                                <span className="inline-flex min-w-0 items-center gap-2 text-sm font-bold text-foreground">
                                  <CategoryIconChip name={row.name} iconKey={row.iconKey} color={row.color} />
                                  <span className="truncate">{row.name}</span>
                                  {isOver ? (
                                    <Badge size="sm" variant="destructive" className="shrink-0">
                                      초과
                                    </Badge>
                                  ) : null}
                                </span>
                                <span className="inline-flex shrink-0 items-center gap-1.5">
                                  <span className="text-sm font-bold text-expense tabular-nums">{formatWon(row.spent)}</span>
                                  <ChevronDown aria-hidden="true" className={cn('size-4 text-muted-foreground transition-transform', isExpanded && 'rotate-180')} />
                                </span>
                              </div>
                            {row.pct !== null ? (
                              <div className="space-y-1">
                                <div className="flex justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                                  <span>소진율</span>
                                  <span className={cn(isOver && 'font-bold text-destructive')}>{isOver ? `${row.pct}% 초과` : `${row.pct}%`}</span>
                                </div>
                                <ProgressBar
                                  aria-label={`${row.name} 연간 예산 대비 소진율`}
                                  value={row.pct}
                                  variant={isOver ? 'over' : 'default'}
                                  className={isOver ? undefined : '[&>div]:bg-[var(--category-color)]'}
                                  style={isOver ? undefined : ({ '--category-color': row.color } as CSSProperties)}
                                />
                              </div>
                            ) : null}
                            {metricCount === 1 ? (
                              <dl className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-xs tabular-nums">
                                <dt className="text-muted-foreground">월평균</dt>
                                <dd className="font-semibold text-foreground">{formatWon(row.avg)}</dd>
                              </dl>
                            ) : (
                              <dl className={cn('grid gap-x-2 gap-y-2 rounded-lg bg-muted/40 px-2.5 py-2 text-center tabular-nums', metricCount === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
                                {showBudget && row.budget !== null ? (
                                  <div className="min-w-0">
                                    <dt className="text-[10px] font-medium text-muted-foreground">연간 예산</dt>
                                    <dd className="mt-0.5 truncate text-xs font-semibold text-foreground">{formatWon(row.budget)}</dd>
                                  </div>
                                ) : null}
                                {remaining !== null ? (
                                  <div className="min-w-0">
                                    <dt className={cn('text-[10px] font-medium', isOver ? 'text-destructive' : 'text-muted-foreground')}>남은 예산</dt>
                                    <dd className={cn('mt-0.5 truncate text-xs font-bold', isOver ? 'text-destructive' : 'text-primary')}>{formatWon(remaining)}</dd>
                                  </div>
                                ) : null}
                                <div className="min-w-0">
                                  <dt className="text-[10px] font-medium text-muted-foreground">월평균</dt>
                                  <dd className="mt-0.5 truncate text-xs font-semibold text-foreground">{formatWon(row.avg)}</dd>
                                </div>
                                {showYoy && row.yoyDiff !== null ? (
                                  <div className="min-w-0">
                                    <dt className="text-[10px] font-medium text-muted-foreground">전년 대비</dt>
                                    <dd className={cn('mt-0.5 truncate text-xs font-bold', row.yoyDiff > 0 ? 'text-expense' : row.yoyDiff < 0 ? 'text-positive' : 'text-muted-foreground')}>
                                      {row.yoyDiff === 0 ? '동일' : formatSignedWon(row.yoyDiff)}
                                    </dd>
                                  </div>
                                ) : null}
                              </dl>
                            )}
                            </button>
                            <AnimatedCollapse open={isExpanded}>
                              <div className="pt-3">{renderMonthlyBreakdown(row.id)}</div>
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
              <table className="w-full border-collapse text-sm tabular-nums">
                <thead className="sticky top-0 z-10 bg-card">
                  <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                    <th className="py-2 pr-3 text-left font-medium whitespace-nowrap">분류</th>
                    {isAll ? <th className="px-3 py-2 text-right font-medium whitespace-nowrap">연간 예산</th> : null}
                    <th className="px-3 py-2 text-right font-medium whitespace-nowrap">연간 지출</th>
                    <th className="px-3 py-2 text-right font-medium whitespace-nowrap">월평균</th>
                    {isAll ? <th className="w-36 px-3 py-2 text-left font-medium whitespace-nowrap">소진율</th> : null}
                    {isAll ? <th className="px-3 py-2 text-right font-medium whitespace-nowrap">남은 예산</th> : null}
                    {hasPrevYearData ? <th className="py-2 pl-3 text-right font-medium whitespace-nowrap">전년 대비</th> : null}
                    <th aria-hidden="true" className="w-7 py-2 pl-2" />
                  </tr>
                </thead>
                {categorySections.map((section, sectionIndex) => {
                  const sectionSummary = summarizeRows(section.rows);
                  const isSaving = section.key === 'saving';
                  const colSpan = 4 + (isAll ? 3 : 0) + (hasPrevYearData ? 1 : 0);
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
                      {section.rows.map((row) => {
                        const isOver = isAll && row.budget !== null && row.spent > row.budget;
                        const isExpanded = expandedCategoryIds.includes(row.id);
                        const remaining = isAll && row.budget !== null ? row.budget - row.spent : null;
                        return (
                          <Fragment key={row.id}>
                            <tr
                              role="button"
                              tabIndex={0}
                              aria-expanded={isExpanded}
                              onClick={() => toggleCategoryExpand(row.id)}
                              onKeyDown={(event) => {
                                if (event.key !== 'Enter' && event.key !== ' ') return;
                                event.preventDefault();
                                toggleCategoryExpand(row.id);
                              }}
                              className={cn('cursor-pointer transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary', isOver && 'bg-destructive-tint/35')}
                            >
                              <td className="py-3 pl-2 pr-3 font-semibold text-foreground whitespace-nowrap">
                                <span className="inline-flex items-center gap-2">
                                  <CategoryIconChip name={row.name} iconKey={row.iconKey} color={row.color} />
                                  <span>{row.name}</span>
                                  {isOver ? (
                                    <Badge size="sm" variant="destructive" className="shrink-0">
                                      초과
                                    </Badge>
                                  ) : null}
                                </span>
                              </td>
                            {isAll ? <td className="px-3 py-3 text-right whitespace-nowrap text-foreground">{amountText(row.budget)}</td> : null}
                            <td className="px-3 py-3 text-right font-semibold whitespace-nowrap text-expense">{amountText(row.spent)}</td>
                            <td className="px-3 py-3 text-right whitespace-nowrap text-muted-foreground">{amountText(row.avg)}</td>
                            {isAll ? (
                              <td className="px-3 py-3">
                                {row.pct !== null ? (
                                  <div className="flex items-center gap-2">
                                    <ProgressBar
                                      value={row.pct}
                                      variant={isOver ? 'over' : 'default'}
                                      className={cn('flex-1', !isOver && '[&>div]:bg-[var(--category-color)]')}
                                      style={isOver ? undefined : ({ '--category-color': row.color } as CSSProperties)}
                                    />
                                    <span className={cn('w-9 text-right text-xs', isOver ? 'font-bold text-destructive' : 'text-muted-foreground')}>{row.pct}%</span>
                                  </div>
                                ) : (
                                  <span className="text-xs text-muted-foreground">—</span>
                                )}
                              </td>
                            ) : null}
                            {isAll ? (
                              <td className={cn('px-3 py-3 text-right font-bold whitespace-nowrap', remaining === null ? 'text-muted-foreground' : isOver ? 'text-destructive' : 'text-primary')}>
                                {remaining === null ? '—' : formatWon(remaining)}
                              </td>
                            ) : null}
                            {hasPrevYearData ? (
                              <td
                                className={cn(
                                  'py-3 pl-3 text-right font-semibold whitespace-nowrap',
                                  row.yoyDiff && row.yoyDiff > 0 ? 'text-expense' : row.yoyDiff && row.yoyDiff < 0 ? 'text-positive' : 'text-muted-foreground'
                                )}
                              >
                                {row.yoyDiff === null ? '—' : row.yoyDiff === 0 ? '동일' : formatSignedWon(row.yoyDiff)}
                              </td>
                            ) : null}
                            <td className="py-3 pl-2 pr-2 text-right">
                              <ChevronDown aria-hidden="true" className={cn('inline-block size-4 text-muted-foreground transition-transform', isExpanded && 'rotate-180')} />
                            </td>
                          </tr>
                          <tr className={cn('bg-muted/20', !isExpanded && 'border-0')}>
                            <td colSpan={colSpan} className="border-0 p-0">
                              <AnimatedCollapse open={isExpanded}>
                                <div className="px-3 py-2.5">{renderMonthlyBreakdown(row.id)}</div>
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
                          {isAll ? <td className="px-3 py-2 text-right whitespace-nowrap text-foreground">{amountText(sectionSummary.budget)}</td> : null}
                          <td className="px-3 py-2 text-right whitespace-nowrap text-expense">{amountText(sectionSummary.spent)}</td>
                          <td className="px-3 py-2 text-right whitespace-nowrap text-muted-foreground">{amountText(sectionSummary.avg)}</td>
                          {isAll ? (
                            <td className={cn('px-3 py-2 text-right whitespace-nowrap', sectionSummary.pct !== null && sectionSummary.pct > 100 ? 'text-destructive' : 'text-muted-foreground')}>
                              {sectionSummary.pct === null ? '—' : `${sectionSummary.pct}%`}
                            </td>
                          ) : null}
                          {isAll ? (
                            <td
                              className={cn(
                                'px-3 py-2 text-right whitespace-nowrap',
                                sectionSummary.remaining === null ? 'text-muted-foreground' : sectionSummary.remaining < 0 ? 'text-destructive' : 'text-primary'
                              )}
                            >
                              {sectionSummary.remaining === null ? '—' : formatWon(sectionSummary.remaining)}
                            </td>
                          ) : null}
                          {hasPrevYearData ? (
                            <td
                              className={cn(
                                'py-2 pl-3 text-right whitespace-nowrap',
                                sectionSummary.yoy && sectionSummary.yoy > 0 ? 'text-expense' : sectionSummary.yoy && sectionSummary.yoy < 0 ? 'text-positive' : 'text-muted-foreground'
                              )}
                            >
                              {sectionSummary.yoy === null ? '—' : sectionSummary.yoy === 0 ? '동일' : formatSignedWon(sectionSummary.yoy)}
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
                    {isAll ? <td className="px-3 py-3 text-right whitespace-nowrap text-foreground">{amountText(totalBudget)}</td> : null}
                    <td className="px-3 py-3 text-right whitespace-nowrap text-expense">{amountText(expenseTotal)}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap text-muted-foreground">{amountText(Math.round(totalSpentVal / activeMonthCount))}</td>
                    {isAll ? (
                      <td className={cn('px-3 py-3 text-right text-xs whitespace-nowrap', totalUsagePct !== null && totalUsagePct > 100 ? 'text-destructive' : 'text-muted-foreground')}>
                        {totalUsagePct === null ? '—' : `${totalUsagePct}%`}
                      </td>
                    ) : null}
                    {isAll ? (
                      <td className={cn('px-3 py-3 text-right whitespace-nowrap', totalRemaining === null ? 'text-muted-foreground' : totalRemaining < 0 ? 'text-destructive' : 'text-primary')}>
                        {totalRemaining === null ? '—' : formatWon(totalRemaining)}
                      </td>
                    ) : null}
                    {hasPrevYearData ? (
                      <td
                        className={cn(
                          'py-3 pl-3 text-right whitespace-nowrap',
                          yoyExpenseDiff && yoyExpenseDiff > 0 ? 'text-expense' : yoyExpenseDiff && yoyExpenseDiff < 0 ? 'text-positive' : 'text-muted-foreground'
                        )}
                      >
                        {yoyExpenseDiff === null ? '—' : yoyExpenseDiff === 0 ? '동일' : formatSignedWon(yoyExpenseDiff)}
                      </td>
                    ) : null}
                    <td aria-hidden="true" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button type="button" variant="primary" size="md" className="w-full sm:w-auto" onClick={() => setCategoriesModalOpen(false)}>
              닫기
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    </Card>
  );
};
