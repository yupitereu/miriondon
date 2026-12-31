import { describe, expect, it } from 'vitest';

import {
  applyExpenseAssistantPatch,
  computeAutoBudgetMonth,
  computeExpenseBodyBalanceDeltas,
  computeExpensePreview,
  distributeInstallmentRemainingPrincipal,
  toExpenseFormDraft,
  toExpenseMutationPayload,
  validateExpenseDraftDetailed
} from './calculations';
import type { ExpenseFormDraft, ResolvedPaymentMethod } from './types';

import type { ExpenseOccurrenceRecordDto } from '@/shared/types';

const cardMethod: ResolvedPaymentMethod = {
  key: 'card:card-1',
  kind: 'card',
  cardType: 'credit',
  cardId: 'card-1',
  assetId: null,
  ownerMemberId: 'member-1',
  paymentAssetId: 'asset-pay',
  defaultFundingAssetId: 'asset-fund',
  label: '테스트 카드',
  performanceRuleConfirmed: true,
  installmentRule: 'first_month_total'
};

const methods = [cardMethod];
const memberNames = new Map([['member-1', '한민구']]);

const makeInstallmentDraft = (overrides: Partial<ExpenseFormDraft> = {}): ExpenseFormDraft => ({
  mode: 'create',
  sourceKind: 'manual',
  sourceRuleId: null,
  viewedMonth: { year: 2026, month: 12 },
  paymentAmount: 300000,
  cardDiscount: 0,
  discountPerformanceRule: null,
  cardPoints: 0,
  splits: [{ id: 's-1', categoryId: 'cat-1', amount: 100000, discount: 0, installmentFee: 0 }],
  merchant: '할부 테스트',
  memo: '',
  paymentMethodKey: 'card:card-1',
  transactionDate: new Date(2026, 11, 13),
  paymentPlan: 'installment',
  installmentType: 'interest-free',
  installmentMonths: 3,
  installmentRound: 1,
  installmentPrincipal: 100000,
  installmentFee: 0,
  userMemberId: 'member-1',
  paymentStatus: '납부 준비',
  fundingAssetId: 'asset-fund',
  includeInCardPerformance: true,
  recoveries: [],
  ...overrides
});

describe('installment calculations & validation', () => {
  it.each([2, 3])('%i회차에 해당 납부액까지 회수할 수 있다', (installmentRound) => {
    const draft = makeInstallmentDraft({
      installmentRound,
      recoveries: [{ id: 'rec', counterpartyMemberId: null, counterpartyName: '가족', isCustomPerson: true, targetAmount: 100000, receivedAmount: 0, depositAccountId: '' }]
    });
    expect(validateExpenseDraftDetailed(draft, methods, memberNames).errors).toEqual([]);
    draft.recoveries[0]!.targetAmount = 100001;
    expect(validateExpenseDraftDetailed(draft, methods, memberNames).fieldErrors.recoveryTargets.rec).toBe(true);
  });
  it('실적 조건이 없는 카드의 할인 거래는 기준 없이 저장하고 조건 없음으로 표시한다', () => {
    const method = { ...cardMethod, hasPerformanceCondition: false };
    const draft = makeInstallmentDraft({
      paymentPlan: 'lump-sum',
      paymentAmount: 10000,
      cardDiscount: 1000,
      installmentPrincipal: null,
      splits: [{ id: 's-1', categoryId: 'cat-1', amount: 10000, discount: 1000, installmentFee: 0 }]
    });
    expect(validateExpenseDraftDetailed(draft, [method], memberNames).fieldErrors.discountPerformanceRule).toBe(false);
    expect(computeExpensePreview(draft, method, memberNames).cardPerformanceNote).toBe('실적 조건 없음');
    expect(computeExpensePreview(draft, method, memberNames).cardPerformanceAmount).toBe(0);
    expect(validateExpenseDraftDetailed(draft, [cardMethod], memberNames).fieldErrors.discountPerformanceRule).toBe(true);
  });
  it('distributes odd remainder to the first remaining round (S1)', () => {
    expect(distributeInstallmentRemainingPrincipal(100000, 3)).toEqual([33334, 33333, 33333]);
  });

  it('computes available balance excluding fixed prior principal (S3-1, S8-2)', () => {
    const draft = makeInstallmentDraft({
      mode: 'edit',
      paymentAmount: 400000,
      installmentMonths: 4,
      installmentRound: 2,
      installmentPrincipal: 120000,
      installmentFixedPrincipalSum: 100000,
      installmentRemainingEditableCount: 3,
      splits: [{ id: 's-1', categoryId: 'cat-1', amount: 120000, discount: 0, installmentFee: 0 }]
    });
    const preview = computeExpensePreview(draft, cardMethod, memberNames);
    expect(preview.excludedPriorPrincipal).toBe(100000);
    expect(preview.availablePrincipalBalance).toBe(300000);
    expect(preview.remainingAfterCurrentCount).toBe(2);
    expect(preview.remainingAfterCurrentBalance).toBe(180000);
  });

  it('blocks lump-sum expense in uncreated ledger month while allowing installment round 1 in created month', () => {
    const draft = makeInstallmentDraft({
      paymentPlan: 'lump-sum',
      paymentAmount: 10000,
      installmentPrincipal: null,
      transactionDate: new Date(2027, 0, 15),
      splits: [{ id: 's-1', categoryId: 'cat-1', amount: 10000, discount: 0, installmentFee: 0 }]
    });
    const res = validateExpenseDraftDetailed(draft, methods, memberNames, { createdMonthKeys: new Set(['2026-12']) });
    expect(res.fieldErrors.transactionDate).toBe(true);
    expect(res.errors.some((e) => e.includes('가계부가 생성되지 않은 월(2027.01)'))).toBe(true);
  });

  it('blocks saving when no editable subsequent rounds remain and principal mismatches remaining balance (S3-2, S9)', () => {
    const draft = makeInstallmentDraft({
      mode: 'edit',
      installmentMonths: 3,
      installmentRound: 3,
      installmentPrincipal: 80000,
      installmentFixedPrincipalSum: 200000,
      installmentRemainingEditableCount: 1,
      splits: [{ id: 's-1', categoryId: 'cat-1', amount: 80000, discount: 0, installmentFee: 0 }]
    });
    const result = validateExpenseDraftDetailed(draft, methods, memberNames);
    expect(result.fieldErrors.installmentPrincipal).toBe(true);
    expect(result.errors.some((e) => e.includes('남은 할부 회차가 없어'))).toBe(true);
  });

  it('allows saving final round when principal matches remaining balance exactly (S9 valid)', () => {
    const draft = makeInstallmentDraft({
      mode: 'edit',
      installmentMonths: 3,
      installmentRound: 3,
      installmentPrincipal: 100000,
      installmentFixedPrincipalSum: 200000,
      installmentRemainingEditableCount: 1,
      splits: [{ id: 's-1', categoryId: 'cat-1', amount: 100000, discount: 0, installmentFee: 0 }]
    });
    const result = validateExpenseDraftDetailed(draft, methods, memberNames);
    expect(result.errors).toEqual([]);
  });

  it('computes body balance deltas for create/update status transitions', () => {
    const lumpSumBase = makeInstallmentDraft({
      paymentPlan: 'lump-sum',
      paymentAmount: 50000,
      paymentStatus: '납부 준비',
      splits: [{ id: 's-1', categoryId: 'cat-1', amount: 50000, discount: 0, installmentFee: 0 }]
    });

    // 1. 납부 준비 신규 등록 -> 반영 없음
    expect(computeExpenseBodyBalanceDeltas(undefined, lumpSumBase, methods)).toBeNull();

    // 2. 납부 대기 신규 등록 (funding !== payment) -> 자금 계좌 차감 + 결제 계좌 증가
    const pendingCreate = { ...lumpSumBase, paymentStatus: '납부 대기' as const };
    expect(computeExpenseBodyBalanceDeltas(undefined, pendingCreate, methods)).toEqual({
      detail: '납부 대기 지출 등록 (자금 이동)',
      amount: 50000,
      deltas: [
        { accountId: 'asset-fund', amount: -50000 },
        { accountId: 'asset-pay', amount: 50000 }
      ],
      editableTargetAccountId: 'asset-fund',
      editableAccountLabel: '송금 계좌',
      excludePaymentAccountId: 'asset-pay',
      syncFundingAssetOnSave: true
    });

    // 3. 납부 완료 신규 등록 -> 결제 계좌 차감
    const paidCreate = { ...lumpSumBase, paymentStatus: '납부 완료' as const };
    expect(computeExpenseBodyBalanceDeltas(undefined, paidCreate, methods)).toEqual({
      detail: '납부 완료 지출 등록',
      amount: -50000,
      deltas: [{ accountId: 'asset-pay', amount: -50000 }],
      editableTargetAccountId: 'asset-pay',
      editableAccountLabel: '출금 계좌'
    });

    // 4. 납부 대기 -> 납부 완료 수정 -> 결제 계좌 차감
    expect(computeExpenseBodyBalanceDeltas(pendingCreate, paidCreate, methods)).toEqual({
      detail: '납부 완료로 변경',
      amount: -50000,
      deltas: [{ accountId: 'asset-pay', amount: -50000 }],
      editableTargetAccountId: 'asset-pay',
      editableAccountLabel: '출금 계좌'
    });

    // 5. 납부 완료 -> 납부 대기 역전환 -> 결제 계좌 환원
    expect(computeExpenseBodyBalanceDeltas(paidCreate, pendingCreate, methods)).toEqual({
      detail: '납부 완료 되돌림',
      amount: 50000,
      deltas: [{ accountId: 'asset-pay', amount: 50000 }],
      editableTargetAccountId: 'asset-pay',
      editableAccountLabel: '반환 계좌'
    });

    // 5-2. 납부 완료 -> 납부 준비 역전환 -> 송금 계좌(asset-fund) 환원
    expect(computeExpenseBodyBalanceDeltas(paidCreate, lumpSumBase, methods)).toEqual({
      detail: '납부 완료 되돌림',
      amount: 50000,
      deltas: [{ accountId: 'asset-fund', amount: 50000 }],
      editableTargetAccountId: 'asset-fund',
      editableAccountLabel: '반환 계좌',
      syncFundingAssetOnSave: true
    });

    // 6. 송금계좌(asset-fund) + 현금(asset-cash) 납부 준비 -> 납부 대기 변경 (폼에서 fundingAssetId가 비워져도 이전 송금계좌 유지)
    const cashMethod: ResolvedPaymentMethod = {
      key: 'asset:asset-cash',
      kind: 'cash',
      cardId: null,
      assetId: 'asset-cash',
      ownerMemberId: 'member-1',
      paymentAssetId: 'asset-cash',
      defaultFundingAssetId: 'asset-cash',
      label: '현금'
    };
    const cashPrep = makeInstallmentDraft({
      paymentMethodKey: 'asset:asset-cash',
      paymentPlan: 'lump-sum',
      paymentAmount: 20000,
      paymentStatus: '납부 준비',
      fundingAssetId: 'asset-fund',
      splits: [{ id: 's-1', categoryId: 'cat-1', amount: 20000, discount: 0, installmentFee: 0 }]
    });
    const cashPending = { ...cashPrep, paymentStatus: '납부 대기' as const, fundingAssetId: '' };
    expect(computeExpenseBodyBalanceDeltas(cashPrep, cashPending, [...methods, cashMethod])).toEqual({
      detail: '납부 대기로 변경 (자금 이동)',
      amount: 20000,
      deltas: [
        { accountId: 'asset-fund', amount: -20000 },
        { accountId: 'asset-cash', amount: 20000 }
      ],
      editableTargetAccountId: 'asset-fund',
      editableAccountLabel: '송금 계좌',
      excludePaymentAccountId: 'asset-cash',
      syncFundingAssetOnSave: true
    });

    // 6-2. 기본 송금계좌가 없는 현금 지출을 납부 대기로 전환 시 fallbackFundingAssetId로 모달 자금 이동 계산
    const cashNoDefaultMethod: ResolvedPaymentMethod = {
      ...cashMethod,
      defaultFundingAssetId: ''
    };
    const cashNoFundingPrep = { ...cashPrep, fundingAssetId: '' };
    const cashNoFundingPending = { ...cashNoFundingPrep, paymentStatus: '납부 대기' as const };
    expect(
      computeExpenseBodyBalanceDeltas(cashNoFundingPrep, cashNoFundingPending, [...methods, cashNoDefaultMethod], {
        fallbackFundingAssetId: 'asset-fallback'
      })
    ).toEqual({
      detail: '납부 대기로 변경 (자금 이동)',
      amount: 20000,
      deltas: [
        { accountId: 'asset-fallback', amount: -20000 },
        { accountId: 'asset-cash', amount: 20000 }
      ],
      editableTargetAccountId: 'asset-fallback',
      editableAccountLabel: '송금 계좌',
      excludePaymentAccountId: 'asset-cash',
      syncFundingAssetOnSave: true
    });

    // 7. 납부 대기 -> 납부 준비 역전환 시 반환(송금) 계좌를 다른 계좌(asset-other)로 변경 가능
    const cashPendingWithFunding = { ...cashPrep, paymentStatus: '납부 대기' as const };
    const cashRevertToOther = { ...cashPrep, paymentStatus: '납부 준비' as const, fundingAssetId: 'asset-other' };
    expect(computeExpenseBodyBalanceDeltas(cashPendingWithFunding, cashRevertToOther, [...methods, cashMethod])).toEqual({
      detail: '납부 준비로 되돌림',
      amount: 20000,
      deltas: [
        { accountId: 'asset-other', amount: 20000 },
        { accountId: 'asset-cash', amount: -20000 }
      ],
      adjustmentDeltas: [{ assetId: 'asset-cash', amount: -20000 }],
      editableTargetAccountId: 'asset-other',
      editableAccountLabel: '반환 계좌',
      excludePaymentAccountId: 'asset-cash',
      syncFundingAssetOnSave: true
    });

    // 8. 납부 대기 -> 납부 대기 금액 수정 (120,000 -> 100,000) -> 자금 이동 차액 -20,000 (signedAmount: true)
    const pending120k = {
      ...lumpSumBase,
      paymentStatus: '납부 대기' as const,
      paymentAmount: 120000,
      splits: [{ id: 's-1', categoryId: 'cat-1', amount: 120000, discount: 0, installmentFee: 0 }]
    };
    const pending100k = {
      ...lumpSumBase,
      paymentStatus: '납부 대기' as const,
      paymentAmount: 100000,
      splits: [{ id: 's-1', categoryId: 'cat-1', amount: 100000, discount: 0, installmentFee: 0 }]
    };
    expect(computeExpenseBodyBalanceDeltas(pending120k, pending100k, methods)).toEqual({
      detail: '납부 대기 내역 변경 (자금 이동)',
      amount: -20000,
      signedAmount: true,
      deltas: [
        { accountId: 'asset-fund', amount: 20000 },
        { accountId: 'asset-pay', amount: -20000 }
      ],
      adjustmentDeltas: [{ assetId: 'asset-pay', amount: -20000 }],
      editableTargetAccountId: 'asset-fund',
      editableAccountLabel: '송금 계좌',
      excludePaymentAccountId: 'asset-pay',
      syncFundingAssetOnSave: true
    });

    // 9. 송금 계좌 === 결제 계좌인 경우에도 fallbackFundingAssetId로 자금 이동 선택 가능 (기본 미체크: defaultUnchecked)
    const sameAccountMethod: ResolvedPaymentMethod = {
      key: 'card:same',
      kind: 'card',
      cardId: 'card-same',
      assetId: null,
      ownerMemberId: 'member-1',
      paymentAssetId: 'asset-pay',
      defaultFundingAssetId: 'asset-pay',
      label: '생활비카드'
    };
    const samePrep = makeInstallmentDraft({
      paymentMethodKey: 'card:same',
      paymentPlan: 'lump-sum',
      paymentAmount: 40000,
      paymentStatus: '납부 준비',
      fundingAssetId: 'asset-pay',
      splits: [{ id: 's-1', categoryId: 'cat-1', amount: 40000, discount: 0, installmentFee: 0 }]
    });
    const samePending = { ...samePrep, paymentStatus: '납부 대기' as const };
    expect(
      computeExpenseBodyBalanceDeltas(samePrep, samePending, [...methods, sameAccountMethod], {
        fallbackFundingAssetId: 'asset-fallback'
      })
    ).toEqual({
      detail: '납부 대기로 변경 (자금 이동)',
      amount: 40000,
      defaultUnchecked: true,
      deltas: [
        { accountId: 'asset-fallback', amount: -40000 },
        { accountId: 'asset-pay', amount: 40000 }
      ],
      editableTargetAccountId: 'asset-fallback',
      editableAccountLabel: '송금 계좌',
      excludePaymentAccountId: 'asset-pay',
      syncFundingAssetOnSave: true
    });

    // 10. 송금 계좌 === 결제 계좌인 납부 대기 건을 납부 준비로 되돌릴 때도 fallbackFundingAssetId로 모달 표시 (defaultUnchecked: true)
    expect(
      computeExpenseBodyBalanceDeltas(samePending, samePrep, [...methods, sameAccountMethod], {
        fallbackFundingAssetId: 'asset-fallback'
      })
    ).toEqual({
      detail: '납부 준비로 되돌림',
      amount: 40000,
      defaultUnchecked: true,
      deltas: [
        { accountId: 'asset-fallback', amount: 40000 },
        { accountId: 'asset-pay', amount: -40000 }
      ],
      adjustmentDeltas: [{ assetId: 'asset-pay', amount: -40000 }],
      editableTargetAccountId: 'asset-fallback',
      editableAccountLabel: '반환 계좌',
      excludePaymentAccountId: 'asset-pay',
      syncFundingAssetOnSave: true
    });
  });
});

it('선불금과 현금영수증 발급액을 지출·분류·실적에 중복 반영하지 않는다', () => {
  const draft = makeInstallmentDraft({
    paymentPlan: 'lump-sum',
    paymentAmount: 37220,
    prepaidAmount: 3460,
    prepaidReceiptType: '소득공제용',
    prepaidReceiptAmount: 2000,
    splits: [{ id: 's', categoryId: 'cat', amount: 37220, discount: 0, installmentFee: 0 }]
  });
  expect(computeExpensePreview(draft, cardMethod, memberNames)).toMatchObject({ approved: 37220, actualPaid: 37220, livingBudgetExpense: 37220, cardPerformanceAmount: 37220 });
  expect(toExpenseMutationPayload(draft, methods, [])).toMatchObject({
    approvedAmount: '37220',
    prepaidAmount: '3460',
    prepaidReceiptAmount: '2000',
    cardDiscount: '0',
    splits: [{ grossAmount: '37220' }]
  });
  expect(validateExpenseDraftDetailed(draft, methods, memberNames).errors).toEqual([]);
  expect(validateExpenseDraftDetailed({ ...draft, prepaidAmount: -1 }, methods, memberNames).fieldErrors.prepaidAmount).toBe(true);
  expect(validateExpenseDraftDetailed({ ...draft, prepaidReceiptAmount: 3461 }, methods, memberNames).fieldErrors.prepaidReceiptAmount).toBe(true);

  const multiDiscountDraft = makeInstallmentDraft({
    paymentPlan: 'lump-sum',
    paymentAmount: 5500,
    cardDiscount: 500,
    discountPerformanceRule: 'actual_paid',
    splits: [
      { id: 's1', categoryId: 'cat-1', amount: 3500, discount: 0, installmentFee: 0 },
      { id: 's2', categoryId: 'cat-2', amount: 2000, discount: 0, installmentFee: 0 }
    ]
  });
  expect(toExpenseMutationPayload(multiDiscountDraft, methods, []).splits).toEqual([
    { categoryId: 'cat-1', grossAmount: '3500', discountAmount: '318', feeAmount: '0' },
    { categoryId: 'cat-2', grossAmount: '2000', discountAmount: '182', feeAmount: '0' }
  ]);
});

it.each([
  { name: '소수점 나머지가 큰 분류 우선', amounts: [7000, 3000], total: 2, expected: [1, 1] },
  { name: '나머지 동률이면 승인액이 큰 분류 우선', amounts: [1000, 3000], total: 2, expected: [0, 2] },
  { name: '나머지와 승인액이 같으면 첫 분류 우선', amounts: [2000, 2000], total: 1, expected: [1, 0] }
])('단건 지출 저장 시 할인 배분은 $name', ({ amounts, total, expected }) => {
  const draft = makeInstallmentDraft({
    paymentPlan: 'lump-sum',
    paymentAmount: amounts.reduce((sum, amount) => sum + amount, 0),
    cardDiscount: total,
    discountPerformanceRule: 'actual_paid',
    splits: amounts.map((amount, index) => ({ id: `split-${index}`, categoryId: `category-${index}`, amount, discount: 0, installmentFee: 0 }))
  });

  expect(toExpenseMutationPayload(draft, methods, []).splits.map((split) => split.discountAmount)).toEqual(expected.map(String));
});

it('할부 반영월 미리보기와 저장값은 거래월부터 회차별로 계산한다', () => {
  const draft = makeInstallmentDraft({ transactionDate: new Date(2026, 10, 30), installmentRound: 3 });
  expect(computeAutoBudgetMonth(draft).monthText).toBe('2027.01');
  expect(toExpenseMutationPayload(draft, methods, []).budgetMonth).toBe('2027-01');
  const original = makeInstallmentDraft({ mode: 'edit', initialTransactionDate: '2026-11-30', transactionDate: new Date(2026, 10, 30), initialBudgetMonth: '2026-12', initialInstallmentRound: 1 });
  expect(toExpenseMutationPayload(original, methods, []).budgetMonth).toBe('2026-12');
  expect(toExpenseMutationPayload({ ...original, transactionDate: new Date(2026, 9, 31) }, methods, []).budgetMonth).toBe('2026-10');
});

it.each([
  [13280, 1992],
  [23000, 3286],
  [27000, 4050],
  [40000, 6000],
  [13000, 1300],
  [13000, 0]
])('꿀이 카드 지출 수정은 승인액 %i원의 적립만 %iP로 변경한다', (amount, points) => {
  const original = makeInstallmentDraft({ mode: 'edit', paymentPlan: 'lump-sum', paymentAmount: amount, cardPoints: 10, merchant: 'G마켓' });
  const patch = applyExpenseAssistantPatch(original, { field: 'cardPoints', mode: 'set', value: String(points) });
  expect(patch).toEqual({ cardPoints: points });
  expect(toExpenseMutationPayload({ ...original, ...patch }, methods, [])).toEqual({ ...toExpenseMutationPayload(original, methods, []), cardPoints: String(points) });
});

it.each(['lump-sum', 'installment'] as const)('기존 %s 메모 수정 시 승인 금액·선불금·분류 배분을 유지한다', (plan) => {
  const isInstallment = plan === 'installment';
  const approvedAmount = isInstallment ? '11000' : '5500';
  const amounts = [
    { categoryId: 'cat-1', grossAmount: '3500', discountAmount: isInstallment ? '0' : '500', feeAmount: '0' },
    { categoryId: 'cat-2', grossAmount: '2000', discountAmount: '0', feeAmount: isInstallment ? '400' : '0' }
  ];
  const record: ExpenseOccurrenceRecordDto = {
    id: 'occurrence-1',
    expenseId: 'expense-1',
    version: '1',
    expenseVersion: '1',
    transactionDate: '2026-12-13',
    budgetMonth: '2026-12',
    scheduledOn: null,
    merchant: '테스트 지출',
    memo: null,
    approvedAmount,
    cardDiscount: isInstallment ? '0' : '500',
    discountPerformanceRule: isInstallment ? null : 'actual_paid',
    cardPoints: null,
    prepaidAmount: '1000',
    prepaidReceiptType: '소득공제용',
    prepaidReceiptAmount: '800',
    cardId: cardMethod.cardId,
    assetId: null,
    ownerMemberId: 'member-1',
    userMemberId: 'member-1',
    paymentAssetId: 'asset-pay',
    fundingAssetId: 'asset-fund',
    status: 'needs_preparation',
    sourceKind: 'manual',
    sourceRuleId: null,
    installmentNo: isInstallment ? 1 : null,
    installmentTotalCount: isInstallment ? 2 : null,
    installmentKind: isInstallment ? 'interest_bearing' : null,
    installmentInitialNo: isInstallment ? 1 : null,
    installmentPrincipal: isInstallment ? '5500' : '0',
    installmentFee: isInstallment ? '400' : '0',
    payableAmount: isInstallment ? '5900' : '5000',
    installmentFixedPrincipalSum: '0',
    installmentRemainingEditableCount: isInstallment ? 2 : 0,
    hasLockedSiblingRounds: false,
    performanceState: 'included',
    splits: amounts.map((row, index) => ({ ...row, id: `split-${index}`, receivableShare: '0', taxFacts: null })),
    recoveries: []
  };
  const draft = { ...toExpenseFormDraft(record, { year: 2026, month: 12 }), memo: '메모 수정' };

  expect(validateExpenseDraftDetailed(draft, methods, memberNames).errors).toEqual([]);
  expect(toExpenseMutationPayload(draft, methods, [])).toMatchObject({
    memo: '메모 수정',
    approvedAmount,
    cardDiscount: record.cardDiscount,
    prepaidAmount: '1000',
    prepaidReceiptAmount: '800',
    ...(isInstallment ? { installmentPrincipal: '5500', installmentFee: '400' } : {}),
    splits: amounts
  });

  const changed = isInstallment ? { ...draft, installmentFee: 550 } : { ...draft, cardDiscount: 550 };
  const adjustment = isInstallment ? 'feeAmount' : 'discountAmount';
  expect(toExpenseMutationPayload(changed, methods, []).splits.map((split) => split[adjustment])).toEqual(['350', '200']);
});
