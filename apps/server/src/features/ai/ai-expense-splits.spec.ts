import { resolveExpenseSplits } from './ai-expense-splits';

const categories = [
  { id: 'food', name: '식비' },
  { id: 'home', name: '생활용품' }
];
const receipt = {
  amount: 52000,
  cardDiscount: 1000,
  splits: [
    { categoryName: '식비', amount: 18000, discount: 1000 },
    { categoryName: '생활용품', amount: 16000, discount: 0 },
    { categoryName: '식비', amount: 10000, discount: 0 },
    { categoryName: null, amount: 8000, discount: 0 }
  ]
};

it('같은 분류와 해당 할인만 합산하고 미분류 금액을 따로 보존한다', () => {
  expect(resolveExpenseSplits(receipt, categories)).toEqual({
    splits: [
      { categoryId: 'food', categoryName: '식비', amount: 28000, discount: 1000 },
      { categoryId: 'home', categoryName: '생활용품', amount: 16000, discount: 0 },
      { categoryId: null, categoryName: null, amount: 8000, discount: 0 }
    ]
  });
});

it('분류별 할인 금액이 없으면 합친 분류의 승인액 비율에 따라 총 할인을 배분한다', () => {
  expect(resolveExpenseSplits({ ...receipt, splits: receipt.splits.map((split) => ({ ...split, discount: 0 })) }, categories)).toEqual({
    splits: [
      { categoryId: 'food', categoryName: '식비', amount: 28000, discount: 538 },
      { categoryId: 'home', categoryName: '생활용품', amount: 16000, discount: 308 },
      { categoryId: null, categoryName: null, amount: 8000, discount: 154 }
    ]
  });
});

it.each([
  { name: '소수점 나머지가 큰 분류 우선', amounts: [7000, 3000], total: 2, expected: [1, 1] },
  { name: '나머지 동률이면 승인액이 큰 분류 우선', amounts: [1000, 3000], total: 2, expected: [0, 2] },
  { name: '나머지와 승인액이 같으면 첫 분류 우선', amounts: [2000, 2000], total: 1, expected: [1, 0] }
])('꿀이 지출 초안의 할인 배분은 $name', ({ amounts, total, expected }) => {
  const result = resolveExpenseSplits(
    {
      amount: amounts.reduce((sum, amount) => sum + amount, 0),
      cardDiscount: total,
      splits: categories.map((category, index) => ({ categoryName: category.name, amount: amounts[index] ?? 0, discount: 0 }))
    },
    categories
  );

  expect(result.reviewNote).toBeUndefined();
  expect(result.splits?.map((split) => split.discount)).toEqual(expected);
});

it('유사하거나 중복된 분류명은 자동 지정하지 않는다', () => {
  const result = resolveExpenseSplits(receipt, [categories[0]!, { id: 'other', name: '식비' }, { id: 'etc', name: '생활용품비' }]);
  expect(result.splits?.every((row) => row.categoryId === null)).toBe(true);
});

it.each([
  { amount: 51999 },
  { cardDiscount: 0 },
  { cardDiscount: 1200 },
  { cardDiscount: 52001, splits: receipt.splits.map((split) => ({ ...split, discount: 0 })) },
  {
    splits: [
      { categoryName: '식비', amount: 500, discount: 1000 },
      { categoryName: '생활용품', amount: 51500, discount: 0 }
    ]
  }
])('승인액이나 할인 배분이 잘못되면 검토를 요청한다', (changes) => {
  expect(resolveExpenseSplits({ ...receipt, ...changes }, categories).reviewNote).toBeTruthy();
});
