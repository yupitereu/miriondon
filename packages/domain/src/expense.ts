export const EXPENSE_PAYMENT_STATUS_CODES = ['needs_preparation', 'pending', 'paid'] as const;
export type ExpensePaymentStatusCode = (typeof EXPENSE_PAYMENT_STATUS_CODES)[number];

export const EXPENSE_PAYMENT_STATUS_LABELS: Record<ExpensePaymentStatusCode, '납부 준비' | '납부 대기' | '납부 완료'> = {
  needs_preparation: '납부 준비',
  pending: '납부 대기',
  paid: '납부 완료'
};

export const EXPENSE_PAYMENT_STATUS_OPTIONS = ['납부 준비', '납부 대기', '납부 완료'] as const;
export type ExpensePaymentStatusLabel = (typeof EXPENSE_PAYMENT_STATUS_OPTIONS)[number];

export const EXPENSE_SOURCE_KINDS = ['manual', 'payment_assist', 'card_file', 'standard_file', 'recurring'] as const;
export type ExpenseSourceKind = (typeof EXPENSE_SOURCE_KINDS)[number];

export const INSTALLMENT_KIND_CODES = ['interest_free', 'interest_bearing'] as const;
export type InstallmentKindCode = (typeof INSTALLMENT_KIND_CODES)[number];

export const EXPENSE_YEAR_END_TAX_GROUPS = [
  {
    label: '신용카드 등 소득공제',
    options: ['일반 공제 (카드·현금영수증)', '대중교통', '전통시장', '도서·공연·문화', '체육시설', '공제 제외']
  },
  {
    label: '보험료 세액공제',
    options: ['보장성 보험료', '장애인전용 보장성 보험료']
  },
  {
    label: '의료비 세액공제',
    options: ['의료비', '의료비 (난임시술)', '의료비 (미숙아·선천성이상아)', '의료비 (산후조리원)', '의료비 (안경·콘택트렌즈)']
  },
  {
    label: '교육비 세액공제',
    options: ['교육비', '교육비 (취학전 아동)', '교육비 (교복·체험학습)', '교육비 (장애인 특수)']
  },
  {
    label: '기부금 세액공제',
    options: ['고향사랑기부금', '정치자금기부금', '특례기부금', '일반기부금 (종교 외)', '종교기부금']
  },
  {
    label: '월세 · 주택 · 연금',
    options: ['월세', '주택청약', '주택자금 (전세원리금)', '주택자금 (주담대이자)', '연금계좌 (연금저축·IRP)']
  }
] as const;

export const EXPENSE_YEAR_END_TAX_OPTIONS = [
  '일반 공제 (카드·현금영수증)',
  '대중교통',
  '전통시장',
  '도서·공연·문화',
  '체육시설',
  '공제 제외',
  '보장성 보험료',
  '장애인전용 보장성 보험료',
  '의료비',
  '의료비 (난임시술)',
  '의료비 (미숙아·선천성이상아)',
  '의료비 (산후조리원)',
  '의료비 (안경·콘택트렌즈)',
  '교육비',
  '교육비 (취학전 아동)',
  '교육비 (교복·체험학습)',
  '교육비 (장애인 특수)',
  '기부금',
  '고향사랑기부금',
  '정치자금기부금',
  '특례기부금',
  '일반기부금 (종교 외)',
  '종교기부금',
  '월세',
  '주택청약',
  '주택자금 (전세원리금)',
  '주택자금 (주담대이자)',
  '연금계좌 (연금저축·IRP)'
] as const;
export type ExpenseYearEndTaxType = (typeof EXPENSE_YEAR_END_TAX_OPTIONS)[number];

export const EXPENSE_CASH_RECEIPT_OPTIONS = ['소득공제용', '지출증빙용', '미발급'] as const;
export type ExpenseCashReceiptType = (typeof EXPENSE_CASH_RECEIPT_OPTIONS)[number];

export const EXPENSE_PROOF_OPTIONS = ['세금계산서', '계산서', '신용·체크카드', '현금영수증(지출증빙)', '간이영수증·기타'] as const;
export type ExpenseProofType = (typeof EXPENSE_PROOF_OPTIONS)[number];

/** 할인이나 이자를 분류별 금액 비율로 배분하고 남은 원은 나머지가 큰 분류부터 더한다. */
export const distributeSplitAdjustmentByWeights = (total: number, weights: readonly number[], capToWeight = false): number[] => {
  const safeTotal = Math.max(0, Math.trunc(total));
  if (weights.length === 0 || safeTotal === 0) return weights.map(() => 0);

  const safeWeights = weights.map((weight) => BigInt(Math.max(0, Math.trunc(weight))));
  const totalWeight = safeWeights.reduce((sum, weight) => sum + weight, 0n);
  if (totalWeight === 0n) return weights.map((_, index) => (index === 0 && !capToWeight ? safeTotal : 0));

  const requestedTotal = BigInt(safeTotal);
  const effectiveTotal = capToWeight && requestedTotal > totalWeight ? totalWeight : requestedTotal;
  const shares = safeWeights.map((weight, index) => {
    const numerator = weight * effectiveTotal;
    return { index, weight, remainder: numerator % totalWeight, amount: Number(numerator / totalWeight) };
  });
  const result = shares.map(({ amount }) => amount);
  const remaining = Number(effectiveTotal) - result.reduce((sum, amount) => sum + amount, 0);

  shares.sort((a, b) => {
    if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1;
    if (a.weight !== b.weight) return a.weight > b.weight ? -1 : 1;
    return a.index - b.index;
  });
  for (const { index, amount } of shares.slice(0, remaining)) result[index] = amount + 1;

  return result;
};
