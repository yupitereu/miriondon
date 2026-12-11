export type BudgetEditCategoryItem = {
  id: string;
  name: string;
  budget: number;
  defaultBudget?: number;
  carryOver: number;
  spent: number;
};

export type BudgetEditPeriodTab = {
  key: string;
  label: string;
  isBalanced: boolean;
  hasError: boolean;
};
