import { shiftMonth } from '../ledger-months/month-date';

import { adjustBusinessDay } from './business-day';

type Cycle = { startMonthOffset: number; startDay: number; endMonthOffset: number; endDay: number };
type Month = { year: number; month: number };

const iso = (date: Date) => date.toISOString().slice(0, 10);
const monthDay = (date: string) => date.slice(5, 10).replace('-', '.');

const usageWindow = ({ year, month }: Month, cycle: Cycle) => {
  const start = shiftMonth(year, month, cycle.startMonthOffset);
  const end = shiftMonth(year, month, cycle.endMonthOffset);
  const lastDay = new Date(Date.UTC(end.year, end.month, 0)).getUTCDate();
  // 종료일이 2월 말로 당겨지면 다음 이용기간은 3월 1일부터 시작한다.
  const startLastDay = new Date(Date.UTC(start.year, start.month, 0)).getUTCDate();
  return {
    start: iso(new Date(Date.UTC(start.year, start.month - 1, Math.min(cycle.startDay, startLastDay + 1)))),
    end: iso(new Date(Date.UTC(end.year, end.month - 1, Math.min(cycle.endDay || lastDay, lastDay))))
  };
};

const paymentDates = ({ year, month }: Month, paymentDay: number) => {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const scheduled = iso(new Date(Date.UTC(year, month - 1, Math.min(paymentDay, lastDay))));
  return { scheduled, withdrawal: adjustBusinessDay(scheduled, 'next_business_day') };
};

export const cycleKey = (issuer: string, day: number) =>
  issuer
    .replace(/\s/g, '')
    .replace(/카드$/, '')
    .replace(/^KB국민$/i, '국민')
    .replace(/^NH농협$/i, '농협') +
  ':' +
  day;

export function resolveCardBilling(occ: { transactionDate: string; installmentNo: number | null; budgetMonth: string }, paymentDay: number, cycle?: Cycle) {
  const year = Number(occ.transactionDate.slice(0, 4));
  const month = Number(occ.transactionDate.slice(5, 7));
  // 이용기간 미등록 카드만 기존 회차의 예산월을 추정 청구월로 사용한다.
  let bill = { year: Number(occ.budgetMonth.slice(0, 4)), month: Number(occ.budgetMonth.slice(5, 7)) };
  if (cycle) {
    for (let offset = -cycle.endMonthOffset; offset <= -cycle.startMonthOffset; offset++) {
      const candidate = shiftMonth(year, month, offset);
      const window = usageWindow(candidate, cycle);
      if (occ.transactionDate >= window.start && occ.transactionDate <= window.end) {
        bill = shiftMonth(candidate.year, candidate.month, (occ.installmentNo ?? 1) - 1);
        break;
      }
    }
  }
  const { scheduled, withdrawal } = paymentDates(bill, paymentDay);
  const window = cycle && usageWindow(bill, cycle);
  return {
    scheduledMonth: scheduled.slice(0, 7) + '-01',
    withdrawalMonth: withdrawal.slice(0, 7) + '-01',
    withdrawalIso: withdrawal,
    withdrawalDate: monthDay(withdrawal),
    usagePeriod: window ? monthDay(window.start) + '–' + monthDay(window.end) : ''
  };
}
