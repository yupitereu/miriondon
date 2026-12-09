'use client';

import { SummaryHeroCard } from '@repo/ui-composition';
import { Card, CardContent, CardHeader, CardTitle, cn } from '@repo/ui-core';
import { ArrowDownRight, ArrowUpRight, CircleHelp } from 'lucide-react';
import type { ReactNode } from 'react';

import { formatWon } from '@/shared/lib';

const MONTH_NAMES = ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'];
const MONTHLY_EXPENSES = [3_860_000, 4_120_000, 3_710_000, 4_260_000, 4_010_000, 3_940_000, 4_380_000, 4_090_000, 3_780_000, 4_230_000, 4_180_000, 0];
const MONTHLY_INCOMES = [6_320_000, 6_320_000, 6_420_000, 6_320_000, 7_310_000, 6_320_000, 6_320_000, 6_320_000, 6_320_000, 6_320_000, 6_320_000, 0];
const ANNUAL_EXPENSES_2025 = [...MONTHLY_EXPENSES.slice(0, 11).map((amount) => Math.round((amount * 0.93) / 1000) * 1000), 3_980_000];
const ANNUAL_INCOMES_2025 = [...MONTHLY_INCOMES.slice(0, 11).map((amount) => Math.round((amount * 0.95) / 1000) * 1000), 6_000_000];

const AnnualMetric = ({ icon, label, value, tone }: { icon: ReactNode; label: string; value: string; tone: string }) => (
  <div className="flex min-h-12 items-center justify-between gap-3 border-b border-border pb-3 last:border-0 last:pb-0">
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <span className={cn('flex size-7 items-center justify-center rounded-full bg-muted', tone)}>{icon}</span>
      {label}
    </div>
    <strong className={cn('text-sm tabular-nums', tone)}>{value}</strong>
  </div>
);

export const AnnualSettlementView = ({ year }: { year: number }) => {
  const availableMonths = year === 2026 ? 11 : year === 2025 ? 12 : 0;
  const annualIncomes = year === 2025 ? ANNUAL_INCOMES_2025 : MONTHLY_INCOMES;
  const annualExpenses = year === 2025 ? ANNUAL_EXPENSES_2025 : MONTHLY_EXPENSES;
  const incomeTotal = annualIncomes.slice(0, availableMonths).reduce((sum, value) => sum + value, 0);
  const expenseTotal = annualExpenses.slice(0, availableMonths).reduce((sum, value) => sum + value, 0);
  const maxExpense = Math.max(...annualExpenses.slice(0, availableMonths), 1);

  if (availableMonths === 0) {
    return <Card className="py-8 text-center text-sm text-muted-foreground">{year}년 결산 내역이 없어요.</Card>;
  }

  return (
    <div className="flex flex-col gap-3">
      <SummaryHeroCard
        variant="hero"
        title="연간 잔액"
        value={formatWon(incomeTotal - expenseTotal)}
        items={[
          { label: '연간 수입액', value: formatWon(incomeTotal) },
          { label: '연간 지출액', value: formatWon(expenseTotal) },
          { label: '결산 월', value: `${availableMonths}개월` }
        ]}
      />
      <section aria-label="월별 수입과 지출" className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>월별 지출</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-6 gap-2 sm:grid-cols-12">
              {annualExpenses.slice(0, availableMonths).map((amount, index) => (
                <div key={MONTH_NAMES[index]} className="flex min-w-0 flex-col items-center gap-2">
                  <div className="flex h-36 w-full items-end rounded-md bg-muted/60 p-1">
                    <div className="w-full rounded-sm bg-expense" style={{ height: `${Math.max(8, Math.round((amount / maxExpense) * 100))}%` }} />
                  </div>
                  <span className="text-[11px] text-muted-foreground">{MONTH_NAMES[index]}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>연간 핵심 통계</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <AnnualMetric icon={<ArrowUpRight aria-hidden="true" className="size-4" />} label="월평균 수입" value={formatWon(Math.round(incomeTotal / availableMonths))} tone="text-income" />
            <AnnualMetric icon={<ArrowDownRight aria-hidden="true" className="size-4" />} label="월평균 지출" value={formatWon(Math.round(expenseTotal / availableMonths))} tone="text-expense" />
            <AnnualMetric icon={<CircleHelp aria-hidden="true" className="size-4" />} label="수입 대비 지출" value={`${Math.round((expenseTotal / incomeTotal) * 100)}%`} tone="text-foreground" />
          </CardContent>
        </Card>
      </section>
      <Card>
        <CardHeader>
          <CardTitle>월별 결산</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border">
            {Array.from({ length: availableMonths }, (_, index) => index)
              .reverse()
              .map((index) => (
                <li key={MONTH_NAMES[index]} className="py-3 first:pt-0 last:pb-0">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{MONTH_NAMES[index]}</h3>
                    <strong className="text-sm tabular-nums">잔액 {formatWon((annualIncomes[index] ?? 0) - (annualExpenses[index] ?? 0))}</strong>
                  </div>
                  <dl className="grid grid-cols-2 gap-2 text-xs">
                    <div className="flex min-w-0 justify-between gap-1 sm:block">
                      <dt className="text-muted-foreground">수입</dt>
                      <dd className="whitespace-nowrap text-right font-semibold tabular-nums text-income">{formatWon(annualIncomes[index] ?? 0)}</dd>
                    </div>
                    <div className="flex min-w-0 justify-between gap-1 sm:block">
                      <dt className="text-muted-foreground">지출</dt>
                      <dd className="whitespace-nowrap text-right font-semibold tabular-nums text-expense">{formatWon(annualExpenses[index] ?? 0)}</dd>
                    </div>
                  </dl>
                </li>
              ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
};
