'use client';

import { cn } from '@repo/ui-core';
import {
  Baby,
  Bus,
  Car,
  Coffee,
  Gamepad2,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  PawPrint,
  PiggyBank,
  Plane,
  Repeat,
  Scissors,
  Shield,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Tag,
  Utensils,
  Wallet,
  type LucideIcon
} from 'lucide-react';

export type CategoryIconKey =
  | 'utensils'
  | 'basket'
  | 'home'
  | 'smartphone'
  | 'bus'
  | 'car'
  | 'shopping'
  | 'health'
  | 'piggy'
  | 'tag'
  | 'coffee'
  | 'repeat'
  | 'gamepad'
  | 'scissors'
  | 'shield'
  | 'gift'
  | 'paw'
  | 'graduation'
  | 'baby'
  | 'plane'
  | 'wallet';

export const CATEGORY_ICON_OPTIONS: ReadonlyArray<{ key: CategoryIconKey; label: string; icon: LucideIcon }> = [
  { key: 'utensils', label: '식비', icon: Utensils },
  { key: 'basket', label: '생활', icon: ShoppingBasket },
  { key: 'home', label: '주거', icon: Home },
  { key: 'smartphone', label: '통신', icon: Smartphone },
  { key: 'bus', label: '교통', icon: Bus },
  { key: 'car', label: '차량', icon: Car },
  { key: 'shopping', label: '쇼핑', icon: ShoppingBag },
  { key: 'health', label: '의료', icon: HeartPulse },
  { key: 'piggy', label: '저축', icon: PiggyBank },
  { key: 'coffee', label: '카페', icon: Coffee },
  { key: 'repeat', label: '구독', icon: Repeat },
  { key: 'gamepad', label: '여가', icon: Gamepad2 },
  { key: 'scissors', label: '미용', icon: Scissors },
  { key: 'shield', label: '보험', icon: Shield },
  { key: 'gift', label: '경조사', icon: Gift },
  { key: 'paw', label: '반려동물', icon: PawPrint },
  { key: 'graduation', label: '교육', icon: GraduationCap },
  { key: 'baby', label: '육아', icon: Baby },
  { key: 'plane', label: '여행', icon: Plane },
  { key: 'wallet', label: '용돈', icon: Wallet },
  { key: 'tag', label: '기타', icon: Tag }
];

const ICON_BY_KEY: Record<CategoryIconKey, LucideIcon> = CATEGORY_ICON_OPTIONS.reduce(
  (acc, item) => {
    acc[item.key] = item.icon;
    return acc;
  },
  {} as Record<CategoryIconKey, LucideIcon>
);

const DEFAULT_ICON_KEY_BY_NAME: Record<string, CategoryIconKey> = {
  식비: 'utensils',
  생활: 'basket',
  주거: 'home',
  통신: 'smartphone',
  교통: 'bus',
  차량: 'car',
  자동차: 'car',
  쇼핑: 'shopping',
  의료: 'health',
  저축: 'piggy',
  카페: 'coffee',
  구독: 'repeat',
  여가: 'gamepad',
  미용: 'scissors',
  보험: 'shield',
  경조사: 'gift',
  반려동물: 'paw',
  교육: 'graduation',
  육아: 'baby',
  여행: 'plane',
  용돈: 'wallet',
  기타: 'tag'
};

export const getCategoryIconKeyByName = (name: string): CategoryIconKey => DEFAULT_ICON_KEY_BY_NAME[name.trim()] ?? 'tag';

export const CategoryIcon = ({
  name,
  iconKey,
  size = 'sm',
  withChip = false,
  className
}: {
  name?: string;
  iconKey?: CategoryIconKey;
  size?: 'xs' | 'sm' | 'md';
  withChip?: boolean;
  className?: string;
}) => {
  const resolvedKey = iconKey ?? (name ? getCategoryIconKeyByName(name) : 'tag');
  const IconComp = ICON_BY_KEY[resolvedKey] ?? Tag;
  const iconSizeClass = size === 'xs' ? 'size-3' : size === 'md' ? 'size-4' : 'size-3.5';

  if (!withChip) {
    return <IconComp aria-hidden="true" className={cn(iconSizeClass, 'shrink-0', className)} />;
  }

  const chipSizeClass = size === 'xs' ? 'size-5 rounded-md' : size === 'md' ? 'size-7 rounded-lg' : 'size-6 rounded-md';

  return (
    <span aria-hidden="true" className={cn('inline-flex shrink-0 items-center justify-center bg-primary-tint text-primary', chipSizeClass, className)}>
      <IconComp className={iconSizeClass} />
    </span>
  );
};

export const CategoryIconPicker = ({ value, onChange }: { value: CategoryIconKey; onChange: (key: CategoryIconKey) => void }) => (
  <div role="radiogroup" aria-label="분류 아이콘 선택" className="grid grid-cols-7 gap-1.5 sm:gap-2">
    {CATEGORY_ICON_OPTIONS.map((option) => {
      const IconComp = option.icon;
      const selected = value === option.key;
      return (
        <button
          key={option.key}
          type="button"
          role="radio"
          aria-checked={selected}
          aria-label={option.label}
          title={option.label}
          onClick={() => onChange(option.key)}
          className={cn(
            'inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary',
            selected ? 'border-primary bg-primary-tint text-primary shadow-xs' : 'border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground'
          )}
        >
          <IconComp aria-hidden="true" className="size-4" />
        </button>
      );
    })}
  </div>
);
