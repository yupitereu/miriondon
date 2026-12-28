import type { MemberTaxProfile } from '@/entities/ledger';

export const EXPENSE_YEAR_END_TAX_OPTIONS = ['일반 공제 (카드·현금영수증)', '의료비', '교육비', '기부금', '대중교통', '전통시장', '도서·공연·문화'] as const;
export type ExpenseYearEndTaxType = (typeof EXPENSE_YEAR_END_TAX_OPTIONS)[number];

export const EXPENSE_CASH_RECEIPT_OPTIONS = ['소득공제용', '지출증빙용', '미발급'] as const;
export type ExpenseCashReceiptType = (typeof EXPENSE_CASH_RECEIPT_OPTIONS)[number];

export const EXPENSE_PROOF_OPTIONS = ['세금계산서', '계산서', '신용·체크카드', '현금영수증(지출증빙)', '간이영수증·기타'] as const;
export type ExpenseProofType = (typeof EXPENSE_PROOF_OPTIONS)[number];

export type ExpenseTaxScope = 'worker' | 'business';
export type ExpenseMethodKind = 'card' | 'account' | 'cash' | 'none';

export type ExpenseTaxInfo = {
  taxScope?: ExpenseTaxScope;
  yearEndTaxType?: ExpenseYearEndTaxType;
  cashReceiptType?: ExpenseCashReceiptType;
  isBusinessExpense?: boolean;
  businessId?: string;
  proofType?: ExpenseProofType;
  inputVatAmount?: number | null;
};

/** 결제 수단·구성원 세무 상태에 따라 근로자/사업자 세무 섹션 노출 여부와 유효성을 계산한다. */
export const resolveExpenseTaxMeta = ({
  taxEnabled,
  ownerTaxProfile,
  methodKind,
  taxInfo
}: {
  taxEnabled: boolean;
  ownerTaxProfile: MemberTaxProfile | undefined;
  methodKind: ExpenseMethodKind;
  taxInfo: ExpenseTaxInfo | undefined;
}) => {
  const allBusinesses = ownerTaxProfile?.businesses ?? [];
  const ownerBusinesses = allBusinesses.filter((business) => business.active);
  const retainedBusiness = allBusinesses.find((business) => !business.active && business.id === taxInfo?.businessId);
  const selectedBusinessId = ownerBusinesses.some((business) => business.id === taxInfo?.businessId) ? taxInfo?.businessId : retainedBusiness?.id;
  const taxOwnerStatus = ownerTaxProfile?.taxStatus ?? '해당 없음';
  const allowsYearEndTax = taxOwnerStatus === '근로자' || (taxOwnerStatus === '근로자의 부양가족' && ownerBusinesses.length === 0);
  const cashReceiptAllowed = methodKind === 'account' || methodKind === 'cash';
  const showWorkerTax = allowsYearEndTax || Boolean(taxInfo?.yearEndTaxType || (cashReceiptAllowed && taxInfo?.cashReceiptType));
  const showBusinessTax = ownerBusinesses.length > 0 || Boolean(retainedBusiness || taxInfo?.isBusinessExpense);
  const showTaxSection = taxEnabled && (showWorkerTax || showBusinessTax);
  const businessIdInvalid = showTaxSection && Boolean(taxInfo?.isBusinessExpense) && !selectedBusinessId;
  const inputVatInvalid =
    showTaxSection &&
    Boolean(taxInfo?.isBusinessExpense) &&
    taxInfo?.inputVatAmount !== null &&
    taxInfo?.inputVatAmount !== undefined &&
    (!Number.isInteger(taxInfo.inputVatAmount) || taxInfo.inputVatAmount < 0);

  return {
    ownerBusinesses,
    retainedBusiness,
    selectedBusinessId,
    cashReceiptAllowed,
    showWorkerTax,
    showBusinessTax,
    showTaxSection,
    businessIdInvalid,
    inputVatInvalid
  };
};
