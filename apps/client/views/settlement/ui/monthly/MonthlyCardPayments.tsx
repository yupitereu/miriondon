import type { PeriodMonthValue } from '@repo/ui-composition';
import { Popover, PopoverContent, PopoverTrigger, cn } from '@repo/ui-core';
import { HelpCircle } from 'lucide-react';

import { addMonthsToPeriod, formatYearMonth, isBillDueDatePassed, type SettlementCardBill } from '../../model/monthly-settlement-data';

import { formatWon } from '@/shared/lib';

export const MonthlyCardPayments = ({ cardName, period, bills }: { cardName: string; period: PeriodMonthValue; bills: SettlementCardBill[] }) => {
  const periods = [period, addMonthsToPeriod(period, 1)];
  const billByMonth = new Map(bills.map((bill) => [bill.monthKey, bill]));
  const currentBill = billByMonth.get(formatYearMonth(period));
  const highlightedIndex = isBillDueDatePassed(period, currentBill) ? 1 : 0;

  return (
    <dl className="grid grid-cols-2 divide-x divide-border/75 rounded-xl border border-border/75 bg-background/70 py-2.5">
      {periods.map((item, index) => {
        const monthKey = formatYearMonth(item);
        const title = `${item.month}월 결제금액`;
        const bill = billByMonth.get(monthKey);
        const isHighlighted = index === highlightedIndex;

        return (
          <div key={monthKey} className="min-w-0 px-3">
            <dt className={cn('text-[11px] break-keep', isHighlighted ? 'font-bold text-foreground' : 'font-medium text-muted-foreground')}>
              {bill ? (
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label={`${cardName} ${title} 결제 상세`}
                      className="group relative inline-flex cursor-pointer items-center gap-1 rounded-sm text-left transition-colors before:absolute before:-inset-y-3 before:inset-x-0 before:content-[''] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none"
                    >
                      <span className="whitespace-nowrap">{title}</span>
                      <HelpCircle aria-hidden="true" className={cn('size-3 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground', !isHighlighted && 'opacity-75')} />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent aria-label={`${title} 상세`} collisionPadding={8} className="px-3 py-2 text-xs">
                    <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-1.5 tabular-nums">
                      <dt className="text-muted-foreground">결제일</dt>
                      <dd className="text-right font-semibold">{bill.date}</dd>
                      {bill.usagePeriod ? (
                        <>
                          <dt className="text-muted-foreground">청구 대상 기간</dt>
                          <dd className="text-right font-semibold">{bill.usagePeriod}</dd>
                        </>
                      ) : null}
                    </dl>
                  </PopoverContent>
                </Popover>
              ) : (
                <span className="whitespace-nowrap">{title}</span>
              )}
            </dt>
            <dd
              className={cn(
                'mt-1 flex min-h-6 items-center tabular-nums',
                isHighlighted ? 'text-base font-extrabold tracking-tight text-foreground sm:text-lg' : 'text-sm font-semibold text-muted-foreground'
              )}
            >
              <span className="whitespace-nowrap">{formatWon(bill ? bill.amount : 0)}</span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
};
