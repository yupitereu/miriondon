'use client';

import { PeriodPicker } from '@repo/ui-composition';
import { Input, NumberInput, Popover, PopoverContent, PopoverTrigger, Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { CircleHelp } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

import { EMPLOYMENT_OPTIONS, INCOME_KINDS, INCOME_KIND_DESCRIPTIONS, createDefaultIncomeLines, resolveIncomeKind, type IncomeDetailKey } from '../model/income-templates';
import { RECURRING_STATUS_OPTIONS, type RecurringRuleFormState } from '../model/recurring-rule';

import { IncomeLineItemsEditor } from './IncomeLineItemsEditor';
import { IncomeTaxSection } from './IncomeTaxSection';

import type { MemberTaxProfile } from '@/entities/ledger';
import { formatWon } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';

type OwnerOption = { id: string; name: string };
type AssetOption = LedgerSettingsResponseDto['assets'][number];

/** 고정 수입 추가/수정 모달의 기본 정보·지급/공제 항목·세무 입력 섹션. */
export const RecurringIncomeFields = ({
  isEdit,
  form,
  setForm,
  owners,
  activeAccounts,
  taxEnabled,
  ownerTaxProfile,
  retainedRecordBusinessId,
  incomeTaxOpen,
  onIncomeTaxOpenChange,
  incomeNetTotal,
  invalid,
  clearInvalid
}: {
  isEdit: boolean;
  form: RecurringRuleFormState;
  setForm: Dispatch<SetStateAction<RecurringRuleFormState>>;
  owners: OwnerOption[];
  activeAccounts: AssetOption[];
  taxEnabled: boolean;
  ownerTaxProfile: MemberTaxProfile | undefined;
  retainedRecordBusinessId: string | undefined;
  incomeTaxOpen: boolean;
  onIncomeTaxOpenChange: (open: boolean) => void;
  incomeNetTotal: number;
  invalid: string[];
  clearInvalid: (field: string) => void;
}) => (
  <>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {!isEdit ? (
        <div className="flex flex-col gap-1.5">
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
                    <div key={type} className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-2 py-1.5 first:pt-0 last:pb-0">
                      <dt className="font-semibold text-foreground">{type}</dt>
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
              setForm((prev) => ({
                ...prev,
                incomeType: nextKind,
                incomeDetails: {
                  ...(prev.incomeDetails.attributionMonthRule ? { attributionMonthRule: prev.incomeDetails.attributionMonthRule } : {}),
                  ...(nextKind === '근로소득' ? { employment: EMPLOYMENT_OPTIONS[0] } : {})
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
                  {type}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-semibold text-foreground">구성원</label>
        <Select value={form.ownerMemberId} onValueChange={(value) => setForm((prev) => ({ ...prev, ownerMemberId: value }))}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {owners.map((owner) => (
              <SelectItem key={owner.id} value={owner.id}>
                {owner.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="recurring-payer" className="text-xs font-semibold text-foreground">
          지급처
        </label>
        <Input
          id="recurring-payer"
          value={form.payer}
          placeholder="예: (주)미리온돈"
          aria-invalid={invalid.includes('payer')}
          onChange={(event) => {
            setForm((prev) => ({ ...prev, payer: event.target.value }));
            clearInvalid('payer');
          }}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="recurring-title" className="text-xs font-semibold text-foreground">
          상세내역 <span className="font-normal text-muted-foreground">(선택)</span>
        </label>
        <Input
          id="recurring-title"
          value={form.title}
          placeholder="예: 정규 월 급여"
          onChange={(event) => {
            setForm((prev) => ({ ...prev, title: event.target.value }));
          }}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-semibold text-foreground">입금 계좌</label>
        <Select value={form.paymentMethod} onValueChange={(value) => setForm((prev) => ({ ...prev, paymentMethod: value }))}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">선택 안 함</SelectItem>
            {activeAccounts.length > 0 ? (
              <SelectGroup>
                <SelectLabel>입금 계좌</SelectLabel>
                {activeAccounts.map((asset) => (
                  <SelectItem key={asset.id} value={`asset:${asset.id}`}>
                    {asset.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            ) : null}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="recurring-day" className="text-xs font-semibold text-foreground">
          입금 예정일
        </label>
        <NumberInput
          id="recurring-day"
          value={form.day}
          placeholder="1~31"
          suffix="일"
          allowNegative={false}
          aria-invalid={invalid.includes('day')}
          onValueChange={(value) => {
            setForm((prev) => ({ ...prev, day: value }));
            clearInvalid('day');
          }}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-semibold text-foreground">예산 반영 방식</label>
        <Select value={String(form.monthOffset)} onValueChange={(value) => setForm((prev) => ({ ...prev, monthOffset: Number(value) }))}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="0">입금 당월 예산에 반영</SelectItem>
            <SelectItem value="1">익월(다음 달) 예산에 배정</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-semibold text-foreground">적용 시작월</label>
        <PeriodPicker
          mode="month"
          variant="outlined"
          size="default"
          value={form.startMonth}
          onChange={(value) => setForm((prev) => ({ ...prev, startMonth: value }))}
          aria-label="적용 시작월 선택"
          className="px-2"
        />
      </div>

      {isEdit ? (
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-foreground">상태</label>
          <Select value={form.status} onValueChange={(value) => setForm((prev) => ({ ...prev, status: value }))}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RECURRING_STATUS_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>

    <IncomeLineItemsEditor
      payments={form.payments}
      deductions={form.deductions}
      taxEnabled={taxEnabled}
      onChange={(section, rows) => {
        setForm((prev) => ({ ...prev, [section]: rows }));
        clearInvalid('payments');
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

    <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/35 px-3.5 py-2.5 text-sm tabular-nums">
      <span className="font-semibold text-foreground">예정 실수령액 (지급 − 공제)</span>
      <strong className={cn('text-base font-extrabold', incomeNetTotal > 0 ? 'text-income' : 'text-destructive')}>{formatWon(incomeNetTotal)}</strong>
    </div>
  </>
);
