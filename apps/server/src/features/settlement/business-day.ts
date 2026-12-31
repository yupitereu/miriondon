import * as holidays from '@hyunbinseo/holidays-kr/all';

export type HolidayAdjustment = 'none' | 'previous_business_day' | 'next_business_day';

const closedDates = new Set(Object.values(holidays).flatMap((year) => Object.keys(year)));
const iso = (date: Date) => date.toISOString().slice(0, 10);

export const isBusinessDayClosed = (date: Date) => {
  const day = date.getUTCDay();
  const key = iso(date);
  return day === 0 || day === 6 || closedDates.has(key) || key.endsWith('-05-01');
};

/**
 * 주말·법정공휴일·근로자의 날(05-01)인 경우 직전 또는 다음 영업일(YYYY-MM-DD)로 보정한다.
 */
export const adjustBusinessDay = (dateStr: string, adjustment: HolidayAdjustment): string => {
  if (adjustment === 'none') return dateStr;
  const date = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return dateStr;
  const step = adjustment === 'previous_business_day' ? -1 : 1;
  while (isBusinessDayClosed(date)) {
    date.setUTCDate(date.getUTCDate() + step);
  }
  return iso(date);
};
