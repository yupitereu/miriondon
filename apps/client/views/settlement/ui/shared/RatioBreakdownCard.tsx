'use client';

import { CATEGORY_NATURE_LABELS } from '@repo/domain';
import { cn } from '@repo/ui-core';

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
  <div role="tablist" aria-label="지출 비율 보기 방식" className="inline-flex items-center rounded-full bg-muted p-0.5 text-[11px] font-semibold">
    {(
      [
        { key: 'category', label: '분류별' },
        { key: 'nature', label: '소비·저축' }
      ] as const
    ).map((option) => {
      const active = value === option.key;
      return (
        <button
          key={option.key}
          type="button"
          role="tab"
          aria-selected={active}
          onClick={() => onChange(option.key)}
          className={cn(
            'cursor-pointer rounded-full px-3 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
            active ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {option.label}
        </button>
      );
    })}
  </div>
);

export const ExpenseNatureBreakdown = ({ consumptionSpent, savingSpent, emptyText }: { consumptionSpent: number; savingSpent: number; emptyText: string }) => {
  const safeConsumption = Math.max(0, consumptionSpent);
  const safeSaving = Math.max(0, savingSpent);
  const total = safeConsumption + safeSaving;

  if (total <= 0) {
    return <p className="py-4 text-center text-xs text-muted-foreground">{emptyText}</p>;
  }

  const consumptionPct = Math.round((safeConsumption / total) * 100);
  const savingPct = 100 - consumptionPct;

  return (
    <div className="flex flex-1 flex-col gap-3 pt-5">
      <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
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

      <dl className="grid grid-cols-1 items-start gap-x-3 gap-y-1.5 text-xs tabular-nums sm:grid-cols-2">
        <div className="flex min-w-0 items-center justify-between gap-1.5">
          <dt className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-expense" />
            <span className="truncate text-muted-foreground">{CATEGORY_NATURE_LABELS.consumption}</span>
          </dt>
          <dd className="shrink-0 font-bold text-foreground">{consumptionPct}%</dd>
        </div>

        <div className="flex min-w-0 items-center justify-between gap-1.5">
          <dt className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-income" />
            <span className="truncate text-muted-foreground">{CATEGORY_NATURE_LABELS.saving_investment}</span>
          </dt>
          <dd className="shrink-0 font-bold text-foreground">{savingPct}%</dd>
        </div>
      </dl>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3 text-xs tabular-nums">
        <span className="text-muted-foreground">총 지출</span>
        <span className="font-bold text-foreground">{formatWon(total)}</span>
      </div>
    </div>
  );
};
