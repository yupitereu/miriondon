'use client';

import { formatSignedWon, formatWon } from '../../lib';

export type CombinedBalanceSummary = {
  accountId: string;
  name: string;
  before: number;
  netDelta: number;
  count: number;
};

export type CombinedAdjustmentSummary = {
  key: string;
  sourceName: string;
  accountName: string;
  before: number;
  netDelta: number;
  count: number;
};

/** 2건 이상 겹치는 계좌 잔액 및 경로별 조정 금액 합산 요약 카드. */
export const BalanceReflectionSummaryCard = ({
  balanceSummaries,
  adjustmentSummaries
}: {
  balanceSummaries: readonly CombinedBalanceSummary[];
  adjustmentSummaries: readonly CombinedAdjustmentSummary[];
}) => {
  if (balanceSummaries.length === 0 && adjustmentSummaries.length === 0) return null;

  const heading =
    balanceSummaries.length > 0 && adjustmentSummaries.length > 0
      ? '합산 예상 잔액 · 조정 금액'
      : balanceSummaries.length > 0
        ? '동일 계좌 합산 예상 잔액'
        : '동일 경로 합산 예상 조정 금액';

  return (
    <div className="shrink-0 rounded-xl border border-primary/20 bg-linear-to-b from-primary-tint/35 to-card p-3.5 text-xs tabular-nums">
      <p className="font-bold text-primary">{heading}</p>
      <div className="mt-2 divide-y divide-border/60">
        {balanceSummaries.map((summary) => (
          <div key={summary.accountId} className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
            <span className="truncate text-foreground">
              {summary.name} <span className="text-muted-foreground">({summary.count}건 · {formatSignedWon(summary.netDelta)})</span>
            </span>
            <span className="shrink-0 font-bold text-foreground">
              {formatWon(summary.before)} → {formatWon(summary.before + summary.netDelta)}
            </span>
          </div>
        ))}
        {adjustmentSummaries.map((summary) => (
          <div key={summary.key} className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
            <span className="truncate text-foreground">
              {summary.sourceName ? `${summary.sourceName} → ${summary.accountName}` : summary.accountName}{' '}
              <span className="text-muted-foreground">({summary.count}건 · {formatSignedWon(summary.netDelta)})</span>
            </span>
            <span className="shrink-0 font-bold text-foreground">
              {formatSignedWon(summary.before)} → {formatSignedWon(summary.before + summary.netDelta)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
