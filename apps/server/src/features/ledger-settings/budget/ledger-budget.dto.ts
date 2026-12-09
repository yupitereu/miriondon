import { z } from 'zod';

export const categorySettingsSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    type: z.enum(['consumption', 'saving_investment']),
    order: z.number().int().min(0),
    status: z.enum(['active', 'inactive']),
    defaultBudget: z.string().regex(/^\d{1,15}$/)
  })
  .strict();

export const createCategorySchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    type: z.enum(['consumption', 'saving_investment']),
    defaultBudget: z
      .string()
      .regex(/^\d{1,15}$/)
      .default('0')
  })
  .strict();

export const recurringIncomeItemSchema = z
  .object({
    itemType: z.enum(['payment', 'deduction']),
    label: z.string().trim().min(1).max(60),
    amount: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable(),
    taxClass: z.enum(['taxable', 'non_taxable']).nullable().optional(),
    templateCode: z.string().trim().max(60).nullable().optional()
  })
  .strict();

export const recurringIncomeDetailsSchema = z
  .object({
    businessId: z.string().trim().max(80).optional(),
    attributionMonthRule: z.enum(['current', 'previous']).optional(),
    employment: z.enum(['상용근로', '일용근로']).optional(),
    vatStatus: z.enum(['포함', '별도', '해당 없음']).optional(),
    vatAmount: z.string().regex(/^\d{1,15}$/).optional(),
    financialSource: z.enum(['국내', '국외']).optional(),
    domesticWithholding: z.enum(['원천징수함', '원천징수 없음']).optional(),
    financialProduct: z.string().trim().max(120).optional(),
    pensionWithdrawal: z.enum(['연금수령', '연금외수령']).optional(),
    paymentReason: z.string().trim().max(120).optional(),
    necessaryExpenses: z.string().regex(/^\d{1,15}$/).optional(),
    serviceStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    serviceEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    retirementAccountTransfer: z.enum(['이체함', '이체하지 않음']).optional(),
    taxDeferral: z.enum(['과세이연 적용', '과세이연 미적용']).optional(),
    disposedAsset: z.string().trim().max(120).optional(),
    disposalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    acquisitionCost: z.string().regex(/^\d{1,15}$/).optional(),
    disposalExpenses: z.string().regex(/^\d{1,15}$/).optional()
  })
  .strict();

export const recurringExpenseDetailsSchema = z
  .object({
    taxScope: z.enum(['worker', 'business']).optional(),
    yearEndTaxType: z.enum(['일반 공제 (카드·현금영수증)', '의료비', '교육비', '기부금', '대중교통', '전통시장', '도서·공연·문화']).optional(),
    cashReceiptType: z.enum(['소득공제용', '지출증빙용', '미발급']).optional(),
    isBusinessExpense: z.boolean().optional(),
    businessId: z.string().trim().max(80).optional(),
    proofType: z.enum(['세금계산서', '계산서', '신용·체크카드', '현금영수증(지출증빙)', '간이영수증·기타']).optional(),
    inputVatAmount: z.string().regex(/^\d{1,15}$/).nullable().optional()
  })
  .strict();

export const recurringRuleSettingsSchema = z
  .object({
    title: z.string().trim().max(120),
    payer: z.string().trim().max(120).nullable(),
    amount: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable(),
    ownerMemberId: z.uuid(),
    personId: z.uuid().nullable(),
    cardId: z.uuid().nullable(),
    assetId: z.uuid().nullable(),
    categoryId: z.uuid().nullable(),
    startMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    day: z.number().int().min(1).max(31),
    monthOffset: z.number().int().min(-12).max(12),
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
    expenseDetails: recurringExpenseDetailsSchema.nullable().optional(),
    items: z.array(recurringIncomeItemSchema).max(40).optional()
  })
  .strict();

export const createRecurringRuleSchema = z
  .object({
    kind: z.enum(['income', 'expense']),
    title: z.string().trim().max(120),
    payer: z.string().trim().max(120).nullable(),
    amount: z
      .string()
      .regex(/^\d{1,15}$/)
      .nullable(),
    ownerMemberId: z.uuid(),
    personId: z.uuid().nullable(),
    cardId: z.uuid().nullable(),
    assetId: z.uuid().nullable(),
    categoryId: z.uuid().nullable(),
    startMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    day: z.number().int().min(1).max(31),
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
    expenseDetails: recurringExpenseDetailsSchema.nullable().optional(),
    items: z.array(recurringIncomeItemSchema).max(40).optional()
  })
  .strict()
  .refine((value) => (value.kind === 'income' ? Boolean(value.incomeType) : value.incomeType === null));

export type EditableCategoryInput = z.infer<typeof categorySettingsSchema>;
export type NewCategoryInput = z.infer<typeof createCategorySchema>;
export type RecurringIncomeItemInput = z.infer<typeof recurringIncomeItemSchema>;
export type EditableRuleInput = z.infer<typeof recurringRuleSettingsSchema>;
export type NewRuleInput = z.infer<typeof createRecurringRuleSchema>;
