'use client';

import { FormField } from '@repo/ui-core';

import type { CardDetailsFormValue } from '../model/types';

import { MemberSelect } from '@/entities/ledger';
import { SettingsSelectField, SettingsTextField } from '@/shared/ui';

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
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SettingsTextField
          label="마지막 4자리"
          inputMode="numeric"
          maxLength={4}
          value={value.lastFour}
          invalid={invalid.includes('lastFour')}
          onChange={(event) => onChange('lastFour', event.target.value.replace(/\D/g, '').slice(0, 4))}
        />
        <SettingsSelectField
          label={isDebit ? '출금 계좌' : '결제 계좌'}
          value={value.paymentAssetId}
          options={paymentAccountOptions}
          placeholder={accountPlaceholder}
          invalid={invalid.includes('paymentAssetId')}
          onChange={(nextValue) => onChange('paymentAssetId', nextValue)}
        />
        {!isDebit ? (
          <>
            <SettingsSelectField
              label="송금 계좌"
              value={value.fundingAssetId}
              options={accountOptions}
              placeholder={accountPlaceholder}
              invalid={invalid.includes('fundingAssetId')}
              onChange={(nextValue) => onChange('fundingAssetId', nextValue)}
            />
            <SettingsSelectField
              label="결제일"
              value={value.paymentDay}
              options={paymentDayOptions}
              placeholder={showSelectPlaceholders ? '결제일 선택' : undefined}
              invalid={invalid.includes('paymentDay')}
              onChange={(nextValue) => onChange('paymentDay', nextValue)}
            />
          </>
        ) : null}
      </div>
    </div>
  );
};
