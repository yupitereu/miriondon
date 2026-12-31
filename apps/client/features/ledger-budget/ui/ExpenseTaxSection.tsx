'use client';

import { resolveExpenseTaxMeta, type ExpenseMethodKind, type ExpenseTaxInfo } from '../model/expense-tax';

import { ExpenseTaxSection as SharedExpenseTaxSection, type MemberTaxProfile } from '@/entities/ledger';

type ExpenseTaxSectionProps = {
  taxEnabled: boolean;
  ownerTaxProfile: MemberTaxProfile | undefined;
  methodKind: ExpenseMethodKind;
  taxInfo: ExpenseTaxInfo | undefined;
  onTaxInfoChange: (next: ExpenseTaxInfo | undefined) => void;
  businessIdInvalid?: boolean;
  inputVatInvalid?: boolean;
};

/** 고정 지출 설정용 세무 정보 입력 섹션. 공용 ExpenseTaxSection을 재사용한다. */
export const ExpenseTaxSection = ({ taxEnabled, ownerTaxProfile, methodKind, taxInfo, onTaxInfoChange, businessIdInvalid = false, inputVatInvalid = false }: ExpenseTaxSectionProps) => {
  const meta = resolveExpenseTaxMeta({
    taxEnabled,
    ownerTaxProfile,
    methodKind,
    taxInfo
  });

  return (
    <SharedExpenseTaxSection
      taxRecordingEnabled={taxEnabled}
      showWorkerTax={meta.showWorkerTax}
      showFreelancerTax={meta.showFreelancerTax}
      showBusinessTax={meta.showBusinessTax}
      ownerBusinesses={meta.ownerBusinesses}
      retainedBusiness={meta.retainedBusiness}
      selectedBusinessId={meta.selectedBusinessId}
      cashReceiptAllowed={meta.cashReceiptAllowed}
      taxInfo={taxInfo}
      onTaxInfoChange={onTaxInfoChange}
      idPrefix="fix-exp"
      businessIdInvalid={businessIdInvalid}
      inputVatInvalid={inputVatInvalid}
    />
  );
};
