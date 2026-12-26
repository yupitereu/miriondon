'use client';

import { cn } from '@repo/ui-core';
import {
  Baby,
  BookOpen,
  Briefcase,
  Bus,
  Camera,
  Car,
  Coffee,
  Coins,
  CreditCard,
  Droplets,
  Dumbbell,
  Film,
  Gamepad2,
  Gift,
  GraduationCap,
  HandHeart,
  Heart,
  HeartPulse,
  Home,
  Lamp,
  Landmark,
  Music,
  PawPrint,
  PiggyBank,
  Pill,
  Plane,
  Receipt,
  Repeat,
  Scissors,
  Shield,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  Wine,
  Wrench,
  Zap,
  type LucideIcon
} from 'lucide-react';

export type CategoryIconKey =
  | 'utensils'
  | 'coffee'
  | 'wine'
  | 'basket'
  | 'shopping'
  | 'shirt'
  | 'scissors'
  | 'home'
  | 'zap'
  | 'droplets'
  | 'lamp'
  | 'sparkles'
  | 'wrench'
  | 'smartphone'
  | 'bus'
  | 'car'
  | 'plane'
  | 'gamepad'
  | 'film'
  | 'music'
  | 'camera'
  | 'health'
  | 'pill'
  | 'dumbbell'
  | 'baby'
  | 'paw'
  | 'heart'
  | 'gift'
  | 'graduation'
  | 'book'
  | 'briefcase'
  | 'repeat'
  | 'handHeart'
  | 'shield'
  | 'receipt'
  | 'piggy'
  | 'trending'
  | 'landmark'
  | 'creditCard'
  | 'coins'
  | 'wallet'
  | 'tag';

export const CATEGORY_ICON_OPTIONS: ReadonlyArray<{ key: CategoryIconKey; label: string; icon: LucideIcon }> = [
  { key: 'utensils', label: '식비', icon: Utensils },
  { key: 'coffee', label: '카페', icon: Coffee },
  { key: 'wine', label: '술·모임', icon: Wine },
  { key: 'basket', label: '생활', icon: ShoppingBasket },
  { key: 'shopping', label: '쇼핑', icon: ShoppingBag },
  { key: 'shirt', label: '의류', icon: Shirt },
  { key: 'scissors', label: '미용', icon: Scissors },
  { key: 'home', label: '주거', icon: Home },
  { key: 'zap', label: '전기·가스', icon: Zap },
  { key: 'droplets', label: '수도·관리', icon: Droplets },
  { key: 'lamp', label: '가구·가전', icon: Lamp },
  { key: 'sparkles', label: '청소·세탁', icon: Sparkles },
  { key: 'wrench', label: '수리·정비', icon: Wrench },
  { key: 'smartphone', label: '통신', icon: Smartphone },
  { key: 'bus', label: '교통', icon: Bus },
  { key: 'car', label: '차량', icon: Car },
  { key: 'plane', label: '여행', icon: Plane },
  { key: 'gamepad', label: '여가', icon: Gamepad2 },
  { key: 'film', label: '문화·영화', icon: Film },
  { key: 'music', label: '음악·공연', icon: Music },
  { key: 'camera', label: '취미·사진', icon: Camera },
  { key: 'health', label: '의료', icon: HeartPulse },
  { key: 'pill', label: '약국·건강', icon: Pill },
  { key: 'dumbbell', label: '운동', icon: Dumbbell },
  { key: 'baby', label: '육아', icon: Baby },
  { key: 'paw', label: '반려동물', icon: PawPrint },
  { key: 'heart', label: '데이트·가족', icon: Heart },
  { key: 'gift', label: '경조사', icon: Gift },
  { key: 'graduation', label: '교육', icon: GraduationCap },
  { key: 'book', label: '도서', icon: BookOpen },
  { key: 'briefcase', label: '업무', icon: Briefcase },
  { key: 'repeat', label: '구독', icon: Repeat },
  { key: 'handHeart', label: '헌금·기부', icon: HandHeart },
  { key: 'shield', label: '보험', icon: Shield },
  { key: 'receipt', label: '세금·공과금', icon: Receipt },
  { key: 'piggy', label: '저축', icon: PiggyBank },
  { key: 'trending', label: '투자', icon: TrendingUp },
  { key: 'landmark', label: '대출·금융', icon: Landmark },
  { key: 'creditCard', label: '카드·결제', icon: CreditCard },
  { key: 'coins', label: '현금·이자', icon: Coins },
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
  카페: 'coffee',
  술: 'wine',
  모임: 'wine',
  생활: 'basket',
  쇼핑: 'shopping',
  의류: 'shirt',
  미용: 'scissors',
  주거: 'home',
  전기: 'zap',
  가스: 'zap',
  수도: 'droplets',
  관리비: 'droplets',
  가전: 'lamp',
  가구: 'lamp',
  세탁: 'sparkles',
  청소: 'sparkles',
  수리: 'wrench',
  통신: 'smartphone',
  교통: 'bus',
  차량: 'car',
  자동차: 'car',
  여행: 'plane',
  여가: 'gamepad',
  문화: 'film',
  영화: 'film',
  음악: 'music',
  취미: 'camera',
  사진: 'camera',
  의료: 'health',
  병원: 'health',
  약국: 'pill',
  건강: 'pill',
  운동: 'dumbbell',
  헬스: 'dumbbell',
  육아: 'baby',
  반려동물: 'paw',
  데이트: 'heart',
  경조사: 'gift',
  교육: 'graduation',
  도서: 'book',
  업무: 'briefcase',
  구독: 'repeat',
  헌금: 'handHeart',
  기부: 'handHeart',
  보험: 'shield',
  세금: 'receipt',
  공과금: 'receipt',
  저축: 'piggy',
  투자: 'trending',
  주식: 'trending',
  대출: 'landmark',
  카드: 'creditCard',
  이자: 'coins',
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
