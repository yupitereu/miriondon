import { afterEach, expect, it, vi } from 'vitest';

import { canSelectLedgerMonth } from './month-selection';

afterEach(() => {
  vi.useRealTimers();
});
it('limits new months in Seoul across year boundaries without hiding existing ledgers', () => {
  vi.useFakeTimers().setSystemTime(new Date('2026-11-30T15:00:00Z'));
  const keys = new Set(['2027-01', '2027-02']);
  expect(canSelectLedgerMonth({ year: 2027, month: 2 }, new Set(['2027-01']))).toBe(true);
  expect(canSelectLedgerMonth({ year: 2027, month: 3 }, keys)).toBe(false);
  keys.add('2027-03');
  expect(canSelectLedgerMonth({ year: 2027, month: 3 }, keys)).toBe(true);
  expect(canSelectLedgerMonth({ year: 2027, month: 4 }, keys)).toBe(false);
});
