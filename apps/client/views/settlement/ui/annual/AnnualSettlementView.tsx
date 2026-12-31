'use client';

import { CATEGORY_NATURE_LABELS } from '@repo/domain';
import { SummaryHeroCard } from '@repo/ui-composition';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  cn
} from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';

import type { AnnualSettlementData } from '../../model/annual-settlement-data';
import { MONTHLY_CHART_COLORS, MonthlySpendingChart } from '../monthly/MonthlySpendingChart';
import { ExpenseNatureBreakdown, ExpenseRatioModeToggle, resolveExpenseStructure, type ExpenseRatioMode } from '../shared/RatioBreakdownCard';

import { AnnualBudgetExpenseCard, type AnnualFixedExpenseRule } from './AnnualBudgetExpenseCard';
import { AnnualChart, type AnnualChartPoint } from './AnnualChart';
import { AnnualIncomeSection } from './AnnualIncomeSection';

import { CategoryIconChip, getCategoryColorValue } from '@/features/ledger-budget';
import { formatSignedWon, formatWon } from '@/shared/lib';

const months = Array.from({ length: 12 }, (_, index) => index + 1);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const sumOrNull = (values: number[]) => (values.length ? sum(values) : null);
const amountText = (amount: number | null) => (amount === null ? '—' : formatWon(amount));
const tableAmount = (amount: number | null) => (amount === null ? '—' : formatWon(amount).replace(/원$/, ''));
const sumMonthlyIncomeTotals = (
  totals: AnnualSettlementData['monthlyIncomeTotals'],
  ownerMemberIds: Set<string> | null,
  monthPredicate: (month: number) => boolean,
  field: 'payments' | 'deductions' | 'net'
) =>
  sum(
    totals
      .filter((row) => monthPredicate(row.month))
      .flatMap((row) => Object.entries(row.byMemberId))
      .filter(([memberId]) => ownerMemberIds === null || ownerMemberIds.has(memberId))
      .map(([, amounts]) => amounts[field])
  );

/**
 * 연간 결산 본문 UI: 연간 요약 히어로, 핵심 통계, 12개월 추이 차트, 카테고리별 예산·지출, 연간 수입 표를 구성한다.
 */
export const AnnualSettlementView = ({
  data,
  selectedOwnerMemberIds,
  fixedExpenseRules = []
}: {
  data: AnnualSettlementData;
  selectedOwnerMemberIds: Set<string> | null;
  fixedExpenseRules?: AnnualFixedExpenseRule[];
}) => {
  const [ratioMode, setRatioMode] = useState<ExpenseRatioMode>('category');
  const isAll = selectedOwnerMemberIds === null;
  const year = data.year;

  const incomes = data.incomes.filter((income) => isAll || selectedOwnerMemberIds.has(income.ownerMemberId));
  const expenses = data.expenses.filter((expense) => isAll || selectedOwnerMemberIds.has(expense.ownerMemberId));
  const annualExpenseStructure = resolveExpenseStructure(data.expenseStructure, selectedOwnerMemberIds);
  const { fixedIncome, variableIncome } = incomes.reduce(
    (acc, income) => {
      const net = sum(income.payments.map((p) => p.amount)) - sum(income.deductions.map((d) => d.amount));
      if (income.isFixed) acc.fixedIncome += net;
      else acc.variableIncome += net;
      return acc;
    },
    { fixedIncome: 0, variableIncome: 0 }
  );
  const safeFixedIncome = Math.max(0, fixedIncome);
  const safeVariableIncome = Math.max(0, variableIncome);
  const incomeSplitTotal = safeFixedIncome + safeVariableIncome;

  const incomeTotal = incomes.length ? sumMonthlyIncomeTotals(data.monthlyIncomeTotals, selectedOwnerMemberIds, () => true, 'net') : null;
  const paymentTotal = incomes.length && incomes.some((income) => income.payments.length > 0) ? sumMonthlyIncomeTotals(data.monthlyIncomeTotals, selectedOwnerMemberIds, () => true, 'payments') : null;
  const deductionTotal =
    incomes.length && incomes.some((income) => income.deductions.length > 0) ? sumMonthlyIncomeTotals(data.monthlyIncomeTotals, selectedOwnerMemberIds, () => true, 'deductions') : null;
  const expenseTotal = sumOrNull(expenses.map((expense) => expense.amount));

  const comparisonThroughMonth = data.remainingAsOfMonth ?? 12;
  const activeMonthCount = Math.max(1, data.createdMonths.length);
  const comparableIncomes = incomes.filter((income) => income.month <= comparisonThroughMonth);
  const comparableExpenses = expenses.filter((expense) => expense.month <= comparisonThroughMonth);
  const prevIncomes = data.previousYearIncomes.filter((income) => (isAll || selectedOwnerMemberIds.has(income.ownerMemberId)) && income.month <= comparisonThroughMonth);
  const prevExpenses = data.previousYearExpenses.filter((expense) => (isAll || selectedOwnerMemberIds.has(expense.ownerMemberId)) && expense.month <= comparisonThroughMonth);

  const prevAllMonthExpenses = data.previousYearExpenses.filter((expense) => isAll || selectedOwnerMemberIds.has(expense.ownerMemberId));
  const hasPrevExpenseRecords = prevAllMonthExpenses.length > 0;
  const prevIncomeTotal = prevIncomes.length ? sumMonthlyIncomeTotals(data.previousYearMonthlyIncomeTotals, selectedOwnerMemberIds, (month) => month <= comparisonThroughMonth, 'net') : null;
  const prevExpenseTotal = sumOrNull(prevExpenses.map((expense) => expense.amount));
  const currComparableIncome = comparableIncomes.length ? sumMonthlyIncomeTotals(data.monthlyIncomeTotals, selectedOwnerMemberIds, (month) => month <= comparisonThroughMonth, 'net') : null;
  const currComparableExpense = sumOrNull(comparableExpenses.map((expense) => expense.amount));
  const annualBalance = data.remainingAsOfMonth === null || (currComparableIncome === null && currComparableExpense === null) ? null : (currComparableIncome ?? 0) - (currComparableExpense ?? 0);
  const yoyIncomeDiff = currComparableIncome !== null && prevIncomeTotal !== null ? currComparableIncome - prevIncomeTotal : null;
  const yoyExpenseDiff = currComparableExpense !== null && prevExpenseTotal !== null ? currComparableExpense - prevExpenseTotal : null;
  const yoyScopeLabel = comparisonThroughMonth < 12 ? `${year - 1}년 1~${comparisonThroughMonth}월 대비` : `${year - 1}년 대비`;

  const annualExpenseByCategory = new Map(
    data.annualTotals.map((total) => [total.categoryId, isAll ? total.expense : sum(Array.from(selectedOwnerMemberIds ?? [], (ownerId) => total.expenseByMemberId[ownerId] ?? 0))])
  );

  const monthStatus = (month: number, hasRecords: boolean) => {
    if (hasRecords) return '';
    return data.createdMonths.includes(month) ? '내역 없음' : '월 준비 전';
  };

  // 구성원 필터와 무관하게 전체 가계부 기준으로 다음 달 이월 예산(carryOver)을 누적 계산한다.
  const monthlyPoints = months.reduce<{ carryOver: number; items: AnnualChartPoint[] }>(
    (acc, month) => {
      const isCreated = data.createdMonths.includes(month);
      const monthIncomes = incomes.filter((income) => income.month === month);
      const monthExpenses = expenses.filter((expense) => expense.month === month);
      const monthAllExpenses = data.expenses.filter((expense) => expense.month === month);
      const monthBudgets = isCreated ? data.budgets.filter((budget) => budget.month === month) : [];
      const first = monthIncomes.length ? sumMonthlyIncomeTotals(data.monthlyIncomeTotals, selectedOwnerMemberIds, (targetMonth) => targetMonth === month, 'net') : null;
      const second = sumOrNull(monthExpenses.map((expense) => expense.amount));
      const baseBudget = isCreated && monthBudgets.length ? sum(monthBudgets.map((budget) => budget.amount)) : null;
      const initialCarry = isCreated ? sum(monthBudgets.map((budget) => budget.initialCarry)) : 0;
      const third = isAll && baseBudget !== null ? baseBudget + acc.carryOver + initialCarry : null;
      const nextCarryOver = baseBudget !== null ? baseBudget + acc.carryOver + initialCarry - sum(monthAllExpenses.map((expense) => expense.amount)) : acc.carryOver;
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

  const totalIncomeVal = incomeTotal ?? 0;
  const totalExpenseVal = expenseTotal ?? 0;
  const avgIncome = Math.round(totalIncomeVal / activeMonthCount);
  const avgExpense = Math.round(totalExpenseVal / activeMonthCount);
  const spendToIncomePct = totalIncomeVal > 0 ? Math.round((totalExpenseVal / totalIncomeVal) * 100) : null;
  const categoryNatureById = new Map(data.categories.map((category) => [category.id, category.nature]));
  const savingSpentTotal = expenses.reduce((total, expense) => total + (categoryNatureById.get(expense.categoryId) === 'saving' ? expense.amount : 0), 0);
  const consumptionSpentTotal = Math.max(0, totalExpenseVal - savingSpentTotal);
  const safeFixedSpent = Math.max(0, annualExpenseStructure.fixedSpent);
  const safeVariableSpent = Math.max(0, annualExpenseStructure.variableSpent);
  const expenseStructureTotal = safeFixedSpent + safeVariableSpent;
  const maxFlow = Math.max(totalIncomeVal, totalExpenseVal, 1);
  const incomeBarPct = Math.round((totalIncomeVal / maxFlow) * 100);
  const fixedIncomeBarPct = safeFixedIncome > 0 && safeVariableIncome > 0 ? Math.max(0, Math.round((safeFixedIncome / maxFlow) * 100)) : 0;
  const variableIncomeBarPct = safeFixedIncome > 0 && safeVariableIncome > 0 ? Math.max(0, incomeBarPct - fixedIncomeBarPct) : 0;
  const expenseBarPct = Math.max(0, Math.round((totalExpenseVal / maxFlow) * 100));
  const fixedSpentBarPct = expenseStructureTotal > 0 ? Math.max(0, Math.round((safeFixedSpent / expenseStructureTotal) * expenseBarPct)) : 0;
  const variableSpentBarPct = expenseStructureTotal > 0 ? Math.max(0, expenseBarPct - fixedSpentBarPct) : 0;

  const expenseMonths = monthlyPoints.filter((pt): pt is AnnualChartPoint & { second: number } => pt.second !== null && pt.second !== undefined && pt.second > 0);
  const peakMonth = expenseMonths.length > 0 ? expenseMonths.reduce((max, pt) => (pt.second > max.second ? pt : max), expenseMonths[0]!) : null;
  const lowMonth = expenseMonths.length > 1 ? expenseMonths.reduce((min, pt) => (pt.second < min.second ? pt : min), expenseMonths[0]!) : null;

  const annualCategoryTotals = data.categories
    .map((category, index) => ({
      id: category.id,
      name: category.name,
      iconKey: category.iconKey,
      spent: annualExpenseByCategory.get(category.id) ?? 0,
      color: category.color !== undefined ? getCategoryColorValue(category.color, index) : (MONTHLY_CHART_COLORS[index % MONTHLY_CHART_COLORS.length] ?? 'hsl(var(--primary))')
    }))
    .filter((item) => item.spent > 0)
    .sort((a, b) => b.spent - a.spent);
  const totalAnnualCatSpent = annualCategoryTotals.reduce((acc, item) => acc + item.spent, 0);
  const topAnnualCategories =
    annualCategoryTotals.length > 6
      ? [
          ...annualCategoryTotals.slice(0, 5),
          {
            id: '__rest__',
            name: `외 ${annualCategoryTotals.length - 5}개`,
            iconKey: undefined,
            spent: annualCategoryTotals.slice(5).reduce((acc, item) => acc + item.spent, 0),
            color: 'hsl(var(--muted-foreground) / 0.45)'
          }
        ]
      : annualCategoryTotals;

  const totalBudget = isAll && data.budgets.length ? sum(data.budgets.map((entry) => entry.amount)) : null;
  const visibleCategoryIds = new Set([...expenses, ...prevAllMonthExpenses].map((entry) => entry.categoryId));
  const categoryRows = data.categories
    .map((item, index) => {
      const budgetEntries = data.budgets.filter((entry) => entry.categoryId === item.id);
      const budget = budgetEntries.length ? sum(budgetEntries.map((entry) => entry.amount)) : null;
      const spent = annualExpenseByCategory.get(item.id) ?? 0;
      const comparableSpent = sum(comparableExpenses.filter((entry) => entry.categoryId === item.id).map((entry) => entry.amount));
      const prevSpent = prevExpenses.length ? sum(prevExpenses.filter((entry) => entry.categoryId === item.id).map((entry) => entry.amount)) : null;
      const yoyDiff = prevSpent !== null ? comparableSpent - prevSpent : null;
      const avg = Math.round(spent / activeMonthCount);
      const pct = isAll && budget && budget > 0 ? Math.round((spent / budget) * 100) : null;
      return {
        id: item.id,
        name: item.name,
        nature: item.nature,
        color: getCategoryColorValue(item.color, index),
        iconKey: item.iconKey,
        budget,
        spent,
        avg,
        pct,
        yoyDiff
      };
    })
    .filter((row) => isAll || visibleCategoryIds.has(row.id));

  return (
    <div className="flex min-w-0 flex-col gap-stack-mobile lg:gap-stack-desktop">
      <h2 className="sr-only">{year}년 연간 결산</h2>

      <section aria-label="연간 요약">
        <SummaryHeroCard
          variant="hero"
          title="연간 잔액"
          titleAs="span"
          action={!isAll ? <span className="rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-3 py-0.5 text-[11px] font-semibold text-hero-foreground">검색 결과</span> : null}
          helpLabel="연간 잔액 계산 기준 안내"
          helpText={
            annualBalance === null ? (
              '기록된 내역 없음'
            ) : (
              <div className="space-y-3">
                <p className="font-bold text-foreground">연간 잔액은 어떻게 계산되나요?</p>
                <p className="text-muted-foreground">
                  1~{data.remainingAsOfMonth}월에 기록된 <strong className="font-bold text-foreground">실제 수입에서 지출을 뺀 누적 차액</strong>이에요.
                </p>
                <dl className="space-y-1 rounded-lg bg-muted/50 p-2.5 text-[11px] tabular-nums">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">연간 수입</dt>
                    <dd className="font-semibold text-foreground">{amountText(currComparableIncome)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">연간 지출</dt>
                    <dd className="font-semibold text-expense">{currComparableExpense === null ? '—' : `-${formatWon(currComparableExpense)}`}</dd>
                  </div>
                  <div className="flex justify-between gap-2 border-t border-border pt-1.5 font-bold">
                    <dt className="text-foreground">연간 잔액</dt>
                    <dd className="text-primary">{amountText(annualBalance)}</dd>
                  </div>
                </dl>
              </div>
            )
          }
          value={amountText(annualBalance)}
          mobileSummary={[
            { label: '수입', value: amountText(incomeTotal) },
            { label: '지출', value: amountText(expenseTotal) }
          ]}
          groups={[
            {
              key: 'budget-pace',
              items: [...(isAll ? [{ label: '연간 예산', value: amountText(totalBudget) }] : []), { label: '지출률', value: spendToIncomePct === null ? '—' : `${spendToIncomePct}%` }]
            },
            {
              key: 'annual-income',
              items: [
                { label: '연간 수입', value: amountText(incomeTotal) },
                { label: '월평균 수입', value: incomeTotal === null ? '—' : amountText(avgIncome) }
              ]
            },
            {
              key: 'annual-expense',
              items: [
                { label: '연간 지출', value: amountText(expenseTotal) },
                { label: '월평균 지출', value: expenseTotal === null ? '—' : amountText(avgExpense) }
              ]
            }
          ]}
        />
      </section>

      <section aria-label="연간 핵심 통계" className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card className="flex flex-col gap-3.5">
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-foreground">연간 수입 대비 지출</h3>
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
                <span className="font-bold text-income">{amountText(incomeTotal)}</span>
              </div>
              <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
                {safeFixedIncome > 0 && safeVariableIncome > 0 ? (
                  <>
                    <div className="h-full rounded-l-full bg-income transition-all" style={{ width: `${fixedIncomeBarPct}%` }} />
                    <div className="h-full rounded-r-full bg-positive transition-all" style={{ width: `${variableIncomeBarPct}%` }} />
                  </>
                ) : (
                  <div className={cn('h-full rounded-full transition-all', safeVariableIncome > 0 && safeFixedIncome === 0 ? 'bg-positive' : 'bg-income')} style={{ width: `${incomeBarPct}%` }} />
                )}
              </div>
              {incomeSplitTotal > 0 ? (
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
                <span className="font-bold text-expense">{amountText(expenseTotal)}</span>
              </div>
              <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
                {expenseStructureTotal > 0 ? (
                  <>
                    {safeFixedSpent > 0 ? <div className="h-full bg-brand-secondary transition-all first:rounded-l-full last:rounded-r-full" style={{ width: `${fixedSpentBarPct}%` }} /> : null}
                    {safeVariableSpent > 0 ? <div className="h-full bg-expense transition-all first:rounded-l-full last:rounded-r-full" style={{ width: `${variableSpentBarPct}%` }} /> : null}
                  </>
                ) : (
                  <div className="h-full rounded-full bg-expense transition-all" style={{ width: `${expenseBarPct}%` }} />
                )}
              </div>
              {expenseStructureTotal > 0 ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                  {safeFixedSpent > 0 ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-brand-secondary" />
                      <span>고정 지출 {formatWon(safeFixedSpent)}</span>
                    </span>
                  ) : null}
                  {safeVariableSpent > 0 ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-expense" />
                      <span>변동 지출 {formatWon(safeVariableSpent)}</span>
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {incomeTotal !== null || expenseTotal !== null || yoyIncomeDiff !== null || yoyExpenseDiff !== null ? (
            <div className="mt-auto flex flex-col gap-2 border-t border-border pt-3 tabular-nums">
              {incomeTotal !== null || expenseTotal !== null ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">연간 수입·지출 차액</span>
                  <span className={cn('font-bold', totalIncomeVal - totalExpenseVal >= 0 ? 'text-income' : 'text-expense')}>
                    {formatSignedWon(totalIncomeVal - totalExpenseVal)}
                  </span>
                </div>
              ) : null}
              {yoyIncomeDiff !== null || yoyExpenseDiff !== null ? (
                <div className="flex flex-col gap-1 text-[11px] text-muted-foreground">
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
              ) : null}
            </div>
          ) : null}
        </Card>

        <Card className="flex flex-col gap-3.5">
          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-foreground">{isAll ? '연간 지출 비율' : '연간 지출 비율 (검색 결과)'}</h3>
              <ExpenseRatioModeToggle value={ratioMode} onChange={setRatioMode} />
            </div>
            {(ratioMode === 'category' ? totalAnnualCatSpent > 0 : consumptionSpentTotal + savingSpentTotal > 0) ? (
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
                    <DialogTitle>{ratioMode === 'category' ? `${year}년 분류별 지출 비율` : `${year}년 소비·저축 지출 비율`}</DialogTitle>
                  </DialogHeader>
                  <DialogBody>
                    {ratioMode === 'category' ? (
                      <MonthlySpendingChart categories={annualCategoryTotals.map((item) => ({ id: item.id, name: item.name, spent: item.spent }))} />
                    ) : (
                      <MonthlySpendingChart
                        categories={[
                          { id: 'consumption', name: CATEGORY_NATURE_LABELS.consumption, spent: consumptionSpentTotal },
                          { id: 'saving', name: CATEGORY_NATURE_LABELS.saving_investment, spent: savingSpentTotal }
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
              consumptionSpent={consumptionSpentTotal}
              savingSpent={savingSpentTotal}
              incomeTotal={incomeTotal}
              showTotal={false}
              footerExtra={
                peakMonth ? (
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span>
                      최다 지출 <strong className="font-semibold text-expense">{peakMonth.month}월</strong> ({formatWon(peakMonth.second)})
                    </span>
                    {lowMonth && lowMonth.month !== peakMonth.month ? (
                      <span>
                        최소 <strong className="font-semibold text-positive">{lowMonth.month}월</strong> ({formatWon(lowMonth.second)})
                      </span>
                    ) : null}
                  </div>
                ) : null
              }
              emptyText="기록된 연간 지출 내역이 없어요."
            />
          ) : totalAnnualCatSpent > 0 ? (
            <div className="flex flex-1 flex-col gap-3.5">
              <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
                {annualCategoryTotals.map((item) => (
                  <div
                    key={item.id}
                    title={`${item.name} ${Math.round((item.spent / totalAnnualCatSpent) * 100)}%`}
                    style={{ width: `${(item.spent / totalAnnualCatSpent) * 100}%`, backgroundColor: item.color }}
                    className="h-full first:rounded-l-full last:rounded-r-full"
                  />
                ))}
              </div>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs tabular-nums">
                {topAnnualCategories.map((item) => {
                  const pct = Math.round((item.spent / totalAnnualCatSpent) * 100);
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
                      </div>
                      <div className="flex shrink-0 items-baseline gap-1.5">
                        <span className="hidden text-[11px] font-medium text-muted-foreground sm:inline">{formatWon(item.spent)}</span>
                        <span className="font-bold text-foreground">{pct}%</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {peakMonth ? (
                <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-3 text-[11px] text-muted-foreground tabular-nums">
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
            </div>
          ) : (
            <p className="py-4 text-center text-xs text-muted-foreground">{isAll ? '기록된 연간 지출 내역이 없어요.' : '선택한 구성원의 연간 지출 내역이 없어요.'}</p>
          )}
        </Card>
      </section>

      <Card>
        <CardHeader className="gap-1 pb-4">
          <CardTitle>{isAll ? '월별 수입 · 예산 · 지출' : '월별 수입 · 지출'}</CardTitle>
        </CardHeader>
        <CardContent>
          <AnnualChart points={monthlyPoints} firstLabel="수입" secondLabel="지출" thirdLabel={isAll ? '예산 (이월 포함)' : undefined} />
          {data.createdMonths.length > 0 || incomes.length > 0 || expenses.length > 0 ? (
            <Accordion type="single" collapsible className="mt-5 border-t border-border">
              <AccordionItem value="monthly" className="border-b-0">
                <AccordionTrigger className="min-h-control-lg py-2 text-sm font-semibold text-primary hover:no-underline">월별 금액 자세히 보기</AccordionTrigger>
                <AccordionContent className="[&>div]:pb-0">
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
                    {monthlyPoints
                      .filter((point) => data.createdMonths.includes(point.month) || point.first !== null || point.second != null)
                      .map((point) => (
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
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <AnnualBudgetExpenseCard
          year={year}
          fixedExpenseRules={fixedExpenseRules}
          isAll={isAll}
          hasPrevYearData={prevExpenses.length > 0}
          hasPrevExpenseRecords={hasPrevExpenseRecords}
          yoyScopeLabel={yoyScopeLabel}
          yoyExpenseDiff={yoyExpenseDiff}
          comparisonThroughMonth={comparisonThroughMonth}
          createdMonths={data.createdMonths}
          activeMonthCount={activeMonthCount}
          totalBudget={totalBudget}
          expenseTotal={expenseTotal}
          comparableExpenses={comparableExpenses}
          prevAllMonthExpenses={prevAllMonthExpenses}
          budgets={data.budgets}
          categoryRows={categoryRows}
        />

        <AnnualIncomeSection
          year={year}
          incomes={incomes}
          comparableIncomes={comparableIncomes}
          prevIncomes={prevIncomes}
          hasPrevYearData={prevIncomes.length > 0}
          comparisonThroughMonth={comparisonThroughMonth}
          yoyScopeLabel={yoyScopeLabel}
          yoyIncomeDiff={yoyIncomeDiff}
          incomeTotal={incomeTotal}
          paymentTotal={paymentTotal}
          deductionTotal={deductionTotal}
        />
      </div>
    </div>
  );
};
