'use client';

import { DatePicker, PeriodPicker, type PeriodMonthValue } from '@repo/ui-composition';
import { FormField, Input, NumberInput, Popover, PopoverContent, PopoverTrigger, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { ChevronDown, CircleHelp } from 'lucide-react';
import type { ReactNode } from 'react';

import { EMPLOYMENT_OPTIONS, INCOME_DETAIL_FIELDS, type IncomeDetailKey, type IncomeDetails, type IncomeKind } from '../model/income-templates';

import type { MemberTaxProfile } from '@/entities/ledger';

const INTEREST_ASSET_SUBTYPES = new Set(['bank_account', 'savings', 'digital_asset', 'stock_bond_fund', 'pension', 'foreign_currency_account', 'loan_receivable']);
const DIVIDEND_ASSET_SUBTYPES = new Set(['digital_asset', 'stock_bond_fund', 'pension', 'foreign_currency_account', 'bank_account', 'savings']);
const DISPOSAL_ASSET_SUBTYPES = new Set(['digital_asset', 'stock_bond_fund', 'pension', 'foreign_currency_account', 'gold_account', 'physical_gold', 'real_estate', 'savings']);

export const getEligibleRelatedAssets = <T extends { id: string; subtype?: string }>(
  kind: IncomeKind,
  assets: readonly T[],
  retainedAssetId?: string | null
): T[] => {
  const allowed =
    kind === '이자소득'
      ? INTEREST_ASSET_SUBTYPES
      : kind === '배당소득'
        ? DIVIDEND_ASSET_SUBTYPES
        : kind === '자산 처분'
          ? DISPOSAL_ASSET_SUBTYPES
          : null;
  if (!allowed) return [...assets];
  return assets.filter((asset) => asset.id === retainedAssetId || !asset.subtype || allowed.has(asset.subtype));
};

const parseDate = (value: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
};

const formatDate = (value: Date | null) =>
  value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}` : '';

const parseMonth = (value: string): PeriodMonthValue | null => {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  return match ? { year: Number(match[1]), month: Number(match[2]) } : null;
};

const formatMonth = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;

const validTaxAmount = (amount: string) => /^\d+$/.test(amount) && Number.isSafeInteger(Number(amount));

const TaxField = ({ label, help, className, children }: { label: string; help?: ReactNode; className?: string; children: (id: string) => ReactNode }) => {
  return (
    <FormField
      label={label}
      className={cn('gap-1.5', className)}
      help={help ? (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`${label} 안내`}
                className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <CircleHelp className="size-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              aria-label={`${label} 안내`}
              tabIndex={0}
              className="max-h-[min(28rem,var(--radix-popover-content-available-height))] w-[min(18rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain p-3 text-xs leading-relaxed whitespace-pre-line break-keep"
            >
              {help}
            </PopoverContent>
          </Popover>
        ) : null}
    >
      {children}
    </FormField>
  );
};

export const resolveIncomeTaxMeta = ({
  kind,
  taxEnabled,
  ownerTaxProfile,
  details,
  retainedRecordBusinessId
}: {
  kind: IncomeKind;
  taxEnabled: boolean;
  ownerTaxProfile?: MemberTaxProfile;
  details?: IncomeDetails;
  retainedRecordBusinessId?: string;
}) => {
  const resolvedDetails = details ?? {};
  const memberBusinesses = ownerTaxProfile?.businesses ?? [];
  const availableBusinesses = memberBusinesses.filter(({ active }) => active);
  const retainedBusiness = memberBusinesses.find(
    ({ id, active }) => !active && id === resolvedDetails.businessId && (!retainedRecordBusinessId || id === retainedRecordBusinessId)
  );
  const selectedBusinessId = availableBusinesses.some(({ id }) => id === resolvedDetails.businessId) ? resolvedDetails.businessId : retainedBusiness?.id;
  const employment = EMPLOYMENT_OPTIONS.find((option) => option === resolvedDetails.employment) ?? '';
  const detailFields = INCOME_DETAIL_FIELDS[kind].filter(({ key }) => key !== 'vatAmount' || resolvedDetails.vatStatus === '포함' || resolvedDetails.vatStatus === '별도');
  const activeDetailFields = taxEnabled ? detailFields : [];
  const showEmploymentField = kind === '근로소득';
  const showBusinessField = kind === '사업소득' && (availableBusinesses.length > 0 || Boolean(retainedBusiness));
  const employmentInvalid = taxEnabled && showEmploymentField && !employment;
  const invalidServiceRange = taxEnabled && Boolean(resolvedDetails.serviceStart && resolvedDetails.serviceEnd && resolvedDetails.serviceEnd < resolvedDetails.serviceStart);
  const invalidDetailAmountKeys = new Set(activeDetailFields.filter(({ key, type }) => type === 'amount' && resolvedDetails[key] && !validTaxAmount(resolvedDetails[key])).map(({ key }) => key));

  return {
    availableBusinesses,
    retainedBusiness,
    selectedBusinessId,
    employment,
    activeDetailFields,
    showEmploymentField,
    showBusinessField,
    employmentInvalid,
    invalidServiceRange,
    invalidDetailAmountKeys
  };
};

export const IncomeTaxSection = ({
  kind,
  taxEnabled,
  ownerTaxProfile,
  details: rawDetails,
  retainedRecordBusinessId,
  open,
  onOpenChange,
  onBusinessIdChange,
  relatedAssets,
  onRelatedAssetIdChange,
  onAttributionRuleChange,
  attributionMonthProps,
  onDetailChange,
  invalidFields,
  className
}: {
  kind: IncomeKind;
  taxEnabled: boolean;
  ownerTaxProfile?: MemberTaxProfile;
  details?: IncomeDetails;
  retainedRecordBusinessId?: string;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  onBusinessIdChange: (next: string | undefined) => void;
  relatedAssets?: readonly { id: string; name: string; subtype?: string }[];
  onRelatedAssetIdChange?: (next: string | undefined) => void;
  onAttributionRuleChange?: (next: 'current' | 'previous') => void;
  attributionMonthProps?: {
    value: string;
    fallbackMonth: string;
    onChange: (ym: string) => void;
    invalid?: boolean;
  };
  onDetailChange: (key: IncomeDetailKey, value: string) => void;
  invalidFields?: {
    employment?: boolean;
    invalidServiceRange?: boolean;
    invalidDetailAmountKeys?: ReadonlySet<string>;
  };
  className?: string;
}) => {
  const details = rawDetails ?? {};
  const { availableBusinesses, retainedBusiness, selectedBusinessId, employment, activeDetailFields, showEmploymentField, showBusinessField } = resolveIncomeTaxMeta({
    kind,
    taxEnabled,
    ownerTaxProfile,
    details,
    retainedRecordBusinessId
  });

  if (!taxEnabled) return null;

  return (
    <section className={cn('flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-3.5 md:p-4', className)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <h3 className="text-sm font-bold text-foreground">
          세무 정보 <span className="text-xs font-medium text-muted-foreground">(선택)</span>
        </h3>
        <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>

      {open ? (
        <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 min-[360px]:grid-cols-2">
          {attributionMonthProps ? (
            <TaxField label="귀속월" help={'수입이 발생한 기간의 귀속월을 선택해 주세요.\n전달에 일한 급여라면 입금월과 다르게 설정할 수 있어요.'}>
              {(id) => {
                const parsed = parseMonth(attributionMonthProps.value) ?? parseMonth(attributionMonthProps.fallbackMonth);
                return parsed ? (
                  <PeriodPicker
                    id={id}
                    mode="month"
                    size="default"
                    value={parsed}
                    invalid={attributionMonthProps.invalid}
                    onChange={(next) => attributionMonthProps.onChange(formatMonth(next))}
                    className="min-w-0"
                  />
                ) : null;
              }}
            </TaxField>
          ) : (
            <TaxField label="귀속월" help={'수입이 발생한 기간 기준 귀속월 반영 규칙을 선택해 주세요.\n전달에 일한 급여라면 입금 전월로 설정할 수 있어요.'}>
              {(id) => (
                <Select value={details.attributionMonthRule ?? 'current'} onValueChange={(next) => onAttributionRuleChange?.(next as 'current' | 'previous')}>
                  <SelectTrigger id={id} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="current">입금 당월 반영</SelectItem>
                    <SelectItem value="previous">입금 전월 반영</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </TaxField>
          )}

          {showEmploymentField ? (
            <TaxField label="근로 구분">
              {(id) => (
                <Select
                  value={employment}
                  required
                  onValueChange={(next) => {
                    const option = EMPLOYMENT_OPTIONS.find((item) => item === next);
                    if (option !== undefined) onDetailChange('employment', option);
                  }}
                >
                  <SelectTrigger id={id} invalid={Boolean(invalidFields?.employment)} className="w-full">
                    <SelectValue placeholder="선택" />
                  </SelectTrigger>
                  <SelectContent>
                    {EMPLOYMENT_OPTIONS.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </TaxField>
          ) : null}

          {showBusinessField ? (
            <TaxField label="사업자 (선택)">
              {(id) => (
                <Select value={selectedBusinessId ?? 'unassigned'} onValueChange={(value) => onBusinessIdChange(value === 'unassigned' ? undefined : value)}>
                  <SelectTrigger id={id} className="min-w-0">
                    <SelectValue placeholder="선택 안 함" />
                  </SelectTrigger>
                  <SelectContent className="max-w-[var(--radix-select-content-available-width)]">
                    <SelectItem value="unassigned">선택 안 함</SelectItem>
                    {availableBusinesses.map((business) => (
                      <SelectItem key={business.id} value={business.id} className="wrap-anywhere">
                        {business.name}
                        {business.businessNumber ? ` (${business.businessNumber})` : ''}
                      </SelectItem>
                    ))}
                    {retainedBusiness ? (
                      <SelectItem value={retainedBusiness.id} className="wrap-anywhere" disabled>
                        {retainedBusiness.name} (사용 중지)
                      </SelectItem>
                    ) : null}
                  </SelectContent>
                </Select>
              )}
            </TaxField>
          ) : null}

          {activeDetailFields.map((field) => {
            const value = details[field.key] ?? '';
            const eligibleAssets = relatedAssets ? getEligibleRelatedAssets(kind, relatedAssets, details.relatedAssetId) : undefined;
            const isHybridAssetField = (field.key === 'financialProduct' || field.key === 'disposedAsset') && Boolean(eligibleAssets && onRelatedAssetIdChange);
            const selectedAsset =
              isHybridAssetField && details.relatedAssetId && eligibleAssets?.some((asset) => asset.id === details.relatedAssetId)
                ? details.relatedAssetId
                : null;
            const spanFullRow = isHybridAssetField && !selectedAsset;

            return (
              <TaxField key={field.key} label={field.label} className={spanFullRow ? 'min-[360px]:col-span-2' : undefined}>
                {(id) => {
                  if (field.type === 'choice') {
                    return (
                      <Select value={value || '선택 안 함'} onValueChange={(next) => onDetailChange(field.key, next === '선택 안 함' ? '' : next)}>
                        <SelectTrigger id={id} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {['선택 안 함', ...field.options].map((option) => (
                            <SelectItem key={option} value={option}>
                              {option}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    );
                  }
                  if (field.type === 'date') {
                    const isInvalidServiceDate = Boolean(invalidFields?.invalidServiceRange) && (field.key === 'serviceStart' || field.key === 'serviceEnd');
                    return (
                      <DatePicker
                        id={id}
                        value={parseDate(value)}
                        invalid={isInvalidServiceDate}
                        onChange={(date) => onDetailChange(field.key, formatDate(date))}
                        presets={[]}
                        clearable
                        placeholder="날짜 선택"
                        className="min-w-0"
                      />
                    );
                  }
                  if (field.type === 'amount') {
                    return (
                      <NumberInput
                        id={id}
                        invalid={Boolean(invalidFields?.invalidDetailAmountKeys?.has(field.key))}
                        value={value ? Number(value) : null}
                        onValueChange={(amount) => onDetailChange(field.key, amount === null ? '' : String(amount))}
                      />
                    );
                  }
                  if (isHybridAssetField && eligibleAssets && onRelatedAssetIdChange) {
                    return (
                      <div className={cn('grid gap-2', !selectedAsset && 'min-[360px]:grid-cols-2 min-[360px]:gap-3')}>
                        <Select
                          value={selectedAsset ? `asset:${selectedAsset}` : 'manual'}
                          onValueChange={(next) => {
                            if (next === 'manual') {
                              onRelatedAssetIdChange(undefined);
                              return;
                            }
                            onRelatedAssetIdChange(next.slice('asset:'.length));
                            onDetailChange(field.key, '');
                          }}
                        >
                          <SelectTrigger id={id} className="w-full min-w-0">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {eligibleAssets.map((asset) => (
                              <SelectItem key={asset.id} value={`asset:${asset.id}`}>
                                {asset.name}
                              </SelectItem>
                            ))}
                            <SelectItem value="manual">직접 입력</SelectItem>
                          </SelectContent>
                        </Select>
                        {!selectedAsset ? (
                          <Input
                            aria-label={`${field.label} 직접 입력`}
                            maxLength={50}
                            placeholder="직접 입력"
                            value={value}
                            onChange={(event) => onDetailChange(field.key, event.target.value)}
                          />
                        ) : null}
                      </div>
                    );
                  }
                  return <Input id={id} maxLength={50} value={value} onChange={(event) => onDetailChange(field.key, event.target.value)} />;
                }}
              </TaxField>
            );
          })}
        </div>
      ) : null}
    </section>
  );
};
