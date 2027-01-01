'use client';

import type { CardPlateColor, CardPlateOrientation } from '@repo/domain';
import { Badge, Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue, cn } from '@repo/ui-core';
import { Banknote, BookText, Lock, Vault } from 'lucide-react';

import { MemberAvatar } from './MemberAvatar';

import { CARD_PLATE_PRESETS, getIssuerPlateStyle } from '@/entities/card';

export type PaymentMethodVisual = {
  kind: 'card' | 'account' | 'cash';
  assetKind?: string;
  issuer?: string;
  plateColor?: string | null;
  plateOrientation?: CardPlateOrientation;
};

export type PaymentMethodSelectOption = {
  value: string;
  label: string;
  ownerMemberId?: string | null;
  kind?: 'card' | 'account' | 'cash';
  assetKind?: string;
  recommended?: boolean;
  issuer?: string;
  plateColor?: string | null;
  plateOrientation?: CardPlateOrientation;
};

export const PaymentMethodIcon = ({
  kind,
  assetKind,
  issuer,
  label,
  plateColor,
  plateOrientation
}: {
  kind?: 'card' | 'account' | 'cash';
  assetKind?: string;
  issuer?: string;
  label?: string;
  plateColor?: string | null;
  plateOrientation?: CardPlateOrientation;
}) => {
  if (kind === 'card') {
    const issuerStyle = getIssuerPlateStyle(issuer || label);
    const preset = plateColor && plateColor in CARD_PLATE_PRESETS ? CARD_PLATE_PRESETS[plateColor as CardPlateColor] : null;
    const style = preset ?? issuerStyle;
    const isHorizontal = plateOrientation === 'horizontal';

    return (
      <span className="inline-flex h-5 w-[22px] shrink-0 items-center justify-center" aria-hidden="true">
        <span
          className={cn(
            'relative inline-flex rounded-[2px] bg-linear-to-br shadow-2xs ring-1 ring-inset',
            style.isLight ? 'ring-slate-900/15' : 'ring-white/25',
            style.gradientClass,
            isHorizontal ? 'h-[13px] w-[20px]' : 'h-[19px] w-[13px]'
          )}
        >
          <span
            className={cn(
              'absolute rounded-[0.5px]',
              style.isLight ? 'bg-slate-900/20' : 'bg-white/40',
              isHorizontal ? 'top-1/2 right-1 h-[3px] w-[4px] -translate-y-1/2' : 'top-[3px] left-1/2 h-[4px] w-[3px] -translate-x-1/2'
            )}
          />
        </span>
      </span>
    );
  }

  if (kind === 'account') {
    const isSavings = assetKind === 'savings_deposit';
    const Icon = isSavings ? Vault : BookText;
    return (
      <span className="inline-flex h-5 w-[22px] shrink-0 items-center justify-center" aria-hidden="true">
        <span
          className={cn(
            'inline-flex size-5 items-center justify-center rounded-md ring-1 ring-inset',
            isSavings ? 'bg-positive-tint text-positive ring-positive/15' : 'bg-primary-tint text-primary ring-primary/15'
          )}
        >
          <Icon className="size-3" />
        </span>
      </span>
    );
  }

  if (kind === 'cash') {
    const isSavings = assetKind === 'savings_deposit';
    return (
      <span className="inline-flex h-5 w-[22px] shrink-0 items-center justify-center" aria-hidden="true">
        <span
          className={cn(
            'inline-flex size-5 items-center justify-center rounded-md ring-1 ring-inset',
            isSavings ? 'bg-positive-tint text-positive ring-positive/15' : 'bg-primary-tint text-primary ring-primary/15'
          )}
        >
          <Banknote className="size-3" />
        </span>
      </span>
    );
  }

  return null;
};

const renderOptionIcon = (option: PaymentMethodSelectOption) => (
  <PaymentMethodIcon
    kind={option.kind}
    assetKind={option.assetKind}
    issuer={option.issuer}
    label={option.label}
    plateColor={option.plateColor}
    plateOrientation={option.plateOrientation}
  />
);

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
  includeNoneOption = false,
  noneOptionLabel = '선택 안 함',
  unavailableOption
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
  noneOptionLabel?: string;
  unavailableOption?: { value: string; label: string };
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
  const shouldGroupByOwner = orderedGroups.filter(([ownerKey]) => Boolean(ownerKey)).length > 1;

  const renderItem = (option: PaymentMethodSelectOption, list: readonly PaymentMethodSelectOption[], groupedMode: boolean) => {
    const hasDuplicateLabel = !groupedMode && list.some((other) => other.value !== option.value && other.label === option.label);
    const ownerName = option.ownerMemberId ? memberNamesById.get(option.ownerMemberId) : undefined;
    const ownerPrefix = hasDuplicateLabel && ownerName ? `${ownerName} · ` : '';

    return (
      <SelectItem key={option.value} value={option.value}>
        <span className="inline-flex min-w-0 items-center gap-2">
          {renderOptionIcon(option)}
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
        {unavailableOption ? (
          <SelectItem value={unavailableOption.value}>
            <span className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground">
              <Lock aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">{unavailableOption.label}</span>
            </span>
          </SelectItem>
        ) : null}
        {includeNoneOption ? <SelectItem value="none">{noneOptionLabel}</SelectItem> : null}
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
