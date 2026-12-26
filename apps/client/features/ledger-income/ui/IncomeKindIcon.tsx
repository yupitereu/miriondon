'use client';

import { INCOME_TYPE_LABELS, type IncomeKind, type IncomeTypeCode } from '@repo/domain';
import { Tooltip, TooltipContent, TooltipTrigger, cn } from '@repo/ui-core';
import { ArrowRightLeft, Award, Briefcase, Coins, Percent, ShieldCheck, Store, TrendingUp, Wallet, type LucideIcon } from 'lucide-react';

import { INCOME_CODE_BY_KIND } from '../model/types';

const INCOME_KIND_ICONS: Record<IncomeTypeCode, LucideIcon> = {
  employment: Briefcase,
  business: Store,
  interest: Percent,
  dividend: TrendingUp,
  pension: ShieldCheck,
  other_income: Coins,
  retirement: Award,
  asset_disposal: ArrowRightLeft,
  other_receipt: Wallet
};

const CHIP_SIZE_CLASSES = {
  xs: 'size-5',
  sm: 'size-6'
} as const;

const ICON_SIZE_CLASSES = {
  xs: 'size-3',
  sm: 'size-3.5'
} as const;

export type IncomeKindIconProps = {
  kind: IncomeTypeCode | IncomeKind;
  size?: 'xs' | 'sm';
  withChip?: boolean;
  decorative?: boolean;
  className?: string;
};

const resolveIncomeCode = (kind: IncomeTypeCode | IncomeKind): IncomeTypeCode =>
  kind in INCOME_KIND_ICONS ? (kind as IncomeTypeCode) : (INCOME_CODE_BY_KIND[kind as IncomeKind] ?? 'other_receipt');

/** 소득 분류 9종을 단일 블루 톤(--income) 아이콘 칩으로 렌더링한다. */
export const IncomeKindIcon = ({ kind, size = 'sm', withChip = false, decorative = false, className }: IncomeKindIconProps) => {
  const code = resolveIncomeCode(kind);
  const label = INCOME_TYPE_LABELS[code];
  const Icon = INCOME_KIND_ICONS[code];

  if (!withChip) {
    return <Icon aria-hidden={decorative || undefined} aria-label={decorative ? undefined : label} className={cn(ICON_SIZE_CLASSES[size], 'shrink-0 text-income', className)} />;
  }

  if (decorative) {
    return (
      <span aria-hidden="true" className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-income-tint text-income', CHIP_SIZE_CLASSES[size], className)}>
        <Icon className={ICON_SIZE_CLASSES[size]} />
      </span>
    );
  }

  return (
    <Tooltip delayDuration={120}>
      <TooltipTrigger asChild onClick={(event) => event.stopPropagation()}>
        <span role="img" aria-label={label} className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-income-tint text-income', CHIP_SIZE_CLASSES[size], className)}>
          <Icon aria-hidden="true" className={ICON_SIZE_CLASSES[size]} />
          <span className="sr-only">{label}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
};
