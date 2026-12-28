'use client';

import { EXPENSE_CASH_RECEIPT_OPTIONS, type ExpenseCashReceiptType } from '@repo/domain';
import { NumberInput, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';

import type { ExpenseFormDraft, ExpenseTaxInfo, PaymentMethodKind } from '../model/types';

import { ExpenseTaxSection as SharedExpenseTaxSection } from '@/entities/ledger';
import type { ExpenseMemberOptionDto } from '@/shared/types';

export const resolveExpenseTaxEligibility = (member: ExpenseMemberOptionDto | undefined, methodKind: PaymentMethodKind, taxInfo?: ExpenseTaxInfo) => {
  const taxProfile = member?.taxProfile;
  const ownerBusinesses = (taxProfile?.businesses ?? []).filter((business) => business.active);
  const resolvedTaxInfo = taxInfo ?? {};
  const retainedBusiness = (taxProfile?.businesses ?? []).find((business) => !business.active && business.id === resolvedTaxInfo.businessId);
  const selectedBusinessId = ownerBusinesses.some((business) => business.id === resolvedTaxInfo.businessId) ? resolvedTaxInfo.businessId : retainedBusiness?.id;
  const cashReceiptAllowed = methodKind === 'account' || methodKind === 'cash';
  const allowsYearEndTax = Boolean(taxProfile?.isWorker);
  const showWorkerTax = allowsYearEndTax || Boolean(resolvedTaxInfo.yearEndTaxType || (cashReceiptAllowed && resolvedTaxInfo.cashReceiptType));
  const showFreelancerTax = Boolean(taxProfile?.isFreelancer) || resolvedTaxInfo.taxScope === 'freelancer';
  const showBusinessTax = Boolean(taxProfile?.isBusiness) || ownerBusinesses.length > 0 || Boolean(retainedBusiness || (resolvedTaxInfo.isBusinessExpense && resolvedTaxInfo.taxScope !== 'freelancer'));
  return { ownerBusinesses, retainedBusiness, selectedBusinessId, cashReceiptAllowed, showWorkerTax, showFreelancerTax, showBusinessTax };
};

export type ExpenseTaxSectionProps = {
  prepaid: Pick<ExpenseFormDraft, 'prepaidAmount' | 'prepaidReceiptType' | 'prepaidReceiptAmount'>;
  onPrepaidReceiptChange: (patch: Pick<ExpenseFormDraft, 'prepaidReceiptType' | 'prepaidReceiptAmount'>) => void;
  prepaidReceiptInvalid: boolean;
  taxRecordingEnabled: boolean;
  ownerMember: ExpenseMemberOptionDto | undefined;
  methodKind: PaymentMethodKind;
  taxInfo: ExpenseTaxInfo | undefined;
  onTaxInfoChange: (next: ExpenseTaxInfo | undefined) => void;
  idPrefix?: string;
  businessIdInvalid?: boolean;
  inputVatInvalid?: boolean;
  className?: string;
};

/** 단건 지출용 세무 정보 입력 섹션. 공용 ExpenseTaxSection에 선불금 현금영수증 영역을 조합한다. */
export const ExpenseTaxSection = ({
  prepaid,
  onPrepaidReceiptChange,
  prepaidReceiptInvalid,
  taxRecordingEnabled,
  ownerMember,
  methodKind,
  taxInfo,
  onTaxInfoChange,
  idPrefix = 'expense-tax',
  businessIdInvalid = false,
  inputVatInvalid = false,
  className
}: ExpenseTaxSectionProps) => {
  const eligibility = resolveExpenseTaxEligibility(ownerMember, methodKind, taxInfo);
  const hasTaxEligibility = eligibility.showWorkerTax || eligibility.showFreelancerTax || eligibility.showBusinessTax;
  const hasReceipt = Boolean(prepaid.prepaidReceiptType || prepaid.prepaidReceiptAmount);
  const showReceipt = Boolean(prepaid.prepaidAmount && ((taxRecordingEnabled && hasTaxEligibility) || hasReceipt || prepaidReceiptInvalid));
  const showPrepaidIssuedAmount = Boolean(prepaid.prepaidReceiptType && prepaid.prepaidReceiptType !== '미발급');

  return (
    <SharedExpenseTaxSection
      taxRecordingEnabled={taxRecordingEnabled}
      showWorkerTax={eligibility.showWorkerTax}
      showFreelancerTax={eligibility.showFreelancerTax}
      showBusinessTax={eligibility.showBusinessTax}
      ownerBusinesses={eligibility.ownerBusinesses}
      retainedBusiness={eligibility.retainedBusiness}
      selectedBusinessId={eligibility.selectedBusinessId}
      cashReceiptAllowed={eligibility.cashReceiptAllowed}
      taxInfo={taxInfo}
      onTaxInfoChange={onTaxInfoChange}
      idPrefix={idPrefix}
      businessIdInvalid={businessIdInvalid}
      inputVatInvalid={inputVatInvalid}
      hasExtraError={prepaidReceiptInvalid}
      forceShow={showReceipt}
      className={className}
      extraContent={
        showReceipt ? (
          <div className={cn('grid gap-2 rounded-lg bg-muted/50 p-3', showPrepaidIssuedAmount ? 'grid-cols-2' : 'grid-cols-1')}>
            <div className="flex min-w-0 flex-col gap-1.5">
              <label htmlFor={`${idPrefix}-prepaid-type`} className="text-xs font-semibold">
                선불금 현금영수증
              </label>
              <Select
                value={prepaid.prepaidReceiptType ?? '__none__'}
                onValueChange={(value) => {
                  const nextType = value === '__none__' ? null : (value as ExpenseCashReceiptType);
                  onPrepaidReceiptChange({
                    prepaidReceiptType: nextType,
                    prepaidReceiptAmount: nextType && nextType !== '미발급' ? (prepaid.prepaidReceiptAmount ?? prepaid.prepaidAmount ?? null) : null
                  });
                }}
              >
                <SelectTrigger id={`${idPrefix}-prepaid-type`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">미확인</SelectItem>
                  {EXPENSE_CASH_RECEIPT_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {showPrepaidIssuedAmount ? (
              <div className="flex min-w-0 flex-col gap-1.5">
                <label htmlFor={`${idPrefix}-prepaid-issued`} className="text-xs font-semibold">
                  선불금 발급 금액
                </label>
                <NumberInput
                  id={`${idPrefix}-prepaid-issued`}
                  value={prepaid.prepaidReceiptAmount ?? null}
                  invalid={prepaidReceiptInvalid}
                  onValueChange={(value) => onPrepaidReceiptChange({ prepaidReceiptAmount: value })}
                  suffix="원"
                  placeholder="0"
                />
              </div>
            ) : null}
          </div>
        ) : null
      }
    />
  );
};
