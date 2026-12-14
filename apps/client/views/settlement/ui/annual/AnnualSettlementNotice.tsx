'use client';

import { NoticeBox } from '@repo/ui-core';
import { ChevronDown } from 'lucide-react';

import type { AnnualSettlementData } from '../../model/annual-settlement-data';

import { formatSignedWon } from '@/shared/lib';

const months = Array.from({ length: 12 }, (_, index) => index + 1);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** 연간 월별 수입과 예산의 차액 및 예산 미확인 월을 경고 박스로 안내한다. */
export const AnnualSettlementNotice = ({ data }: { data: AnnualSettlementData }) => {
  const annualBudgetChecks = months.map((month) => {
    const hasIncome = data.incomes.some((income) => income.month === month);
    const budgetItems = data.budgets.filter((budget) => budget.month === month);
    if (!hasIncome) return { month, difference: null, missingBudget: false };
    if (!data.categories.every((category) => budgetItems.some((budget) => budget.categoryId === category.id))) {
      return { month, difference: null, missingBudget: true };
    }
    const incomeRow = data.monthlyIncomeTotals.find((row) => row.month === month);
    const monthIncomeNet = incomeRow ? sum(Object.values(incomeRow.byMemberId).map((item) => item.net)) : 0;
    return {
      month,
      difference: monthIncomeNet - sum(budgetItems.map((budget) => budget.amount)),
      missingBudget: false
    };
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
