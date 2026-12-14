import type { PeriodCellStatus, PeriodMonthValue } from '@repo/ui-composition';

const toMonthKey = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;

const shiftMonth = ({ year, month }: PeriodMonthValue, delta: -1 | 1): PeriodMonthValue => {
  const date = new Date(year, month - 1 + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
};

/** 기존 월과 그 양옆 한 달만 새 가계부 월로 선택할 수 있는지 판단한다. */
export const canSelectLedgerMonth = (period: PeriodMonthValue, createdMonthKeys: ReadonlySet<string>) => {
  if (createdMonthKeys.has(toMonthKey(period))) return true;
  const current = getSeoulCurrentPeriod();
  if ((period.year - current.year) * 12 + period.month - current.month > 2) return false;
  if (createdMonthKeys.size === 0) return true;
  return ([-1, 1] as const).some((delta) => createdMonthKeys.has(toMonthKey(shiftMonth(period, delta))));
};

/** 월 선택기에 생성 완료·생성 가능·미생성 상태를 표시한다. */
export const getLedgerMonthCellStatus = ({ year, month }: { year: number; month?: number }, createdMonthKeys: ReadonlySet<string>): PeriodCellStatus | undefined => {
  if (!month) return undefined;
  const period = { year, month };
  if (createdMonthKeys.has(toMonthKey(period))) return { badge: '생성 완료', tone: 'default' };
  return canSelectLedgerMonth(period, createdMonthKeys) ? { badge: '생성 가능', tone: 'muted' } : { badge: '미생성', tone: 'muted', disabled: true };
};

const getSeoulCurrentPeriod = (): PeriodMonthValue => {
  const seoul = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return { year: seoul.getUTCFullYear(), month: seoul.getUTCMonth() + 1 };
};

/** 장부가 없는 월로 직접 진입한 경우 현재 월(장부 존재 시) 또는 가장 가까운 생성 월을 반환한다. */
export const resolveAccessibleLedgerPeriod = (period: PeriodMonthValue, createdMonthKeys: ReadonlySet<string>, currentPeriod: PeriodMonthValue = getSeoulCurrentPeriod()): PeriodMonthValue | null => {
  if (createdMonthKeys.size === 0) return null;
  const targetKey = toMonthKey(period);
  if (createdMonthKeys.has(targetKey)) return null;
  const currentKey = toMonthKey(currentPeriod);
  if (createdMonthKeys.has(currentKey)) return currentPeriod;
  const sorted = Array.from(createdMonthKeys).sort();
  const chosenKey = targetKey < sorted[0]! ? sorted[0]! : sorted[sorted.length - 1]!;
  return { year: Number(chosenKey.slice(0, 4)), month: Number(chosenKey.slice(5, 7)) };
};
