import { quarterAmount, quarterWindow } from './card-quarter.calculator';

describe('calendar quarter performance', () => {
  it('keeps a fixed quarter in each of its three months and crosses the year boundary', () => {
    expect(quarterWindow(2026, 4)).toEqual(quarterWindow(2026, 6));
    expect(quarterWindow(2026, 4)).toEqual({ start: '2026-04-01', end: '2026-06-01', caption: '2026.04~2026.06' });
    expect(quarterWindow(2026, 1, -1)).toEqual({ start: '2025-10-01', end: '2025-12-01', caption: '2025.10~2025.12' });
  });
  it('sums confirmed included amounts, skips excluded amounts, and never invents unknown amounts', () => {
    const entries = [
      { month: '2026-04-01', state: 'included', amount: 200000 },
      { month: '2026-05-01', state: 'excluded', amount: 300000 },
      { month: '2026-06-01', state: 'included', amount: 400000 }
    ];
    expect(quarterAmount(entries, '2026-04-01', '2026-05-01')).toBe(200000);
    expect(quarterAmount(entries, '2026-04-01', '2026-06-01')).toBe(600000);
    expect(quarterAmount([...entries, { month: '2026-05-01', state: 'unknown', amount: null }], '2026-04-01', '2026-06-01')).toBeNull();
    expect(quarterAmount([{ month: '2026-05-01', state: 'included', amount: null }], '2026-04-01', '2026-06-01')).toBeNull();
  });
});
