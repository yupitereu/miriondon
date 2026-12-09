import { hasIncompleteCardConditions } from './settlement-monthly.service';

describe('card condition completeness', () => {
  const condition = { discountRule: 'include_all', installmentRule: 'monthly', performancePeriod: 'month' };

  it('uses known rules rather than the internal review status', () => {
    const pending = { ...condition, reviewStatus: 'pending' };
    const verified = { ...condition, reviewStatus: 'verified' };
    expect(hasIncompleteCardConditions(pending, 'credit', true)).toBe(false);
    expect(hasIncompleteCardConditions(verified, 'credit', true)).toBe(false);
  });

  it('marks missing conditions as incomplete for both reviewed and unreviewed cards', () => {
    expect(hasIncompleteCardConditions(undefined, 'credit', false)).toBe(true);
    expect(hasIncompleteCardConditions({ ...condition, discountRule: 'unknown' }, 'credit', true)).toBe(true);
    expect(hasIncompleteCardConditions({ ...condition, installmentRule: null }, 'credit', true)).toBe(true);
    expect(hasIncompleteCardConditions({ ...condition, installmentRule: null }, 'debit', true)).toBe(false);
    expect(hasIncompleteCardConditions({ ...condition, performancePeriod: 'unknown' }, 'credit', false)).toBe(true);
  });
});
