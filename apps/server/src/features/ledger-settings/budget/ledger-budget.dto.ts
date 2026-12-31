import { CARD_DISCOUNT_PERFORMANCE_RULE_VALUES, EXPENSE_CASH_RECEIPT_OPTIONS, EXPENSE_PROOF_OPTIONS, EXPENSE_YEAR_END_TAX_OPTIONS } from '@repo/domain';
import { z } from 'zod';

export const categorySettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    type: z.enum(['consumption', 'saving_investment']),
    order: z.number().int().min(0),
    status: z.enum(['active', 'inactive']),
    color: z.number().int().min(0).max(27).optional(),
    iconKey: z.string().trim().min(1).max(30).optional(),
    defaultBudget: z.string().regex(/^\d{1,15}$/)
  })
  .strict();

export const createCategorySchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    type: z.enum(['consumption', 'saving_investment']),
    color: z.number().int().min(0).max(27).default(0),
    iconKey: z.string().trim().min(1).max(30).default('tag'),
    defaultBudget: z
      .string()
      .regex(/^\d{1,15}$/)
      .default('0')
  })
  .strict();

export const saveDefaultBudgetsSchema = z
  .object({
    budgets: z
      .array(
        z
          .object({
            categoryId: z.uuid(),
            defaultBudget: z.string().regex(/^\d{1,15}$/)
          })
          .strict()
      )
      .min(1)
  })
  .strict();

export const reorderCategoriesSchema = z
  .object({
    categoryIds: z.array(z.uuid()).min(1)
  })
  .strict();

export const disableCategorySchema = z
  .object({
    transferToCategoryId: z.uuid().nullable().optional()
  })
  .strict();

export const recurringIncomeItemSchema = z
  .object({
    itemType: z.enum(['payment', 'deduction']),
    label: z.string().trim().min(1).max(60),
    amount: z
      .string()
      .regex(/^-?\d{1,15}$/)
      .nullable(),
    taxClass: z.enum(['taxable', 'non_taxable']).nullable().optional(),
    templateCode: z.string().trim().max(60).nullable().optional()
  })
  .strict()
  .refine((item) => item.itemType === 'payment' || !item.amount?.startsWith('-'), { path: ['amount'], message: '공제액은 음수일 수 없어요.' });

export const recurringIncomeDetailsSchema = z
  .object({
    businessId: z.string().trim().max(80).optional(),
    relatedAssetId: z.uuid().nullable().optional(),
    attributionMonthRule: z.enum(['current', 'previous']).optional(),
    employment: z.enum(['상용근로', '일용근로']).optional(),
    vatStatus: z.enum(['포함', '별도', '해당 없음']).optional(),
    vatAmount: z
      .string()
      .regex(/^\d{1,15}$/)
      .optional(),
    financialSource: z.enum(['국내', '국외']).optional(),
    domesticWithholding: z.enum(['원천징수함', '원천징수 없음']).optional(),
    financialProduct: z.string().trim().max(50).optional(),
    pensionWithdrawal: z.enum(['연금수령', '연금외수령']).optional(),
    paymentReason: z.string().trim().max(50).optional(),
    necessaryExpenses: z
      .string()
      .regex(/^\d{1,15}$/)
      .optional(),
    serviceStart: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    serviceEnd: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    retirementAccountTransfer: z.enum(['이체함', '이체하지 않음']).optional(),
    taxDeferral: z.enum(['과세이연 적용', '과세이연 미적용']).optional(),
    disposedAsset: z.string().trim().max(50).optional(),
    disposalDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    acquisitionCost: z
      .string()
      .regex(/^\d{1,15}$/)
      .optional(),
    disposalExpenses: z
      .string()
      .regex(/^\d{1,15}$/)
      .optional()
  })
  .strict();

export const recurringExpenseDetailsSchema = z
  .object({
    taxScope: z.enum(['worker', 'freelancer', 'business']).optional(),
    yearEndTaxType: z.enum(EXPENSE_YEAR_END_TAX_OPTIONS).optional(),
    cashReceiptType: z.enum(EXPENSE_CASH_RECEIPT_OPTIONS).optional(),
    isBusinessExpense: z.boolean().optional(),
    businessId: z.string().trim().max(80).optional(),
    proofType: z.enum(EXPENSE_PROOF_OPTIONS).optional(),
    inputVatAmount: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable()
      .optional()
  })
  .strict();

export const recurringRuleSettingsSchema = z
  .object({
    title: z.string().trim().max(80),
    payer: z.string().trim().max(50).nullable(),
    amount: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable(),
    ownerMemberId: z.uuid(),
    personId: z.uuid().nullable(),
    cardId: z.uuid().nullable(),
    assetId: z.uuid().nullable(),
    fundingAssetId: z.uuid().nullable().optional(),
    categoryId: z.uuid().nullable(),
    day: z.number().int().min(1).max(31),
    holidayAdjustment: z.enum(['none', 'previous_business_day', 'next_business_day']).optional(),
    monthOffset: z.number().int().min(-12).max(12),
    incomeType: z.string().trim().max(50).nullable().optional(),
    status: z.enum(['active', 'paused', 'deleted']),
    version: z.string().regex(/^\d+$/),
    incomeDetails: recurringIncomeDetailsSchema.nullable().optional(),
    discountAmount: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable()
      .optional(),
    cardPoints: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable()
      .optional(),
    performanceIncluded: z.boolean().nullable().optional(),
    discountPerformanceRule: z.enum(CARD_DISCOUNT_PERFORMANCE_RULE_VALUES).nullable().optional(),
    expenseDetails: recurringExpenseDetailsSchema.nullable().optional(),
    items: z.array(recurringIncomeItemSchema).max(40).optional(),
    applyToExistingMonths: z.boolean().optional()
  })
  .strict();

export const createRecurringRuleSchema = z
  .object({
    kind: z.enum(['income', 'expense']),
    title: z.string().trim().max(80),
    payer: z.string().trim().max(50).nullable(),
    amount: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable(),
    ownerMemberId: z.uuid(),
    personId: z.uuid().nullable(),
    cardId: z.uuid().nullable(),
    assetId: z.uuid().nullable(),
    fundingAssetId: z.uuid().nullable().optional(),
    categoryId: z.uuid().nullable(),
    day: z.number().int().min(1).max(31),
    holidayAdjustment: z.enum(['none', 'previous_business_day', 'next_business_day']).optional(),
    monthOffset: z.number().int().min(-12).max(12),
    incomeType: z.string().trim().max(50).nullable(),
    incomeDetails: recurringIncomeDetailsSchema.nullable().optional(),
    discountAmount: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable()
      .optional(),
    cardPoints: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable()
      .optional(),
    performanceIncluded: z.boolean().nullable().optional(),
    discountPerformanceRule: z.enum(CARD_DISCOUNT_PERFORMANCE_RULE_VALUES).nullable().optional(),
    expenseDetails: recurringExpenseDetailsSchema.nullable().optional(),
    items: z.array(recurringIncomeItemSchema).max(40).optional(),
    applyToExistingMonths: z.boolean().optional(),
    reflectAccountBalance: z.boolean().optional(),
    balanceAccountVersion: z.string().regex(/^\d+$/).optional()
  })
  .strict()
  .refine((value) => (value.kind === 'income' ? Boolean(value.incomeType) : value.incomeType === null))
  .refine((value) => !value.reflectAccountBalance || (value.kind === 'income' && value.applyToExistingMonths && Boolean(value.balanceAccountVersion)), {
    message: '계좌 잔액 정보를 다시 확인해 주세요.'
  });

export type EditableCategoryInput = z.infer<typeof categorySettingsSchema>;
export type NewCategoryInput = z.infer<typeof createCategorySchema>;
export type SaveDefaultBudgetsInput = z.infer<typeof saveDefaultBudgetsSchema>;
export type ReorderCategoriesInput = z.infer<typeof reorderCategoriesSchema>;
export type DisableCategoryInput = z.infer<typeof disableCategorySchema>;
export type RecurringIncomeItemInput = z.infer<typeof recurringIncomeItemSchema>;
export type EditableRuleInput = z.infer<typeof recurringRuleSettingsSchema>;
export type NewRuleInput = z.infer<typeof createRecurringRuleSchema>;
