export const BATCH_APPLICABLE_ACTION_KINDS = [
  'categoryCreate',
  'categoryEdit',
  'categoryDelete',
  'categoryRestore',
  'defaultBudget',
  'monthlyBudget',
  'ruleEdit',
  'ruleDelete',
  'expenseDelete',
  'incomeDelete',
  'assetBalance',
  'assetCreate',
  'assetEdit',
  'assetDelete',
  'cardDelete',
  'fundStatus',
  'receive',
  'outsiderCreate',
  'outsiderEdit',
  'outsiderDelete'
] as const;

export type BatchApplicableActionKind = (typeof BATCH_APPLICABLE_ACTION_KINDS)[number];
