import type { PeriodCellStatus, PeriodMonthValue } from '@repo/ui-composition';

const toMonthKey = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;

const shiftMonth = ({ year, month }: PeriodMonthValue, delta: -1 | 1): PeriodMonthValue => {
  const date = new Date(year, month - 1 + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
};

/** 기존 월과 그 양옆 한 달만 새 가계부 월로 선택할 수 있는지 판단한다. */
export const canSelectLedgerMonth = (period: PeriodMonthValue, createdMonthKeys: ReadonlySet<string>) => {
  if (createdMonthKeys.has(toMonthKey(period)) || createdMonthKeys.size === 0) return true;
  return ([-1, 1] as const).some((delta) => createdMonthKeys.has(toMonthKey(shiftMonth(period, delta))));
};

/** 월 선택기에 생성 완료·생성 가능·미생성 상태를 표시한다. */
export const getLedgerMonthCellStatus = ({ year, month }: { year: number; month?: number }, createdMonthKeys: ReadonlySet<string>): PeriodCellStatus | undefined => {
  if (!month) return undefined;
  const period = { year, month };
  if (createdMonthKeys.has(toMonthKey(period))) return { badge: '생성 완료', tone: 'default' };
  return canSelectLedgerMonth(period, createdMonthKeys) ? { badge: '생성 가능', tone: 'muted' } : { badge: '미생성', tone: 'muted', disabled: true };
};
