'use client';

import { SummaryHeroCard } from '@repo/ui-composition';
import { Badge, Card, CardContent, CardHeader, CardTitle, Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle, DialogTrigger, NoticeBox, ProgressBar, cn } from '@repo/ui-core';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useMemo, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';

import { MONTHLY_CHART_COLORS, MonthlySpendingChart } from '@/previews/settlement/MonthlySpendingChart';
import { ANNUAL_CATEGORIES, annualIncomeExpenseChange, annualIncomeNet, getAnnualExample, type AnnualOwner } from '@/previews/settlement/annual-settlement-data';
import { useAnnualChartTooltip } from '@/previews/settlement/use-annual-chart-tooltip';
import { CategoryIcon } from '@/shared/CategoryIcon';
import { formatSignedWon, formatWon } from '@/shared/design-format';

type ChartPoint = {
  month: number;
  first: number | null;
  second?: number | null;
  third?: number | null;
  description: string;
  status?: string;
};

const months = Array.from({ length: 12 }, (_, index) => index + 1);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const sumOrNull = (values: number[]) => (values.length ? sum(values) : null);
const amountText = (amount: number | null) => (amount === null ? '—' : formatWon(amount));
const tableAmount = (amount: number | null) => (amount === null ? '—' : formatWon(amount).replace(/원$/, ''));
const compactChartWon = (amount: number) => (Math.abs(amount) >= 10_000 ? `${Math.round(amount / 10_000).toLocaleString('ko-KR')}만` : formatWon(amount));
type OwnerId = Exclude<AnnualOwner, 'all'>;

const INCOME_KIND_COLORS: Record<string, string> = {
  근로소득: 'hsl(var(--income))',
  사업소득: 'hsl(var(--positive))',
  이자소득: 'hsl(var(--chart-3))',
  배당소득: 'hsl(var(--chart-4))',
  연금소득: 'hsl(var(--chart-1))',
  기타소득: 'hsl(var(--chart-5))',
  퇴직소득: 'hsl(var(--brand-secondary))',
  '자산 처분': '#64748B',
  '기타 입금': '#94A3B8'
};

const AnnualChart = ({
  points,
  firstLabel,
  secondLabel,
  thirdLabel,
  showYAxis = false
}: {
  points: ChartPoint[];
  firstLabel: string;
  secondLabel?: string;
  thirdLabel?: string;
  showYAxis?: boolean;
}) => {
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
  const activeIndex = hoveredMonth ?? selectedMonth;
  const activePoint = activeIndex === null ? null : points[activeIndex];
  const hasTooltipValue = activePoint !== null && activePoint !== undefined && [activePoint.first, activePoint.second, activePoint.third].some((value) => value !== null && value !== undefined);
  const { wrapperRef, viewportRef, chartRef, tooltipRef } = useAnnualChartTooltip(activeIndex, points.length);
  const values = points.flatMap((point) => [point.first, point.second, point.third]).filter((value): value is number => typeof value === 'number');
  const positiveMax = Math.max(0, ...values.filter((value) => value > 0));
  const targetStep = Math.max(1, positiveMax || 1_000_000) / 4;
  const stepMagnitude = 10 ** Math.floor(Math.log10(targetStep));
  const normalizedStep = targetStep / stepMagnitude;
  const stepFactor = [1, 2, 2.5, 5, 10].find((factor) => factor >= normalizedStep) ?? 10;
  const axisStep = stepFactor * stepMagnitude;
  const axisMax = Math.ceil(Math.max(positiveMax, 1_000_000) / axisStep) * axisStep;
  const axisTicks = Array.from({ length: 5 }, (_, index) => axisMax * (1 - index / 4));
  const baseline = 150;
  const yForAmount = (amount: number) => baseline - (amount / axisMax) * 140;
  const linePath = (valueAt: (point: ChartPoint) => number | null | undefined) => {
    let path = '';
    let isNewSegment = true;

    points.forEach((point, index) => {
      const amount = valueAt(point);
      if (amount === null || amount === undefined) {
        isNewSegment = true;
        return;
      }

      const x = 50 + index * 100;
      const y = yForAmount(amount);
      path += `${isNewSegment ? 'M' : 'L'}${x} ${y} `;
      isNewSegment = false;
    });

    return path.trim();
  };
  const monthAt = (event: PointerEvent<HTMLDivElement> | MouseEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const axisWidth = showYAxis ? 48 : 0;
    const plotWidth = bounds.width - axisWidth;
    return Math.max(0, Math.min(points.length - 1, Math.floor(((event.clientX - bounds.left - axisWidth) / plotWidth) * points.length)));
  };
  const onChartKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = selectedMonth ?? 0;
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? Math.min(points.length - 1, current + 1)
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? Math.max(0, current - 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? points.length - 1
              : null;
    if (next !== null) {
      event.preventDefault();
      setHoveredMonth(null);
      setSelectedMonth(next);
      const chart = event.currentTarget;
      const viewport = chart.parentElement?.parentElement;
      if (viewport && viewport.scrollWidth > viewport.clientWidth) {
        const chartBounds = chart.getBoundingClientRect();
        const viewportBounds = viewport.getBoundingClientRect();
        const monthCenter = chartBounds.left + ((next + 0.5) / points.length) * chartBounds.width;
        if (monthCenter < viewportBounds.left || monthCenter > viewportBounds.right) {
          viewport.scrollLeft += monthCenter - (viewportBounds.left + viewportBounds.width / 2);
        }
      }
    }
  };
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" viewBox="0 0 20 8" className="h-2 w-5">
            <path d="M1 4h18" stroke={secondLabel ? 'hsl(var(--income))' : 'hsl(var(--primary))'} strokeWidth="2" />
            <circle cx="10" cy="4" r="2.5" fill={secondLabel ? 'hsl(var(--income))' : 'hsl(var(--primary))'} />
          </svg>
          {firstLabel}
        </span>
        {secondLabel ? (
          <span className="inline-flex items-center gap-1.5">
            <svg aria-hidden="true" viewBox="0 0 20 8" className="h-2 w-5">
              <path d="M1 4h18" stroke="hsl(var(--expense))" strokeWidth="2" />
              <circle cx="10" cy="4" r="2.5" fill="hsl(var(--expense))" />
            </svg>
            {secondLabel}
          </span>
        ) : null}
        {thirdLabel ? (
          <span className="inline-flex items-center gap-1.5">
            <svg aria-hidden="true" viewBox="0 0 20 8" className="h-2 w-5">
              <path d="M1 4h18" stroke="hsl(var(--primary))" strokeWidth="2" />
              <circle cx="10" cy="4" r="2.5" fill="hsl(var(--primary))" />
            </svg>
            {thirdLabel}
          </span>
        ) : null}
      </div>
      {values.length === 0 ? <p className="mb-2 text-right text-xs text-muted-foreground">표시할 금액이 없어요</p> : null}
      <div ref={wrapperRef} className="relative">
        <div ref={viewportRef} className="max-w-full overflow-x-auto overscroll-x-contain">
          <div>
            <div
              ref={chartRef}
              role="slider"
              tabIndex={0}
              aria-label={`${firstLabel}${secondLabel ? ` · ${secondLabel}` : ''}${thirdLabel ? ` · ${thirdLabel}` : ''} 월별 금액${showYAxis ? ', 축 단위 만원' : ''}, 방향키로 월 선택`}
              aria-valuemin={1}
              aria-valuemax={12}
              aria-valuenow={(activeIndex ?? 0) + 1}
              aria-valuetext={points[activeIndex ?? 0]?.description}
              className="relative flex h-44 pt-4 pb-2 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              onPointerMove={(event) => {
                if (event.pointerType === 'mouse') setHoveredMonth(monthAt(event));
              }}
              onPointerLeave={() => setHoveredMonth(null)}
              onClick={(event) => setSelectedMonth(monthAt(event))}
              onFocus={() => setSelectedMonth((previous) => previous ?? 0)}
              onBlur={() => setSelectedMonth(null)}
              onKeyDown={onChartKeyDown}
            >
              {showYAxis ? (
                <div aria-hidden="true" className="relative w-12 shrink-0 text-right text-[10px] leading-none text-muted-foreground tabular-nums">
                  {axisTicks.map((tick, index) => (
                    <span key={index} className="absolute right-1 -translate-y-1/2 whitespace-nowrap" style={{ top: `${((10 + index * 35) / 160) * 100}%` }}>
                      {tick === 0 ? '0원' : `${tick / 10_000}만`}
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="relative min-w-0 flex-1">
                <svg aria-hidden="true" viewBox="0 0 1200 160" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
                  {showYAxis ? (
                    axisTicks.map((tick, index) => {
                      const y = 10 + index * 35;
                      return <line key={tick} x1="0" y1={y} x2="1200" y2={y} stroke={index === axisTicks.length - 1 ? 'hsl(var(--border-strong))' : 'hsl(var(--border))'} strokeWidth="1" />;
                    })
                  ) : (
                    <line x1="0" y1={baseline} x2="1200" y2={baseline} stroke="hsl(var(--border-strong))" strokeWidth="1" />
                  )}
                  {showYAxis ? <line x1="0" y1="10" x2="0" y2={baseline} stroke="hsl(var(--border-strong))" strokeWidth="1" /> : null}
                  <path
                    d={linePath((point) => point.first)}
                    fill="none"
                    stroke={secondLabel ? 'hsl(var(--income))' : 'hsl(var(--primary))'}
                    strokeWidth="3"
                    vectorEffect="non-scaling-stroke"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {secondLabel ? (
                    <path
                      d={linePath((point) => point.second)}
                      fill="none"
                      stroke="hsl(var(--expense))"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null}
                  {thirdLabel ? (
                    <path
                      d={linePath((point) => point.third)}
                      fill="none"
                      stroke="hsl(var(--primary))"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null}
                </svg>
                {points.map((point, index) => {
                  const leftPct = ((50 + index * 100) / 1200) * 100;
                  return [
                    { value: point.first, color: secondLabel ? 'hsl(var(--income))' : 'hsl(var(--primary))' },
                    ...(secondLabel ? [{ value: point.second, color: 'hsl(var(--expense))' }] : []),
                    ...(thirdLabel ? [{ value: point.third, color: 'hsl(var(--primary))' }] : [])
                  ].map(({ value, color }, seriesIndex) =>
                    value === null || value === undefined ? null : (
                      <span
                        key={`${point.month}-${seriesIndex}`}
                        aria-hidden="true"
                        className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-card"
                        style={{
                          left: `${leftPct}%`,
                          top: `${(yForAmount(value) / 160) * 100}%`,
                          borderColor: color
                        }}
                      />
                    )
                  );
                })}
                {(() => {
                  const getExtrema = (getter: (point: ChartPoint) => number | null | undefined, toneClass: string, seriesKey: string) => {
                    const valid = points
                      .map((pt, index) => ({ index, value: getter(pt) }))
                      .filter((entry): entry is { index: number; value: number } => entry.value !== null && entry.value !== undefined);
                    if (valid.length === 0) return [];
                    const maxItem = valid.reduce((best, item) => (item.value > best.value ? item : best), valid[0]!);
                    const minItem = valid.reduce((best, item) => (item.value < best.value ? item : best), valid[0]!);
                    const labels: Array<{ key: string; index: number; value: number; position: 'top' | 'bottom'; toneClass: string }> = [
                      { key: `${seriesKey}-max`, ...maxItem, position: 'top', toneClass }
                    ];
                    if (minItem.index !== maxItem.index) {
                      labels.push({ key: `${seriesKey}-min`, ...minItem, position: 'bottom', toneClass });
                    }
                    return labels;
                  };

                  const extremaLabels = [
                    ...getExtrema((point) => point.first, secondLabel ? 'text-income' : 'text-primary', 'first'),
                    ...(secondLabel ? getExtrema((point) => point.second, 'text-expense', 'second') : []),
                    ...(thirdLabel ? getExtrema((point) => point.third, 'text-primary', 'third') : [])
                  ];

                  return extremaLabels.map((item) => {
                    const leftPct = ((50 + item.index * 100) / 1200) * 100;
                    const topPct = (yForAmount(item.value) / 160) * 100;
                    const alignClass = leftPct > 88 ? '-translate-x-full' : leftPct < 12 ? 'translate-x-0' : '-translate-x-1/2';
                    return (
                      <span
                        key={item.key}
                        aria-hidden="true"
                        className={cn(
                          'pointer-events-none absolute rounded bg-card/85 px-1 text-[10px] leading-tight font-bold whitespace-nowrap tabular-nums',
                          alignClass,
                          item.position === 'top' ? '-translate-y-full -mt-1.5' : 'mt-1.5',
                          item.toneClass
                        )}
                        style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                      >
                        {compactChartWon(item.value)}
                      </span>
                    );
                  });
                })()}
              </div>
            </div>
            <div className="flex">
              {showYAxis ? <span aria-hidden="true" className="w-12 shrink-0" /> : null}
              <div aria-hidden="true" className="mt-2 grid min-w-0 flex-1 grid-cols-12 gap-1 text-center text-[10px] text-muted-foreground tabular-nums sm:gap-2 sm:text-xs">
                {points.map((point) => (
                  <span key={point.month} className="whitespace-nowrap">
                    {point.month}
                    <span className="hidden sm:inline">월</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
        {activePoint && (hasTooltipValue || activePoint.status) ? (
          <div
            ref={tooltipRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-1 z-20 max-w-52 rounded-md border border-border-strong bg-surface-elevated px-3 py-2 text-xs text-foreground shadow-md"
            style={{ visibility: 'hidden' }}
          >
            <p className="mb-1 font-bold">{activePoint.month}월</p>
            {activePoint.first !== null && activePoint.first !== undefined ? (
              <p>
                {firstLabel} <strong className="tabular-nums">{formatWon(activePoint.first)}</strong>
              </p>
            ) : null}
            {secondLabel && activePoint.second !== null && activePoint.second !== undefined ? (
              <p>
                {secondLabel} <strong className="tabular-nums">{formatWon(activePoint.second)}</strong>
              </p>
            ) : null}
            {thirdLabel && activePoint.third !== null && activePoint.third !== undefined ? (
              <p>
                {thirdLabel} <strong className="tabular-nums">{formatWon(activePoint.third)}</strong>
              </p>
            ) : null}
            {activePoint.status ? <p className="mt-1 text-muted-foreground">{activePoint.status}</p> : null}
          </div>
        ) : null}
      </div>
      <ul className="sr-only">
        {points.map((point) => (
          <li key={point.month}>{point.description}</li>
        ))}
      </ul>
    </div>
  );
};

export const AnnualSettlementNotice = ({ year }: { year: number }) => {
  const example = useMemo(() => getAnnualExample(year), [year]);
  const annualBudgetChecks = months.map((month) => {
    const incomeItems = example.incomes.filter((income) => income.month === month);
    const budgetItems = example.budgets.filter((budget) => budget.month === month);
    if (!incomeItems.length) return { month, difference: null, missingBudget: false };
    if (!ANNUAL_CATEGORIES.every((category) => budgetItems.some((budget) => budget.category === category.id))) return { month, difference: null, missingBudget: true };
    return { month, difference: sum(incomeItems.map(annualIncomeNet)) - sum(budgetItems.map((budget) => budget.amount)), missingBudget: false };
  });
  const differenceMonths = annualBudgetChecks.flatMap((item) => (item.difference !== null && item.difference !== 0 ? [{ month: item.month, amount: item.difference }] : []));
  const unverifiedMonths = annualBudgetChecks.filter((item) => item.missingBudget);

  if (!differenceMonths.length && !unverifiedMonths.length) return null;

  return (
    <NoticeBox variant="warning">
      {differenceMonths.length ? (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-start justify-between gap-2 leading-5 font-bold [&::-webkit-details-marker]:hidden">
            <span>수입과 예산 간 {formatSignedWon(sum(differenceMonths.map((item) => item.amount)))} 차이가 있습니다.</span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180" />
          </summary>
          <div className="mt-3 space-y-1">
            {differenceMonths.map((item) => (
              <div key={item.month} className="flex justify-between gap-3 tabular-nums">
                <span>{item.month}월</span>
                <strong>{formatSignedWon(item.amount)}</strong>
              </div>
            ))}
          </div>
        </details>
      ) : null}
      {unverifiedMonths.length ? <p>예산 미확인 {unverifiedMonths.length}개월</p> : null}
    </NoticeBox>
  );
};

export const AnnualSettlementView = ({ year, ownerSelection }: { year: number; ownerSelection: OwnerId[] | null }) => {
  const example = useMemo(() => getAnnualExample(year), [year]);
  const prevExample = useMemo(() => getAnnualExample(year - 1), [year]);
  const isAll = ownerSelection === null;
  const isNone = ownerSelection !== null && ownerSelection.length === 0;
  const selectionKey = ownerSelection === null ? 'all' : [...ownerSelection].sort().join('-') || 'none';
  const incomes = example.incomes.filter((income) => ownerSelection === null || ownerSelection.includes(income.owner));
  const expenses = example.expenses.filter((expense) => ownerSelection === null || ownerSelection.includes(expense.owner));
  const incomeTotal = sumOrNull(incomes.map(annualIncomeNet));
  const paymentTotal = incomes.length && incomes.every((income) => income.payments.length) ? sum(incomes.flatMap((income) => income.payments.map((item) => item.amount))) : null;
  const deductionTotal = incomes.length && incomes.every((income) => income.deductions.length) ? sum(incomes.flatMap((income) => income.deductions.map((item) => item.amount))) : null;
  const expenseTotal = sumOrNull(expenses.map((expense) => expense.amount));
  const annualBalance = annualIncomeExpenseChange(incomes, expenses, example.remainingAsOfMonth);

  const comparisonThroughMonth = example.remainingAsOfMonth ?? 12;
  const activeMonthCount = Math.max(1, example.createdMonths.length);
  const comparableIncomes = incomes.filter((income) => income.month <= comparisonThroughMonth);
  const comparableExpenses = expenses.filter((expense) => expense.month <= comparisonThroughMonth);
  const prevIncomes = prevExample.incomes.filter((income) => (ownerSelection === null || ownerSelection.includes(income.owner)) && income.month <= comparisonThroughMonth);
  const prevExpenses = prevExample.expenses.filter((expense) => (ownerSelection === null || ownerSelection.includes(expense.owner)) && expense.month <= comparisonThroughMonth);
  const hasPrevYearData = prevIncomes.length > 0 || prevExpenses.length > 0;
  const hasPrevExpenseRecords = prevExpenses.length > 0;
  const prevIncomeTotal = sumOrNull(prevIncomes.map(annualIncomeNet));
  const prevExpenseTotal = sumOrNull(prevExpenses.map((expense) => expense.amount));
  const currComparableIncome = sumOrNull(comparableIncomes.map(annualIncomeNet));
  const currComparableExpense = sumOrNull(comparableExpenses.map((expense) => expense.amount));
  const yoyIncomeDiff = hasPrevYearData && currComparableIncome !== null && prevIncomeTotal !== null ? currComparableIncome - prevIncomeTotal : null;
  const yoyExpenseDiff = hasPrevYearData && currComparableExpense !== null && prevExpenseTotal !== null ? currComparableExpense - prevExpenseTotal : null;
  const yoyScopeLabel = comparisonThroughMonth < 12 ? `${year - 1}년 1~${comparisonThroughMonth}월 대비` : `${year - 1}년 대비`;

  const monthStatus = (month: number, hasRecords: boolean) => {
    if (hasRecords) return '';
    return example.createdMonths.includes(month) ? '내역 없음' : '월 준비 전';
  };
  const monthlyPoints = months.reduce<{ carryOver: number; items: ChartPoint[] }>(
    (acc, month) => {
      const monthIncomes = incomes.filter((income) => income.month === month);
      const monthExpenses = expenses.filter((expense) => expense.month === month);
      const monthAllExpenses = example.expenses.filter((expense) => expense.month === month);
      const monthBudgets = example.budgets.filter((budget) => budget.month === month);
      const first = sumOrNull(monthIncomes.map(annualIncomeNet));
      const second = sumOrNull(monthExpenses.map((expense) => expense.amount));
      const baseBudget = sumOrNull(monthBudgets.map((budget) => budget.amount));
      const third = isAll && baseBudget !== null ? baseBudget + acc.carryOver : null;
      const nextCarryOver = baseBudget !== null ? baseBudget + acc.carryOver - sum(monthAllExpenses.map((expense) => expense.amount)) : acc.carryOver;
      const status = monthStatus(month, monthIncomes.length > 0 || monthExpenses.length > 0 || (isAll && baseBudget !== null));
      acc.items.push({
        month,
        first,
        second,
        third,
        status,
        description: `${month}월, 수입 ${amountText(first)}, 지출 ${amountText(second)}${isAll ? `, 예산(이월 포함) ${amountText(third)}` : ''}${status ? `, ${status}` : ''}`
      });
      return { carryOver: nextCarryOver, items: acc.items };
    },
    { carryOver: 0, items: [] }
  ).items;

  return (
    <div className="flex min-w-0 flex-col gap-stack-mobile lg:gap-stack-desktop">
      <h2 className="sr-only">{year}년 연간 결산</h2>

      <section aria-label="연간 요약">
        <SummaryHeroCard
          variant="hero"
          title="연간 잔액"
          titleAs="span"
          helpLabel="연간 잔액 계산 기준 안내"
          helpText={example.remainingAsOfMonth === null ? '기준월 없음' : `1~${example.remainingAsOfMonth}월 수입 − 지출`}
          value={amountText(annualBalance)}
          mobileSummary={[
            { label: '연간 수입액', value: amountText(incomeTotal) },
            { label: '연간 지출액', value: amountText(expenseTotal) }
          ]}
          groups={[
            {
              key: 'annual-income',
              hideOnMobileDetails: true,
              items: [{ label: '연간 수입액', value: amountText(incomeTotal) }]
            },
            {
              key: 'annual-income-breakdown',
              items: [
                { label: '지급액', value: amountText(paymentTotal) },
                { label: '공제액', value: amountText(deductionTotal) }
              ]
            },
            {
              key: 'annual-expense',
              hideOnMobileDetails: true,
              items: [{ label: '연간 지출액', value: amountText(expenseTotal) }]
            }
          ]}
        />
      </section>

      {!isNone
        ? (() => {
            const totalIncomeVal = incomeTotal ?? 0;
            const totalExpenseVal = expenseTotal ?? 0;
            const avgIncome = Math.round(totalIncomeVal / activeMonthCount);
            const avgExpense = Math.round(totalExpenseVal / activeMonthCount);
            const maxAvgFlow = Math.max(avgIncome, avgExpense, 1);
            const avgIncomePct = Math.round((avgIncome / maxAvgFlow) * 100);
            const avgExpensePct = Math.round((avgExpense / maxAvgFlow) * 100);
            const spendToIncomePct = totalIncomeVal > 0 ? Math.round((totalExpenseVal / totalIncomeVal) * 100) : null;

            const expenseMonths = monthlyPoints.filter((pt): pt is typeof pt & { second: number } => pt.second !== null && pt.second !== undefined && pt.second > 0);
            const peakMonth = expenseMonths.length > 0 ? expenseMonths.reduce((max, pt) => (pt.second > max.second ? pt : max), expenseMonths[0]!) : null;
            const lowMonth = expenseMonths.length > 1 ? expenseMonths.reduce((min, pt) => (pt.second < min.second ? pt : min), expenseMonths[0]!) : null;

            const annualCategoryTotals = ANNUAL_CATEGORIES.map((category, index) => ({
              id: category.id,
              name: category.name,
              spent: expenses.filter((entry) => entry.category === category.id).reduce((acc, entry) => acc + entry.amount, 0),
              color: MONTHLY_CHART_COLORS[index % MONTHLY_CHART_COLORS.length] ?? 'hsl(var(--primary))'
            }))
              .filter((item) => item.spent > 0)
              .sort((a, b) => b.spent - a.spent);
            const totalAnnualCatSpent = annualCategoryTotals.reduce((acc, item) => acc + item.spent, 0);
            const topAnnualCategories =
              annualCategoryTotals.length > 4
                ? [
                    ...annualCategoryTotals.slice(0, 3),
                    {
                      id: '__rest__',
                      name: `외 ${annualCategoryTotals.length - 3}개`,
                      spent: annualCategoryTotals.slice(3).reduce((acc, item) => acc + item.spent, 0),
                      color: 'hsl(var(--muted-foreground) / 0.45)'
                    }
                  ]
                : annualCategoryTotals;

            return (
              <section aria-label="연간 핵심 통계" className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Card className="flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">월평균 수입 · 지출</h3>
                    {spendToIncomePct !== null ? (
                      <Badge variant={spendToIncomePct > 100 ? 'expense' : 'income'} className="font-bold tabular-nums">
                        수입의 {spendToIncomePct}% 지출
                      </Badge>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-2.5 text-xs tabular-nums">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-muted-foreground">월평균 수입</span>
                        <span className="font-bold text-income">{totalIncomeVal > 0 ? formatWon(avgIncome) : '—'}</span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-income transition-all" style={{ width: `${avgIncomePct}%` }} />
                      </div>
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-muted-foreground">월평균 지출</span>
                        <span className="font-bold text-expense">{totalExpenseVal > 0 ? formatWon(avgExpense) : '—'}</span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-expense transition-all" style={{ width: `${avgExpensePct}%` }} />
                      </div>
                    </div>
                  </div>

                  {yoyIncomeDiff !== null || yoyExpenseDiff !== null ? (
                    <div className="flex flex-col gap-1 border-t border-border pt-2.5 text-[11px] text-muted-foreground tabular-nums">
                      <span className="font-medium">{yoyScopeLabel}</span>
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        {yoyIncomeDiff !== null ? (
                          <span>
                            수입{' '}
                            <strong className={cn('font-semibold', yoyIncomeDiff > 0 ? 'text-income' : yoyIncomeDiff < 0 ? 'text-expense' : 'text-foreground')}>
                              {yoyIncomeDiff === 0 ? '동일' : formatSignedWon(yoyIncomeDiff)}
                            </strong>
                          </span>
                        ) : null}
                        {yoyExpenseDiff !== null ? (
                          <span>
                            지출{' '}
                            <strong className={cn('font-semibold', yoyExpenseDiff > 0 ? 'text-expense' : yoyExpenseDiff < 0 ? 'text-positive' : 'text-foreground')}>
                              {yoyExpenseDiff === 0 ? '동일' : formatSignedWon(yoyExpenseDiff)}
                            </strong>
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ) : peakMonth ? (
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-2.5 text-[11px] text-muted-foreground tabular-nums">
                      <span>
                        최다 지출 <strong className="font-semibold text-expense">{peakMonth.month}월</strong> ({formatWon(peakMonth.second)})
                      </span>
                      {lowMonth && lowMonth.month !== peakMonth.month ? (
                        <span>
                          최소 <strong className="font-semibold text-positive">{lowMonth.month}월</strong> ({formatWon(lowMonth.second)})
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </Card>

                <Card className="flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">연간 분류별 지출 비율</h3>
                    {totalAnnualCatSpent > 0 ? (
                      <Dialog>
                        <DialogTrigger asChild>
                          <button type="button" className="-my-1 inline-flex cursor-pointer items-center gap-0.5 text-xs font-semibold text-primary hover:underline">
                            <span>전체 보기</span>
                            <ChevronRight aria-hidden="true" className="size-3.5" />
                          </button>
                        </DialogTrigger>
                        <DialogContent
                          aria-describedby={undefined}
                          onOpenAutoFocus={(event) => {
                            event.preventDefault();
                            (event.target as HTMLElement).querySelector<HTMLButtonElement>('button[aria-label="닫기"]')?.focus();
                          }}
                        >
                          <DialogHeader>
                            <DialogTitle>{year}년 분류별 지출 비율</DialogTitle>
                          </DialogHeader>
                          <DialogBody>
                            <MonthlySpendingChart categories={annualCategoryTotals.map((item) => ({ id: item.id, name: item.name, spent: item.spent }))} />
                          </DialogBody>
                        </DialogContent>
                      </Dialog>
                    ) : null}
                  </div>

                  {totalAnnualCatSpent > 0 ? (
                    <>
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                        {annualCategoryTotals.map((item) => (
                          <div
                            key={item.id}
                            title={`${item.name} ${Math.round((item.spent / totalAnnualCatSpent) * 100)}%`}
                            style={{ width: `${(item.spent / totalAnnualCatSpent) * 100}%`, backgroundColor: item.color }}
                            className="h-full first:rounded-l-full last:rounded-r-full"
                          />
                        ))}
                      </div>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs tabular-nums">
                        {topAnnualCategories.map((item) => {
                          const pct = Math.round((item.spent / totalAnnualCatSpent) * 100);
                          return (
                            <div key={item.id} className="flex min-w-0 items-center justify-between gap-1.5">
                              <dt className="flex min-w-0 items-center gap-1.5">
                                <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                                <span className="truncate text-muted-foreground">{item.name}</span>
                              </dt>
                              <dd className="shrink-0 font-bold text-foreground">{pct}%</dd>
                            </div>
                          );
                        })}
                      </dl>
                    </>
                  ) : (
                    <p className="py-4 text-center text-xs text-muted-foreground">기록된 연간 지출 내역이 없어요.</p>
                  )}
                </Card>
              </section>
            );
          })()
        : null}

      <Card>
        <CardHeader className="gap-1 pb-4">
          <CardTitle>{isAll ? '월별 수입 · 예산 · 지출' : '월별 수입 · 지출'}</CardTitle>
        </CardHeader>
        <CardContent>
          {isNone ? (
            <p className="text-sm text-muted-foreground">구성원을 선택해 주세요.</p>
          ) : (
            <AnnualChart key={`${year}-${selectionKey}-monthly`} points={monthlyPoints} firstLabel="수입" secondLabel="지출" thirdLabel={isAll ? '예산 (이월 포함)' : undefined} />
          )}
          {!isNone ? (
            <details className="mt-5 border-t border-border pt-3">
              <summary className="min-h-control-lg cursor-pointer py-2 text-sm font-semibold text-primary">월별 금액 자세히 보기</summary>
              <div className="mt-2 divide-y divide-border">
                <div
                  className={cn(
                    'grid gap-1 bg-background py-2 text-right text-xs text-muted-foreground',
                    isAll ? 'grid-cols-[2.5rem_repeat(4,minmax(0,1fr))]' : 'grid-cols-[2.75rem_repeat(3,minmax(0,1fr))]'
                  )}
                >
                  <span className="text-left">월 (원)</span>
                  <span>수입</span>
                  {isAll ? <span>예산</span> : null}
                  <span>지출</span>
                  <span>차액</span>
                </div>
                {monthlyPoints.map((point) => (
                  <div
                    key={point.month}
                    className={cn('grid gap-1 py-3 text-right text-xs tabular-nums', isAll ? 'grid-cols-[2.5rem_repeat(4,minmax(0,1fr))]' : 'grid-cols-[2.75rem_repeat(3,minmax(0,1fr))]')}
                  >
                    <span className="text-left font-semibold text-foreground">{point.month}월</span>
                    <span className="whitespace-nowrap text-income">{tableAmount(point.first)}</span>
                    {isAll ? <span className="whitespace-nowrap text-primary">{tableAmount(point.third ?? null)}</span> : null}
                    <span className="whitespace-nowrap text-expense">{tableAmount(point.second ?? null)}</span>
                    <span className="font-semibold whitespace-nowrap">{tableAmount(point.first === null && point.second == null ? null : (point.first ?? 0) - (point.second ?? 0))}</span>
                    {point.status ? <span className={cn('text-left text-muted-foreground', isAll ? 'col-span-5' : 'col-span-4')}>{point.status}</span> : null}
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row flex-wrap items-baseline justify-between gap-2 pb-3">
          <CardTitle>연간 예산 · 지출</CardTitle>
          {hasPrevYearData ? <span className="text-xs text-muted-foreground">{yoyScopeLabel}</span> : null}
        </CardHeader>
        <CardContent>
          {isNone ? (
            <p className="text-sm text-muted-foreground">구성원을 선택해 주세요.</p>
          ) : (
            (() => {
              const totalBudget = sumOrNull(example.budgets.map((entry) => entry.amount));
              const totalSpentVal = expenseTotal ?? 0;
              const totalUsagePct = isAll && totalBudget && totalBudget > 0 ? Math.round((totalSpentVal / totalBudget) * 100) : null;
              const totalRemaining = isAll && totalBudget !== null ? totalBudget - totalSpentVal : null;
              const categoryRows = ANNUAL_CATEGORIES.map((item, index) => {
                const budget = sumOrNull(example.budgets.filter((entry) => entry.category === item.id).map((entry) => entry.amount));
                const spent = sum(expenses.filter((entry) => entry.category === item.id).map((entry) => entry.amount));
                const comparableSpent = sum(comparableExpenses.filter((entry) => entry.category === item.id).map((entry) => entry.amount));
                const prevSpent = hasPrevYearData ? sum(prevExpenses.filter((entry) => entry.category === item.id).map((entry) => entry.amount)) : null;
                const yoyDiff = prevSpent !== null ? comparableSpent - prevSpent : null;
                const avg = Math.round(spent / activeMonthCount);
                const pct = isAll && budget && budget > 0 ? Math.round((spent / budget) * 100) : null;
                return {
                  id: item.id,
                  name: item.name,
                  color: MONTHLY_CHART_COLORS[index % MONTHLY_CHART_COLORS.length] ?? 'hsl(var(--primary))',
                  budget,
                  spent,
                  avg,
                  pct,
                  yoyDiff
                };
              });

              if (totalBudget === null && totalSpentVal === 0) {
                return <p className="text-sm text-muted-foreground">기록된 연간 예산 · 지출 내역이 없어요.</p>;
              }

              const prevAllMonthExpenses = prevExample.expenses.filter((expense) => ownerSelection === null || ownerSelection.includes(expense.owner));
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
                    acc.items.push({ month, amount: running });
                    return { running, items: acc.items };
                  },
                  { running: 0, items: [] }
                ).items;

              return (
                <div>
                  <div>
                    {totalSpentVal > 0 ? (
                      <div className="mb-3.5 border-b border-border pb-3.5">
                        {yoyExpenseDiff !== null ? (
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs tabular-nums">
                            <span className="font-semibold text-muted-foreground">
                              {comparisonThroughMonth < 12 ? `전년 동기(${year - 1}.1~${comparisonThroughMonth}월) 대비` : `${year - 1}년 대비`}
                            </span>
                            <span className={cn('font-bold', yoyExpenseDiff < 0 ? 'text-positive' : yoyExpenseDiff > 0 ? 'text-expense' : 'text-foreground')}>
                              {yoyExpenseDiff === 0 ? '동일' : formatSignedWon(yoyExpenseDiff)}
                            </span>
                          </div>
                        ) : null}
                        {(() => {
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
                            <div className="mt-2">
                              <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                                {hasPrevExpenseRecords ? (
                                  <span className="inline-flex items-center gap-1">
                                    <span aria-hidden="true" className="inline-block h-0.5 w-3 border-t border-dashed border-muted-foreground/70" />
                                    {year - 1}년 누적{lastPrev ? ` (${compactChartWon(lastPrev.amount)})` : ''}
                                  </span>
                                ) : null}
                                <span className="inline-flex items-center gap-1 font-semibold text-expense">
                                  <span aria-hidden="true" className="inline-block size-2 rounded-full bg-expense" />
                                  {year}년 누적{comparisonThroughMonth < 12 ? ` (~${comparisonThroughMonth}월)` : ''}
                                </span>
                              </div>
                              <div className="relative h-24 w-full md:h-28" role="img" aria-label={hasPrevExpenseRecords ? '전년 대비 누적 지출 추이 그래프' : '올해 누적 지출 추이 그래프'}>
                                <svg viewBox="0 0 1200 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
                                  <line
                                    x1="0"
                                    y1={padTop + plotH / 2}
                                    x2="1200"
                                    y2={padTop + plotH / 2}
                                    stroke="hsl(var(--border))"
                                    strokeWidth="1"
                                    strokeDasharray="3 3"
                                    vectorEffect="non-scaling-stroke"
                                  />
                                  <line x1="0" y1={padTop + plotH} x2="1200" y2={padTop + plotH} stroke="hsl(var(--border-strong))" strokeWidth="1" vectorEffect="non-scaling-stroke" />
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
                                          className={cn(
                                            'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full',
                                            isRef ? 'size-2 bg-muted-foreground' : 'size-1.5 bg-muted-foreground/55'
                                          )}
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
                                      className={cn(
                                        'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-expense',
                                        isLast ? 'size-2.5 bg-expense' : 'size-2 bg-card'
                                      )}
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
                                    {compactChartWon(lastCurr.amount)}
                                  </span>
                                ) : null}
                                {hasPrevExpenseRecords && prevCompareCoord ? (
                                  <span
                                    aria-hidden="true"
                                    className={cn(
                                      'pointer-events-none absolute mt-1.5 rounded bg-card/85 px-1 text-[10px] leading-tight font-semibold whitespace-nowrap text-muted-foreground tabular-nums',
                                      pointAlignClass(prevCompareCoord.xPct)
                                    )}
                                    style={{ left: `${prevCompareCoord.xPct}%`, top: `${prevCompareCoord.y}%` }}
                                  >
                                    {compactChartWon(prevCompareCoord.amount)}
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
                          );
                        })()}
                      </div>
                    ) : null}
                    <div className="flex items-baseline justify-between gap-2 tabular-nums">
                      <span className="text-sm font-bold text-foreground">지출 합계</span>
                      <span className="text-lg font-extrabold text-expense">{amountText(expenseTotal)}</span>
                    </div>
                    {isAll && totalBudget !== null ? (
                      <>
                        <div className="mt-2.5">
                          <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                            <span>연간 예산 대비 소진율</span>
                            <span className="font-semibold tabular-nums">{totalUsagePct === null ? '—' : `${totalUsagePct}%`}</span>
                          </div>
                          {totalUsagePct !== null ? (
                            <ProgressBar aria-label="연간 예산 대비 지출 소진율" value={totalUsagePct} variant={totalRemaining !== null && totalRemaining < 0 ? 'over' : 'expense'} />
                          ) : null}
                        </div>
                        <dl className="mt-2.5 space-y-1 text-xs tabular-nums">
                          <div className="flex justify-between gap-3">
                            <dt className="text-muted-foreground">연간 예산 (이월 제외)</dt>
                            <dd className="font-semibold text-foreground">{formatWon(totalBudget)}</dd>
                          </div>
                          {totalRemaining !== null ? (
                            <div className="flex justify-between gap-3">
                              <dt className="font-semibold text-foreground">{totalRemaining < 0 ? '초과 금액' : '남은 예산'}</dt>
                              <dd className={cn('font-bold', totalRemaining < 0 ? 'text-destructive' : 'text-foreground')}>{formatWon(Math.abs(totalRemaining))}</dd>
                            </div>
                          ) : null}
                        </dl>
                      </>
                    ) : null}
                  </div>

                  <details className="group/annual-budget mt-3 border-t border-border">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
                      <span>분류별 내역</span>
                      <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open/annual-budget:rotate-180" />
                    </summary>
                    <div className="pt-2">
                      {/* Mobile Stacked Category Summary */}
                      <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-background px-3.5 md:hidden">
                        {categoryRows.map((row) => (
                          <div key={row.id} className="flex flex-col gap-2.5 py-3.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-2 text-sm font-bold text-foreground">
                                <CategoryIcon name={row.name} size="xs" withChip />
                                <span>{row.name}</span>
                              </span>
                              <span className="text-sm font-bold text-expense tabular-nums">{formatWon(row.spent)}</span>
                            </div>
                            {row.pct !== null ? (
                              <div className="space-y-1">
                                <div className="flex justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                                  <span>소진율</span>
                                  <span>{row.pct}%</span>
                                </div>
                                <ProgressBar
                                  aria-label={`${row.name} 연간 예산 대비 소진율`}
                                  value={row.pct}
                                  className="[&>div]:bg-[var(--category-color)]"
                                  style={{ '--category-color': row.color } as CSSProperties}
                                />
                              </div>
                            ) : null}
                            <dl className="space-y-1 text-xs tabular-nums">
                              {isAll && row.budget !== null ? (
                                <div className="flex justify-between gap-3">
                                  <dt className="text-muted-foreground">연간 예산</dt>
                                  <dd>{formatWon(row.budget)}</dd>
                                </div>
                              ) : null}
                              <div className="flex justify-between gap-3">
                                <dt className="text-muted-foreground">월평균</dt>
                                <dd>{formatWon(row.avg)}</dd>
                              </div>
                              {row.yoyDiff !== null ? (
                                <div className="flex justify-between gap-3">
                                  <dt className="text-muted-foreground">전년 대비</dt>
                                  <dd className={cn('font-semibold', row.yoyDiff > 0 ? 'text-expense' : row.yoyDiff < 0 ? 'text-positive' : 'text-muted-foreground')}>
                                    {row.yoyDiff === 0 ? '동일' : formatSignedWon(row.yoyDiff)}
                                  </dd>
                                </div>
                              ) : null}
                            </dl>
                          </div>
                        ))}
                      </div>

                      {/* Tablet / PC Compact Annual Summary Table */}
                      <div className="hidden md:block">
                        <table className="w-full border-collapse text-sm tabular-nums">
                          <thead>
                            <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                              <th className="py-2 pr-3 text-left font-medium">분류</th>
                              {isAll ? <th className="px-3 py-2 text-right font-medium">연간 예산</th> : null}
                              <th className="px-3 py-2 text-right font-medium">연간 지출</th>
                              <th className="px-3 py-2 text-right font-medium">월평균</th>
                              {isAll ? <th className="w-36 px-3 py-2 text-left font-medium">소진율</th> : null}
                              {hasPrevYearData ? <th className="py-2 pl-3 text-right font-medium">전년 대비</th> : null}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {categoryRows.map((row) => (
                              <tr key={row.id}>
                                <td className="py-3 pr-3 font-semibold text-foreground">
                                  <span className="inline-flex items-center gap-2">
                                    <CategoryIcon name={row.name} size="xs" withChip />
                                    <span>{row.name}</span>
                                  </span>
                                </td>
                                {isAll ? <td className="px-3 py-3 text-right text-foreground">{tableAmount(row.budget)}</td> : null}
                                <td className="px-3 py-3 text-right font-semibold text-expense">{tableAmount(row.spent)}</td>
                                <td className="px-3 py-3 text-right text-muted-foreground">{tableAmount(row.avg)}</td>
                                {isAll ? (
                                  <td className="px-3 py-3">
                                    {row.pct !== null ? (
                                      <div className="flex items-center gap-2">
                                        <ProgressBar value={row.pct} className="flex-1 [&>div]:bg-[var(--category-color)]" style={{ '--category-color': row.color } as CSSProperties} />
                                        <span className="w-9 text-right text-xs text-muted-foreground">{row.pct}%</span>
                                      </div>
                                    ) : (
                                      <span className="text-xs text-muted-foreground">—</span>
                                    )}
                                  </td>
                                ) : null}
                                {hasPrevYearData ? (
                                  <td
                                    className={cn(
                                      'py-3 pl-3 text-right font-semibold',
                                      row.yoyDiff && row.yoyDiff > 0 ? 'text-expense' : row.yoyDiff && row.yoyDiff < 0 ? 'text-positive' : 'text-muted-foreground'
                                    )}
                                  >
                                    {row.yoyDiff === null ? '—' : row.yoyDiff === 0 ? '동일' : formatSignedWon(row.yoyDiff).replace(/원$/, '')}
                                  </td>
                                ) : null}
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="border-t border-border font-bold">
                              <th scope="row" className="py-3 pr-3 text-left text-foreground">
                                합계
                              </th>
                              {isAll ? <td className="px-3 py-3 text-right text-foreground">{tableAmount(totalBudget)}</td> : null}
                              <td className="px-3 py-3 text-right text-expense">{tableAmount(expenseTotal)}</td>
                              <td className="px-3 py-3 text-right text-muted-foreground">{tableAmount(Math.round(totalSpentVal / activeMonthCount))}</td>
                              {isAll ? <td className="px-3 py-3 text-right text-xs text-muted-foreground">{totalUsagePct === null ? '—' : `${totalUsagePct}%`}</td> : null}
                              {hasPrevYearData ? (
                                <td
                                  className={cn(
                                    'py-3 pl-3 text-right',
                                    yoyExpenseDiff && yoyExpenseDiff > 0 ? 'text-expense' : yoyExpenseDiff && yoyExpenseDiff < 0 ? 'text-positive' : 'text-muted-foreground'
                                  )}
                                >
                                  {yoyExpenseDiff === null ? '—' : yoyExpenseDiff === 0 ? '동일' : formatSignedWon(yoyExpenseDiff).replace(/원$/, '')}
                                </td>
                              ) : null}
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  </details>
                </div>
              );
            })()
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row flex-wrap items-baseline justify-between gap-2 pb-3">
          <CardTitle>연간 수입 · 공제</CardTitle>
          {hasPrevYearData ? <span className="text-xs text-muted-foreground">{yoyScopeLabel}</span> : null}
        </CardHeader>
        <CardContent>
          {isNone ? (
            <p className="text-sm text-muted-foreground">구성원을 선택해 주세요.</p>
          ) : incomes.length === 0 ? (
            <p className="text-sm text-muted-foreground">기록된 연간 수입 내역이 없어요.</p>
          ) : (
            (() => {
              const groupByKind = (records: typeof incomes) => {
                const map = new Map<string, { payments: number; deductions: number; net: number }>();
                for (const record of records) {
                  const prev = map.get(record.kind) ?? { payments: 0, deductions: 0, net: 0 };
                  const pay = sum(record.payments.map((row) => row.amount));
                  const ded = sum(record.deductions.map((row) => row.amount));
                  map.set(record.kind, {
                    payments: prev.payments + pay,
                    deductions: prev.deductions + ded,
                    net: prev.net + (pay - ded)
                  });
                }
                return [...map.entries()]
                  .sort((a, b) => b[1].net - a[1].net)
                  .map(([kind, totals]) => ({
                    kind,
                    ...totals,
                    color: INCOME_KIND_COLORS[kind] ?? 'hsl(var(--income))'
                  }));
              };

              const currKinds = groupByKind(incomes);
              const comparableCurrKinds = new Map(groupByKind(comparableIncomes).map((item) => [item.kind, item.net]));
              const prevKinds = groupByKind(prevIncomes);
              const prevKindMap = new Map(prevKinds.map((item) => [item.kind, item.net]));
              const allKindLegend = [...new Map([...currKinds, ...prevKinds].map((item) => [item.kind, item.color])).entries()];
              const currNetTotal = incomeTotal ?? 0;
              const prevNetTotal = prevIncomeTotal ?? 0;
              const maxCompareNet = Math.max(currComparableIncome ?? currNetTotal, prevNetTotal, 1);

              return (
                <div>
                  <div className="mb-3.5 border-b border-border pb-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs tabular-nums">
                      <span className="font-semibold text-muted-foreground">
                        {hasPrevYearData ? (comparisonThroughMonth < 12 ? `전년 동기(${year - 1}.1~${comparisonThroughMonth}월) 대비` : `${year - 1}년 대비`) : '소득 종류별 구성'}
                      </span>
                      {yoyIncomeDiff !== null ? (
                        <span className={cn('font-bold', yoyIncomeDiff > 0 ? 'text-income' : yoyIncomeDiff < 0 ? 'text-expense' : 'text-foreground')}>
                          {yoyIncomeDiff === 0 ? '전년과 동일' : formatSignedWon(yoyIncomeDiff)}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-2.5 flex flex-col gap-2 text-xs tabular-nums">
                      {[
                        ...(hasPrevYearData
                          ? [{ label: comparisonThroughMonth < 12 ? `${year - 1}년 (1~${comparisonThroughMonth}월)` : `${year - 1}년`, total: prevNetTotal, segments: prevKinds, isCurrent: false }]
                          : []),
                        {
                          label: hasPrevYearData && comparisonThroughMonth < 12 ? `${year}년 (1~${comparisonThroughMonth}월)` : `${year}년`,
                          total: hasPrevYearData ? (currComparableIncome ?? currNetTotal) : currNetTotal,
                          segments: hasPrevYearData ? groupByKind(comparableIncomes) : currKinds,
                          isCurrent: true
                        }
                      ].map((row) => (
                        <div key={row.label} className="flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className={cn('text-[11px]', row.isCurrent ? 'font-bold text-foreground' : 'font-medium text-muted-foreground')}>{row.label}</span>
                            <span className={cn('text-[11px]', row.isCurrent ? 'font-bold text-income' : 'font-medium text-muted-foreground')}>{formatWon(row.total)}</span>
                          </div>
                          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                            {row.segments
                              .filter((seg) => seg.net > 0)
                              .map((seg) => (
                                <div
                                  key={`${row.label}-${seg.kind}`}
                                  title={`${seg.kind} ${formatWon(seg.net)}`}
                                  className={cn('h-full first:rounded-l-full last:rounded-r-full', !row.isCurrent && 'opacity-55')}
                                  style={{ width: `${(seg.net / maxCompareNet) * 100}%`, backgroundColor: seg.color }}
                                />
                              ))}
                          </div>
                        </div>
                      ))}
                    </div>
                    {allKindLegend.length > 0 ? (
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                        {allKindLegend.map(([kind, color]) => (
                          <span key={kind} className="inline-flex items-center gap-1">
                            <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                            <span>{kind}</span>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  {/* Mobile Stacked Income Kind Summary */}
                  <div className="flex flex-col divide-y divide-border md:hidden">
                    {currKinds.map((row) => {
                      const prevVal = prevKindMap.get(row.kind) ?? 0;
                      const currCompVal = comparableCurrKinds.get(row.kind) ?? 0;
                      const yoyDiff = hasPrevYearData ? currCompVal - prevVal : null;
                      return (
                        <div key={row.kind} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-sm font-bold text-foreground">
                              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                              <span>{row.kind}</span>
                            </span>
                            <span className="text-sm font-bold text-income tabular-nums">{formatWon(row.net)}</span>
                          </div>
                          <dl className="space-y-1 text-xs tabular-nums">
                            <div className="flex justify-between gap-3">
                              <dt className="text-muted-foreground">지급액</dt>
                              <dd>{formatWon(row.payments)}</dd>
                            </div>
                            <div className="flex justify-between gap-3">
                              <dt className="text-muted-foreground">공제액</dt>
                              <dd>{formatWon(row.deductions)}</dd>
                            </div>
                            {yoyDiff !== null ? (
                              <div className="flex justify-between gap-3">
                                <dt className="text-muted-foreground">전년 대비</dt>
                                <dd className={cn('font-semibold', yoyDiff > 0 ? 'text-income' : yoyDiff < 0 ? 'text-expense' : 'text-muted-foreground')}>
                                  {yoyDiff === 0 ? '동일' : formatSignedWon(yoyDiff)}
                                </dd>
                              </div>
                            ) : null}
                          </dl>
                        </div>
                      );
                    })}
                  </div>

                  {/* Tablet / PC Compact Income Kind Table */}
                  <div className="hidden md:block">
                    <table className="w-full border-collapse text-sm tabular-nums">
                      <thead>
                        <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                          <th className="py-2 pr-3 text-left font-medium">소득 종류</th>
                          <th className="px-3 py-2 text-right font-medium">지급액</th>
                          <th className="px-3 py-2 text-right font-medium">공제액</th>
                          <th className="px-3 py-2 text-right font-medium">실수령액</th>
                          {hasPrevYearData ? <th className="py-2 pl-3 text-right font-medium">전년 대비</th> : null}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {currKinds.map((row) => {
                          const prevVal = prevKindMap.get(row.kind) ?? 0;
                          const currCompVal = comparableCurrKinds.get(row.kind) ?? 0;
                          const yoyDiff = hasPrevYearData ? currCompVal - prevVal : null;
                          return (
                            <tr key={row.kind}>
                              <td className="py-3 pr-3 font-semibold text-foreground">
                                <span className="inline-flex items-center gap-2">
                                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                                  <span>{row.kind}</span>
                                </span>
                              </td>
                              <td className="px-3 py-3 text-right text-foreground">{tableAmount(row.payments)}</td>
                              <td className="px-3 py-3 text-right text-muted-foreground">{tableAmount(row.deductions)}</td>
                              <td className="px-3 py-3 text-right font-semibold text-income">{tableAmount(row.net)}</td>
                              {hasPrevYearData ? (
                                <td className={cn('py-3 pl-3 text-right font-semibold', yoyDiff && yoyDiff > 0 ? 'text-income' : yoyDiff && yoyDiff < 0 ? 'text-expense' : 'text-muted-foreground')}>
                                  {yoyDiff === null ? '—' : yoyDiff === 0 ? '동일' : formatSignedWon(yoyDiff).replace(/원$/, '')}
                                </td>
                              ) : null}
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-border font-bold">
                          <th scope="row" className="py-3 pr-3 text-left text-foreground">
                            합계
                          </th>
                          <td className="px-3 py-3 text-right text-foreground">{tableAmount(paymentTotal)}</td>
                          <td className="px-3 py-3 text-right text-muted-foreground">{tableAmount(deductionTotal)}</td>
                          <td className="px-3 py-3 text-right text-income">{tableAmount(incomeTotal)}</td>
                          {hasPrevYearData ? (
                            <td
                              className={cn('py-3 pl-3 text-right', yoyIncomeDiff && yoyIncomeDiff > 0 ? 'text-income' : yoyIncomeDiff && yoyIncomeDiff < 0 ? 'text-expense' : 'text-muted-foreground')}
                            >
                              {yoyIncomeDiff === null ? '—' : yoyIncomeDiff === 0 ? '동일' : formatSignedWon(yoyIncomeDiff).replace(/원$/, '')}
                            </td>
                          ) : null}
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              );
            })()
          )}
        </CardContent>
      </Card>
    </div>
  );
};
