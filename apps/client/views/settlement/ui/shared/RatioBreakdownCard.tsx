'use client';

import { cn } from '@repo/ui-core';

import { formatWon } from '@/shared/lib';
import type { SettlementExpenseStructureDto } from '@/shared/types';

export type ExpenseRatioMode = 'category' | 'structure';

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
        { key: 'structure', label: '고정·변동' }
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
            'cursor-pointer rounded-full px-2.5 py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
            active ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {option.label}
        </button>
      );
    })}
  </div>
);

export const ExpenseStructureBreakdown = ({ fixedSpent, variableSpent, installmentSpent, emptyText }: { fixedSpent: number; variableSpent: number; installmentSpent: number; emptyText: string }) => {
  const safeFixed = Math.max(0, fixedSpent);
  const safeVariable = Math.max(0, variableSpent);
  const total = safeFixed + safeVariable;

  if (total <= 0) {
    return <p className="py-4 text-center text-xs text-muted-foreground">{emptyText}</p>;
  }

  const fixedPct = Math.round((safeFixed / total) * 100);
  const variablePct = 100 - fixedPct;

  return (
    <div className="flex flex-1 flex-col gap-3 pt-5">
      <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
        {safeFixed > 0 ? (
          <div title={`고정 지출 ${fixedPct}%`} className="h-full bg-brand-secondary transition-all first:rounded-l-full last:rounded-r-full" style={{ width: `${(safeFixed / total) * 100}%` }} />
        ) : null}
        {safeVariable > 0 ? (
          <div title={`변동 지출 ${variablePct}%`} className="h-full bg-expense transition-all first:rounded-l-full last:rounded-r-full" style={{ width: `${(safeVariable / total) * 100}%` }} />
        ) : null}
      </div>

      <dl className="grid grid-cols-1 items-start gap-x-3 gap-y-1.5 text-xs tabular-nums sm:grid-cols-2">
        <div className="flex min-w-0 items-center justify-between gap-1.5">
          <dt className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-brand-secondary" />
            <span className="truncate text-muted-foreground">고정 지출</span>
          </dt>
          <dd className="shrink-0 font-bold text-foreground">
            {formatWon(safeFixed)}
            <span className="ml-0.5 text-[11px] font-semibold text-muted-foreground">({fixedPct}%)</span>
          </dd>
        </div>

        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex min-w-0 items-center justify-between gap-1.5">
            <dt className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-expense" />
              <span className="truncate text-muted-foreground">변동 지출</span>
            </dt>
            <dd className="shrink-0 font-bold text-foreground">
              {formatWon(safeVariable)}
              <span className="ml-0.5 text-[11px] font-semibold text-muted-foreground">({variablePct}%)</span>
            </dd>
          </div>
          {installmentSpent > 0 ? <p className="text-right text-[11px] text-muted-foreground">할부 {formatWon(installmentSpent)} 포함</p> : null}
        </div>
      </dl>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs tabular-nums">
        <span className="text-muted-foreground">소비성 지출 합계</span>
        <span className="font-bold text-foreground">{formatWon(total)}</span>
      </div>
    </div>
  );
};
