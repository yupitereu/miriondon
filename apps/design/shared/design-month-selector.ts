import type { PeriodCellStatus, PeriodMonthValue } from '@repo/ui-composition';

export const designMonthKey = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;

export const isDesignMonthCreated = (period: PeriodMonthValue, createdMonthKeys: ReadonlySet<string>) => createdMonthKeys.has(designMonthKey(period));

export const canCreateDesignMonth = (period: PeriodMonthValue, createdMonthKeys: ReadonlySet<string>) => {
  if (isDesignMonthCreated(period, createdMonthKeys) || createdMonthKeys.size === 0) return true;
  return ([-1, 1] as const).some((delta) => {
    const date = new Date(period.year, period.month - 1 + delta, 1);
    return createdMonthKeys.has(designMonthKey({ year: date.getFullYear(), month: date.getMonth() + 1 }));
  });
};

export const getDesignMonthCellStatus = ({ year, month }: { year: number; month?: number }, createdMonthKeys: ReadonlySet<string>): PeriodCellStatus | undefined => {
  if (!month) return undefined;
  const period = { year, month };
  if (isDesignMonthCreated(period, createdMonthKeys)) return { badge: '생성 완료', tone: 'default' };
  return canCreateDesignMonth(period, createdMonthKeys) ? { badge: '생성 가능', tone: 'muted' } : { badge: '미생성', tone: 'muted', disabled: true };
};

export const getDesignCreatedMonthsThrough = (period: PeriodMonthValue) => new Set(Array.from({ length: period.month }, (_, index) => designMonthKey({ year: period.year, month: index + 1 })));
