'use client';

import type { IncomeKind } from '@repo/domain';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Card, CardContent, CardHeader, CardTitle, cn } from '@repo/ui-core';
import { ChevronDown } from 'lucide-react';
import { Fragment, useState } from 'react';

import type { AnnualSettlementIncomeItem } from '../../model/annual-settlement-data';

import { IncomeKindIcon } from '@/features/ledger-income';
import { formatSignedWon, formatWon } from '@/shared/lib';

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const amountText = (amount: number | null) => (amount === null ? '—' : formatWon(amount));
const tableAmount = (amount: number | null) => (amount === null ? '—' : formatWon(amount).replace(/원$/, ''));
const formatDeductionRate = (payments: number, deductions: number) => (payments > 0 && deductions > 0 ? `${(Math.round((deductions / payments) * 1000) / 10).toFixed(1)}%` : null);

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

type LineItemTotal = { name: string; amount: number };

const groupByKind = (records: AnnualSettlementIncomeItem[]) => {
  const map = new Map<
    string,
    {
      payments: number;
      deductions: number;
      net: number;
      paymentItems: Map<string, number>;
      deductionItems: Map<string, number>;
    }
  >();
  for (const record of records) {
    const prev = map.get(record.kind) ?? {
      payments: 0,
      deductions: 0,
      net: 0,
      paymentItems: new Map<string, number>(),
      deductionItems: new Map<string, number>()
    };
    const pay = sum(record.payments.map((row) => row.amount));
    const ded = sum(record.deductions.map((row) => row.amount));
    for (const row of record.payments) {
      prev.paymentItems.set(row.name, (prev.paymentItems.get(row.name) ?? 0) + row.amount);
    }
    for (const row of record.deductions) {
      prev.deductionItems.set(row.name, (prev.deductionItems.get(row.name) ?? 0) + row.amount);
    }
    prev.payments += pay;
    prev.deductions += ded;
    prev.net += pay - ded;
    map.set(record.kind, prev);
  }
  const toSortedItems = (entries: Map<string, number>): LineItemTotal[] => [...entries.entries()].sort((a, b) => b[1] - a[1]).map(([name, amount]) => ({ name, amount }));

  return [...map.entries()]
    .sort((a, b) => b[1].net - a[1].net)
    .map(([kind, totals]) => ({
      kind,
      payments: totals.payments,
      deductions: totals.deductions,
      net: totals.net,
      deductionRate: formatDeductionRate(totals.payments, totals.deductions),
      paymentItems: toSortedItems(totals.paymentItems),
      deductionItems: toSortedItems(totals.deductionItems),
      color: INCOME_KIND_COLORS[kind] ?? 'hsl(var(--income))'
    }));
};

const AnnualKindLineBreakdown = ({
  paymentItems,
  deductionItems,
  paymentsTotal,
  deductionsTotal
}: {
  paymentItems: LineItemTotal[];
  deductionItems: LineItemTotal[];
  paymentsTotal: number;
  deductionsTotal: number;
}) => {
  const hasDeductions = deductionItems.length > 0;
  return (
    <div className={cn('grid gap-4 text-xs tabular-nums', hasDeductions && 'sm:grid-cols-2')}>
      <div>
        <div className="mb-2 flex items-center justify-between gap-3 border-b border-border pb-1.5 font-semibold text-foreground">
          <span>지급 항목 합계</span>
          <span>{formatWon(paymentsTotal)}</span>
        </div>
        {paymentItems.length > 0 ? (
          <dl className="space-y-1.5">
            {paymentItems.map((item) => (
              <div key={item.name} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{item.name}</dt>
                <dd className="font-medium text-foreground">{formatWon(item.amount)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-muted-foreground">—</p>
        )}
      </div>
      {hasDeductions ? (
        <div>
          <div className="mb-2 flex items-center justify-between gap-3 border-b border-border pb-1.5 font-semibold text-foreground">
            <span>공제 항목 합계</span>
            <span>{formatWon(deductionsTotal)}</span>
          </div>
          <dl className="space-y-1.5">
            {deductionItems.map((item) => (
              <div key={item.name} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{item.name}</dt>
                <dd className="font-medium text-muted-foreground">{formatWon(item.amount)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </div>
  );
};

/** 연간 수입·공제 카드(소득 종류별 비교 바, 소득 종류별 1단 아코디언 지급·공제 항목 합계). */
export const AnnualIncomeSection = ({
  year,
  incomes,
  comparableIncomes,
  prevIncomes,
  hasPrevYearData,
  comparisonThroughMonth,
  yoyScopeLabel,
  yoyIncomeDiff,
  incomeTotal,
  paymentTotal,
  deductionTotal,
  prevIncomeTotal,
  currComparableIncome
}: {
  year: number;
  incomes: AnnualSettlementIncomeItem[];
  comparableIncomes: AnnualSettlementIncomeItem[];
  prevIncomes: AnnualSettlementIncomeItem[];
  hasPrevYearData: boolean;
  comparisonThroughMonth: number;
  yoyScopeLabel: string;
  yoyIncomeDiff: number | null;
  incomeTotal: number | null;
  paymentTotal: number | null;
  deductionTotal: number | null;
  prevIncomeTotal: number | null;
  currComparableIncome: number | null;
}) => {
  const [expandedKinds, setExpandedKinds] = useState<string[]>([]);
  const currKinds = groupByKind(incomes);
  const comparableCurrKinds = new Map(groupByKind(comparableIncomes).map((item) => [item.kind, item.net]));
  const prevKinds = groupByKind(prevIncomes);
  const prevKindMap = new Map(prevKinds.map((item) => [item.kind, item.net]));
  const allKindLegend = [...new Map([...currKinds, ...prevKinds].map((item) => [item.kind, item.color])).entries()];
  const currNetTotal = incomeTotal ?? 0;
  const prevNetTotal = prevIncomeTotal ?? 0;
  const maxCompareNet = Math.max(currComparableIncome ?? currNetTotal, prevNetTotal, 1);
  const totalDeductionRate = paymentTotal !== null && deductionTotal !== null ? formatDeductionRate(paymentTotal, deductionTotal) : null;

  const toggleKind = (kind: string) => {
    setExpandedKinds((prev) => (prev.includes(kind) ? prev.filter((item) => item !== kind) : [...prev, kind]));
  };

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-baseline justify-between gap-2 pb-3">
        <CardTitle>연간 수입 · 공제</CardTitle>
        {hasPrevYearData ? <span className="text-xs text-muted-foreground">{yoyScopeLabel}</span> : null}
      </CardHeader>
      <CardContent>
        {incomes.length === 0 ? (
          <p className="text-sm text-muted-foreground">기록된 연간 수입 내역이 없어요.</p>
        ) : (
          <div>
            <div className="mb-4 border-b border-border pb-4">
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
              <div className="mt-3 flex flex-col gap-2 text-xs tabular-nums">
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

            <div className="space-y-1.5 tabular-nums">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold text-foreground">수입 합계</span>
                <span className="text-lg font-extrabold text-income">{amountText(incomeTotal)}</span>
              </div>
              <div className="flex justify-between gap-3 text-sm">
                <span className="text-muted-foreground">총 지급액</span>
                <span className="font-semibold text-foreground">{amountText(paymentTotal)}</span>
              </div>
              <div className="flex justify-between gap-3 text-sm">
                <span className="text-muted-foreground">총 공제액</span>
                <span className="font-semibold text-muted-foreground">
                  {amountText(deductionTotal)}
                  {totalDeductionRate ? <span className="ml-1 text-xs font-medium">({totalDeductionRate})</span> : null}
                </span>
              </div>
            </div>

            <Accordion type="single" collapsible className="mt-3 border-t border-border">
              <AccordionItem value="items" className="border-b-0">
                <AccordionTrigger className="min-h-11 py-2 text-sm font-semibold text-primary hover:no-underline">
                  <span>항목별 내역</span>
                </AccordionTrigger>
                <AccordionContent className="[&>div]:pb-0">
                  <div className="pt-2">
                    <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-background px-list-x md:hidden">
                      {currKinds.map((row) => {
                        const prevVal = prevKindMap.get(row.kind) ?? 0;
                        const currCompVal = comparableCurrKinds.get(row.kind) ?? 0;
                        const yoyDiff = hasPrevYearData ? currCompVal - prevVal : null;
                        const isOpen = expandedKinds.includes(row.kind);
                        return (
                          <div key={row.kind} className="flex flex-col gap-2 py-4">
                            <button type="button" aria-expanded={isOpen} onClick={() => toggleKind(row.kind)} className="flex w-full cursor-pointer items-center justify-between gap-2 text-left">
                              <span className="inline-flex items-center gap-2 text-sm font-bold text-foreground">
                                <IncomeKindIcon kind={row.kind as IncomeKind} size="xs" withChip decorative />
                                <span>{row.kind}</span>
                                <ChevronDown aria-hidden="true" className={cn('size-4 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
                              </span>
                              <span className="text-sm font-bold text-income tabular-nums">{formatWon(row.net)}</span>
                            </button>
                            <dl className="space-y-1 text-xs tabular-nums">
                              <div className="flex justify-between gap-3">
                                <dt className="text-muted-foreground">지급액</dt>
                                <dd>{formatWon(row.payments)}</dd>
                              </div>
                              <div className="flex justify-between gap-3">
                                <dt className="text-muted-foreground">공제액</dt>
                                <dd>
                                  {formatWon(row.deductions)}
                                  {row.deductionRate ? <span className="ml-1 text-muted-foreground">({row.deductionRate})</span> : null}
                                </dd>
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
                            {isOpen ? (
                              <div className="mt-1 rounded-lg bg-muted/40 p-3">
                                <AnnualKindLineBreakdown paymentItems={row.paymentItems} deductionItems={row.deductionItems} paymentsTotal={row.payments} deductionsTotal={row.deductions} />
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>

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
                            const isOpen = expandedKinds.includes(row.kind);
                            return (
                              <Fragment key={row.kind}>
                                <tr className="transition-colors hover:bg-muted/30">
                                  <td className="py-3 pr-3 font-semibold text-foreground">
                                    <button type="button" aria-expanded={isOpen} onClick={() => toggleKind(row.kind)} className="inline-flex cursor-pointer items-center gap-2 text-left">
                                      <IncomeKindIcon kind={row.kind as IncomeKind} size="xs" withChip decorative />
                                      <span>{row.kind}</span>
                                      <ChevronDown aria-hidden="true" className={cn('size-4 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
                                    </button>
                                  </td>
                                  <td className="px-3 py-3 text-right text-foreground">{tableAmount(row.payments)}</td>
                                  <td className="px-3 py-3 text-right text-muted-foreground">
                                    {tableAmount(row.deductions)}
                                    {row.deductionRate ? <span className="ml-1 text-xs">({row.deductionRate})</span> : null}
                                  </td>
                                  <td className="px-3 py-3 text-right font-semibold text-income">{tableAmount(row.net)}</td>
                                  {hasPrevYearData ? (
                                    <td
                                      className={cn('py-3 pl-3 text-right font-semibold', yoyDiff && yoyDiff > 0 ? 'text-income' : yoyDiff && yoyDiff < 0 ? 'text-expense' : 'text-muted-foreground')}
                                    >
                                      {yoyDiff === null ? '—' : yoyDiff === 0 ? '동일' : formatSignedWon(yoyDiff).replace(/원$/, '')}
                                    </td>
                                  ) : null}
                                </tr>
                                {isOpen ? (
                                  <tr className="bg-muted/30">
                                    <td colSpan={hasPrevYearData ? 5 : 4} className="px-4 py-3">
                                      <AnnualKindLineBreakdown paymentItems={row.paymentItems} deductionItems={row.deductionItems} paymentsTotal={row.payments} deductionsTotal={row.deductions} />
                                    </td>
                                  </tr>
                                ) : null}
                              </Fragment>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-border font-bold">
                            <th scope="row" className="py-3 pr-3 text-left text-foreground">
                              합계
                            </th>
                            <td className="px-3 py-3 text-right text-foreground">{tableAmount(paymentTotal)}</td>
                            <td className="px-3 py-3 text-right text-muted-foreground">
                              {tableAmount(deductionTotal)}
                              {totalDeductionRate ? <span className="ml-1 text-xs font-semibold">({totalDeductionRate})</span> : null}
                            </td>
                            <td className="px-3 py-3 text-right text-income">{tableAmount(incomeTotal)}</td>
                            {hasPrevYearData ? (
                              <td
                                className={cn(
                                  'py-3 pl-3 text-right',
                                  yoyIncomeDiff && yoyIncomeDiff > 0 ? 'text-income' : yoyIncomeDiff && yoyIncomeDiff < 0 ? 'text-expense' : 'text-muted-foreground'
                                )}
                              >
                                {yoyIncomeDiff === null ? '—' : yoyIncomeDiff === 0 ? '동일' : formatSignedWon(yoyIncomeDiff).replace(/원$/, '')}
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
