'use client';

import {
  EXPENSE_CASH_RECEIPT_OPTIONS,
  EXPENSE_PROOF_OPTIONS,
  EXPENSE_YEAR_END_TAX_GROUPS,
  type ExpenseCashReceiptType,
  type ExpenseProofType,
  type ExpenseYearEndTaxType
} from '@repo/domain';
import { Checkbox, NumberInput, Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { useStoredJson } from '@/shared/lib';

const EXPENSE_TAX_OPEN_KEY = 'miriondon:tax-section-open';
const parseStoredBoolean = (parsed: unknown): boolean | null => (typeof parsed === 'boolean' ? parsed : null);

export type ExpenseTaxSectionBusinessItem = {
  id: string;
  name: string;
  businessNumber?: string;
  active: boolean;
};

export type ExpenseTaxSectionScope = 'worker' | 'freelancer' | 'business';

export type ExpenseTaxSectionValue = {
  taxScope?: ExpenseTaxSectionScope;
  yearEndTaxType?: ExpenseYearEndTaxType;
  cashReceiptType?: ExpenseCashReceiptType;
  isBusinessExpense?: boolean;
  businessId?: string;
  proofType?: ExpenseProofType;
  inputVatAmount?: number | null;
};

export type ExpenseTaxSectionProps = {
  taxRecordingEnabled: boolean;
  showWorkerTax: boolean;
  showFreelancerTax: boolean;
  showBusinessTax: boolean;
  ownerBusinesses: readonly ExpenseTaxSectionBusinessItem[];
  retainedBusiness?: ExpenseTaxSectionBusinessItem;
  selectedBusinessId?: string;
  cashReceiptAllowed: boolean;
  taxInfo: ExpenseTaxSectionValue | undefined;
  onTaxInfoChange: (next: ExpenseTaxSectionValue | undefined) => void;
  idPrefix: string;
  businessIdInvalid?: boolean;
  inputVatInvalid?: boolean;
  hasExtraError?: boolean;
  forceShow?: boolean;
  extraContent?: ReactNode;
  className?: string;
};

/** 단건·고정 지출이 공용으로 사용하는 근로자(부양가족)·프리랜서·사업자 세무 정보 입력 섹션. */
export const ExpenseTaxSection = ({
  taxRecordingEnabled,
  showWorkerTax,
  showFreelancerTax,
  showBusinessTax,
  ownerBusinesses,
  retainedBusiness,
  selectedBusinessId,
  cashReceiptAllowed,
  taxInfo: rawTaxInfo,
  onTaxInfoChange,
  idPrefix,
  businessIdInvalid = false,
  inputVatInvalid = false,
  hasExtraError = false,
  forceShow = false,
  extraContent,
  className
}: ExpenseTaxSectionProps) => {
  const taxInfo = rawTaxInfo ?? {};
  const availableScopes = [
    ...(showWorkerTax ? [{ value: 'worker' as const, label: '근로자(부양가족)' }] : []),
    ...(showFreelancerTax ? [{ value: 'freelancer' as const, label: '프리랜서' }] : []),
    ...(showBusinessTax ? [{ value: 'business' as const, label: '사업자' }] : [])
  ];
  const hasTaxEligibility = availableScopes.length > 0;
  const showTaxSection = forceShow || (taxRecordingEnabled && hasTaxEligibility);
  const multiTaxEligible = availableScopes.length > 1;
  const hasWorkerDetailValue = Boolean(taxInfo.yearEndTaxType || (cashReceiptAllowed && taxInfo.cashReceiptType));
  const [taxTab, setTaxTab] = useState<ExpenseTaxSectionScope>(() =>
    taxInfo.taxScope === 'freelancer' ? 'freelancer' : taxInfo.taxScope === 'business' || taxInfo.isBusinessExpense ? 'business' : 'worker'
  );
  const inferredScope: ExpenseTaxSectionScope | null =
    taxInfo.taxScope === 'freelancer'
      ? 'freelancer'
      : taxInfo.taxScope === 'business' || taxInfo.isBusinessExpense
        ? 'business'
        : taxInfo.taxScope === 'worker' || hasWorkerDetailValue
          ? 'worker'
          : null;
  const activeTaxScope: ExpenseTaxSectionScope = inferredScope ?? (availableScopes.some((scope) => scope.value === taxTab) ? taxTab : (availableScopes[0]?.value ?? 'worker'));
  const hasTaxInfoError = businessIdInvalid || inputVatInvalid || hasExtraError;
  const [storedTaxExpanded, setStoredTaxExpanded] = useStoredJson<boolean | null>(EXPENSE_TAX_OPEN_KEY, null, parseStoredBoolean);
  const isTaxOpen = (storedTaxExpanded ?? false) || hasTaxInfoError;

  if (!showTaxSection) return null;

  const handleSelectTaxTab = (nextScope: ExpenseTaxSectionScope) => {
    if (nextScope === activeTaxScope) return;
    setTaxTab(nextScope);
    if (rawTaxInfo) onTaxInfoChange(undefined);
  };

  const showCashReceiptField = cashReceiptAllowed && Boolean(taxInfo.yearEndTaxType || taxInfo.cashReceiptType);

  const workerTaxFields = (
    <div className={cn('grid grid-cols-1 gap-2.5', showCashReceiptField && 'md:grid-cols-2')}>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${idPrefix}-tax-yearend`} className="text-xs font-semibold text-foreground">
          공제 구분
        </label>
        <Select
          value={taxInfo.yearEndTaxType ?? '공제 제외'}
          onValueChange={(value) => {
            const nextYearEnd = value === '공제 제외' ? undefined : (value as ExpenseYearEndTaxType);
            const nextCashReceipt = cashReceiptAllowed ? taxInfo.cashReceiptType : undefined;
            const hasWorkerValue = Boolean(nextYearEnd || nextCashReceipt);
            onTaxInfoChange(
              multiTaxEligible
                ? hasWorkerValue
                  ? { taxScope: 'worker', yearEndTaxType: nextYearEnd, cashReceiptType: nextCashReceipt, isBusinessExpense: false }
                  : undefined
                : { ...taxInfo, yearEndTaxType: nextYearEnd }
            );
          }}
        >
          <SelectTrigger id={`${idPrefix}-tax-yearend`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value="공제 제외">공제 제외</SelectItem>
            {taxInfo.yearEndTaxType === '기부금' ? (
              <SelectItem value="기부금" disabled>
                기부금 (기존)
              </SelectItem>
            ) : null}
            {EXPENSE_YEAR_END_TAX_GROUPS.map((group) => (
              <SelectGroup key={group.label}>
                <SelectLabel className="text-[11px] font-semibold text-muted-foreground">{group.label}</SelectLabel>
                {group.options
                  .filter((option) => option !== '공제 제외')
                  .map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>

      {showCashReceiptField ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${idPrefix}-tax-cash-receipt`} className="text-xs font-semibold text-foreground">
            현금영수증
          </label>
          <Select
            value={taxInfo.cashReceiptType ?? '__none__'}
            onValueChange={(value) => {
              const nextCashReceipt = value === '__none__' ? undefined : (value as ExpenseCashReceiptType);
              const hasWorkerValue = Boolean(taxInfo.yearEndTaxType || nextCashReceipt);
              onTaxInfoChange(
                multiTaxEligible
                  ? hasWorkerValue
                    ? { taxScope: 'worker', yearEndTaxType: taxInfo.yearEndTaxType, cashReceiptType: nextCashReceipt, isBusinessExpense: false }
                    : undefined
                  : { ...taxInfo, cashReceiptType: nextCashReceipt }
              );
            }}
          >
            <SelectTrigger id={`${idPrefix}-tax-cash-receipt`}>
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
      ) : null}
    </div>
  );

  const freelancerTaxContent = (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {multiTaxEligible ? null : <span className="text-xs font-semibold text-muted-foreground">프리랜서 경비</span>}
        <Checkbox
          label="프리랜서 경비로 기록"
          wrapperClassName="min-h-7"
          checked={taxInfo.taxScope === 'freelancer' && Boolean(taxInfo.isBusinessExpense)}
          onCheckedChange={(checked) => {
            const nextEnabled = checked === true;
            if (!nextEnabled) {
              if (multiTaxEligible) setTaxTab('freelancer');
              onTaxInfoChange(undefined);
              return;
            }
            onTaxInfoChange({
              taxScope: 'freelancer',
              isBusinessExpense: true,
              proofType: taxInfo.proofType
            });
          }}
        />
      </div>
      {taxInfo.taxScope === 'freelancer' && taxInfo.isBusinessExpense ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${idPrefix}-tax-freelancer-proof`} className="text-xs font-semibold text-foreground">
            적격증빙 구분
          </label>
          <Select
            value={taxInfo.proofType ?? '__none__'}
            onValueChange={(value) =>
              onTaxInfoChange({
                taxScope: 'freelancer',
                isBusinessExpense: true,
                proofType: value === '__none__' ? undefined : (value as ExpenseProofType)
              })
            }
          >
            <SelectTrigger id={`${idPrefix}-tax-freelancer-proof`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">선택 안 함</SelectItem>
              <SelectItem value="신용·체크카드">신용·체크카드</SelectItem>
              <SelectItem value="현금영수증(지출증빙)">현금영수증</SelectItem>
              <SelectItem value="간이영수증·기타">간이영수증·기타</SelectItem>
              {taxInfo.proofType === '세금계산서' || taxInfo.proofType === '계산서' ? (
                <SelectItem value={taxInfo.proofType} disabled>
                  {taxInfo.proofType}
                </SelectItem>
              ) : null}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>
  );

  const businessTaxFields = (
    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
      {ownerBusinesses.length > 0 || retainedBusiness ? (
        <div className="flex flex-col gap-1 md:col-span-2">
          <label htmlFor={`${idPrefix}-tax-business`} className="text-xs font-semibold text-foreground">
            사업자
          </label>
          <Select
            value={selectedBusinessId ?? ''}
            onValueChange={(value) =>
              onTaxInfoChange({
                ...taxInfo,
                ...(multiTaxEligible ? { taxScope: 'business' as const, isBusinessExpense: true } : {}),
                businessId: value || undefined
              })
            }
          >
            <SelectTrigger id={`${idPrefix}-tax-business`} invalid={businessIdInvalid}>
              <SelectValue placeholder="사업자 선택" />
            </SelectTrigger>
            <SelectContent>
              {ownerBusinesses.map((business) => (
                <SelectItem key={business.id} value={business.id} className="wrap-anywhere">
                  {business.name}
                  {business.businessNumber ? ` (${business.businessNumber})` : ''}
                </SelectItem>
              ))}
              {retainedBusiness ? (
                <SelectItem value={retainedBusiness.id} disabled className="wrap-anywhere">
                  {retainedBusiness.name} (사용 중지)
                </SelectItem>
              ) : null}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <div className="flex flex-col gap-1">
        <label htmlFor={`${idPrefix}-tax-proof`} className="text-xs font-semibold text-foreground">
          적격증빙 구분
        </label>
        <Select
          value={taxInfo.proofType ?? '__none__'}
          onValueChange={(value) =>
            onTaxInfoChange({
              ...taxInfo,
              ...(multiTaxEligible ? { taxScope: 'business' as const, isBusinessExpense: true } : {}),
              proofType: value === '__none__' ? undefined : (value as ExpenseProofType)
            })
          }
        >
          <SelectTrigger id={`${idPrefix}-tax-proof`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">선택 안 함</SelectItem>
            {EXPENSE_PROOF_OPTIONS.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={`${idPrefix}-tax-vat`} className="text-xs font-semibold text-foreground">
          매입 부가세
        </label>
        <NumberInput
          id={`${idPrefix}-tax-vat`}
          value={taxInfo.inputVatAmount ?? null}
          invalid={inputVatInvalid}
          onValueChange={(value) =>
            onTaxInfoChange({
              ...taxInfo,
              ...(multiTaxEligible ? { taxScope: 'business' as const, isBusinessExpense: true } : {}),
              inputVatAmount: value
            })
          }
          suffix="원"
          placeholder="0"
        />
      </div>
    </div>
  );

  const businessTaxContent = (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {multiTaxEligible ? null : <span className="text-xs font-semibold text-muted-foreground">사업자 경비</span>}
        <Checkbox
          label="사업 경비로 기록"
          wrapperClassName="min-h-7"
          checked={Boolean(taxInfo.isBusinessExpense)}
          onCheckedChange={(checked) => {
            const nextEnabled = checked === true;
            if (!nextEnabled) {
              if (multiTaxEligible) setTaxTab('business');
              onTaxInfoChange(undefined);
              return;
            }
            const matchedBusiness = ownerBusinesses[0];
            onTaxInfoChange({
              ...(multiTaxEligible ? { taxScope: 'business' as const } : {}),
              isBusinessExpense: true,
              businessId: selectedBusinessId ?? matchedBusiness?.id,
              proofType: taxInfo.proofType,
              inputVatAmount: taxInfo.inputVatAmount
            });
          }}
        />
      </div>
      {taxInfo.isBusinessExpense ? businessTaxFields : null}
    </div>
  );

  return (
    <section className={cn('flex flex-col gap-3 border-t border-border pt-4', className)}>
      <button
        type="button"
        aria-expanded={isTaxOpen}
        onClick={() => setStoredTaxExpanded(!isTaxOpen)}
        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <h3 className="text-sm font-bold text-foreground">
          세무 정보 <span className="text-xs font-medium text-muted-foreground">(선택)</span>
        </h3>
        <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform', isTaxOpen && 'rotate-180')} />
      </button>

      {isTaxOpen ? (
        <div className="flex flex-col gap-3">
          {!taxRecordingEnabled ? null : multiTaxEligible ? (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-foreground">적용 구분</span>
                <div role="group" aria-label="적용 구분" className={cn('grid gap-1 rounded-lg bg-muted p-0.5', availableScopes.length >= 3 ? 'grid-cols-3' : 'grid-cols-2')}>
                  {availableScopes.map((option) => {
                    const selected = activeTaxScope === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleSelectTaxTab(option.value)}
                        className={cn(
                          'min-h-8 cursor-pointer rounded-md px-2 text-xs transition-colors',
                          selected ? 'bg-card font-bold text-primary shadow-sm' : 'font-medium text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              {activeTaxScope === 'worker' ? workerTaxFields : null}
              {activeTaxScope === 'freelancer' ? freelancerTaxContent : null}
              {activeTaxScope === 'business' ? businessTaxContent : null}
            </>
          ) : showWorkerTax ? (
            workerTaxFields
          ) : showFreelancerTax ? (
            freelancerTaxContent
          ) : showBusinessTax ? (
            businessTaxContent
          ) : null}
          {extraContent}
        </div>
      ) : null}
    </section>
  );
};
