'use client';

import { FormField } from '@repo/ui-core';
import type { ReactNode } from 'react';

import type { AssetDetailsFormValue } from '../model/types';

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
  const isDebt = value.kind === 'liability';
  const nameLabel = isDebt ? '부채명' : '자산명';
  const showInstitution = !['cash', 'foreign_cash', 'physical_gold', 'real_estate'].includes(value.subtype);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SettingsSelectField label="자산 구분" value={value.kind} options={kindOptions} disabled={kindDisabled} onChange={onChangeKind} />
        <SettingsSelectField label="세부 유형" value={value.subtype} options={subtypeOptions} disabled={subtypeDisabled} onChange={onChangeSubtype} />
      </div>
      <FormField label="소유자">
        {(id) => <MemberSelect
          id={id}
          ledgerId={ledgerId}
          label="소유자"
          value={value.ownerMemberId}
          options={ownerOptions.map(({ value: id }) => ({ id }))}
          invalid={ownerInvalid}
          disabled={ownerDisabled}
          onChange={onChangeOwner}
        />}
      </FormField>
      {nameInlineSlot ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SettingsTextField label={nameLabel} placeholder={namePlaceholder} maxLength={80} value={value.name} invalid={nameInvalid} onChange={(event) => onChangeName(event.target.value)} />
          {nameInlineSlot}
        </div>
      ) : (
        <SettingsTextField label={nameLabel} placeholder={namePlaceholder} maxLength={80} value={value.name} invalid={nameInvalid} onChange={(event) => onChangeName(event.target.value)} />
      )}
      {valuationSlot}
      {showInstitution ? (
        <SettingsTextField
          label={getAssetInstitutionLabel(value.kind, isEdit)}
          placeholder={institutionPlaceholder}
          maxLength={80}
          value={value.institution}
          onChange={(event) => onChangeInstitution(event.target.value)}
        />
      ) : null}
      <SettingsTextField label="용도 · 메모 (선택)" placeholder={memoPlaceholder} maxLength={80} value={value.memo} onChange={(event) => onChangeMemo(event.target.value)} />
    </div>
  );
};
