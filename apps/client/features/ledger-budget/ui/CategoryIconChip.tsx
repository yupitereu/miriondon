'use client';

import { cn } from '@repo/ui-core';

import { getCategoryChipToneClass } from '../model/category-budget';

import { CategoryIcon, type CategoryIconKey } from '@/entities/ledger';

const SIZE_CLASS = {
  xs: 'size-5',
  sm: 'size-6'
} as const;

/** 분류 아이콘을 원형(`rounded-full`) 컬러 칩으로 렌더링하는 공통 컴포넌트. */
export const CategoryIconChip = ({
  name,
  iconKey,
  color,
  size = 'sm',
  className
}: {
  name: string;
  iconKey?: CategoryIconKey | string | null;
  color?: string | null;
  size?: keyof typeof SIZE_CLASS;
  className?: string;
}) => {
  if (!color) {
    return <CategoryIcon name={name} iconKey={iconKey as CategoryIconKey | undefined} size={size === 'xs' ? 'xs' : 'sm'} withChip className={cn('rounded-full', className)} />;
  }

  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full', SIZE_CLASS[size], getCategoryChipToneClass(color), className)}
      style={{ backgroundColor: color }}
    >
      <CategoryIcon name={name} iconKey={iconKey as CategoryIconKey | undefined} size="xs" />
    </span>
  );
};
