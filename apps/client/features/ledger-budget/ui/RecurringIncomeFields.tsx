'use client';

import { Input, Popover, PopoverContent, PopoverTrigger, Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { CircleHelp } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

import { EMPLOYMENT_OPTIONS, INCOME_KINDS, INCOME_KIND_DESCRIPTIONS, createDefaultIncomeLines, resolveIncomeKind, type IncomeDetailKey } from '../model/income-templates';
import { DAY_OF_MONTH_OPTIONS, HOLIDAY_ADJUSTMENT_OPTIONS, type HolidayAdjustment, type RecurringRuleFormState } from '../model/recurring-rule';

import { IncomeLineItemsEditor } from './IncomeLineItemsEditor';
import { IncomeTaxSection, getEligibleRelatedAssets } from './IncomeTaxSection';

import { MemberSelect, PaymentMethodIcon, type MemberTaxProfile } from '@/entities/ledger';
import { IncomeKindIcon } from '@/features/ledger-income';
import { formatWon } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';

type OwnerOption = { id: string };
type AssetOption = LedgerSettingsResponseDto['assets'][number];
export type RecurringIncomeLineErrors = {
  payments?: { name?: ReadonlySet<string>; amount?: ReadonlySet<string>; taxStatus?: ReadonlySet<string> };
  deductions?: { name?: ReadonlySet<string>; amount?: ReadonlySet<string> };
};

/** 고정 수입 추가/수정 모달의 기본 정보·지급/공제 항목·세무 입력 섹션. */
export const RecurringIncomeFields = ({
  ledgerId,
  manualEntry,
  form,
  setForm,
  owners,
  activeAccounts,
  resolveDefaultPaymentMethod,
  relatedAssets,
  taxEnabled,
  ownerTaxProfile,
  retainedRecordBusinessId,
  incomeTaxOpen,
  onIncomeTaxOpenChange,
  incomeNetTotal,
  invalid,
  lineErrors,
  clearInvalid
}: {
  ledgerId: string;
  manualEntry: boolean;
  form: RecurringRuleFormState;
  setForm: Dispatch<SetStateAction<RecurringRuleFormState>>;
  owners: OwnerOption[];
  activeAccounts: AssetOption[];
  resolveDefaultPaymentMethod?: (ownerMemberId: string) => string;
  relatedAssets: AssetOption[];
  taxEnabled: boolean;
  ownerTaxProfile: MemberTaxProfile | undefined;
  retainedRecordBusinessId: string | undefined;
  incomeTaxOpen: boolean;
  onIncomeTaxOpenChange: (open: boolean) => void;
  incomeNetTotal: number;
  invalid: string[];
  lineErrors?: RecurringIncomeLineErrors;
  clearInvalid: (field: string) => void;
}) => (
  <>
    <section className="flex min-w-0 flex-col gap-3">
      <h3 className="text-sm font-bold text-foreground">수입 정보</h3>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        <div className="flex flex-col gap-1.5 min-[360px]:col-span-2 sm:col-span-1">
          <label htmlFor="recurring-payer" className="text-xs font-semibold text-foreground">
            지급처
          </label>
          <Input
            id="recurring-payer"
            maxLength={50}
            value={form.payer}
            placeholder="예: (주)미리온돈"
            invalid={invalid.includes('payer')}
            onChange={(event) => {
              setForm((prev) => ({ ...prev, payer: event.target.value }));
              clearInvalid('payer');
            }}
          />
        </div>

        <div className="flex flex-col gap-1.5 min-[360px]:col-span-2 sm:col-span-1">
          <label htmlFor="recurring-title" className="text-xs font-semibold text-foreground">
            상세내역 <span className="text-[11px] font-normal text-muted-foreground">(선택)</span>
          </label>
          <Input
            id="recurring-title"
            maxLength={80}
            value={form.title}
            placeholder="예: 정규 월 급여"
            onChange={(event) => {
              setForm((prev) => ({ ...prev, title: event.target.value }));
            }}
          />
        </div>

        <div className={owners.length > 1 ? 'flex flex-col gap-1.5' : 'flex flex-col gap-1.5 min-[360px]:col-span-2'}>
          <div className="flex items-center gap-1">
            <label className="text-xs font-semibold text-foreground">분류</label>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="분류 안내"
                  className="inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <CircleHelp aria-hidden="true" className="size-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                aria-label="분류 안내"
                tabIndex={0}
                className="max-h-[min(28rem,var(--radix-popover-content-available-height))] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain p-3 text-xs leading-relaxed break-keep"
              >
                <dl className="divide-y divide-border">
                  {INCOME_KINDS.map((type) => (
                    <div key={type} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 py-1.5 first:pt-0 last:pb-0">
                      <dt className="flex items-center gap-1.5 font-semibold text-foreground">
                        <IncomeKindIcon kind={type} size="xs" withChip decorative />
                        <span>{type}</span>
                      </dt>
                      <dd className="text-muted-foreground">{INCOME_KIND_DESCRIPTIONS[type]}</dd>
                    </div>
                  ))}
                </dl>
              </PopoverContent>
            </Popover>
          </div>
          <Select
            value={form.incomeType}
            onValueChange={(value) => {
              const nextKind = resolveIncomeKind(value);
              const nextLines = createDefaultIncomeLines(nextKind);
              const eligible = getEligibleRelatedAssets(nextKind, relatedAssets);
              const defaultRelatedAssetId = nextKind === '이자소득' || nextKind === '배당소득' || nextKind === '자산 처분' ? eligible[0]?.id : undefined;
              setForm((prev) => ({
                ...prev,
                incomeType: nextKind,
                incomeDetails: {
                  ...(prev.incomeDetails.attributionMonthRule ? { attributionMonthRule: prev.incomeDetails.attributionMonthRule } : {}),
                  ...(nextKind === '근로소득' ? { employment: EMPLOYMENT_OPTIONS[0] } : {}),
                  ...(defaultRelatedAssetId ? { relatedAssetId: defaultRelatedAssetId } : {})
                },
                payments: nextLines.payments,
                deductions: nextLines.deductions
              }));
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INCOME_KINDS.map((type) => (
                <SelectItem key={type} value={type}>
                  <span className="inline-flex items-center gap-2">
                    <IncomeKindIcon kind={type} size="xs" withChip decorative />
                    <span>{type}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {owners.length > 1 ? (
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground">구성원</label>
            <MemberSelect
              ledgerId={ledgerId}
              label="구성원"
              value={form.ownerMemberId}
              options={owners}
              onChange={(value) => {
                setForm((prev) =>
                  prev.ownerMemberId === value
                    ? prev
                    : { ...prev, ownerMemberId: value, paymentMethod: resolveDefaultPaymentMethod ? resolveDefaultPaymentMethod(value) : 'none' }
                );
                clearInvalid('account');
              }}
            />
          </div>
        ) : null}

        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="recurring-day" className="text-xs font-semibold text-foreground">
            매월 예정일
          </label>
          <Select
            value={form.day !== null ? String(form.day) : ''}
            onValueChange={(value) => {
              setForm((prev) => ({ ...prev, day: Number(value) }));
              clearInvalid('day');
            }}
          >
            <SelectTrigger id="recurring-day" invalid={invalid.includes('day')} className="w-full">
              <SelectValue placeholder="예정일 선택" />
            </SelectTrigger>
            <SelectContent>
              {DAY_OF_MONTH_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="recurring-holiday-adjustment" className="text-xs font-semibold text-foreground">
            주말·공휴일 조정
          </label>
          <Select value={form.holidayAdjustment} onValueChange={(value) => setForm((prev) => ({ ...prev, holidayAdjustment: value as HolidayAdjustment }))}>
            <SelectTrigger id="recurring-holiday-adjustment" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HOLIDAY_ADJUSTMENT_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <label className="text-xs font-semibold text-foreground">입금 계좌</label>
          <Select
            value={form.paymentMethod === 'none' ? '' : form.paymentMethod}
            disabled={!activeAccounts.length}
            onValueChange={(value) => {
              setForm((prev) => ({ ...prev, paymentMethod: value }));
              clearInvalid('account');
            }}
          >
            <SelectTrigger invalid={invalid.includes('account')} className="w-full min-w-0">
              <SelectValue placeholder={activeAccounts.length ? '계좌 선택' : '등록된 계좌 없음'} />
            </SelectTrigger>
            <SelectContent>
              {activeAccounts.length > 0 ? (
                <SelectGroup>
                  <SelectLabel>입금 계좌</SelectLabel>
                  {activeAccounts.map((asset) => (
                    <SelectItem key={asset.id} value={`asset:${asset.id}`}>
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <PaymentMethodIcon kind={asset.subtype === 'cash' ? 'cash' : 'account'} assetKind={asset.kind} />
                        <span className="truncate">{asset.name}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              ) : null}
            </SelectContent>
          </Select>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <label className="text-xs font-semibold text-foreground">예산 반영 방식</label>
          <Select value={String(form.monthOffset)} onValueChange={(value) => setForm((prev) => ({ ...prev, monthOffset: Number(value) }))}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0">입금 당월 예산에 반영</SelectItem>
              <SelectItem value="1">익월(다음 달) 예산에 배정</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </section>

    <IncomeLineItemsEditor
      key={form.incomeType}
      manualEntry={manualEntry}
      kind={form.incomeType}
      payments={form.payments}
      deductions={form.deductions}
      taxEnabled={taxEnabled}
      errors={lineErrors}
      onChange={(section, rows) => {
        setForm((prev) => ({ ...prev, [section]: rows }));
        clearInvalid('payments');
        clearInvalid('deductions');
      }}
    />

    <IncomeTaxSection
      kind={form.incomeType}
      taxEnabled={taxEnabled}
      ownerTaxProfile={ownerTaxProfile}
      details={form.incomeDetails}
      retainedRecordBusinessId={retainedRecordBusinessId}
      open={incomeTaxOpen}
      onOpenChange={onIncomeTaxOpenChange}
      onBusinessIdChange={(next) => setForm((prev) => ({ ...prev, incomeDetails: { ...prev.incomeDetails, businessId: next } }))}
      relatedAssets={relatedAssets}
      onRelatedAssetIdChange={(next) => setForm((prev) => ({ ...prev, incomeDetails: { ...prev.incomeDetails, relatedAssetId: next } }))}
      onAttributionRuleChange={(next) => setForm((prev) => ({ ...prev, incomeDetails: { ...prev.incomeDetails, attributionMonthRule: next } }))}
      onDetailChange={(key: IncomeDetailKey, value: string) => {
        setForm((prev) => {
          const nextDetails = { ...prev.incomeDetails, [key]: value || undefined };
          if (key === 'vatStatus' && value !== '포함' && value !== '별도') {
            delete nextDetails.vatAmount;
          }
          return { ...prev, incomeDetails: nextDetails };
        });
        clearInvalid(key === 'employment' ? 'employment' : `detail:${key}`);
      }}
      invalidFields={{
        employment: invalid.includes('employment'),
        invalidServiceRange: invalid.includes('invalidServiceRange'),
        invalidDetailAmountKeys: new Set(invalid.filter((item) => item.startsWith('detail:')).map((item) => item.slice('detail:'.length)))
      }}
    />

    <div className="flex items-center justify-between gap-2 rounded-lg border border-income/20 bg-income-tint px-3.5 py-2.5 text-sm tabular-nums">
      <span className="font-semibold text-foreground">예정 실수령액</span>
      <strong className={cn('text-base font-extrabold', incomeNetTotal > 0 ? 'text-income' : 'text-destructive')}>{formatWon(incomeNetTotal)}</strong>
    </div>
  </>
);
