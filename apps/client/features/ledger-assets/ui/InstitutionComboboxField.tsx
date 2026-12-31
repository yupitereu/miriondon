'use client';

import { Combobox, FormField } from '@repo/ui-core';

import { getInstitutionSuggestions } from '../model/institutions';

import { InstitutionLogo, resolveInstitutionLogoCode } from '@/entities/ledger';

export const InstitutionComboboxField = ({
  id: providedId,
  label,
  subtype,
  value,
  placeholder,
  maxLength = 80,
  onChange
}: {
  id?: string;
  label: string;
  subtype: string;
  value: string;
  placeholder?: string;
  maxLength?: number;
  onChange: (value: string) => void;
}) => {
  const suggestions = getInstitutionSuggestions(subtype);
  const hasValueLogo = Boolean(resolveInstitutionLogoCode(value));

  return (
    <FormField id={providedId} label={label}>
      {(id) => (
        <Combobox
          id={id}
          options={suggestions}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          maxLength={maxLength}
          listLabel={label}
          clearLabel="금융기관 지우기"
          toggleLabel="금융기관 목록 열기"
          leading={hasValueLogo ? <InstitutionLogo name={value} size="xs" /> : undefined}
          renderOption={(option) => (
            <span className="inline-flex min-w-0 items-center gap-2">
              <InstitutionLogo name={option} size="xs" />
              <span className="truncate">{option}</span>
            </span>
          )}
        />
      )}
    </FormField>
  );
};
