'use client';

import { FormField, Popover, PopoverContent, PopoverTrigger } from '@repo/ui-core';
import { CircleHelp } from 'lucide-react';

import type { CardDetailsFormValue } from '../model/types';

import { MemberSelect } from '@/entities/ledger';
import { SettingsSelectField, SettingsTextField } from '@/shared/ui';

const FieldHelpPopover = ({ label, text }: { label: string; text: string }) => (
  <Popover>
    <PopoverTrigger asChild>
      <button
        type="button"
        aria-label={`${label} 안내`}
        className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <CircleHelp aria-hidden="true" className="size-3.5" />
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" aria-label={`${label} 안내`} tabIndex={0} className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed text-muted-foreground break-keep">
      {text}
    </PopoverContent>
  </Popover>
);

type CardOption = {
  value: string;
  label: string;
  description?: string;
};

type AccountOption = CardOption & {
  ownerMemberId: string;
};

export const CardDetailsFields = ({
  ledgerId,
  value,
  cardType,
  ownerOptions,
  ownerDisabled = false,
  accountOptions,
  paymentDayOptions,
  showAnnualFeeMonth = false,
  invalid,
  showSelectPlaceholders = false,
  onChange
}: {
  ledgerId: string;
  value: CardDetailsFormValue;
  cardType: string;
  ownerOptions: ReadonlyArray<CardOption>;
  ownerDisabled?: boolean;
  accountOptions: ReadonlyArray<AccountOption>;
  paymentDayOptions: ReadonlyArray<CardOption>;
  showAnnualFeeMonth?: boolean;
  invalid: ReadonlyArray<string>;
  showSelectPlaceholders?: boolean;
  onChange: (field: keyof CardDetailsFormValue, nextValue: string) => void;
}) => {
  const isDebit = cardType === 'debit';
  const accountPlaceholder = showSelectPlaceholders ? '계좌 선택' : undefined;
  const paymentAccountOptions = accountOptions.filter((account) => account.ownerMemberId === value.ownerMemberId);

  return (
    <div className="flex flex-col gap-3">
      <SettingsTextField label="카드 표시명" maxLength={80} value={value.name} invalid={invalid.includes('name')} onChange={(event) => onChange('name', event.target.value)} />
      {ownerOptions.length > 1 || (Boolean(value.ownerMemberId) && ownerOptions.length === 1 && ownerOptions[0]?.value !== value.ownerMemberId) ? (
        <FormField label="소유자">
          {(id) => (
            <MemberSelect
              id={id}
              ledgerId={ledgerId}
              label="소유자"
              value={value.ownerMemberId}
              options={ownerOptions.map(({ value: id }) => ({ id }))}
              placeholder={showSelectPlaceholders ? '소유자 선택' : undefined}
              invalid={invalid.includes('ownerMemberId')}
              disabled={ownerDisabled}
              onChange={(nextValue) => {
                onChange('ownerMemberId', nextValue);
                if (!accountOptions.some((account) => account.value === value.paymentAssetId && account.ownerMemberId === nextValue)) onChange('paymentAssetId', '');
              }}
            />
          )}
        </FormField>
      ) : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SettingsTextField
          label="마지막 4자리 (선택)"
          placeholder="숫자 4자리"
          inputMode="numeric"
          maxLength={4}
          value={value.lastFour}
          invalid={invalid.includes('lastFour')}
          onChange={(event) => onChange('lastFour', event.target.value.replace(/\D/g, '').slice(0, 4))}
        />
        {!isDebit ? (
          <SettingsSelectField
            label="결제일"
            value={value.paymentDay}
            options={paymentDayOptions}
            placeholder={showSelectPlaceholders ? '결제일 선택' : undefined}
            invalid={invalid.includes('paymentDay')}
            onChange={(nextValue) => onChange('paymentDay', nextValue)}
          />
        ) : null}
        {showAnnualFeeMonth ? (
          <SettingsSelectField
            label="연회비 결제월"
            value={value.annualFeeMonth || 'unknown'}
            options={[{ value: 'unknown', label: '모름' }, ...Array.from({ length: 12 }, (_, index) => ({ value: String(index + 1), label: `${index + 1}월` }))]}
            onChange={(nextValue) => onChange('annualFeeMonth', nextValue === 'unknown' ? '' : nextValue)}
          />
        ) : null}
        {!isDebit ? (
          <SettingsSelectField
            label="송금 계좌"
            help={<FieldHelpPopover label="송금 계좌" text="결제 계좌로 카드 대금을 보내는 생활비 계좌예요. 결제 계좌와 같으면 송금 단계 없이 관리돼요." />}
            value={value.fundingAssetId}
            options={accountOptions}
            placeholder={accountPlaceholder}
            invalid={invalid.includes('fundingAssetId')}
            onChange={(nextValue) => onChange('fundingAssetId', nextValue)}
          />
        ) : null}
        <SettingsSelectField
          label={isDebit ? '출금 계좌' : '결제 계좌'}
          help={
            <FieldHelpPopover
              label={isDebit ? '출금 계좌' : '결제 계좌'}
              text={
                isDebit
                  ? '체크카드 결제 시 즉시 출금되는 계좌예요. 카드 소유자 본인 명의의 계좌만 선택할 수 있어요.'
                  : '카드사에서 실제로 대금을 자동 출금해 가는 계좌예요. 카드 소유자 본인 명의의 계좌만 선택할 수 있어요.'
              }
            />
          }
          value={value.paymentAssetId}
          options={paymentAccountOptions}
          placeholder={accountPlaceholder}
          invalid={invalid.includes('paymentAssetId')}
          onChange={(nextValue) => onChange('paymentAssetId', nextValue)}
        />
      </div>
    </div>
  );
};
