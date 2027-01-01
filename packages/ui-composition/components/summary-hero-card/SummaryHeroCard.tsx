import { Card, cn, type CardProps } from '@repo/ui-core';
import type { ReactNode } from 'react';

import { SummaryHeroCardCollapsibleGroups } from './SummaryHeroCardCollapsibleGroups';
import { SummaryHeroCardHelp } from './SummaryHeroCardHelp';
import { SummaryHeroCardValue, SummaryHeroKoreanTooltip } from './SummaryHeroCardValue';

export type SummaryHeroVariant = 'hero' | 'hero-positive' | 'hero-expense' | 'hero-income';

export type SummaryHeroMetric = {
  label: string;
  value: ReactNode;
  helpText?: ReactNode;
  helpLabel?: string;
  hideOnMobileDetails?: boolean;
};

export type SummaryHeroGroup = {
  key: string;
  items: SummaryHeroMetric[];
  hideOnMobileDetails?: boolean;
};

export type SummaryHeroDensity = 'default' | 'compact';

export type SummaryHeroCardProps = {
  variant?: SummaryHeroVariant;
  density?: SummaryHeroDensity;
  radius?: CardProps['radius'];
  padding?: CardProps['padding'];
  title: ReactNode;
  titleAs?: 'h2' | 'span' | 'p';
  badge?: ReactNode;
  helpText?: ReactNode;
  helpLabel?: string;
  action?: ReactNode;
  value: ReactNode;
  subContent?: ReactNode;
  items?: SummaryHeroMetric[];
  groups?: SummaryHeroGroup[];
  mobileSummary?: SummaryHeroMetric[];
  children?: ReactNode;
  className?: string;
  'aria-label'?: string;
};

const gridColsClass = (count: number, density: SummaryHeroDensity = 'default') => {
  if (density === 'compact') {
    return count <= 2 ? 'sm:grid-cols-2' : count === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-4';
  }
  return count <= 2 ? 'md:grid-cols-2' : count === 3 ? 'md:grid-cols-3' : 'md:grid-cols-4';
};

export const SummaryHeroCard = ({
  variant = 'hero',
  density = 'default',
  radius,
  padding,
  title,
  titleAs = 'h2',
  badge,
  helpText,
  helpLabel,
  action,
  value,
  subContent,
  items,
  groups,
  mobileSummary,
  children,
  className,
  'aria-label': ariaLabel
}: SummaryHeroCardProps) => {
  const TitleTag = titleAs;

  return (
    <Card variant={variant} radius={radius} padding={padding} className={cn(density === 'compact' ? 'gap-0' : 'gap-3', 'tabular-nums', className)} aria-label={ariaLabel}>
      <div className={cn('flex flex-col', density === 'compact' ? 'gap-0' : 'gap-2')}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <TitleTag className={cn(density === 'compact' ? 'text-xs font-bold' : 'text-sm font-bold', 'text-hero-foreground')}>{title}</TitleTag>
            {helpText ? <SummaryHeroCardHelp label={helpLabel ?? (typeof title === 'string' ? `${title} 안내` : '안내')} content={helpText} /> : null}
            {badge}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
        <SummaryHeroCardValue
          value={value}
          className={cn(density === 'compact' ? 'mt-1.5 text-2xl tracking-tight sm:text-3xl' : 'text-2xl lg:text-3xl', 'font-extrabold break-words text-hero-foreground')}
        />
        {subContent}
      </div>

      {items && items.length > 0 ? (
        <dl
          className={cn(
            density === 'compact'
              ? 'mt-4 grid grid-cols-1 gap-2 border-t border-hero-foreground/20 pt-3 text-[11px]'
              : 'grid grid-cols-1 gap-x-4 gap-y-2 border-t border-hero-foreground/20 pt-3 text-sm',
            gridColsClass(items.length, density)
          )}
        >
          {items.map((item, index) => (
            <div
              key={item.label}
              className={cn(
                density === 'compact' ? 'flex min-w-0 items-baseline justify-between gap-2 sm:block' : 'flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5',
                index > 0 && (density === 'compact' ? 'sm:border-l sm:border-hero-foreground/20 sm:pl-2.5' : 'md:border-l md:border-hero-foreground/20 md:pl-4')
              )}
            >
              <dt className={cn('flex items-center gap-1', density === 'compact' ? 'text-hero-foreground/80' : 'text-xs font-medium text-hero-foreground/85')}>
                {item.label}
                {item.helpText ? <SummaryHeroCardHelp label={item.helpLabel ?? `${item.label} 안내`} content={item.helpText} /> : null}
              </dt>
              <SummaryHeroKoreanTooltip value={item.value}>
                <dd className={cn('cursor-default whitespace-nowrap text-hero-foreground', density === 'compact' ? 'font-bold sm:mt-0.5' : 'font-semibold')}>{item.value}</dd>
              </SummaryHeroKoreanTooltip>
            </div>
          ))}
        </dl>
      ) : null}

      {groups && groups.length > 0 && mobileSummary?.length ? (
        <SummaryHeroCardCollapsibleGroups groups={groups} mobileSummary={mobileSummary} groupColumnsClass={gridColsClass(groups.length)} />
      ) : groups && groups.length > 0 ? (
        <dl className={cn('grid-cols-1 gap-x-4 gap-y-3 border-t border-hero-foreground/20 pt-3 text-sm md:grid', gridColsClass(groups.length), 'grid')}>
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
      ) : null}

      {children}
    </Card>
  );
};
