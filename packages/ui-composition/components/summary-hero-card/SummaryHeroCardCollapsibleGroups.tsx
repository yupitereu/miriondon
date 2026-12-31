'use client';

import { cn } from '@repo/ui-core';
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';

import type { SummaryHeroGroup, SummaryHeroMetric } from './SummaryHeroCard';
import { SummaryHeroCardHelp } from './SummaryHeroCardHelp';
import { SummaryHeroKoreanTooltip } from './SummaryHeroCardValue';

type SummaryHeroCardCollapsibleGroupsProps = {
  groups: SummaryHeroGroup[];
  mobileSummary: SummaryHeroMetric[];
  groupColumnsClass: string;
};

export const SummaryHeroCardCollapsibleGroups = ({ groups, mobileSummary, groupColumnsClass }: SummaryHeroCardCollapsibleGroupsProps) => {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsId = useId();
  const hasMobileDetails = groups.some((group) => !group.hideOnMobileDetails && group.items.some((item) => !item.hideOnMobileDetails));

  return (
    <>
      <dl className="space-y-2 border-t border-hero-foreground/20 pt-3 text-sm md:hidden">
        {mobileSummary.map((item) => (
          <div key={item.label} className="flex justify-between gap-2">
            <dt className="text-xs font-medium text-hero-foreground/85">{item.label}</dt>
            <SummaryHeroKoreanTooltip value={item.value}>
              <dd className="cursor-default font-semibold whitespace-nowrap text-hero-foreground">{item.value}</dd>
            </SummaryHeroKoreanTooltip>
          </div>
        ))}
      </dl>
      {hasMobileDetails ? (
        <button
          type="button"
          aria-expanded={detailsOpen}
          aria-controls={detailsId}
          onClick={() => setDetailsOpen((prev) => !prev)}
          className="-my-2 flex min-h-11 cursor-pointer items-center justify-between text-xs font-bold text-hero-foreground md:hidden"
        >
          {detailsOpen ? '상세 접기' : '상세 보기'}
          <ChevronDown aria-hidden="true" className={cn('size-4 transition-transform', detailsOpen && 'rotate-180')} />
        </button>
      ) : null}
      <div
        id={detailsId}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none md:grid-rows-[1fr] md:opacity-100',
          !hasMobileDetails && 'hidden md:grid',
          detailsOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        )}
      >
        <div className="min-h-0 overflow-hidden md:overflow-visible">
          <dl className={cn('grid grid-cols-1 gap-x-4 gap-y-3 border-t border-hero-foreground/20 pt-3 text-sm md:grid', groupColumnsClass)}>
            {groups.map((group, index) => (
              <div
                key={group.key}
                className={cn(
                  'flex min-w-0 flex-col gap-2',
                  group.hideOnMobileDetails && 'hidden md:flex',
                  index > 0 && 'border-t border-hero-foreground/20 pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-4'
                )}
              >
                {group.items.map((item) => (
                  <div key={item.label} className={cn('flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5', item.hideOnMobileDetails && 'hidden md:flex')}>
                    <dt className="flex items-center gap-1 text-xs font-medium text-hero-foreground/85">
                      {item.label}
                      {item.helpText ? <SummaryHeroCardHelp label={item.helpLabel ?? `${item.label} 안내`} content={item.helpText} /> : null}
                    </dt>
                    <SummaryHeroKoreanTooltip value={item.value}>
                      <dd className="cursor-default font-semibold whitespace-nowrap text-hero-foreground">{item.value}</dd>
                    </SummaryHeroKoreanTooltip>
                  </div>
                ))}
              </div>
            ))}
          </dl>
        </div>
      </div>
    </>
  );
};
