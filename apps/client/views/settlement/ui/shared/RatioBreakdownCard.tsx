'use client';

import { CATEGORY_NATURE_LABELS } from '@repo/domain';
import { Tabs, TabsList, TabsTrigger } from '@repo/ui-core';
import type { ReactNode } from 'react';

import { formatWon } from '@/shared/lib';
import type { SettlementExpenseStructureDto } from '@/shared/types';

export type ExpenseRatioMode = 'category' | 'nature';

export const resolveExpenseStructure = (structure: SettlementExpenseStructureDto, ownerMemberIds: Set<string> | null) => {
  if (ownerMemberIds === null) {
    return {
      fixedSpent: structure.fixedSpent,
      variableSpent: structure.variableSpent,
      installmentSpent: structure.installmentSpent
    };
  }
  return Object.entries(structure.byMemberId)
    .filter(([memberId]) => ownerMemberIds.has(memberId))
    .reduce(
      (acc, [, bucket]) => ({
        fixedSpent: acc.fixedSpent + bucket.fixedSpent,
        variableSpent: acc.variableSpent + bucket.variableSpent,
        installmentSpent: acc.installmentSpent + bucket.installmentSpent
      }),
      { fixedSpent: 0, variableSpent: 0, installmentSpent: 0 }
    );
};

export const ExpenseRatioModeToggle = ({ value, onChange }: { value: ExpenseRatioMode; onChange: (next: ExpenseRatioMode) => void }) => (
  <Tabs variant="segment" value={value} onValueChange={(next) => onChange(next as ExpenseRatioMode)} className="w-auto">
    <TabsList aria-label="지출 비율 보기 방식" indicatorClassName="rounded-full" className="inline-flex min-h-0 w-auto items-center gap-0 rounded-full bg-muted p-0.5 text-[11px] font-semibold">
      {(
        [
          { key: 'category', label: '분류별' },
          { key: 'nature', label: '유형별' }
        ] as const
      ).map((option) => (
        <TabsTrigger key={option.key} value={option.key} className="min-h-0 rounded-full px-3 py-0.5 text-[11px] text-muted-foreground hover:text-foreground data-[state=active]:text-foreground">
          {option.label}
        </TabsTrigger>
      ))}
    </TabsList>
  </Tabs>
);

const formatIncomeRatio = (amount: number, incomeTotal: number) => {
  const pct = (amount / incomeTotal) * 100;
  if (pct > 0 && pct < 1) return '1% 미만';
  return `${Math.round(pct)}%`;
};

export const ExpenseNatureBreakdown = ({
  consumptionSpent,
  savingSpent,
  incomeTotal = null,
  showTotal = true,
  footerExtra,
  emptyText
}: {
  consumptionSpent: number;
  savingSpent: number;
  incomeTotal?: number | null;
  showTotal?: boolean;
  footerExtra?: ReactNode;
  emptyText: string;
}) => {
  const safeConsumption = Math.max(0, consumptionSpent);
  const safeSaving = Math.max(0, savingSpent);
  const total = safeConsumption + safeSaving;

  if (total <= 0) {
    return <p className="py-4 text-center text-xs text-muted-foreground">{emptyText}</p>;
  }

  const consumptionPct = Math.round((safeConsumption / total) * 100);
  const savingPct = 100 - consumptionPct;
  const hasIncome = incomeTotal !== null && incomeTotal > 0;

  return (
    <div className="flex flex-1 flex-col gap-3.5">
      <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
        {safeConsumption > 0 ? (
          <div
            title={`${CATEGORY_NATURE_LABELS.consumption} ${consumptionPct}%`}
            className="h-full bg-expense transition-all first:rounded-l-full last:rounded-r-full"
            style={{ width: `${(safeConsumption / total) * 100}%` }}
          />
        ) : null}
        {safeSaving > 0 ? (
          <div
            title={`${CATEGORY_NATURE_LABELS.saving_investment} ${savingPct}%`}
            className="h-full bg-income transition-all first:rounded-l-full last:rounded-r-full"
            style={{ width: `${(safeSaving / total) * 100}%` }}
          />
        ) : null}
      </div>

      <dl className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
        <div className="flex min-w-0 flex-col gap-1.5 rounded-lg bg-muted/40 px-3 py-2.5">
          <dt className="flex items-center justify-between gap-1.5">
            <span className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-expense" />
              <span className="truncate font-medium text-muted-foreground">{CATEGORY_NATURE_LABELS.consumption}</span>
            </span>
            <span className="shrink-0 font-extrabold text-expense">{consumptionPct}%</span>
          </dt>
          <dd className="flex flex-col gap-0.5">
            <span className="truncate text-sm font-bold text-foreground">{formatWon(safeConsumption)}</span>
            {hasIncome ? <span className="text-[11px] font-medium text-muted-foreground">수입 대비 {formatIncomeRatio(safeConsumption, incomeTotal)}</span> : null}
          </dd>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5 rounded-lg bg-muted/40 px-3 py-2.5">
          <dt className="flex items-center justify-between gap-1.5">
            <span className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-income" />
              <span className="truncate font-medium text-muted-foreground">{CATEGORY_NATURE_LABELS.saving_investment}</span>
            </span>
            <span className="shrink-0 font-extrabold text-income">{savingPct}%</span>
          </dt>
          <dd className="flex flex-col gap-0.5">
            <span className="truncate text-sm font-bold text-foreground">{formatWon(safeSaving)}</span>
            {hasIncome ? <span className="text-[11px] font-medium text-muted-foreground">수입 대비 {formatIncomeRatio(safeSaving, incomeTotal)}</span> : null}
          </dd>
        </div>
      </dl>

      {showTotal || footerExtra ? (
        <div className="mt-auto flex flex-col gap-2 border-t border-border pt-3 text-xs tabular-nums">
          {showTotal ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">총 지출</span>
              <span className="font-bold text-foreground">{formatWon(total)}</span>
            </div>
          ) : null}
          {footerExtra}
        </div>
      ) : null}
    </div>
  );
};
