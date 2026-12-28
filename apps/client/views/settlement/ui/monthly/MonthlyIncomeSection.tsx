'use client';

import type { IncomeKind } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  type PeriodMonthValue
} from '@repo/ui-composition';
import { Button, Card, CardContent, CardHeader, CardTitle, cn } from '@repo/ui-core';
import { CalendarClock, ChevronDown, ChevronRight, ReceiptText } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useState } from 'react';

import { getIncomeKindColor } from '../../model/income-kind-colors';
import { settlementIncomeNet, type SettlementIncomeEntry } from '../../model/monthly-settlement-data';

import { IncomeKindIcon } from '@/features/ledger-income';
import { formatSignedWon, formatWon } from '@/shared/lib';

const tableWon = (amount: number) => formatWon(amount);
const tableAmount = (amount: number) => formatWon(amount).replace(/원$/, '');
const formatDeductionRate = (payments: number, deductions: number) => (payments > 0 && deductions > 0 ? `${(Math.round((deductions / payments) * 1000) / 10).toFixed(1)}%` : null);

type LineItemTotal = { name: string; amount: number };

const aggregateMonthlyKinds = (records: SettlementIncomeEntry[]) => {
  const map = new Map<string, { payments: number; deductions: number; net: number; paymentItems: Map<string, number>; deductionItems: Map<string, number> }>();
  for (const record of records) {
    const prev = map.get(record.kind) ?? { payments: 0, deductions: 0, net: 0, paymentItems: new Map(), deductionItems: new Map() };
    let pay = 0;
    let ded = 0;
    for (const item of record.payments) {
      pay += item.amount;
      prev.paymentItems.set(item.name, (prev.paymentItems.get(item.name) ?? 0) + item.amount);
    }
    for (const item of record.deductions) {
      ded += item.amount;
      prev.deductionItems.set(item.name, (prev.deductionItems.get(item.name) ?? 0) + item.amount);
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
      deductionItems: toSortedItems(totals.deductionItems)
    }));
};

const MonthlyKindLineBreakdown = ({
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
          <span data-calculator-value={paymentsTotal}>{formatWon(paymentsTotal)}</span>
        </div>
        {paymentItems.length > 0 ? (
          <dl className="space-y-1.5">
            {paymentItems.map((item) => (
              <div key={item.name} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{item.name}</dt>
                <dd data-calculator-value={item.amount} className="font-medium text-foreground">
                  {formatWon(item.amount)}
                </dd>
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
            <span data-calculator-value={deductionsTotal}>{formatWon(deductionsTotal)}</span>
          </div>
          <dl className="space-y-1.5">
            {deductionItems.map((item) => (
              <div key={item.name} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{item.name}</dt>
                <dd data-calculator-value={item.amount} className="font-medium text-muted-foreground">
                  {formatWon(item.amount)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </div>
  );
};

export const MonthlyIncomeSection = ({
  periodMonth,
  filteredMonthIncomes,
  filteredIncomeTotal,
  incomeMonthDiff,
  previousMonthNumber
}: {
  periodMonth: PeriodMonthValue;
  filteredMonthIncomes: SettlementIncomeEntry[];
  filteredIncomeTotal: number;
  incomeMonthDiff: number | null;
  previousMonthNumber: number;
}) => {
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [pendingModalOpen, setPendingModalOpen] = useState(false);
  const [expandedKinds, setExpandedKinds] = useState<string[]>([]);

  const kindRows = aggregateMonthlyKinds(filteredMonthIncomes);
  const pendingIncomes = filteredMonthIncomes
    .filter((income) => income.status === 'pending')
    .map((income) => ({
      id: income.id,
      dateLabel: income.paymentDate && income.paymentDate.length >= 10 ? `${income.paymentDate.slice(5, 7)}.${income.paymentDate.slice(8, 10)}` : '일정 미정',
      sortKey: income.paymentDate ?? '9999-99-99',
      title: income.title,
      kind: income.kind,
      payer: income.payer,
      net: settlementIncomeNet(income)
    }))
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  const pendingIncomeTotal = pendingIncomes.reduce((sum, item) => sum + item.net, 0);
  const receivedIncomeTotal = filteredMonthIncomes.filter((income) => income.status !== 'pending').reduce((sum, income) => sum + settlementIncomeNet(income), 0);
  const periodMonthKey = `${periodMonth.year}-${String(periodMonth.month).padStart(2, '0')}`;
  const totalPayments = filteredMonthIncomes.flatMap((income) => income.payments);
  const totalDeductions = filteredMonthIncomes.flatMap((income) => income.deductions);
  const totalPaymentAmount = totalPayments.reduce((sum, item) => sum + item.amount, 0);
  const totalDeductionAmount = totalDeductions.reduce((sum, item) => sum + item.amount, 0);
  const totalDeductionRate = formatDeductionRate(totalPaymentAmount, totalDeductionAmount);
  const deductionRate = totalPaymentAmount > 0 ? Math.round((totalDeductionAmount / totalPaymentAmount) * 100) : null;
  const netIncomeRate = deductionRate !== null ? Math.max(0, 100 - deductionRate) : null;

  const topDeductionNames = (() => {
    const map = new Map<string, number>();
    for (const item of totalDeductions) {
      map.set(item.name, (map.get(item.name) ?? 0) + item.amount);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  })();
  const topDeductionSummary =
    topDeductionNames.length === 0
      ? null
      : topDeductionNames.length <= 2
        ? topDeductionNames.join(' · ')
        : `${topDeductionNames.slice(0, 2).join(' · ')} 외 ${topDeductionNames.length - 2}건`;

  const donutRadius = 49;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const rawNetRatio = totalPaymentAmount > 0 ? Math.max(0, Math.min(1, (totalPaymentAmount - totalDeductionAmount) / totalPaymentAmount)) : 1;
  const rawDedRatio = totalPaymentAmount > 0 ? Math.max(0, Math.min(1, totalDeductionAmount / totalPaymentAmount)) : 0;
  const hasBothSegments = rawNetRatio > 0 && rawDedRatio > 0;
  const segmentGap = hasBothSegments ? 3 : 0;
  const netArcLength = Math.max(0, donutCircumference * rawNetRatio - segmentGap);
  const dedArcLength = Math.max(0, donutCircumference * rawDedRatio - segmentGap);

  const positiveKindRows = kindRows.filter((row) => row.net > 0);
  const kindNetTotal = positiveKindRows.reduce((sum, row) => sum + row.net, 0);
  const kindBarItems = (() => {
    if (kindNetTotal <= 0) return [];
    const grouped =
      positiveKindRows.length <= 3
        ? positiveKindRows.map((row) => ({ key: row.kind, label: row.kind, amount: row.net, color: getIncomeKindColor(row.kind) }))
        : [
            ...positiveKindRows.slice(0, 2).map((row) => ({ key: row.kind, label: row.kind, amount: row.net, color: getIncomeKindColor(row.kind) })),
            {
              key: '__other__',
              label: `기타 (${positiveKindRows.length - 2}개)`,
              amount: positiveKindRows.slice(2).reduce((sum, row) => sum + row.net, 0),
              color: '#94A3B8'
            }
          ];
    return grouped.map((item) => {
      const ratio = item.amount / kindNetTotal;
      return {
        ...item,
        widthPct: ratio * 100,
        pct: Math.round(ratio * 100)
      };
    });
  })();
  const showChartSection = deductionRate !== null && netIncomeRate !== null;

  const toggleKind = (kind: string) => {
    setExpandedKinds((prev) => (prev.includes(kind) ? prev.filter((item) => item !== kind) : [...prev, kind]));
  };

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="pb-3">
        <CardTitle>수입 · 공제</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {filteredMonthIncomes.length ? (
          <div className="flex flex-1 flex-col">
            {showChartSection ? (
              <div className="mb-4 flex flex-1 flex-col justify-between gap-3 border-b border-border pb-4">
                {incomeMonthDiff !== null ? (
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-lg bg-muted/40 px-3 py-2 text-xs tabular-nums">
                    <span className="font-medium text-muted-foreground">{previousMonthNumber}월 대비</span>
                    <span className={cn('font-extrabold', incomeMonthDiff > 0 ? 'text-income' : incomeMonthDiff < 0 ? 'text-expense' : 'text-foreground')}>
                      {incomeMonthDiff === 0 ? '전월과 동일' : formatSignedWon(incomeMonthDiff)}
                    </span>
                  </div>
                ) : null}

                {deductionRate !== null && netIncomeRate !== null ? (
                  <div className="my-auto flex items-center gap-5 py-2">
                    <div className="relative flex size-32 shrink-0 items-center justify-center">
                      <svg
                        viewBox="0 0 128 128"
                        className="size-full -rotate-90"
                        role="img"
                        aria-label={`지급액 대비 실수령 ${netIncomeRate}%, 공제 ${deductionRate}%`}
                      >
                        <circle cx="64" cy="64" r={donutRadius} fill="none" stroke="hsl(var(--muted))" strokeWidth="15" />
                        {rawNetRatio > 0 ? (
                          <circle
                            cx="64"
                            cy="64"
                            r={donutRadius}
                            fill="none"
                            stroke="hsl(var(--income))"
                            strokeWidth="15"
                            strokeDasharray={`${netArcLength} ${donutCircumference}`}
                            strokeDashoffset={0}
                          />
                        ) : null}
                        {rawDedRatio > 0 ? (
                          <circle
                            cx="64"
                            cy="64"
                            r={donutRadius}
                            fill="none"
                            stroke="hsl(var(--warning))"
                            strokeWidth="15"
                            strokeDasharray={`${dedArcLength} ${donutCircumference}`}
                            strokeDashoffset={-(donutCircumference * rawNetRatio)}
                          />
                        ) : null}
                      </svg>
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-[10px] font-medium text-muted-foreground">실수령률</span>
                        <span className="text-lg font-extrabold leading-tight text-income tabular-nums">{netIncomeRate}%</span>
                      </div>
                    </div>

                    <div className="min-w-0 flex-1 space-y-3 tabular-nums">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-income" />
                          <span className="font-semibold text-foreground">실수령</span>
                          <span className="text-[11px] font-semibold text-income">{netIncomeRate}%</span>
                        </span>
                        <span className="truncate text-xs font-bold text-foreground sm:text-sm">{tableWon(filteredIncomeTotal)}</span>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-warning" />
                            <span className="font-semibold text-foreground">공제</span>
                            <span className="text-[11px] font-semibold text-warning">{deductionRate}%</span>
                          </span>
                          <span className="truncate text-xs font-bold text-foreground sm:text-sm">{tableWon(totalDeductionAmount)}</span>
                        </div>
                        {topDeductionSummary ? <p className="truncate pl-4 text-[11px] text-muted-foreground">{topDeductionSummary}</p> : null}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="mt-auto">
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <span className="text-sm font-bold text-foreground">수입 합계</span>
                <span data-calculator-value={filteredIncomeTotal} className="text-lg font-extrabold text-income">
                  {tableWon(filteredIncomeTotal)}
                </span>
              </div>
              {kindBarItems.length > 0 ? (
                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                    <span className="shrink-0 whitespace-nowrap">소득 유형별 구성</span>
                    <span className="flex min-w-0 items-center justify-end gap-x-2.5 overflow-hidden text-[11px]">
                      {kindBarItems.map((item) => (
                        <span key={item.key} className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap">
                          <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                          <span className="truncate font-medium text-foreground">{item.label}</span>
                          <span className="shrink-0">{item.pct}%</span>
                        </span>
                      ))}
                    </span>
                  </div>
                  <div className="flex h-progress-track w-full gap-0.5 overflow-hidden rounded-full bg-muted">
                    {kindBarItems.map((item) => (
                      <div
                        key={item.key}
                        title={`${item.label} ${item.pct}% (${tableWon(item.amount)})`}
                        className="h-full first:rounded-l-full last:rounded-r-full"
                        style={{ width: `${item.widthPct}%`, backgroundColor: item.color }}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
              {kindBarItems.length >= 2 ? (
                <dl
                  className={cn(
                    'mt-3.5 grid divide-x divide-border/70 rounded-xl bg-muted/40 py-2.5 text-center tabular-nums',
                    kindBarItems.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                  )}
                >
                  {kindBarItems.map((item) => (
                    <div key={item.key} className="min-w-0 px-2">
                      <dt className="flex items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground">
                        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                        <span className="truncate">{item.label}</span>
                      </dt>
                      <dd data-calculator-value={item.amount} className="mt-0.5 truncate text-xs font-bold text-foreground sm:text-sm">
                        {tableWon(item.amount)}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <dl className="mt-3.5 grid grid-cols-2 divide-x divide-border/70 rounded-xl bg-muted/40 py-2.5 text-center tabular-nums">
                  <div className="px-2">
                    <dt className="text-[11px] font-medium text-muted-foreground">지급 총액</dt>
                    <dd data-calculator-value={totalPayments.length ? totalPaymentAmount : undefined} className="mt-0.5 truncate text-xs font-bold text-foreground sm:text-sm">
                      {totalPayments.length ? tableWon(totalPaymentAmount) : '—'}
                    </dd>
                  </div>
                  <div className="px-2">
                    <dt className="text-[11px] font-medium text-muted-foreground">입금 완료</dt>
                    <dd data-calculator-value={receivedIncomeTotal} className="mt-0.5 truncate text-xs font-bold text-income sm:text-sm">
                      {tableWon(receivedIncomeTotal)}
                    </dd>
                  </div>
                </dl>
              )}

              <div className={cn('mt-3.5 grid gap-2.5', pendingIncomes.length > 0 ? 'grid-cols-2' : 'grid-cols-1')}>
                {pendingIncomes.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setPendingModalOpen(true)}
                    className="group flex cursor-pointer flex-col justify-between gap-2.5 rounded-xl border border-income/20 bg-linear-to-b from-income-tint/35 to-card p-3.5 text-left transition-colors hover:border-income/45 hover:from-income-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-income-tint text-income ring-1 ring-inset ring-income/15">
                        <CalendarClock aria-hidden="true" className="size-4" />
                      </span>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-income" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate text-xs font-semibold text-muted-foreground">남은 예정 수입</p>
                      <p className="truncate text-base font-extrabold text-income tabular-nums">{tableWon(pendingIncomeTotal)}</p>
                      <p className="truncate text-[11px] font-medium text-muted-foreground tabular-nums">{pendingIncomes.length}건 목록 보기</p>
                    </div>
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => setDetailsModalOpen(true)}
                  className="group flex cursor-pointer flex-col justify-between gap-2.5 rounded-xl border border-primary/20 bg-linear-to-b from-primary-tint/35 to-card p-3.5 text-left transition-colors hover:border-primary/45 hover:from-primary-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary ring-1 ring-inset ring-primary/15">
                      <ReceiptText aria-hidden="true" className="size-4" />
                    </span>
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-xs font-semibold text-muted-foreground">지급 · 공제 내역</p>
                    <p className="truncate text-base font-extrabold text-primary tabular-nums">{kindRows.length}개 소득 유형</p>
                    <p className="truncate text-[11px] font-medium text-muted-foreground">목록 보기</p>
                  </div>
                  </button>
              </div>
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

      <ResponsiveOverlay open={pendingModalOpen} onOpenChange={setPendingModalOpen}>
        <ResponsiveOverlayContent>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>{periodMonth.month}월 남은 예정 수입</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>아직 입금 완료되지 않은 수입 내역이에요.</ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody className="space-y-3">
            <div className="flex items-center justify-between rounded-lg bg-muted/45 px-3 py-2 text-xs tabular-nums">
              <span className="font-semibold text-muted-foreground">총 {pendingIncomes.length}건</span>
              <span className="text-sm font-extrabold text-income">{tableWon(pendingIncomeTotal)}</span>
            </div>
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {pendingIncomes.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="shrink-0 font-semibold text-muted-foreground tabular-nums">{item.dateLabel}</span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{item.payer || item.title}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{item.payer && item.title && item.title !== item.payer ? `${item.kind} · ${item.title}` : item.kind}</p>
                    </div>
                  </div>
                  <span className="shrink-0 font-bold text-income/85 tabular-nums">{tableWon(item.net)}</span>
                </li>
              ))}
            </ul>
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline" size="md">
              <Link href={`/income?month=${periodMonthKey}`}>
                수입 내역 보기
              </Link>
            </Button>
            <Button type="button" variant="primary" size="md" onClick={() => setPendingModalOpen(false)}>
              닫기
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>

      <ResponsiveOverlay open={detailsModalOpen} onOpenChange={setDetailsModalOpen}>
        <ResponsiveOverlayContent size="xl">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>지급 · 공제 내역</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>소득 종류를 누르면 지급·공제 세부 항목 합계를 펼쳐볼 수 있어요.</ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            <div className="flex shrink-0 flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card px-list-x md:hidden">
              {kindRows.map((row) => {
                const isOpen = expandedKinds.includes(row.kind);
                return (
                  <div key={row.kind} className="flex flex-col gap-2 py-4">
                    <button type="button" aria-expanded={isOpen} onClick={() => toggleKind(row.kind)} className="flex w-full cursor-pointer items-center justify-between gap-2 text-left">
                      <span className="inline-flex items-center gap-2 text-sm font-bold text-foreground">
                        <IncomeKindIcon kind={row.kind as IncomeKind} size="xs" withChip decorative />
                        <span>{row.kind}</span>
                        <ChevronDown aria-hidden="true" className={cn('size-4 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
                      </span>
                      <span data-calculator-value={row.net} className="text-sm font-bold text-income tabular-nums">
                        {formatWon(row.net)}
                      </span>
                    </button>
                    <dl className="space-y-1 text-xs tabular-nums">
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">지급액</dt>
                        <dd data-calculator-value={row.payments}>{formatWon(row.payments)}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">공제액</dt>
                        <dd data-calculator-value={row.deductions} className={row.deductions > 0 ? 'font-semibold text-warning' : 'text-muted-foreground'}>
                          {formatWon(row.deductions)}
                          {row.deductionRate ? <span className="ml-1 text-[11px] font-medium opacity-85">({row.deductionRate})</span> : null}
                        </dd>
                      </div>
                    </dl>
                    {isOpen ? (
                      <div className="mt-1 rounded-lg bg-muted/40 p-3">
                        <MonthlyKindLineBreakdown paymentItems={row.paymentItems} deductionItems={row.deductionItems} paymentsTotal={row.payments} deductionsTotal={row.deductions} />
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
                    <th className="py-2 pl-3 text-right font-medium">실수령액</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {kindRows.map((row) => {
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
                          <td data-calculator-value={row.payments} className="px-3 py-3 text-right font-medium text-foreground">
                            {tableAmount(row.payments)}
                          </td>
                          <td data-calculator-value={row.deductions} className={cn('px-3 py-3 text-right', row.deductions > 0 ? 'font-semibold text-warning' : 'text-muted-foreground')}>
                            {tableAmount(row.deductions)}
                            {row.deductionRate ? <span className="ml-1 text-xs font-medium opacity-85">({row.deductionRate})</span> : null}
                          </td>
                          <td data-calculator-value={row.net} className="py-3 pl-3 text-right font-bold text-income">
                            {tableAmount(row.net)}
                          </td>
                        </tr>
                        {isOpen ? (
                          <tr className="bg-muted/30">
                            <td colSpan={4} className="px-4 py-3">
                              <MonthlyKindLineBreakdown paymentItems={row.paymentItems} deductionItems={row.deductionItems} paymentsTotal={row.payments} deductionsTotal={row.deductions} />
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border-strong font-bold">
                    <th scope="row" className="py-3 pr-3 text-left text-foreground">
                      합계
                    </th>
                    <td data-calculator-value={totalPaymentAmount} className="px-3 py-3 text-right text-foreground">
                      {tableAmount(totalPaymentAmount)}
                    </td>
                    <td data-calculator-value={totalDeductionAmount} className={cn('px-3 py-3 text-right', totalDeductionAmount > 0 ? 'text-warning' : 'text-muted-foreground')}>
                      {tableAmount(totalDeductionAmount)}
                      {totalDeductionRate ? <span className="ml-1 text-xs font-semibold opacity-85">({totalDeductionRate})</span> : null}
                    </td>
                    <td data-calculator-value={filteredIncomeTotal} className="py-3 pl-3 text-right text-income">
                      {tableAmount(filteredIncomeTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button type="button" variant="primary" size="md" className="w-full sm:w-auto" onClick={() => setDetailsModalOpen(false)}>
              닫기
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    </Card>
  );
};
