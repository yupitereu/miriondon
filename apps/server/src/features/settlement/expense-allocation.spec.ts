import { allocateOccurrenceCategoryExpenses } from './expense-allocation';

describe('allocateOccurrenceCategoryExpenses', () => {
  it('returns original splits when there is no receivable target', () => {
    const splits = [
      { categoryId: 'cat-living', amount: 30000 },
      { categoryId: 'cat-saving', amount: 20000 }
    ];
    expect(allocateOccurrenceCategoryExpenses(splits, 0)).toEqual(splits);
  });

  it('subtracts receivable target from a single-category expense', () => {
    expect(allocateOccurrenceCategoryExpenses([{ categoryId: 'cat-living', amount: 90000 }], 45000)).toEqual([{ categoryId: 'cat-living', amount: 45000 }]);
  });

  it('allocates net living expense across multiple splits with exact integer sum', () => {
    const result = allocateOccurrenceCategoryExpenses(
      [
        { categoryId: 'cat-1', amount: 10000 },
        { categoryId: 'cat-2', amount: 10000 },
        { categoryId: 'cat-3', amount: 10000 }
      ],
      10000
    );
    expect(result.reduce((sum, item) => sum + item.amount, 0)).toBe(20000);
    expect(result).toEqual([
      { categoryId: 'cat-1', amount: 6667 },
      { categoryId: 'cat-2', amount: 6667 },
      { categoryId: 'cat-3', amount: 6666 }
    ]);
  });

  it('returns a negative living expense when receivable target exceeds total split amount', () => {
    expect(allocateOccurrenceCategoryExpenses([{ categoryId: 'cat-living', amount: 50000 }], 60000)).toEqual([{ categoryId: 'cat-living', amount: -10000 }]);
  });
});
