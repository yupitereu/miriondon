'use client';

import { Combobox, FormField } from '@repo/ui-core';

import { getInstitutionSuggestions } from '../model/institutions';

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
        />
      )}
    </FormField>
  );
};
