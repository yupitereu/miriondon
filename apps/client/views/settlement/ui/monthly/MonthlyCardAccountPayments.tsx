'use client';

import type { PeriodMonthValue } from '@repo/ui-composition';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, cn } from '@repo/ui-core';
import { ChevronDown, Landmark } from 'lucide-react';

import type { SettlementAccountPayment } from '../../model/monthly-settlement-data';

import { getAssetBalance, useAssetStates } from '@/entities/asset';
import { formatWon } from '@/shared/lib';

export const MonthlyCardAccountPayments = ({
  ledgerId,
  accountPayments,
  period,
  selectedOwnerMemberIds
}: {
  ledgerId: string;
  accountPayments: SettlementAccountPayment[];
  period: PeriodMonthValue;
  selectedOwnerMemberIds: ReadonlySet<string> | null;
}) => {
  const visibleAccounts = accountPayments.filter((item) => !selectedOwnerMemberIds || selectedOwnerMemberIds.has(item.ownerMemberId));
  const assetStates = useAssetStates(ledgerId, visibleAccounts.length > 0);

  if (visibleAccounts.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle>계좌별 납부 예정 금액</CardTitle>
      </CardHeader>
      <CardContent>
        {assetStates.isError && !assetStates.data ? (
          <Button type="button" size="sm" variant="outline" className="mb-2.5" onClick={() => void assetStates.refetch()}>
            계좌 잔액 다시 불러오기
          </Button>
        ) : null}
        <div className="grid grid-cols-1 items-start gap-2.5 md:grid-cols-2">
          {visibleAccounts.map(({ accountId, accountName, totalDue, entries }) => {
            const currentBalance = getAssetBalance(assetStates.data?.[accountId]);
            const shortfall = currentBalance === null ? 0 : Math.max(0, totalDue - currentBalance);
            const isSufficient = currentBalance !== null && totalDue > 0 && shortfall === 0;
            return (
              <details
                key={accountId}
                className={cn('group/account overflow-hidden rounded-xl border transition-colors', shortfall > 0 ? 'border-destructive/40 bg-destructive-tint/20' : 'border-border bg-background/60')}
              >
                <summary className="flex min-h-11 cursor-pointer list-none flex-col gap-2.5 p-3.5 [&::-webkit-details-marker]:hidden">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-lg', shortfall > 0 ? 'bg-destructive-tint text-destructive' : 'bg-primary-tint text-primary')}
                      >
                        <Landmark aria-hidden="true" className="size-3.5" />
                      </span>
                      <p className="truncate text-sm font-bold text-foreground">{accountName}</p>
                    </div>
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open/account:rotate-180" />
                  </div>

                  <dl className="flex flex-col gap-1.5 border-t border-border/70 pt-2.5 text-xs tabular-nums">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
                        <span className="whitespace-nowrap">현재 잔액</span>
                        {shortfall > 0 ? (
                          <Badge size="sm" variant="destructive" className="font-bold tabular-nums">
                            {formatWon(shortfall)} 부족
                          </Badge>
                        ) : isSufficient ? (
                          <Badge size="sm" variant="positive" className="font-bold">
                            충분
                          </Badge>
                        ) : null}
                      </dt>
                      <dd className="ml-auto font-semibold whitespace-nowrap text-foreground">{currentBalance !== null ? formatWon(currentBalance) : '미확인'}</dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <dt className="text-muted-foreground">{period.month}월 남은 납부액</dt>
                      <dd className={cn('text-sm font-extrabold whitespace-nowrap', shortfall > 0 ? 'text-destructive' : 'text-primary')}>{formatWon(totalDue)}</dd>
                    </div>
                  </dl>
                </summary>
                <div className="border-t border-border bg-card px-3.5 py-2.5">
                  <ul className="divide-y divide-border/70" aria-label={`${period.month}월 출금 예정 내역`}>
                    {entries.map((entry) => (
                      <li key={entry.id} className="flex flex-col gap-0.5 py-2 first:pt-0.5 last:pb-0.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate text-xs font-semibold text-foreground">{entry.name}</span>
                          <span className="shrink-0 text-xs font-bold whitespace-nowrap text-foreground tabular-nums">{formatWon(entry.amount)}</span>
                        </div>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {entry.date} · {entry.kind === 'card' ? '카드' : '자동이체'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
};
