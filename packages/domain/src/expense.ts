export const EXPENSE_PAYMENT_STATUS_CODES = ['needs_preparation', 'pending', 'paid'] as const;
export type ExpensePaymentStatusCode = (typeof EXPENSE_PAYMENT_STATUS_CODES)[number];

export const EXPENSE_PAYMENT_STATUS_LABELS: Record<ExpensePaymentStatusCode, '납부 준비 필요' | '납부 대기' | '납부 완료'> = {
  needs_preparation: '납부 준비 필요',
  pending: '납부 대기',
  paid: '납부 완료'
};

export const EXPENSE_PAYMENT_STATUS_OPTIONS = ['납부 준비 필요', '납부 대기', '납부 완료'] as const;
export type ExpensePaymentStatusLabel = (typeof EXPENSE_PAYMENT_STATUS_OPTIONS)[number];

export const EXPENSE_SOURCE_KINDS = ['manual', 'payment_assist', 'card_file', 'standard_file', 'recurring'] as const;
export type ExpenseSourceKind = (typeof EXPENSE_SOURCE_KINDS)[number];

export const INSTALLMENT_KIND_CODES = ['interest_free', 'interest_bearing'] as const;
export type InstallmentKindCode = (typeof INSTALLMENT_KIND_CODES)[number];

export const EXPENSE_YEAR_END_TAX_OPTIONS = ['일반 공제 (카드·현금영수증)', '의료비', '교육비', '기부금', '대중교통', '전통시장', '도서·공연·문화'] as const;
export type ExpenseYearEndTaxType = (typeof EXPENSE_YEAR_END_TAX_OPTIONS)[number];

export const EXPENSE_CASH_RECEIPT_OPTIONS = ['소득공제용', '지출증빙용', '미발급'] as const;
export type ExpenseCashReceiptType = (typeof EXPENSE_CASH_RECEIPT_OPTIONS)[number];

export const EXPENSE_PROOF_OPTIONS = ['세금계산서', '계산서', '신용·체크카드', '현금영수증(지출증빙)', '간이영수증·기타'] as const;
export type ExpenseProofType = (typeof EXPENSE_PROOF_OPTIONS)[number];
