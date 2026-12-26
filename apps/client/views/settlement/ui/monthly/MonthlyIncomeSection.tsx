'use client';

import type { IncomeKind } from '@repo/domain';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@repo/ui-core';
import Link from 'next/link';

import { settlementIncomeNet, type SettlementIncomeEntry } from '../../model/monthly-settlement-data';

import { IncomeKindIcon } from '@/features/ledger-income';
import { formatSignedWon, formatWon } from '@/shared/lib';

const tableWon = (amount: number) => formatWon(amount);
const cellWon = (value: number | null) => (value === null ? '—' : tableWon(value));

const IncomeDetails = ({ records }: { records: SettlementIncomeEntry[] }) => (
  <div className="grid gap-4 text-left text-sm tabular-nums sm:grid-cols-2 md:text-xs">
    {(['payments', 'deductions'] as const).map((field) => {
      const sums = new Map<string, number>();
      records.forEach((record) => record[field].forEach((entry) => sums.set(entry.name, (sums.get(entry.name) ?? 0) + entry.amount)));
      const total = sums.size ? [...sums.values()].reduce((sum, value) => sum + value, 0) : null;
      return (
        <div key={field}>
          <div className="mb-2 flex justify-between gap-3 border-b border-border pb-2 font-semibold">
            <span>{field === 'payments' ? '지급' : '공제'}</span>
            <span data-calculator-value={total ?? undefined}>{cellWon(total)}</span>
          </div>
          {sums.size ? (
            <dl className="space-y-2">
              {[...sums].map(([name, value]) => (
                <div key={name} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{name}</dt>
                  <dd data-calculator-value={value}>{cellWon(value)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-muted-foreground">—</p>
          )}
        </div>
      );
    })}
  </div>
);

export const MonthlyIncomeSection = ({
  filteredMonthIncomes,
  filteredIncomeTotal,
  incomeMonthDiff,
  previousMonthNumber
}: {
  filteredMonthIncomes: SettlementIncomeEntry[];
  filteredIncomeTotal: number;
  incomeMonthDiff: number | null;
  previousMonthNumber: number;
}) => {
  const totalPayments = filteredMonthIncomes.flatMap((income) => income.payments);
  const totalDeductions = filteredMonthIncomes.flatMap((income) => income.deductions);
  const totalPaymentAmount = totalPayments.reduce((sum, item) => sum + item.amount, 0);
  const totalDeductionAmount = totalDeductions.reduce((sum, item) => sum + item.amount, 0);
  const deductionRate = totalPaymentAmount > 0 ? Math.round((totalDeductionAmount / totalPaymentAmount) * 100) : null;
  const netIncomeRate = deductionRate !== null ? Math.max(0, 100 - deductionRate) : null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle>수입 · 공제</CardTitle>
      </CardHeader>
      <CardContent>
        {filteredMonthIncomes.length ? (
          <div>
            <div>
              {deductionRate !== null && netIncomeRate !== null ? (
                <div className="mb-4 border-b border-border pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs tabular-nums">
                    <span className="font-semibold text-muted-foreground">지급액 대비 실수령 · 공제</span>
                    {incomeMonthDiff !== null ? (
                      <Badge size="sm" variant={incomeMonthDiff < 0 ? 'expense' : 'income'} className="font-bold tabular-nums">
                        {incomeMonthDiff === 0 ? `${previousMonthNumber}월과 동일` : `${previousMonthNumber}월 대비 ${formatSignedWon(incomeMonthDiff)}`}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                    <div title={`실수령 ${netIncomeRate}%`} className="h-full bg-income first:rounded-l-full last:rounded-r-full" style={{ width: `${netIncomeRate}%` }} />
                    {deductionRate > 0 ? (
                      <div title={`공제 ${deductionRate}%`} className="h-full bg-muted-foreground/45 first:rounded-l-full last:rounded-r-full" style={{ width: `${deductionRate}%` }} />
                    ) : null}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-income" />
                      <span>
                        실수령 <strong className="font-semibold text-foreground">{netIncomeRate}%</strong>
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-muted-foreground/45" />
                      <span>
                        공제 <strong className="font-semibold text-foreground">{deductionRate}%</strong>
                      </span>
                    </span>
                  </div>
                </div>
              ) : null}
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <span className="text-sm font-bold text-foreground">수입 합계</span>
                <span data-calculator-value={filteredIncomeTotal} className="text-lg font-extrabold text-income">
                  {tableWon(filteredIncomeTotal)}
                </span>
              </div>
              <dl className="mt-3 space-y-1.5 text-sm tabular-nums">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">지급액</dt>
                  <dd data-calculator-value={totalPayments.length ? totalPaymentAmount : undefined} className="font-semibold">
                    {totalPayments.length ? tableWon(totalPaymentAmount) : '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">공제액</dt>
                  <dd data-calculator-value={totalDeductions.length ? totalDeductionAmount : undefined} className="font-semibold">
                    {totalDeductions.length ? tableWon(totalDeductionAmount) : '—'}
                  </dd>
                </div>
              </dl>
              <Accordion type="single" collapsible className="mt-3 border-t border-border">
                <AccordionItem value="details" className="border-b-0">
                  <AccordionTrigger className="min-h-11 py-2 text-sm font-semibold text-primary hover:no-underline">
                    <span>지급 · 공제 내역</span>
                  </AccordionTrigger>
                  <AccordionContent className="[&>div]:pb-0">
                    <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-background">
                      {[...new Set(filteredMonthIncomes.map((income) => income.kind))].map((kind) => {
                        const records = filteredMonthIncomes.filter((income) => income.kind === kind);
                        const total = records.reduce((sum, income) => sum + settlementIncomeNet(income), 0);
                        return (
                          <div key={kind} className="px-3.5 py-3">
                            <div className="mb-3 flex items-center justify-between gap-3 text-sm font-semibold tabular-nums">
                              <span className="inline-flex items-center gap-1.5">
                                <IncomeKindIcon kind={kind as IncomeKind} size="xs" withChip decorative />
                                <span>{kind}</span>
                              </span>
                              <span data-calculator-value={total} className="text-income">
                                {tableWon(total)}
                              </span>
                            </div>
                            <IncomeDetails records={records} />
                          </div>
                        );
                      })}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">등록된 수입이 없어요.</p>
            <Button asChild type="button" variant="outline" size="sm">
              <Link href="/income">수입 등록</Link>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
