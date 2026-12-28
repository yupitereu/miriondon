import { INCOME_TYPE_LABELS, getKstDateParts, getKstYearMonth, type CardDiscountPerformanceRule } from '@repo/domain';
import type { PeriodMonthValue } from '@repo/ui-composition';

import type { ExpenseTaxInfo } from './expense-tax';
import { EMPLOYMENT_OPTIONS, createDefaultIncomeLines, restoreEmploymentPayments, resolveIncomeKind, type IncomeDetails, type IncomeKind, type IncomeLineDraft } from './income-templates';

import { apiClient } from '@/shared/api';
import type { LedgerOkDto, LedgerSettingsResponseDto } from '@/shared/types';

export type RecurringRule = LedgerSettingsResponseDto['recurringRules'][number];

export const DAY_OF_MONTH_OPTIONS = Array.from({ length: 31 }, (_, index) => {
  const day = index + 1;
  return {
    value: String(day),
    label: day === 31 ? '말일' : `${day}일`
  };
});

export type HolidayAdjustment = 'none' | 'previous_business_day' | 'next_business_day';

export const HOLIDAY_ADJUSTMENT_OPTIONS: readonly { value: HolidayAdjustment; label: string }[] = [
  { value: 'none', label: '조정 안 함' },
  { value: 'previous_business_day', label: '직전 영업일' },
  { value: 'next_business_day', label: '다음 영업일' }
];

export type RecurringRuleFormState = {
  title: string;
  payer: string;
  amount: number | null;
  ownerMemberId: string;
  personId: string;
  paymentMethod: string;
  fundingAssetId: string | null;
  categoryId: string;
  day: number | null;
  holidayAdjustment: HolidayAdjustment;
  monthOffset: number;
  status: string;
  incomeType: IncomeKind;
  incomeDetails: IncomeDetails;
  discountAmount: number | null;
  cardPoints: number | null;
  performanceIncluded: boolean;
  discountPerformanceRule: CardDiscountPerformanceRule | null;
  expenseDetails: ExpenseTaxInfo | undefined;
  payments: IncomeLineDraft[];
  deductions: IncomeLineDraft[];
};

export const parseYearMonth = (ym: string): PeriodMonthValue => {
  const year = Number(ym.slice(0, 4));
  const month = Number(ym.slice(5, 7));
  return year && month ? { year, month } : getKstYearMonth();
};

export const formatYearMonth = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;

export const formatDisplayMonth = (ym: string) => ym.replace('-', '.');

export const resolveInitialMethod = (rule?: RecurringRule) => {
  if (rule?.cardId) return `card:${rule.cardId}`;
  if (rule?.assetId) return `asset:${rule.assetId}`;
  return 'none';
};

export const toInitialLines = (rule: RecurringRule | undefined, incomeKind: IncomeKind): { payments: IncomeLineDraft[]; deductions: IncomeLineDraft[] } => {
  if (!rule || !rule.items.length) return createDefaultIncomeLines(incomeKind);
  const mapRow = (item: RecurringRule['items'][number]): IncomeLineDraft => ({
    id: item.id,
    itemType: item.itemType,
    templateCode: item.templateCode,
    label: item.label,
    amount: item.amount !== null ? Number(item.amount) : null,
    taxClass: item.taxClass === 'non_taxable' ? 'non_taxable' : item.taxClass === 'taxable' ? 'taxable' : null
  });
  const payments = rule.items.filter((item) => item.itemType === 'payment').map(mapRow);
  return {
    payments: incomeKind === '근로소득' ? restoreEmploymentPayments(payments) : payments,
    deductions: rule.items.filter((item) => item.itemType === 'deduction').map(mapRow)
  };
};

export const toInitialIncomeDetails = (raw?: Record<string, unknown> | null): IncomeDetails => {
  if (!raw) return {};
  const next: IncomeDetails = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string' && value.trim()) {
      (next as Record<string, unknown>)[key] = value;
    }
  }
  return next;
};

export const sanitizeIncomeDetails = (details: IncomeDetails): IncomeDetails | null => {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(details)) {
    if (typeof value === 'string' && value.trim()) {
      cleaned[key] = value.trim();
    }
  }
  return Object.keys(cleaned).length > 0 ? (cleaned as IncomeDetails) : null;
};

export const toInitialExpenseDetails = (raw?: Record<string, unknown> | null): ExpenseTaxInfo | undefined => {
  if (!raw) return undefined;
  const next: ExpenseTaxInfo = {};
  if (raw.taxScope === 'worker' || raw.taxScope === 'freelancer' || raw.taxScope === 'business') next.taxScope = raw.taxScope;
  if (typeof raw.yearEndTaxType === 'string' && raw.yearEndTaxType) next.yearEndTaxType = raw.yearEndTaxType as ExpenseTaxInfo['yearEndTaxType'];
  if (typeof raw.cashReceiptType === 'string' && raw.cashReceiptType) next.cashReceiptType = raw.cashReceiptType as ExpenseTaxInfo['cashReceiptType'];
  if (typeof raw.isBusinessExpense === 'boolean') next.isBusinessExpense = raw.isBusinessExpense;
  if (typeof raw.businessId === 'string' && raw.businessId) next.businessId = raw.businessId;
  if (typeof raw.proofType === 'string' && raw.proofType) next.proofType = raw.proofType as ExpenseTaxInfo['proofType'];
  if (typeof raw.inputVatAmount === 'string' && /^\d+$/.test(raw.inputVatAmount)) next.inputVatAmount = Number(raw.inputVatAmount);
  else if (typeof raw.inputVatAmount === 'number' && Number.isFinite(raw.inputVatAmount)) next.inputVatAmount = raw.inputVatAmount;
  return Object.keys(next).length > 0 ? next : undefined;
};

export const sanitizeExpenseDetails = (details?: ExpenseTaxInfo): Record<string, unknown> | null => {
  if (!details) return null;
  const next: Record<string, unknown> = {};
  if (details.taxScope) next.taxScope = details.taxScope;
  if (details.yearEndTaxType) next.yearEndTaxType = details.yearEndTaxType;
  if (details.cashReceiptType) next.cashReceiptType = details.cashReceiptType;
  if (typeof details.isBusinessExpense === 'boolean') next.isBusinessExpense = details.isBusinessExpense;
  if (details.businessId) next.businessId = details.businessId;
  if (details.proofType) next.proofType = details.proofType;
  if (details.inputVatAmount !== null && details.inputVatAmount !== undefined && Number.isInteger(details.inputVatAmount) && details.inputVatAmount >= 0) {
    next.inputVatAmount = String(details.inputVatAmount);
  }
  return Object.keys(next).length > 0 ? next : null;
};

/** 기존 규칙 또는 기본값으로부터 고정 거래 편집 폼 초기 상태를 생성한다. */
export const createInitialRecurringRuleForm = ({ kind, memberId, rule }: { kind: 'income' | 'expense'; memberId: string; rule?: RecurringRule }): RecurringRuleFormState => {
  const initialKind = resolveIncomeKind(rule?.incomeType);
  const initialLines = kind === 'income' ? toInitialLines(rule, initialKind) : { payments: [], deductions: [] };

  return {
    title: rule?.title ?? '',
    payer: rule?.payer ?? '',
    amount: rule?.amount !== null && rule?.amount !== undefined ? Number(rule.amount) : null,
    ownerMemberId: kind === 'expense' ? (rule?.personId ?? rule?.ownerMemberId ?? memberId) : (rule?.ownerMemberId ?? memberId),
    personId: rule?.personId ?? 'same',
    paymentMethod: resolveInitialMethod(rule),
    fundingAssetId: rule?.fundingAssetId ?? null,
    categoryId: rule?.categoryId ?? 'none',
    day: rule ? rule.day : 25,
    holidayAdjustment: rule?.holidayAdjustment ?? 'none',
    monthOffset: rule?.monthOffset ?? 0,
    status: rule?.status ?? 'active',
    incomeType: initialKind,
    incomeDetails: rule ? toInitialIncomeDetails(rule.incomeDetails) : initialKind === '근로소득' ? { employment: EMPLOYMENT_OPTIONS[0] } : {},
    discountAmount: rule?.discountAmount !== null && rule?.discountAmount !== undefined ? Number(rule.discountAmount) : 0,
    cardPoints: rule?.cardPoints !== null && rule?.cardPoints !== undefined ? Number(rule.cardPoints) : 0,
    performanceIncluded: resolveInitialMethod(rule).startsWith('card:') ? (rule?.performanceIncluded ?? true) : false,
    discountPerformanceRule: resolveInitialMethod(rule).startsWith('card:') ? (rule?.discountPerformanceRule ?? null) : null,
    expenseDetails: toInitialExpenseDetails(rule?.expenseDetails),
    payments: initialLines.payments,
    deductions: initialLines.deductions
  };
};

export const countReceivedMonths = (createdMonthKeys: readonly string[], form: RecurringRuleFormState) => {
  const todayIso = getKstDateParts().iso;
  return createdMonthKeys.filter((monthKey) => {
    const [year, month] = monthKey.split('-').map(Number);
    const paymentMonth = new Date(year!, month! - 1 - form.monthOffset, 1);
    const paymentDay = Math.min(form.day ?? 25, new Date(paymentMonth.getFullYear(), paymentMonth.getMonth() + 1, 0).getDate());
    const paymentDate = `${paymentMonth.getFullYear()}-${String(paymentMonth.getMonth() + 1).padStart(2, '0')}-${String(paymentDay).padStart(2, '0')}`;
    return paymentDate <= todayIso;
  }).length;
};

export const buildRecurringPayload = (settings: LedgerSettingsResponseDto, kind: 'income' | 'expense', form: RecurringRuleFormState, showEmploymentField: boolean) => {
  const taxEnabled = settings.ledger.taxEnabled;
  const assetId = form.paymentMethod.startsWith('asset:') ? form.paymentMethod.slice('asset:'.length) : null;
  const cardId = kind === 'expense' && form.paymentMethod.startsWith('card:') ? form.paymentMethod.slice('card:'.length) : null;
  const methodOwnerId =
    kind === 'expense'
      ? ((cardId ? settings.cards.find((c) => c.id === cardId)?.ownerMemberId : assetId ? settings.assets.find((a) => a.id === assetId)?.ownerMemberId : undefined) ?? form.ownerMemberId)
      : form.ownerMemberId;

  const items =
    kind === 'income'
      ? [...form.payments, ...form.deductions]
          .filter((row) => row.label.trim() && (row.templateCode || row.amount !== null))
          .map((row) => ({
            itemType: row.itemType,
            label: row.label.trim(),
            amount: row.amount !== null ? String(row.amount) : null,
            taxClass: row.taxClass,
            templateCode: row.templateCode
          }))
      : undefined;
  const amount = kind === 'income' ? null : form.amount !== null ? String(form.amount) : null;

  return {
    title: form.title.trim(),
    payer: form.payer.trim() || null,
    amount,
    ownerMemberId: methodOwnerId,
    personId: kind === 'expense' ? (form.ownerMemberId === methodOwnerId ? null : form.ownerMemberId) : null,
    assetId,
    fundingAssetId: kind === 'expense' && assetId ? form.fundingAssetId : null,
    cardId,
    categoryId: kind === 'expense' && form.categoryId !== 'none' ? form.categoryId : null,
    incomeType: kind === 'income' ? form.incomeType : null,
    day: form.day ?? 25,
    holidayAdjustment: form.holidayAdjustment,
    monthOffset: form.monthOffset,

    ...(kind === 'income'
      ? {
          incomeDetails:
            taxEnabled && form.incomeType !== INCOME_TYPE_LABELS.other_receipt
              ? sanitizeIncomeDetails(showEmploymentField ? form.incomeDetails : { ...form.incomeDetails, employment: undefined })
              : null
        }
      : {
          discountAmount: form.discountAmount !== null && form.discountAmount > 0 ? String(form.discountAmount) : null,
          cardPoints: form.cardPoints !== null && form.cardPoints > 0 ? String(form.cardPoints) : null,
          performanceIncluded: cardId ? form.performanceIncluded : null,
          discountPerformanceRule: cardId && form.performanceIncluded && form.discountAmount !== null && form.discountAmount > 0 ? form.discountPerformanceRule : null,
          expenseDetails: taxEnabled ? sanitizeExpenseDetails(form.expenseDetails) : null
        }),
    ...(items ? { items } : {})
  };
};
export type RecurringSubmission = {
  form: RecurringRuleFormState;
  payload: ReturnType<typeof buildRecurringPayload>;
  existing?: Pick<RecurringRule, 'id' | 'status' | 'version'>;
  applyToExistingMonths?: boolean;
  balanceAccountVersion?: string;
};

export const saveRecurringRuleRequest = async (ledgerId: string, kind: 'expense' | 'income', submission: RecurringSubmission): Promise<LedgerOkDto> => {
  const endpoint = `/ledgers/${ledgerId}/recurring-rules`;
  const { existing, payload, applyToExistingMonths, balanceAccountVersion } = submission;
  if (existing) {
    await apiClient.patch(`${endpoint}/${encodeURIComponent(existing.id)}`, { ...payload, status: existing.status, version: existing.version });
    return { ok: true };
  }
  return (
    await apiClient.post<LedgerOkDto>(endpoint, {
      ...payload,
      kind,
      ...(kind === 'income' && applyToExistingMonths ? { applyToExistingMonths: true, ...(balanceAccountVersion ? { reflectAccountBalance: true, balanceAccountVersion } : {}) } : {})
    })
  ).data;
};
