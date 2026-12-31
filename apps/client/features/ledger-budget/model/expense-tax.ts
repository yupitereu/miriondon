import {
  EXPENSE_CASH_RECEIPT_OPTIONS,
  EXPENSE_PROOF_OPTIONS,
  EXPENSE_YEAR_END_TAX_GROUPS,
  EXPENSE_YEAR_END_TAX_OPTIONS,
  type ExpenseCashReceiptType,
  type ExpenseProofType,
  type ExpenseYearEndTaxType
} from '@repo/domain';

import type { MemberTaxProfile } from '@/entities/ledger';

export { EXPENSE_CASH_RECEIPT_OPTIONS, EXPENSE_PROOF_OPTIONS, EXPENSE_YEAR_END_TAX_GROUPS, EXPENSE_YEAR_END_TAX_OPTIONS };
export type { ExpenseCashReceiptType, ExpenseProofType, ExpenseYearEndTaxType };

export type ExpenseTaxScope = 'worker' | 'freelancer' | 'business';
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
  const showFreelancerTax = Boolean(ownerTaxProfile?.isFreelancer) || taxInfo?.taxScope === 'freelancer';
  const showBusinessTax = ownerBusinesses.length > 0 || Boolean(retainedBusiness || (taxInfo?.isBusinessExpense && taxInfo?.taxScope !== 'freelancer'));
  const showTaxSection = taxEnabled && (showWorkerTax || showFreelancerTax || showBusinessTax);
  const isBusinessTaxSelected = taxInfo?.taxScope === 'business' || (Boolean(taxInfo?.isBusinessExpense) && taxInfo?.taxScope !== 'freelancer');
  const hasSelectableBusiness = ownerBusinesses.length > 0 || Boolean(retainedBusiness);
  const businessIdInvalid = showTaxSection && isBusinessTaxSelected && hasSelectableBusiness && !selectedBusinessId;
  const inputVatInvalid =
    showTaxSection &&
    isBusinessTaxSelected &&
    taxInfo?.inputVatAmount !== null &&
    taxInfo?.inputVatAmount !== undefined &&
    (!Number.isInteger(taxInfo.inputVatAmount) || taxInfo.inputVatAmount < 0);

  return {
    ownerBusinesses,
    retainedBusiness,
    selectedBusinessId,
    cashReceiptAllowed,
    showWorkerTax,
    showFreelancerTax,
    showBusinessTax,
    showTaxSection,
    businessIdInvalid,
    inputVatInvalid
  };
};
