import { decodePrepaidDetails, encodePrepaidDetails, validPrepaidReceipt } from './expense-prepaid';
import { createExpenseSchema, updateExpenseSchema } from './expenses.dto';

const id = '12345678-1234-4123-8123-123456789012';
const receipt = { prepaidAmount: '3460', prepaidReceiptType: '소득공제용', prepaidReceiptAmount: '2000' } as const;
const input = {
  ...receipt,
  cardId: id,
  userMemberId: id,
  transactionDate: '2026-11-20',
  budgetMonth: '2026-11',
  merchant: '마트',
  approvedAmount: '37220',
  cardDiscount: '0',
  paymentPlan: 'lump_sum',
  status: 'needs_preparation',
  includeInCardPerformance: true,
  splits: [{ categoryId: id, grossAmount: '37220', discountAmount: '0', feeAmount: '0' }],
  recoveries: []
};

it('선불금 일부 발급액은 승인액과 구분하여 보존한다', () => {
  expect(decodePrepaidDetails(encodePrepaidDetails(input))).toEqual(receipt);
  expect(encodePrepaidDetails({})).toBeNull();
  expect(validPrepaidReceipt({ prepaidAmount: '3460' })).toBe(true);
  expect(validPrepaidReceipt({ prepaidAmount: '3460', prepaidReceiptType: '미발급' })).toBe(true);
});

it.each([createExpenseSchema, updateExpenseSchema])('지출 생성·수정에서 사용액 초과와 발급 정보 모순을 차단한다', (schema) => {
  const base = schema === updateExpenseSchema ? { ...input, version: '1' } : input;
  expect(schema.parse(base)).toMatchObject(receipt);
  for (const patch of [{ prepaidReceiptAmount: '3461' }, { prepaidReceiptAmount: null }, { prepaidReceiptType: '미발급' }, { prepaidAmount: null }]) {
    expect(schema.safeParse({ ...base, ...patch }).success).toBe(false);
  }
});
