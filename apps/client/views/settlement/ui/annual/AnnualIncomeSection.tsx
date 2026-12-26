'use client';

import type { IncomeKind } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle
} from '@repo/ui-composition';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, cn } from '@repo/ui-core';
import { Building2, ChevronDown, ChevronRight, ReceiptText } from 'lucide-react';
import { Fragment, useState } from 'react';

import type { AnnualSettlementIncomeItem } from '../../model/annual-settlement-data';
import { getIncomeKindColor } from '../../model/income-kind-colors';

import { IncomeKindIcon } from '@/features/ledger-income';
import { formatSignedWon, formatWon } from '@/shared/lib';

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const amountText = (amount: number | null) => (amount === null ? '—' : formatWon(amount));
const tableAmount = (amount: number | null) => (amount === null ? '—' : formatWon(amount).replace(/원$/, ''));
const formatDeductionRate = (payments: number, deductions: number) => (payments > 0 && deductions > 0 ? `${(Math.round((deductions / payments) * 1000) / 10).toFixed(1)}%` : null);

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
      color: getIncomeKindColor(kind)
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
  deductionTotal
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
}) => {
  const [itemsModalOpen, setItemsModalOpen] = useState(false);
  const [payersModalOpen, setPayersModalOpen] = useState(false);
  const [expandedKinds, setExpandedKinds] = useState<string[]>([]);
  const currKinds = groupByKind(incomes);
  const payerMap = new Map<string, { payer: string; count: number; payments: number; deductions: number; net: number }>();
  let namedPayerCount = 0;
  for (const record of incomes) {
    const rawPayer = record.payer?.trim() ?? '';
    const key = rawPayer || '지급처 미지정';
    const prev = payerMap.get(key) ?? { payer: key, count: 0, payments: 0, deductions: 0, net: 0 };
    if (rawPayer && prev.count === 0) namedPayerCount += 1;
    const pay = sum(record.payments.map((p) => p.amount));
    const ded = sum(record.deductions.map((d) => d.amount));
    prev.count += 1;
    prev.payments += pay;
    prev.deductions += ded;
    prev.net += pay - ded;
    payerMap.set(key, prev);
  }
  const payerRows = [...payerMap.values()].sort((a, b) => b.net - a.net);
  const showPayerTile = namedPayerCount >= 1 && payerRows.length >= 2;
  const comparableCurrKinds = new Map(groupByKind(comparableIncomes).map((item) => [item.kind, item.net]));
  const prevKinds = groupByKind(prevIncomes);
  const prevKindMap = new Map(prevKinds.map((item) => [item.kind, item.net]));
  const totalDeductionRate = paymentTotal !== null && deductionTotal !== null ? formatDeductionRate(paymentTotal, deductionTotal) : null;
  const totalPaymentVal = paymentTotal ?? 0;
  const totalDeductionVal = deductionTotal ?? 0;
  const deductionRate = totalPaymentVal > 0 ? Math.round((totalDeductionVal / totalPaymentVal) * 100) : null;
  const netIncomeRate = deductionRate !== null ? Math.max(0, 100 - deductionRate) : null;

  const topDeductionNames = (() => {
    const map = new Map<string, number>();
    for (const record of incomes) {
      for (const item of record.deductions) {
        map.set(item.name, (map.get(item.name) ?? 0) + item.amount);
      }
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
  const rawNetRatio = totalPaymentVal > 0 ? Math.max(0, Math.min(1, (totalPaymentVal - totalDeductionVal) / totalPaymentVal)) : 1;
  const rawDedRatio = totalPaymentVal > 0 ? Math.max(0, Math.min(1, totalDeductionVal / totalPaymentVal)) : 0;
  const hasBothSegments = rawNetRatio > 0 && rawDedRatio > 0;
  const segmentGap = hasBothSegments ? 3 : 0;
  const netArcLength = Math.max(0, donutCircumference * rawNetRatio - segmentGap);
  const dedArcLength = Math.max(0, donutCircumference * rawDedRatio - segmentGap);

  const positiveKindRows = currKinds.filter((row) => row.net > 0);
  const kindNetTotal = positiveKindRows.reduce((acc, row) => acc + row.net, 0);
  const kindBarItems = (() => {
    if (kindNetTotal <= 0) return [];
    const grouped =
      positiveKindRows.length <= 3
        ? positiveKindRows.map((row) => ({ key: row.kind, label: row.kind, amount: row.net, color: row.color }))
        : [
            ...positiveKindRows.slice(0, 2).map((row) => ({ key: row.kind, label: row.kind, amount: row.net, color: row.color })),
            {
              key: '__other__',
              label: `기타 (${positiveKindRows.length - 2}개)`,
              amount: positiveKindRows.slice(2).reduce((acc, row) => acc + row.net, 0),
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
  const receivedIncomeTotal = incomes.filter((record) => record.status !== 'pending').reduce((acc, record) => acc + sum(record.payments.map((p) => p.amount)) - sum(record.deductions.map((d) => d.amount)), 0);
  const showChartSection = yoyIncomeDiff !== null || (deductionRate !== null && netIncomeRate !== null);

  const toggleKind = (kind: string) => {
    setExpandedKinds((prev) => (prev.includes(kind) ? prev.filter((item) => item !== kind) : [...prev, kind]));
  };

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex-row flex-wrap items-baseline justify-between gap-2 pb-3">
        <CardTitle>연간 수입 · 공제</CardTitle>
        {hasPrevYearData ? <span className="text-xs text-muted-foreground">{yoyScopeLabel}</span> : null}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {incomes.length === 0 ? (
          <p className="text-sm text-muted-foreground">기록된 연간 수입 내역이 없어요.</p>
        ) : (
          <div className="flex flex-1 flex-col">
            {showChartSection ? (
              <div className="mb-4 flex flex-1 flex-col border-b border-border pb-4">
                {yoyIncomeDiff !== null ? (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-lg bg-muted/40 px-3 py-2 text-xs tabular-nums">
                    <span className="font-medium text-muted-foreground">
                      {comparisonThroughMonth < 12 ? `전년 동기(${year - 1}.1~${comparisonThroughMonth}월) 대비` : `${year - 1}년 대비`}
                    </span>
                    <span className={cn('font-extrabold', yoyIncomeDiff > 0 ? 'text-income' : yoyIncomeDiff < 0 ? 'text-expense' : 'text-foreground')}>
                      {yoyIncomeDiff === 0 ? '전년과 동일' : formatSignedWon(yoyIncomeDiff)}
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
                        aria-label={`연간 지급액 대비 실수령 ${netIncomeRate}%, 공제 ${deductionRate}%`}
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
                        <span className="truncate text-xs font-bold text-foreground sm:text-sm">{amountText(incomeTotal)}</span>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-warning" />
                            <span className="font-semibold text-foreground">공제</span>
                            <span className="text-[11px] font-semibold text-warning">{deductionRate}%</span>
                          </span>
                          <span className="truncate text-xs font-bold text-foreground sm:text-sm">{amountText(deductionTotal)}</span>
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
                <span className="text-lg font-extrabold text-income">{amountText(incomeTotal)}</span>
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
                        title={`${item.label} ${item.pct}% (${formatWon(item.amount)})`}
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
                      <dd className="mt-0.5 truncate text-xs font-bold text-foreground sm:text-sm">{formatWon(item.amount)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <dl className="mt-3.5 grid grid-cols-2 divide-x divide-border/70 rounded-xl bg-muted/40 py-2.5 text-center tabular-nums">
                  <div className="px-2">
                    <dt className="text-[11px] font-medium text-muted-foreground">지급 총액</dt>
                    <dd className="mt-0.5 truncate text-xs font-bold text-foreground sm:text-sm">{amountText(paymentTotal)}</dd>
                  </div>
                  <div className="px-2">
                    <dt className="text-[11px] font-medium text-muted-foreground">입금 완료</dt>
                    <dd className="mt-0.5 truncate text-xs font-bold text-income sm:text-sm">{formatWon(receivedIncomeTotal)}</dd>
                  </div>
                </dl>
              )}

              <div className={cn('mt-3.5 grid gap-2.5', showPayerTile ? 'grid-cols-2' : 'grid-cols-1')}>
              {showPayerTile ? (
                <button
                  type="button"
                  onClick={() => setPayersModalOpen(true)}
                  className="group flex cursor-pointer flex-col justify-between gap-2.5 rounded-xl border border-income/20 bg-linear-to-b from-income-tint/35 to-card p-3.5 text-left transition-colors hover:border-income/45 hover:from-income-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-income-tint text-income ring-1 ring-inset ring-income/15">
                      <Building2 aria-hidden="true" className="size-4" />
                    </span>
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-income" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-xs font-semibold text-muted-foreground">지급처별 합계</p>
                    <p className="truncate text-base font-extrabold text-income tabular-nums">{payerRows.length}곳</p>
                    <p className="truncate text-[11px] font-medium text-muted-foreground">목록 보기</p>
                  </div>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setItemsModalOpen(true)}
                className="group flex cursor-pointer flex-col justify-between gap-2.5 rounded-xl border border-primary/20 bg-linear-to-b from-primary-tint/35 to-card p-3.5 text-left transition-colors hover:border-primary/45 hover:from-primary-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-tint text-primary ring-1 ring-inset ring-primary/15">
                    <ReceiptText aria-hidden="true" className="size-4" />
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate text-xs font-semibold text-muted-foreground">항목별 내역</p>
                  <p className="truncate text-base font-extrabold text-primary tabular-nums">{currKinds.length}개 소득 유형</p>
                  <p className="truncate text-[11px] font-medium text-muted-foreground">목록 보기</p>
                </div>
                </button>
              </div>
            </div>
          </div>
        )}
      </CardContent>

      <ResponsiveOverlay open={payersModalOpen} onOpenChange={setPayersModalOpen}>
        <ResponsiveOverlayContent size="xl">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>{year}년 지급처별 수입 합계</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>지급처 기준으로 모은 연간 지급·공제·실수령 합계예요.</ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            <div className="flex shrink-0 flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card px-list-x md:hidden">
              {payerRows.map((row) => (
                <div key={row.payer} className="flex flex-col gap-2 py-3.5 text-xs tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-foreground">{row.payer}</span>
                      <Badge size="sm" variant="neutral" className="shrink-0">
                        {row.count}건
                      </Badge>
                    </span>
                    <span className="shrink-0 text-sm font-bold text-income">{formatWon(row.net)}</span>
                  </div>
                  {row.deductions > 0 ? (
                    <dl className="grid grid-cols-2 divide-x divide-border/70 rounded-lg bg-muted/40 px-2.5 py-2 text-center">
                      <div className="min-w-0 px-1">
                        <dt className="text-[10px] font-medium text-muted-foreground">지급액</dt>
                        <dd className="mt-0.5 truncate text-xs font-semibold text-foreground">{formatWon(row.payments)}</dd>
                      </div>
                      <div className="min-w-0 px-1">
                        <dt className="text-[10px] font-medium text-muted-foreground">공제액</dt>
                        <dd className="mt-0.5 truncate text-xs font-bold text-warning">{formatWon(row.deductions)}</dd>
                      </div>
                    </dl>
                  ) : null}
                </div>
              ))}
            </div>

            <div className="hidden md:block">
              <table className="w-full border-collapse text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                    <th className="py-2 pr-3 text-left font-medium">지급처</th>
                    <th className="px-3 py-2 text-right font-medium">건수</th>
                    <th className="px-3 py-2 text-right font-medium">지급액</th>
                    <th className="px-3 py-2 text-right font-medium">공제액</th>
                    <th className="py-2 pl-3 text-right font-medium">실수령액</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {payerRows.map((row) => (
                    <tr key={row.payer} className="transition-colors hover:bg-muted/30">
                      <td className="py-3 pr-3 font-semibold text-foreground">{row.payer}</td>
                      <td className="px-3 py-3 text-right">
                        <Badge size="sm" variant="neutral">
                          {row.count}건
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-right font-medium text-foreground">{tableAmount(row.payments)}</td>
                      <td className={cn('px-3 py-3 text-right', row.deductions > 0 ? 'font-semibold text-warning' : 'text-muted-foreground')}>{tableAmount(row.deductions)}</td>
                      <td className="py-3 pl-3 text-right font-bold text-income">{tableAmount(row.net)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border-strong font-bold">
                    <th scope="row" className="py-3 pr-3 text-left text-foreground">
                      합계
                    </th>
                    <td className="px-3 py-3 text-right text-muted-foreground">{payerRows.reduce((sum, row) => sum + row.count, 0)}건</td>
                    <td className="px-3 py-3 text-right text-foreground">{tableAmount(payerRows.reduce((sum, row) => sum + row.payments, 0))}</td>
                    <td className={cn('px-3 py-3 text-right', payerRows.some((row) => row.deductions > 0) ? 'text-warning' : 'text-muted-foreground')}>
                      {tableAmount(payerRows.reduce((sum, row) => sum + row.deductions, 0))}
                    </td>
                    <td className="py-3 pl-3 text-right text-income">{tableAmount(payerRows.reduce((sum, row) => sum + row.net, 0))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button type="button" variant="primary" size="md" className="w-full sm:w-auto" onClick={() => setPayersModalOpen(false)}>
              닫기
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>

      <ResponsiveOverlay open={itemsModalOpen} onOpenChange={setItemsModalOpen}>
        <ResponsiveOverlayContent size="xl">
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>{year}년 항목별 수입 · 공제 내역</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription>소득 종류를 누르면 지급·공제 세부 항목 합계를 펼쳐볼 수 있어요.</ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>
          <ResponsiveOverlayBody>
            <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card px-list-x md:hidden">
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
                        <dd className={row.deductions > 0 ? 'font-semibold text-warning' : 'text-muted-foreground'}>
                          {formatWon(row.deductions)}
                          {row.deductionRate ? <span className="ml-1 text-[11px] font-medium opacity-85">({row.deductionRate})</span> : null}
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
                          <td className="px-3 py-3 text-right font-medium text-foreground">{tableAmount(row.payments)}</td>
                          <td className={cn('px-3 py-3 text-right', row.deductions > 0 ? 'font-semibold text-warning' : 'text-muted-foreground')}>
                            {tableAmount(row.deductions)}
                            {row.deductionRate ? <span className="ml-1 text-xs font-medium opacity-85">({row.deductionRate})</span> : null}
                          </td>
                          <td className="px-3 py-3 text-right font-bold text-income">{tableAmount(row.net)}</td>
                          {hasPrevYearData ? (
                            <td className={cn('py-3 pl-3 text-right font-semibold', yoyDiff && yoyDiff > 0 ? 'text-income' : yoyDiff && yoyDiff < 0 ? 'text-expense' : 'text-muted-foreground')}>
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
                  <tr className="border-t-2 border-border-strong font-bold">
                    <th scope="row" className="py-3 pr-3 text-left text-foreground">
                      합계
                    </th>
                    <td className="px-3 py-3 text-right text-foreground">{tableAmount(paymentTotal)}</td>
                    <td className={cn('px-3 py-3 text-right', (deductionTotal ?? 0) > 0 ? 'text-warning' : 'text-muted-foreground')}>
                      {tableAmount(deductionTotal)}
                      {totalDeductionRate ? <span className="ml-1 text-xs font-semibold opacity-85">({totalDeductionRate})</span> : null}
                    </td>
                    <td className="px-3 py-3 text-right text-income">{tableAmount(incomeTotal)}</td>
                    {hasPrevYearData ? (
                      <td className={cn('py-3 pl-3 text-right', yoyIncomeDiff && yoyIncomeDiff > 0 ? 'text-income' : yoyIncomeDiff && yoyIncomeDiff < 0 ? 'text-expense' : 'text-muted-foreground')}>
                        {yoyIncomeDiff === null ? '—' : yoyIncomeDiff === 0 ? '동일' : formatSignedWon(yoyIncomeDiff).replace(/원$/, '')}
                      </td>
                    ) : null}
                  </tr>
                </tfoot>
              </table>
            </div>
          </ResponsiveOverlayBody>
          <ResponsiveOverlayFooter>
            <Button type="button" variant="primary" size="md" className="w-full sm:w-auto" onClick={() => setItemsModalOpen(false)}>
              닫기
            </Button>
          </ResponsiveOverlayFooter>
        </ResponsiveOverlayContent>
      </ResponsiveOverlay>
    </Card>
  );
};
