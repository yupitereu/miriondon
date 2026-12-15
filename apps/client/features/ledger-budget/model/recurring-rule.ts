import { getKstDateParts, getKstYearMonth } from '@repo/domain';
import type { PeriodMonthValue } from '@repo/ui-composition';

import type { ExpenseTaxInfo } from './expense-tax';
import { EMPLOYMENT_OPTIONS, createDefaultIncomeLines, resolveIncomeKind, type IncomeDetails, type IncomeKind, type IncomeLineDraft } from './income-templates';

import type { LedgerSettingsResponseDto } from '@/shared/types';

export type RecurringRule = LedgerSettingsResponseDto['recurringRules'][number];

export const DAY_OF_MONTH_OPTIONS = Array.from({ length: 31 }, (_, index) => {
  const day = index + 1;
  return {
    value: String(day),
    label: day === 31 ? '말일' : `${day}일`
  };
});

export type RecurringRuleFormState = {
  title: string;
  payer: string;
  amount: number | null;
  ownerMemberId: string;
  personId: string;
  paymentMethod: string;
  categoryId: string;
  startMonth: PeriodMonthValue;
  day: number | null;
  monthOffset: number;
  status: string;
  incomeType: IncomeKind;
  incomeDetails: IncomeDetails;
  discountAmount: number | null;
  cardPoints: number | null;
  performanceIncluded: boolean;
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
  return {
    payments: rule.items.filter((item) => item.itemType === 'payment').map(mapRow),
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
  if (raw.taxScope === 'worker' || raw.taxScope === 'business') next.taxScope = raw.taxScope;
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
  const defaultStart = getKstDateParts().yearMonth;
  const initialKind = resolveIncomeKind(rule?.incomeType);
  const initialLines = kind === 'income' ? toInitialLines(rule, initialKind) : { payments: [], deductions: [] };

  return {
    title: rule?.title ?? '',
    payer: rule?.payer ?? '',
    amount: rule?.amount !== null && rule?.amount !== undefined ? Number(rule.amount) : null,
    ownerMemberId: kind === 'expense' ? (rule?.personId ?? rule?.ownerMemberId ?? memberId) : (rule?.ownerMemberId ?? memberId),
    personId: rule?.personId ?? 'same',
    paymentMethod: resolveInitialMethod(rule),
    categoryId: rule?.categoryId ?? 'none',
    startMonth: parseYearMonth(rule?.startMonth.slice(0, 7) ?? defaultStart),
    day: rule ? rule.day : 25,
    monthOffset: rule?.monthOffset ?? 0,
    status: rule?.status ?? 'active',
    incomeType: initialKind,
    incomeDetails: rule ? toInitialIncomeDetails(rule.incomeDetails) : initialKind === '근로소득' ? { employment: EMPLOYMENT_OPTIONS[0] } : {},
    discountAmount: rule?.discountAmount !== null && rule?.discountAmount !== undefined ? Number(rule.discountAmount) : 0,
    cardPoints: rule?.cardPoints !== null && rule?.cardPoints !== undefined ? Number(rule.cardPoints) : 0,
    performanceIncluded: resolveInitialMethod(rule).startsWith('card:') ? (rule?.performanceIncluded ?? true) : false,
    expenseDetails: toInitialExpenseDetails(rule?.expenseDetails),
    payments: initialLines.payments,
    deductions: initialLines.deductions
  };
};
