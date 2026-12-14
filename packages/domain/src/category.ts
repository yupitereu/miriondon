export type CategoryType = 'consumption' | 'saving_investment';

export const CATEGORY_NATURE_LABELS: Record<CategoryType, string> = {
  consumption: '소비',
  saving_investment: '저축'
};

export const CATEGORY_NATURE_OPTIONS: readonly { value: CategoryType; label: string }[] = [
  { value: 'consumption', label: CATEGORY_NATURE_LABELS.consumption },
  { value: 'saving_investment', label: CATEGORY_NATURE_LABELS.saving_investment }
] as const;
