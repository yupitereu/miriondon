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

it('유사하거나 중복된 분류명은 자동 지정하지 않는다', () => {
  const result = resolveExpenseSplits(receipt, [categories[0]!, { id: 'other', name: '식비' }, { id: 'etc', name: '생활용품비' }]);
  expect(result.splits?.every((row) => row.categoryId === null)).toBe(true);
});

it.each([
  { amount: 51999 },
  { cardDiscount: 0 },
  {
    splits: [
      { categoryName: '식비', amount: 500, discount: 1000 },
      { categoryName: '생활용품', amount: 51500, discount: 0 }
    ]
  }
])('승인액이나 할인 배분이 잘못되면 검토를 요청한다', (changes) => {
  expect(resolveExpenseSplits({ ...receipt, ...changes }, categories).reviewNote).toBeTruthy();
});
