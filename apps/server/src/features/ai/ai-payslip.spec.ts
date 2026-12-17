import { incomeItemInputSchema } from '../incomes/incomes.dto';
import { recurringIncomeItemSchema } from '../ledger-settings/budget/ledger-budget.dto';

import { reconcilePayslips } from './ai-payslip';
import { aiModelDraftItemSchema } from './ai.dto';

const draft = aiModelDraftItemSchema.parse({
  kind: 'income',
  date: null,
  title: '급여',
  payer: '회사',
  incomeType: 'employment',
  amount: 2500,
  incomeItems: null,
  categoryName: null,
  paymentMethodName: null,
  memberName: null,
  memo: null,
  status: null,
  suspectedDuplicateIds: null
});
const file = {
  kind: 'pdf' as const,
  name: 'pay.pdf',
  bytes: 100,
  text: `급여명세서
지 급 내 역 지 급 액 공 제 내 역 공 제 액
기본급 3,000 건강보험 100
기타 -200 국민연금 200
공 제 액 계 300
지 급 액 계 2,800 차인지급액 2,500`
};
it('명세가 비어도 지급·공제·실수령 합계가 일치한 원본 표를 부호 그대로 복원한다', () => {
  const [result] = reconcilePayslips([draft], [file]);
  expect(result?.incomeItems).toHaveLength(4);
  expect(result?.incomeItems).toContainEqual({ itemType: 'payment', label: '기타', amount: -200, taxClass: null });
  expect(result?.reviewNote).toBeUndefined();
});
it('같은 실수령액이라도 지급 합계 또는 공제 합계 불일치 시 일부 행을 남기고 검토한다', () => {
  const [result] = reconcilePayslips([draft], [{ ...file, text: file.text.replace('2,800', '2,900').replace('계 300', '계 400') }]);
  expect(result?.incomeItems).toHaveLength(4);
  expect(result?.reviewNote).toContain('2,500원');
});
it('명세서 해석 실패와 일반 금액 입력을 구분하고, 모호한 여러 명세서를 합치지 않는다', () => {
  expect(reconcilePayslips([draft], [])[0]).toEqual(draft);
  expect(reconcilePayslips([draft], [file, file])[0]).toMatchObject({ incomeItems: [], reviewNote: expect.any(String) });
  const line = { itemType: 'payment' as const, label: '식대', amount: 300, taxClass: null };
  expect(reconcilePayslips([{ ...draft, incomeItems: [line], incomeTotals: { gross: 2800, deduction: 300, net: 2500, incomplete: true } }], [])[0]).toMatchObject({
    incomeItems: [line],
    reviewNote: expect.any(String)
  });
});
it('AI·일반·고정 수입 모두 지급 조정만 음수를 허용한다', () => {
  for (const itemType of ['payment', 'deduction']) {
    const item = { itemType, label: '조정', amount: '-200', taxClass: null };
    for (const schema of [incomeItemInputSchema, recurringIncomeItemSchema]) expect(schema.safeParse(item).success).toBe(itemType === 'payment');
    expect(aiModelDraftItemSchema.safeParse({ ...draft, incomeItems: [{ ...item, amount: -200 }] }).success).toBe(itemType === 'payment');
  }
});
