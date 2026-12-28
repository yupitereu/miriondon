'use client';

import { metalForSubtype } from '@repo/domain';
import { FormField } from '@repo/ui-core';
import type { ReactNode } from 'react';

import { getAssetKindIconMeta, getAssetSubtypeIconMeta } from '../model/asset-icons';
import type { AssetDetailsFormValue } from '../model/types';

import { InstitutionComboboxField } from './InstitutionComboboxField';

import { MemberSelect } from '@/entities/ledger';
import { SettingsSelectField, SettingsTextField } from '@/shared/ui';

type Option = {
  value: string;
  label: string;
};

export const getAssetInstitutionLabel = (kind: string, isEdit = false) => {
  if (kind === 'liability') return isEdit ? '채권자 (선택)' : '채권자 (사람 또는 기관)';
  if (kind === 'receivable_deposit') return isEdit ? '채무자 (선택)' : '채무자 (사람 또는 기관)';
  return '금융기관 (선택)';
};

export const AssetDetailsFields = ({
  ledgerId,
  value,
  kindOptions,
  subtypeOptions,
  ownerOptions,
  kindDisabled = false,
  subtypeDisabled = false,
  ownerDisabled = false,
  nameInvalid = false,
  ownerInvalid = false,
  namePlaceholder,
  institutionPlaceholder,
  memoPlaceholder,
  isEdit = false,
  nameInlineSlot,
  valuationSlot,
  onChangeKind,
  onChangeSubtype,
  onChangeOwner,
  onChangeName,
  onChangeInstitution,
  onChangeMemo
}: {
  ledgerId: string;
  value: AssetDetailsFormValue;
  kindOptions: ReadonlyArray<Option>;
  subtypeOptions: ReadonlyArray<Option>;
  ownerOptions: ReadonlyArray<Option>;
  kindDisabled?: boolean;
  subtypeDisabled?: boolean;
  ownerDisabled?: boolean;
  nameInvalid?: boolean;
  ownerInvalid?: boolean;
  namePlaceholder?: string;
  institutionPlaceholder?: string;
  memoPlaceholder?: string;
  isEdit?: boolean;
  nameInlineSlot?: ReactNode;
  valuationSlot?: ReactNode;
  onChangeKind: (kind: string) => void;
  onChangeSubtype: (subtype: string) => void;
  onChangeOwner: (ownerMemberId: string) => void;
  onChangeName: (name: string) => void;
  onChangeInstitution: (institution: string) => void;
  onChangeMemo: (memo: string) => void;
}) => {
  // 화면에서는 보관 형태와 귀금속을 따로 고르되 저장·수정에는 기존의 단일 세부 유형 코드를 사용한다.
  const metal = metalForSubtype(value.subtype);
  const physical = value.subtype.startsWith('physical_');
  const groupedOptions = subtypeOptions
    .filter((option) => metalForSubtype(option.value) !== 'silver')
    .map((option) => {
      if (option.value === 'gold_account') return { value: 'metal_account', label: '금/은 통장' };
      if (option.value === 'physical_gold') return { value: 'physical_metal', label: '금/은 현물' };
      return option;
    });
  const isDebt = value.kind === 'liability';
  const nameLabel = isDebt ? '부채명' : '자산명';
  const showInstitution = !['cash', 'foreign_cash', 'physical_gold', 'physical_silver', 'real_estate', 'luxury_goods', 'vehicle', 'collectible', 'membership', 'gift_card', 'other_asset'].includes(value.subtype);
  const nameField = (
    <SettingsTextField label={nameLabel} placeholder={namePlaceholder} maxLength={80} value={value.name} invalid={nameInvalid} onChange={(event) => onChangeName(event.target.value)} />
  );
  const metalField = metal ? (
    <SettingsSelectField
      label="품목"
      value={metal}
      options={[
        { value: 'gold', label: '금' },
        { value: 'silver', label: '은' }
      ]}
      disabled={subtypeDisabled}
      onChange={(next) => onChangeSubtype(physical ? 'physical_' + next : next + '_account')}
    />
  ) : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SettingsSelectField
          label="자산 구분"
          value={value.kind}
          options={kindOptions}
          disabled={kindDisabled}
          onChange={onChangeKind}
          renderOption={(option) => {
            const { icon: Icon, colorClass } = getAssetKindIconMeta(option.value);
            return (
              <span className="inline-flex items-center gap-2">
                <Icon aria-hidden="true" className={`size-4 shrink-0 ${colorClass}`} />
                <span>{option.label}</span>
              </span>
            );
          }}
        />
        <SettingsSelectField
          label="세부 유형"
          value={metal ? (physical ? 'physical_metal' : 'metal_account') : value.subtype}
          options={groupedOptions}
          disabled={subtypeDisabled}
          onChange={(next) => onChangeSubtype(next === 'metal_account' ? (metal ?? 'gold') + '_account' : next === 'physical_metal' ? 'physical_' + (metal ?? 'gold') : next)}
          renderOption={(option) => {
            const { icon: Icon, colorClass } = getAssetSubtypeIconMeta(option.value, value.kind);
            return (
              <span className="inline-flex items-center gap-2">
                <Icon aria-hidden="true" className={`size-4 shrink-0 ${colorClass}`} />
                <span>{option.label}</span>
              </span>
            );
          }}
        />
      </div>
      {ownerOptions.length > 1 || (Boolean(value.ownerMemberId) && ownerOptions.length === 1 && ownerOptions[0]?.value !== value.ownerMemberId) ? (
        <FormField label="소유자">
          {(id) => (
            <MemberSelect
              id={id}
              ledgerId={ledgerId}
              label="소유자"
              value={value.ownerMemberId}
              options={ownerOptions.map(({ value: id }) => ({ id }))}
              invalid={ownerInvalid}
              disabled={ownerDisabled}
              onChange={onChangeOwner}
            />
          )}
        </FormField>
      ) : null}
      {metal ? (
        <>
          {nameField}
          {nameInlineSlot ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {metalField}
              {nameInlineSlot}
            </div>
          ) : (
            metalField
          )}
        </>
      ) : nameInlineSlot ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {nameField}
          {nameInlineSlot}
        </div>
      ) : (
        nameField
      )}
      {valuationSlot}
      {showInstitution ? (
        value.kind === 'cash_account' || value.kind === 'savings_deposit' || value.kind === 'investment' ? (
          <InstitutionComboboxField
            label={getAssetInstitutionLabel(value.kind, isEdit)}
            subtype={value.subtype}
            placeholder={institutionPlaceholder}
            maxLength={80}
            value={value.institution}
            onChange={onChangeInstitution}
          />
        ) : (
          <SettingsTextField
            label={getAssetInstitutionLabel(value.kind, isEdit)}
            placeholder={institutionPlaceholder}
            maxLength={80}
            value={value.institution}
            onChange={(event) => onChangeInstitution(event.target.value)}
          />
        )
      ) : null}
      <SettingsTextField label="용도 · 메모 (선택)" placeholder={memoPlaceholder} maxLength={80} value={value.memo} onChange={(event) => onChangeMemo(event.target.value)} />
    </div>
  );
};
