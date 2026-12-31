'use client';

import { CATEGORY_NATURE_LABELS } from '@repo/domain';
import { Badge, Card, Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle, DialogTrigger, cn } from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';

import type { CategoryBudgetItem } from '../../model/monthly-settlement-data';
import { ExpenseNatureBreakdown, ExpenseRatioModeToggle, type ExpenseRatioMode } from '../shared/RatioBreakdownCard';

import { MONTHLY_CHART_COLORS, MonthlySpendingChart } from './MonthlySpendingChart';

import { CategoryIconChip, getCategoryColorValue } from '@/features/ledger-budget';
import { formatSignedWon, formatWon } from '@/shared/lib';

export const MonthlyOverviewCharts = ({
  hasMonthIncome,
  budgetIncome,
  fixedIncome,
  variableIncome,
  totalSpent,
  savingSpent,
  totalConsumptionSpent,
  fixedSpent,
  variableSpent,
  categoryBudgets,
  expenseCount,
  referenceDay
}: {
  hasMonthIncome: boolean;
  budgetIncome: number;
  fixedIncome: number;
  variableIncome: number;
  totalSpent: number;
  savingSpent: number;
  totalConsumptionSpent: number;
  fixedSpent: number;
  variableSpent: number;
  categoryBudgets: CategoryBudgetItem[];
  expenseCount: number;
  referenceDay: number;
}) => {
  const [ratioMode, setRatioMode] = useState<ExpenseRatioMode>('category');
  const incomeAmount = hasMonthIncome ? budgetIncome : 0;
  const safeFixedIncome = hasMonthIncome ? Math.max(0, fixedIncome) : 0;
  const safeVariableIncome = hasMonthIncome ? Math.max(0, variableIncome) : 0;
  const expenseAmount = totalSpent;
  const maxFlow = Math.max(incomeAmount, expenseAmount, 1);
  const incomePct = Math.round((incomeAmount / maxFlow) * 100);
  const fixedIncomePct = safeFixedIncome > 0 && safeVariableIncome > 0 ? Math.max(0, Math.round((safeFixedIncome / maxFlow) * 100)) : 0;
  const variableIncomePct = safeFixedIncome > 0 && safeVariableIncome > 0 ? Math.max(0, incomePct - fixedIncomePct) : 0;
  // 음수 지출은 원금 그대로 표시하고, 비율로 나눌 수 있을 때만 막대를 분할한다.
  const structureTotal = fixedSpent >= 0 && variableSpent >= 0 ? fixedSpent + variableSpent : 0;
  const expensePct = Math.max(0, Math.round((expenseAmount / maxFlow) * 100));
  const fixedSpentPct = structureTotal > 0 ? Math.max(0, Math.round((fixedSpent / structureTotal) * expensePct)) : 0;
  const variableSpentPct = structureTotal > 0 ? Math.max(0, expensePct - fixedSpentPct) : 0;
  const spendToIncomePct = incomeAmount > 0 && expenseAmount >= 0 ? Math.round((expenseAmount / incomeAmount) * 100) : null;
  const netBalance = incomeAmount - expenseAmount;

  const rankedCategories = categoryBudgets
    .map((item, index) => ({
      id: item.id,
      name: item.name,
      nature: item.nature,
      iconKey: item.iconKey,
      spent: item.filteredSpent,
      color: item.color !== undefined ? getCategoryColorValue(item.color) : (MONTHLY_CHART_COLORS[index % MONTHLY_CHART_COLORS.length] ?? 'hsl(var(--primary))')
    }))
    .filter((item) => item.spent > 0)
    .sort((a, b) => b.spent - a.spent);

  const totalCategorySpent = rankedCategories.reduce((sum, item) => sum + item.spent, 0);
  const topLegendCategories =
    rankedCategories.length > 6
      ? [
          ...rankedCategories.slice(0, 5),
          {
            id: '__rest__',
            name: `외 ${rankedCategories.length - 5}개`,
            nature: 'consumption' as const,
            iconKey: undefined,
            spent: rankedCategories.slice(5).reduce((sum, item) => sum + item.spent, 0),
            color: 'hsl(var(--muted-foreground) / 0.45)'
          }
        ]
      : rankedCategories;

  const dailyAvgSpent = referenceDay > 0 && totalSpent > 0 ? Math.round(totalSpent / referenceDay) : null;

  const monthlyFooterExtra =
    expenseCount > 0 || dailyAvgSpent !== null ? (
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        <span>
          거래 <strong className="font-semibold text-foreground">{expenseCount.toLocaleString('ko-KR')}건</strong>
        </span>
        {dailyAvgSpent !== null ? (
          <span>
            일평균 <strong className="font-semibold text-foreground">{formatWon(dailyAvgSpent)}</strong>
          </span>
        ) : null}
      </div>
    ) : null;

  return (
    <section aria-label="월간 지출 요약 그래프" className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <Card className="flex flex-col gap-3.5">
        <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">수입 대비 지출</h3>
          {spendToIncomePct !== null ? (
            <Badge variant={spendToIncomePct > 100 ? 'expense' : 'neutral'} className="font-bold tabular-nums">
              지출 {spendToIncomePct}%
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 text-xs tabular-nums">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-foreground/80">수입</span>
              <span className="font-bold text-income">{formatWon(incomeAmount)}</span>
            </div>
            <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
              {safeFixedIncome > 0 && safeVariableIncome > 0 ? (
                <>
                  <div className="h-full rounded-l-full bg-income transition-all" style={{ width: `${fixedIncomePct}%` }} />
                  <div className="h-full rounded-r-full bg-positive transition-all" style={{ width: `${variableIncomePct}%` }} />
                </>
              ) : (
                <div className={cn('h-full rounded-full transition-all', safeVariableIncome > 0 && safeFixedIncome === 0 ? 'bg-positive' : 'bg-income')} style={{ width: `${incomePct}%` }} />
              )}
            </div>
            {safeFixedIncome > 0 || safeVariableIncome > 0 ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-income" />
                  <span>고정 수입 {formatWon(safeFixedIncome)}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-positive" />
                  <span>변동 수입 {formatWon(safeVariableIncome)}</span>
                </span>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-foreground/80">지출</span>
              <span className="font-bold text-expense">{formatWon(expenseAmount)}</span>
            </div>
            <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
              {structureTotal > 0 ? (
                <>
                  {fixedSpent > 0 ? <div className="h-full bg-brand-secondary transition-all first:rounded-l-full last:rounded-r-full" style={{ width: `${fixedSpentPct}%` }} /> : null}
                  {variableSpent > 0 ? <div className="h-full bg-expense transition-all first:rounded-l-full last:rounded-r-full" style={{ width: `${variableSpentPct}%` }} /> : null}
                </>
              ) : (
                <div className="h-full rounded-full bg-expense transition-all" style={{ width: `${expensePct}%` }} />
              )}
            </div>
            {fixedSpent !== 0 || variableSpent !== 0 ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                {fixedSpent !== 0 ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-brand-secondary" />
                    <span>고정 지출 {formatWon(fixedSpent)}</span>
                  </span>
                ) : null}
                {variableSpent !== 0 ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-expense" />
                    <span>변동 지출 {formatWon(variableSpent)}</span>
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        {hasMonthIncome ? (
          <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3 text-xs tabular-nums">
            <span className="text-muted-foreground">월 수입·지출 차액</span>
            <span className={cn('font-bold', netBalance >= 0 ? 'text-income' : 'text-expense')}>{formatSignedWon(netBalance)}</span>
          </div>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-3.5">
        <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-foreground">지출 비율</h3>
            <ExpenseRatioModeToggle value={ratioMode} onChange={setRatioMode} />
          </div>
          {(ratioMode === 'category' ? totalCategorySpent > 0 : totalConsumptionSpent + savingSpent > 0) ? (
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
                  <DialogTitle>{ratioMode === 'category' ? '분류별 지출 비율' : '소비·저축 지출 비율'}</DialogTitle>
                </DialogHeader>
                <DialogBody>
                  {ratioMode === 'category' ? (
                    <MonthlySpendingChart categories={categoryBudgets.map((item) => ({ id: item.id, name: item.name, spent: item.filteredSpent }))} />
                  ) : (
                    <MonthlySpendingChart
                      categories={[
                        { id: 'consumption', name: CATEGORY_NATURE_LABELS.consumption, spent: totalConsumptionSpent },
                        { id: 'saving', name: CATEGORY_NATURE_LABELS.saving_investment, spent: savingSpent }
                      ]}
                    />
                  )}
                </DialogBody>
              </DialogContent>
            </Dialog>
          ) : null}
        </div>

        {ratioMode === 'nature' ? (
          <ExpenseNatureBreakdown
            consumptionSpent={totalConsumptionSpent}
            savingSpent={savingSpent}
            incomeTotal={hasMonthIncome ? incomeAmount : null}
            showTotal={false}
            footerExtra={monthlyFooterExtra}
            emptyText="이번 달 지출 내역이 없어요."
          />
        ) : totalCategorySpent > 0 ? (
          <div className="flex flex-1 flex-col gap-3.5">
            <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
              {rankedCategories.map((item) => (
                <div
                  key={item.id}
                  title={`${item.name} ${Math.round((item.spent / totalCategorySpent) * 100)}%`}
                  style={{ width: `${(item.spent / totalCategorySpent) * 100}%`, backgroundColor: item.color }}
                  className="h-full first:rounded-l-full last:rounded-r-full"
                />
              ))}
            </div>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs tabular-nums">
              {topLegendCategories.map((item) => {
                const pct = Math.round((item.spent / totalCategorySpent) * 100);
                const isRest = item.id === '__rest__';
                return (
                  <li key={item.id} className="flex min-w-0 items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {isRest ? (
                        <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-muted text-[10px] font-bold text-muted-foreground">…</span>
                      ) : (
                        <CategoryIconChip name={item.name} iconKey={item.iconKey} color={item.color} size="xs" />
                      )}
                      <span className="truncate font-medium text-foreground">{item.name}</span>
                      {item.nature === 'saving' ? (
                        <Badge size="sm" variant="income" className="hidden shrink-0 sm:inline-flex">
                          {CATEGORY_NATURE_LABELS.saving_investment}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-baseline gap-1.5">
                      <span className="hidden text-[11px] font-medium text-muted-foreground sm:inline">{formatWon(item.spent)}</span>
                      <span className="font-bold text-foreground">{pct}%</span>
                    </div>
                  </li>
                );
              })}
            </ul>
            {totalCategorySpent !== totalSpent || monthlyFooterExtra ? (
              <div className="mt-auto flex flex-col gap-2 border-t border-border pt-3 text-xs tabular-nums">
                {totalCategorySpent !== totalSpent ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">양수인 분류 합계</span>
                    <span className="font-bold text-foreground">{formatWon(totalCategorySpent)}</span>
                  </div>
                ) : null}
                {monthlyFooterExtra}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="py-4 text-center text-xs text-muted-foreground">{totalSpent < 0 ? '순지출이 음수여서 지출 비율을 표시할 수 없어요.' : '이번 달 지출 내역이 없어요.'}</p>
        )}
      </Card>
    </section>
  );
};
