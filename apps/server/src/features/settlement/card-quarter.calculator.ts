/** Calendar-quarter windows are fixed to Jan/Apr/Jul/Oct, independent of rolling three-month windows. */
export const quarterWindow = (year: number, month: number, offset = 0) => {
  const serial = year * 12 + month - 1;
  const start = Math.floor(serial / 3) * 3 + offset * 3;
  const format = (value: number) => `${Math.floor(value / 12)}-${String((value % 12) + 1).padStart(2, '0')}-01`;
  const display = (value: number) => `${Math.floor(value / 12)}.${String((value % 12) + 1).padStart(2, '0')}`;
  return { start: format(start), end: format(start + 2), caption: `${display(start)}~${display(start + 2)}` };
};

export type QuarterPerformanceEntry = { month: string; state: string | null; amount: number | null };

/** Unknown recognition stays unknown rather than falling back to the payment amount. */
export const quarterAmount = (entries: QuarterPerformanceEntry[], start: string, end: string): number | null => {
  let total = 0;
  for (const entry of entries) {
    if (entry.month < start || entry.month > end || entry.state === 'excluded') continue;
    if (entry.state !== 'included' || entry.amount === null || !Number.isSafeInteger(entry.amount)) return null;
    total += entry.amount;
    if (!Number.isSafeInteger(total)) return null;
  }
  return total;
};
