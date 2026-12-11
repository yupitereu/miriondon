'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@repo/ui-core';

import { MemberAvatar } from './MemberAvatar';

type MemberSelectOption = {
  id: string;
  suffix?: string;
};

/** 모달의 구성원 선택과 프로필 표시 규격을 하나로 맞춘다. */
export const MemberSelect = ({
  ledgerId,
  label,
  options,
  value,
  onChange,
  placeholder,
  invalid = false,
  disabled = false,
  id,
  triggerClassName
}: {
  ledgerId: string;
  label: string;
  options: ReadonlyArray<MemberSelectOption>;
  value: string;
  onChange: (memberId: string) => void;
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  id?: string;
  triggerClassName?: string;
}) => (
  <Select value={value} disabled={disabled} onValueChange={onChange}>
    <SelectTrigger id={id} aria-label={label} invalid={invalid} className={triggerClassName}>
      <SelectValue placeholder={placeholder} />
    </SelectTrigger>
    <SelectContent>
      {options.map(({ id: memberId, suffix }) => (
        <SelectItem key={memberId} value={memberId}>
          <span className="inline-flex items-center gap-1.5">
            <MemberAvatar ledgerId={ledgerId} memberId={memberId} size="sm" variant="form" />
            {suffix ? <span className="text-xs text-muted-foreground">{suffix}</span> : null}
          </span>
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);
