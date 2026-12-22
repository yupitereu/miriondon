'use client';

import { CATEGORY_NATURE_LABELS } from '@repo/domain';
import { Badge, Card, Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle, DialogTrigger, cn } from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';

import type { CategoryBudgetItem } from '../../model/monthly-settlement-data';
import { ExpenseRatioModeToggle, ExpenseStructureBreakdown, type ExpenseRatioMode } from '../shared/RatioBreakdownCard';

import { MONTHLY_CHART_COLORS, MonthlySpendingChart } from './MonthlySpendingChart';

import { formatSignedWon, formatWon } from '@/shared/lib';

export const MonthlyOverviewCharts = ({
  hasMonthIncome,
  budgetIncome,
  totalSpent,
  savingSpent,
  totalConsumptionSpent,
  fixedSpent,
  variableSpent,
  installmentSpent,
  categoryBudgets
}: {
  hasMonthIncome: boolean;
  budgetIncome: number;
  totalSpent: number;
  savingSpent: number;
  totalConsumptionSpent: number;
  fixedSpent: number;
  variableSpent: number;
  installmentSpent: number;
  categoryBudgets: CategoryBudgetItem[];
}) => {
  const [ratioMode, setRatioMode] = useState<ExpenseRatioMode>('category');
  const incomeAmount = hasMonthIncome ? budgetIncome : 0;
  const expenseAmount = totalSpent;
  const maxFlow = Math.max(incomeAmount, expenseAmount, 1);
  const incomePct = Math.round((incomeAmount / maxFlow) * 100);
  const expensePct = Math.max(0, Math.round((expenseAmount / maxFlow) * 100));
  const consumptionPct = Math.max(0, Math.round((totalConsumptionSpent / maxFlow) * 100));
  const savingPct = Math.max(0, expensePct - consumptionPct);
  const spendToIncomePct = incomeAmount > 0 ? Math.round((expenseAmount / incomeAmount) * 100) : null;
  const savingToIncomePct = incomeAmount > 0 ? Math.round((savingSpent / incomeAmount) * 100) : null;
  const netBalance = incomeAmount - expenseAmount;

  const rankedCategories = categoryBudgets
    .map((item, index) => ({
      id: item.id,
      name: item.name,
      nature: item.nature,
      spent: item.filteredSpent,
      color: MONTHLY_CHART_COLORS[index % MONTHLY_CHART_COLORS.length] ?? 'hsl(var(--primary))'
    }))
    .filter((item) => item.spent > 0)
    .sort((a, b) => b.spent - a.spent);

  const totalCategorySpent = rankedCategories.reduce((sum, item) => sum + item.spent, 0);
  const topLegendCategories =
    rankedCategories.length > 4
      ? [
          ...rankedCategories.slice(0, 3),
          {
            id: '__rest__',
            name: `외 ${rankedCategories.length - 3}개`,
            nature: 'consumption' as const,
            spent: rankedCategories.slice(3).reduce((sum, item) => sum + item.spent, 0),
            color: 'hsl(var(--muted-foreground) / 0.45)'
          }
        ]
      : rankedCategories;

  return (
    <section aria-label="월간 지출 요약 그래프" className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <Card className="flex flex-col gap-3">
        <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">수입 대비 지출</h3>
          {spendToIncomePct !== null ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={spendToIncomePct > 100 ? 'expense' : 'neutral'} className="font-bold tabular-nums">
                지출 {spendToIncomePct}%
              </Badge>
              {savingToIncomePct !== null && savingSpent > 0 ? (
                <Badge variant="income" className="font-bold tabular-nums">
                  저축률 {savingToIncomePct}%
                </Badge>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-section-gap text-xs tabular-nums">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-muted-foreground">수입</span>
              <span className="font-bold text-income">{formatWon(incomeAmount)}</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-income transition-all" style={{ width: `${incomePct}%` }} />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-muted-foreground">지출</span>
              <span className="font-bold text-expense">{formatWon(expenseAmount)}</span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
              {savingSpent > 0 ? (
                <>
                  <div className="h-full bg-expense transition-all" style={{ width: `${consumptionPct}%` }} />
                  <div className="h-full bg-income transition-all" style={{ width: `${savingPct}%` }} />
                </>
              ) : (
                <div className="h-full rounded-full bg-expense transition-all" style={{ width: `${expensePct}%` }} />
              )}
            </div>
            {savingSpent > 0 ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-expense" />
                  <span>
                    {CATEGORY_NATURE_LABELS.consumption} {formatWon(totalConsumptionSpent)}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-income" />
                  <span>
                    {CATEGORY_NATURE_LABELS.saving_investment} {formatWon(savingSpent)}
                  </span>
                </span>
              </div>
            ) : null}
          </div>
        </div>

        {hasMonthIncome ? (
          <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3 text-xs tabular-nums">
            <span className="text-muted-foreground">수입 − 지출</span>
            <span className={cn('font-bold', netBalance >= 0 ? 'text-income' : 'text-expense')}>{formatSignedWon(netBalance)}</span>
          </div>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-3">
        <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-foreground">지출 비율</h3>
            <ExpenseRatioModeToggle value={ratioMode} onChange={setRatioMode} />
          </div>
          {ratioMode === 'category' && totalCategorySpent > 0 ? (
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
                  <DialogTitle>분류별 지출 비율</DialogTitle>
                </DialogHeader>
                <DialogBody>
                  <MonthlySpendingChart categories={categoryBudgets.map((item) => ({ id: item.id, name: item.name, spent: item.filteredSpent }))} />
                </DialogBody>
              </DialogContent>
            </Dialog>
          ) : ratioMode === 'structure' ? (
            <Badge variant="neutral" className="font-semibold">
              저축성 지출 제외
            </Badge>
          ) : null}
        </div>

        {ratioMode === 'structure' ? (
          <ExpenseStructureBreakdown fixedSpent={fixedSpent} variableSpent={variableSpent} installmentSpent={installmentSpent} emptyText="이번 달 소비성 지출 내역이 없어요." />
        ) : totalCategorySpent > 0 ? (
          <div className="flex flex-1 flex-col gap-3 pt-5">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
              {rankedCategories.map((item) => (
                <div
                  key={item.id}
                  title={`${item.name} ${Math.round((item.spent / totalCategorySpent) * 100)}%`}
                  style={{ width: `${(item.spent / totalCategorySpent) * 100}%`, backgroundColor: item.color }}
                  className="h-full first:rounded-l-full last:rounded-r-full"
                />
              ))}
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs tabular-nums">
              {topLegendCategories.map((item) => {
                const pct = Math.round((item.spent / totalCategorySpent) * 100);
                return (
                  <div key={item.id} className="flex min-w-0 items-center justify-between gap-1.5">
                    <dt className="flex min-w-0 items-center gap-1.5">
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="truncate text-muted-foreground">{item.name}</span>
                      {item.nature === 'saving' ? (
                        <Badge size="sm" variant="income" className="shrink-0">
                          {CATEGORY_NATURE_LABELS.saving_investment}
                        </Badge>
                      ) : null}
                    </dt>
                    <dd className="shrink-0 font-bold text-foreground">{pct}%</dd>
                  </div>
                );
              })}
            </dl>
            <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3 text-xs tabular-nums">
              <span className="text-muted-foreground">총 지출</span>
              <span className="font-bold text-foreground">{formatWon(totalCategorySpent)}</span>
            </div>
          </div>
        ) : (
          <p className="py-4 text-center text-xs text-muted-foreground">이번 달 지출 내역이 없어요.</p>
        )}
      </Card>
    </section>
  );
};
