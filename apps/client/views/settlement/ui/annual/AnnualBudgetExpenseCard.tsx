'use client';

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Card, CardContent, CardHeader, CardTitle, ProgressBar, cn } from '@repo/ui-core';
import type { CSSProperties } from 'react';

import type { AnnualSettlementExpenseItem } from '../../model/annual-settlement-data';

import { CategoryIcon, type CategoryIconKey } from '@/entities/ledger';
import { getCategoryChipToneClass } from '@/features/ledger-budget';
import { formatChartWon, formatSignedWon, formatWon } from '@/shared/lib';

const months = Array.from({ length: 12 }, (_, index) => index + 1);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const amountText = (amount: number | null) => (amount === null ? '—' : formatWon(amount));
const tableAmount = (amount: number | null) => (amount === null ? '—' : formatWon(amount).replace(/원$/, ''));

export type AnnualBudgetCategoryRow = {
  id: string;
  name: string;
  color: string;
  iconKey?: string;
  budget: number | null;
  spent: number;
  avg: number;
  pct: number | null;
  yoyDiff: number | null;
};

/** 디자인 앱 규격의 연간 예산·지출 카드(전년 대비 누적 지출 SVG 차트, 소진율 바, 분류별 내역). */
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
  categoryRows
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
  categoryRows: AnnualBudgetCategoryRow[];
}) => {
  const totalSpentVal = expenseTotal ?? 0;
  const totalUsagePct = isAll && totalBudget && totalBudget > 0 ? Math.round((totalSpentVal / totalBudget) * 100) : null;
  const totalRemaining = isAll && totalBudget !== null ? totalBudget - totalSpentVal : null;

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
        if (createdMonths.includes(month) || monthSum > 0) {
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
    <Card>
      <CardHeader className="flex-row flex-wrap items-baseline justify-between gap-2 pb-3">
        <CardTitle>연간 예산 · 지출</CardTitle>
        {hasPrevYearData ? <span className="text-xs text-muted-foreground">{yoyScopeLabel}</span> : null}
      </CardHeader>
      <CardContent>
        {totalBudget === null && totalSpentVal === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">기록된 연간 예산 · 지출 내역이 없어요.</p>
        ) : (
          <div>
            <div>
              {totalSpentVal > 0 ? (
                <div className="mb-4 border-b border-border pb-4">
                  {yoyExpenseDiff !== null ? (
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs tabular-nums">
                      <span className="font-semibold text-muted-foreground">{comparisonThroughMonth < 12 ? `전년 동기(${year - 1}.1~${comparisonThroughMonth}월) 대비` : `${year - 1}년 대비`}</span>
                      <span className={cn('font-bold', yoyExpenseDiff < 0 ? 'text-positive' : yoyExpenseDiff > 0 ? 'text-expense' : 'text-foreground')}>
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
                        <line x1="0" y1={padTop + plotH / 2} x2="1200" y2={padTop + plotH / 2} stroke="hsl(var(--border))" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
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
                      {hasPrevExpenseRecords && prevCompareCoord ? (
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
                  <dl className="mt-3 space-y-1 text-xs tabular-nums">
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

            <Accordion type="single" collapsible className="mt-3 border-t border-border">
              <AccordionItem value="categories" className="border-b-0">
                <AccordionTrigger className="min-h-11 py-2 text-sm font-semibold text-primary hover:no-underline">
                  <span>분류별 내역</span>
                </AccordionTrigger>
                <AccordionContent className="[&>div]:pb-0">
                  <div className="pt-2">
                <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-background px-list-x md:hidden">
                  {categoryRows.map((row) => (
                    <div key={row.id} className="flex flex-col gap-section-gap py-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-sm font-bold text-foreground">
                          <span aria-hidden="true" className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-full', getCategoryChipToneClass(row.color))} style={{ backgroundColor: row.color }}>
                            <CategoryIcon name={row.name} iconKey={row.iconKey as CategoryIconKey | undefined} size="xs" />
                          </span>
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
                              <span aria-hidden="true" className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-full', getCategoryChipToneClass(row.color))} style={{ backgroundColor: row.color }}>
                                <CategoryIcon name={row.name} iconKey={row.iconKey as CategoryIconKey | undefined} size="xs" />
                              </span>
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
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
