import { formatWon } from '@/shared/lib';
import type { LedgerSettingsResponseDto } from '@/shared/types';

export type LedgerCategoryItem = LedgerSettingsResponseDto['categories'][number];
export type LedgerRecurringRuleItem = LedgerSettingsResponseDto['recurringRules'][number];
export type CategoryNature = 'consumption' | 'saving_investment';

/** 디자인 시스템과 동일한 분류 팔레트 (28색: 기본·무채색 21색 + 파스텔 7색). DB 저장 인덱스 호환을 위해 기존 인덱스를 유지한다. */
export const CATEGORY_COLORS = [
  { name: '보라', value: 'hsl(var(--chart-1))' },
  { name: '청록', value: 'hsl(var(--chart-2))' },
  { name: '주황', value: 'hsl(var(--chart-3))' },
  { name: '연보라', value: 'hsl(var(--chart-4))' },
  { name: '산호', value: 'hsl(var(--chart-5))' },
  { name: '빨강', value: '#B83245' },
  { name: '진분홍', value: '#B23670' },
  { name: '자주', value: '#932C70' },
  { name: '남보라', value: '#663B9A' },
  { name: '네이비', value: '#1E325C', isDark: true },
  { name: '파랑', value: '#2869A7' },
  { name: '하늘색', value: '#087F9C' },
  { name: '검정', value: '#18181B', isDark: true },
  { name: '초록', value: '#318052' },
  { name: '연두', value: '#5C7A2E' },
  { name: '올리브', value: '#7C7423' },
  { name: '황토', value: '#A56814' },
  { name: '갈색', value: '#955538' },
  { name: '진회색', value: '#475569' },
  { name: '회색', value: '#62717C' },
  { name: '먹색', value: '#27272A', isDark: true },
  { name: '파스텔 분홍', value: '#F5B8CC', isLight: true },
  { name: '파스텔 살구', value: '#F7C9A6', isLight: true },
  { name: '파스텔 레몬', value: '#F3DF93', isLight: true },
  { name: '파스텔 민트', value: '#A9DFC8', isLight: true },
  { name: '파스텔 하늘', value: '#AED7F2', isLight: true },
  { name: '파스텔 라벤더', value: '#CDBFF5', isLight: true },
  { name: '파스텔 그레이', value: '#CFD6DE', isLight: true }
] as const satisfies ReadonlyArray<{ name: string; value: string; isLight?: boolean; isDark?: boolean }>;

/** 색상 피커 표시 순서 (유사 색상군·무채색 4단계·파스텔 7색 순). */
export const CATEGORY_COLOR_PICKER_INDICES: ReadonlyArray<number> = [
  0, 1, 2, 3, 4, 5, 6,
  7, 8, 9, 10, 11, 13, 14,
  15, 16, 17, 19, 18, 20, 12,
  21, 22, 23, 24, 25, 26, 27
];

const LIGHT_CATEGORY_COLOR_VALUES: ReadonlySet<string> = new Set(CATEGORY_COLORS.filter((item) => 'isLight' in item && item.isLight).map((item) => item.value));
const DARK_CATEGORY_COLOR_VALUES: ReadonlySet<string> = new Set(CATEGORY_COLORS.filter((item) => 'isDark' in item && item.isDark).map((item) => item.value));
const CHART_CATEGORY_COLOR_VALUES: ReadonlySet<string> = new Set(CATEGORY_COLORS.slice(0, 5).map((item) => item.value));

/** 파스텔·다크 차트 배경 칩은 짙은 아이콘을, 초암색 배경 칩은 다크모드 경계선을, 일반 배경 칩은 흰색 아이콘을 적용한다. */
export const getCategoryChipToneClass = (colorValue: string): string => {
  if (LIGHT_CATEGORY_COLOR_VALUES.has(colorValue)) return 'text-slate-900 ring-1 ring-inset ring-black/10';
  if (CHART_CATEGORY_COLOR_VALUES.has(colorValue)) return 'text-white dark:text-slate-950';
  if (DARK_CATEGORY_COLOR_VALUES.has(colorValue)) return 'text-white dark:ring-1 dark:ring-inset dark:ring-white/20';
  return 'text-white';
};

/** 새 분류 추가 모달에서 빠르게 선택할 수 있는 추천 분류명 목록. */
export const RECOMMENDED_CATEGORY_NAMES = ['카페', '구독', '여가', '미용', '보험', '경조사', '반려동물', '교육', '육아', '여행', '용돈'] as const;

export type CategoryUsageSection = {
  key: 'fixed' | 'installment' | 'future';
  title: string;
  items: Array<{ id: string; title: string; meta: string }>;
  href: string;
  actionLabel: string;
};

export const toSafeInt = (value: unknown): number => {
  const numeric = typeof value === 'number' ? value : Number(value ?? 0);
  return Number.isFinite(numeric) ? Math.trunc(numeric) : 0;
};

/** 분류 색상 인덱스를 팔레트 범위 내 CSS 색상값으로 변환한다. */
export const getCategoryColorValue = (colorIndex: number | undefined, fallbackIndex = 0): string => {
  const safeIndex = (colorIndex ?? fallbackIndex % 5) % CATEGORY_COLORS.length;
  return (CATEGORY_COLORS[safeIndex] ?? CATEGORY_COLORS[0]).value;
};

/** 분류가 사용 중인 고정 지출·진행 중 할부·미래 예정 거래 섹션을 구성한다. */
export const buildCategoryUsageSections = (category: LedgerCategoryItem, recurringRules: readonly LedgerRecurringRuleItem[]): CategoryUsageSection[] => {
  const sections: CategoryUsageSection[] = [];
  const linkedFixed = recurringRules.filter((rule) => rule.kind === 'expense' && rule.categoryId === category.id);
  if (linkedFixed.length > 0) {
    sections.push({
      key: 'fixed',
      title: '고정 지출',
      items: linkedFixed.map((rule) => {
        const net = Math.max(0, toSafeInt(rule.amount) - toSafeInt(rule.discountAmount));
        return {
          id: rule.id,
          title: rule.title,
          meta: `매월 ${rule.day}일 · ${formatWon(net)}`
        };
      }),
      href: '/expenses/fixed',
      actionLabel: '고정 지출로 이동'
    });
  }

  if (category.hasActiveInstallments) {
    sections.push({
      key: 'installment',
      title: '진행 중 할부',
      items: [{ id: `${category.id}-inst`, title: '남은 할부 회차 거래', meta: '할부 현황 확인' }],
      href: '/installments',
      actionLabel: '할부 현황으로 이동'
    });
  }

  if (category.hasFutureTransactions) {
    sections.push({
      key: 'future',
      title: '미래 월 예정 거래',
      items: [{ id: `${category.id}-future`, title: '다음 달 이후 예정 거래', meta: '지출 내역 확인' }],
      href: '/expenses',
      actionLabel: '지출 내역으로 이동'
    });
  }

  return sections;
};

/** 등록된 고정 수입 규칙의 예정 실수령액 단순 합계를 계산한다. */
export const computeFixedIncomeSummary = (recurringRules: readonly LedgerRecurringRuleItem[]): { hasFixedIncome: boolean; total: number } => {
  const incomeRules = recurringRules.filter((rule) => rule.kind === 'income');
  if (incomeRules.length === 0) return { hasFixedIncome: false, total: 0 };

  const total = incomeRules.reduce((sum, rule) => {
    if (rule.items && rule.items.length > 0) {
      const payments = rule.items.filter((item) => item.itemType === 'payment').reduce((acc, item) => acc + toSafeInt(item.amount), 0);
      const deductions = rule.items.filter((item) => item.itemType === 'deduction').reduce((acc, item) => acc + toSafeInt(item.amount), 0);
      return sum + (payments - deductions);
    }
    return sum + toSafeInt(rule.amount);
  }, 0);

  return { hasFixedIncome: true, total };
};

export const formatYearlyAverageSpend = (value: number | null | undefined): string => (typeof value === 'number' && Number.isFinite(value) ? formatWon(value) : '—');

export const canHardDeleteCategory = (category: LedgerCategoryItem, recurringRules: readonly LedgerRecurringRuleItem[]): boolean =>
  !category.hasTransactions &&
  !category.hasInitialCarryover &&
  !category.hasActiveInstallments &&
  !category.hasFutureTransactions &&
  !recurringRules.some((rule) => rule.kind === 'expense' && rule.categoryId === category.id);
