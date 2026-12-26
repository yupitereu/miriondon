'use client';

import { Badge, Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@repo/ui-core';

import { MemberAvatar } from './MemberAvatar';

export type PaymentMethodSelectOption = {
  value: string;
  label: string;
  ownerMemberId?: string | null;
  kind?: 'card' | 'account' | 'cash';
  recommended?: boolean;
};

const renderOptionLabel = (option: PaymentMethodSelectOption, ownerPrefix: string) => {
  const match = option.kind === 'card' ? option.label.match(/^(.*?)(\([^)]+\))$/) : null;
  if (match) {
    return (
      <span className="inline-flex items-baseline gap-1">
        <span>
          {ownerPrefix}
          {match[1]}
        </span>
        <span className="text-[11px] font-normal text-muted-foreground tabular-nums">{match[2]}</span>
      </span>
    );
  }
  return `${ownerPrefix}${option.label}`;
};

/** 일반 지출·고정 지출 폼에서 공유하는 결제 수단 드롭다운. 소유자가 2명 이상이면 소유자별로 자동 그루핑한다. */
export const PaymentMethodSelect = ({
  ledgerId,
  value,
  options,
  memberNamesById,
  preferredOwnerMemberId,
  onValueChange,
  disabled,
  invalid,
  id,
  ariaLabel = '결제 수단',
  placeholder = '결제 수단 선택',
  includeNoneOption = false
}: {
  ledgerId: string;
  value: string;
  options: readonly PaymentMethodSelectOption[];
  memberNamesById: ReadonlyMap<string, string>;
  preferredOwnerMemberId?: string | null;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
  ariaLabel?: string;
  placeholder?: string;
  includeNoneOption?: boolean;
}) => {
  const grouped = new Map<string, PaymentMethodSelectOption[]>();
  for (const option of options) {
    const key = option.ownerMemberId ?? '';
    const list = grouped.get(key) ?? [];
    list.push(option);
    grouped.set(key, list);
  }
  const orderedGroups = Array.from(grouped.entries()).sort(([a], [b]) => {
    if (preferredOwnerMemberId) {
      if (a === preferredOwnerMemberId && b !== preferredOwnerMemberId) return -1;
      if (b === preferredOwnerMemberId && a !== preferredOwnerMemberId) return 1;
    }
    return 0;
  });
  const shouldGroupByOwner = orderedGroups.length > 1;

  const renderItem = (option: PaymentMethodSelectOption, list: readonly PaymentMethodSelectOption[], groupedMode: boolean) => {
    const hasDuplicateLabel = !groupedMode && list.some((other) => other.value !== option.value && other.label === option.label);
    const ownerName = option.ownerMemberId ? memberNamesById.get(option.ownerMemberId) : undefined;
    const ownerPrefix = hasDuplicateLabel && ownerName ? `${ownerName} · ` : '';

    return (
      <SelectItem key={option.value} value={option.value}>
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {!groupedMode && option.ownerMemberId ? <MemberAvatar ledgerId={ledgerId} memberId={option.ownerMemberId} size="xs" variant="avatar" /> : null}
          <span className="truncate">{renderOptionLabel(option, ownerPrefix)}</span>
          {option.recommended ? (
            <Badge variant="wine" size="sm" className="shrink-0">
              추천
            </Badge>
          ) : null}
        </span>
      </SelectItem>
    );
  };

  return (
    <Select value={value} disabled={disabled} onValueChange={onValueChange}>
      <SelectTrigger id={id} aria-label={ariaLabel} invalid={invalid}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {includeNoneOption ? <SelectItem value="none">선택 안 함</SelectItem> : null}
        {shouldGroupByOwner
          ? orderedGroups.map(([ownerKey, groupOptions], groupIndex) => {
              const ownerName = ownerKey ? (memberNamesById.get(ownerKey) ?? '구성원') : '기타';
              return (
                <SelectGroup key={ownerKey || 'other'} className={groupIndex > 0 ? 'mt-1 border-t border-border/60 pt-1' : undefined}>
                  <SelectLabel className="flex items-center gap-1.5 py-1.5 text-[11px] font-bold text-muted-foreground">
                    {ownerKey ? <MemberAvatar ledgerId={ledgerId} memberId={ownerKey} size="xs" variant="avatar" /> : null}
                    <span>{ownerName}</span>
                  </SelectLabel>
                  {groupOptions.map((option) => renderItem(option, groupOptions, true))}
                </SelectGroup>
              );
            })
          : options.map((option) => renderItem(option, options, false))}
      </SelectContent>
    </Select>
  );
};
