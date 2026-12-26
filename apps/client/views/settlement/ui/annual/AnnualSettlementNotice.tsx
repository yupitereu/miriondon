'use client';

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, NoticeBox } from '@repo/ui-core';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

import type { AnnualSettlementData } from '../../model/annual-settlement-data';

import { formatSignedWon } from '@/shared/lib';

const months = Array.from({ length: 12 }, (_, index) => index + 1);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const formatMonthList = (items: number[]) => (items.length <= 4 ? items.map((m) => `${m}월`).join(', ') : `${items.slice(0, 3).map((m) => `${m}월`).join(', ')} 외 ${items.length - 3}개월`);

/** 연간 월별 수입과 예산의 차액 및 예산 미설정 월을 경고 박스로 안내한다. */
export const AnnualSettlementNotice = ({ data }: { data: AnnualSettlementData }) => {
  const createdMonthSet = new Set(data.createdMonths);
  const annualBudgetChecks = months.map((month) => {
    if (!createdMonthSet.has(month)) return { month, difference: null, missingBudget: false };
    const hasIncome = data.incomes.some((income) => income.month === month);
    const budgetItems = data.budgets.filter((budget) => budget.month === month);
    if (!hasIncome || budgetItems.length === 0) return { month, difference: null, missingBudget: false };
    const incomeRow = data.monthlyIncomeTotals.find((row) => row.month === month);
    const monthIncomeNet = incomeRow ? sum(Object.values(incomeRow.byMemberId).map((item) => item.net)) : 0;
    return {
      month,
      difference: monthIncomeNet - sum(budgetItems.map((budget) => budget.amount)),
      missingBudget: false
    };
  });

  const differenceMonths = annualBudgetChecks.flatMap((item) => (item.difference !== null && item.difference !== 0 ? [{ month: item.month, amount: item.difference }] : []));

  if (!differenceMonths.length) return null;

  const totalDiff = sum(differenceMonths.map((item) => item.amount));

  return (
    <NoticeBox variant="warning">
      <Accordion type="single" collapsible>
        <AccordionItem value="diff" className="border-b-0">
          <AccordionTrigger className="items-start py-0 text-left leading-5 font-bold hover:no-underline [&>svg]:mt-0.5">
            <span>
              수입과 예산이 일치하지 않는 월이 있습니다. ({formatMonthList(differenceMonths.map((item) => item.month))} · {formatSignedWon(totalDiff)})
            </span>
          </AccordionTrigger>
          <AccordionContent className="[&>div]:pb-0">
            <div className="mt-2.5 divide-y divide-warning/20 border-t border-warning/20 pt-1">
              {differenceMonths.map((item) => {
                const monthParam = `${data.year}-${String(item.month).padStart(2, '0')}`;
                return (
                  <Link
                    key={item.month}
                    href={`/income/budget?month=${monthParam}`}
                    className="flex items-center justify-between gap-3 py-1.5 text-xs tabular-nums transition-opacity hover:opacity-80"
                  >
                    <span className="font-semibold">{item.month}월</span>
                    <span className="flex items-center gap-1">
                      <strong>{formatSignedWon(item.amount)}</strong>
                      <ChevronRight aria-hidden="true" className="size-3.5 opacity-70" />
                    </span>
                  </Link>
                );
              })}
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </NoticeBox>
  );
};
