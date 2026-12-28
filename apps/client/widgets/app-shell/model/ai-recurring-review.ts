import {
  buildRecurringPayload,
  toInitialExpenseDetails,
  toInitialIncomeDetails,
  createDefaultIncomeLines,
  LEGACY_TEMPLATE_CODE_MAP,
  workAllowanceLabel,
  createInitialRecurringRuleForm,
  sumIncomeLines,
  type RecurringRule,
  type RecurringSubmission
} from '@/features/ledger-budget';
import { getIncomeKindLabel, INCOME_CODE_BY_KIND } from '@/features/ledger-income';
import type { AiDraftItemDto, LedgerSettingsResponseDto } from '@/shared/types';

export const draftLabel = (item: AiDraftItemDto) => (item.recurring ? '고정 ' : '') + (item.kind === 'income' ? '수입' : '지출');
export const dayLabel = (day: number | null) => (day === 31 ? '매월 말일' : day ? `매월 ${day}일` : '예정일 확인');

// 명세서의 약칭은 해당 소득 종류와 지급·공제 구역에 같은 기본 항목이 있을 때만 연결한다.
const incomeAliases: Record<string, string> = {
  기본봉: '기본급',
  본봉: '기본급',
  상여: '상여금',
  보너스: '상여금',
  성과급: '상여금',
  성과금: '상여금',
  인센티브: '상여금',
  명절상여: '상여금',
  명절상여금: '상여금',
  정기상여: '상여금',
  정기상여금: '상여금',
  특별상여: '상여금',
  특별상여금: '상여금',
  식비: '식대',
  중식대: '식대',
  중식비: '식대',
  비과세식대: '식대',
  식대비과세: '식대',
  식대지원금: '식대',
  차량유지비: '자가운전보조금',
  차량보조금: '자가운전보조금',
  차량지원비: '자가운전보조금',
  근로소득세: '소득세',
  갑근세: '소득세',
  지방세: '지방소득세',
  국민연금보험료: '국민연금',
  건강보험: '건강보험료',
  장기요양: '장기요양보험료',
  장기요양보험: '장기요양보험료',
  노인장기요양보험료: '장기요양보험료',
  고용보험: '고용보험료',
  이자: '이자 지급액',
  퇴직금: '퇴직급여'
};
const lineKey = (label: string) => label.replace(/[\s()·]/g, '');

export const incomeLines = (item: AiDraftItemDto) => {
  const defaults = createDefaultIncomeLines(getIncomeKindLabel(item.incomeType ?? 'other_income'));
  if (!item.incomeItems?.length) {
    if (!item.reviewNote && defaults.payments[0]) defaults.payments[0].amount = item.amount;
    return defaults;
  }
  item.incomeItems.forEach((line, index) => {
    const rows = line.itemType === 'payment' ? defaults.payments : defaults.deductions;
    const key = lineKey(line.label);
    const allowance = item.incomeType === 'employment' && line.itemType === 'payment' ? workAllowanceLabel(key) : undefined;
    const alias = allowance ?? incomeAliases[key];
    const normalizedCode = line.templateCode ? (LEGACY_TEMPLATE_CODE_MAP[line.templateCode] ?? line.templateCode) : null;
    const template =
      allowance === '자가운전보조금'
        ? rows.find((row) => row.templateCode === 'driving-allowance-nontaxable')
        : line.templateCode !== undefined
          ? rows.find((row) => normalizedCode && row.templateCode === normalizedCode)
          : rows.find((row) => row.templateCode && (lineKey(row.label) === key || row.label === alias));
    if (template && !(allowance && allowance !== '자가운전보조금' && line.taxClass === 'non_taxable')) {
      if (line.templateCode && line.taxClass && allowance !== '자가운전보조금') template.taxClass = line.taxClass;
      template.amount = (template.amount ?? 0) + line.amount;
      return;
    }
    rows.push({
      ...line,
      id: `${item.id}-${index}`,
      templateCode: null,
      taxClass: line.templateCode !== undefined ? line.taxClass : line.itemType === 'deduction' ? null : item.incomeType === 'other_receipt' ? 'non_taxable' : (line.taxClass ?? 'taxable')
    });
  });
  return defaults;
};

export const ruleForm = (item: AiDraftItemDto, settings: LedgerSettingsResponseDto, _months: readonly string[], rule?: RecurringRule) => {
  const base = createInitialRecurringRuleForm({ kind: item.kind, memberId: item.memberId ?? settings.ledger.memberId, rule });
  if (rule || !item.recurring) return base;
  return {
    ...base,
    title: item.title,
    payer: item.payer ?? '',
    amount: item.amount,
    paymentMethod: item.cardId ? 'card:' + item.cardId : item.assetId ? 'asset:' + item.assetId : 'none',
    categoryId: item.categoryId ?? 'none',
    day: item.recurring.day,
    monthOffset: item.kind === 'income' ? item.recurring.monthOffset : 0,
    discountAmount: item.cardDiscount ?? 0,
    cardPoints: item.cardPoints ?? 0,
    performanceIncluded: item.includeInCardPerformance === true,
    ...(item.kind === 'income'
      ? {
          incomeType: getIncomeKindLabel(item.incomeType ?? 'other_income'),
          incomeDetails: item.incomeDetails ? toInitialIncomeDetails(item.incomeDetails) : item.incomeType === 'employment' ? base.incomeDetails : {},
          ...incomeLines(item)
        }
      : item.taxInfo
        ? { expenseDetails: toInitialExpenseDetails(item.taxInfo as Record<string, unknown>) }
        : {})
  };
};

const methodName = (settings: LedgerSettingsResponseDto, source: { cardId: string | null; assetId: string | null }) =>
  settings.cards.find((c) => c.id === source.cardId)?.name ?? settings.assets.find((a) => a.id === source.assetId)?.name ?? null;
const normalize = (text?: string | null) => text?.replace(/\s+/g, '').toLowerCase() ?? '';
export const matchingRules = (item: AiDraftItemDto, settings: LedgerSettingsResponseDto, editingId?: string) => {
  const names = [normalize(item.title), normalize(item.payer)].filter(Boolean);
  return settings.recurringRules.flatMap((rule) => {
    if (rule.status === 'deleted' || rule.kind !== item.kind) return [];
    const amount = rule.kind === 'income' ? rule.items.reduce((sum, l) => sum + (l.itemType === 'payment' ? 1 : -1) * Number(l.amount), 0) : Number(rule.amount);
    const sameMethod = (rule.cardId && rule.cardId === item.cardId) || (rule.assetId && rule.assetId === item.assetId);
    if (editingId !== rule.id && !names.includes(normalize(rule.payer)) && !names.includes(normalize(rule.title)) && !(sameMethod && item.amount === amount && item.recurring?.day === rule.day))
      return [];
    return [
      {
        id: rule.id,
        title: rule.title || rule.payer || '',
        date: '',
        amount,
        categoryName: settings.categories.find((c) => c.id === rule.categoryId)?.name ?? rule.incomeType,
        paymentMethodName: methodName(settings, rule)
      }
    ];
  });
};

export const recurringMissingFields = (item: AiDraftItemDto, settings?: LedgerSettingsResponseDto, _months?: readonly string[]) => {
  const missing: string[] = [];
  if (!item.recurring?.day) missing.push('day');
  if (!item.memberId) missing.push('member');
  if (!item.payer?.trim()) missing.push('payer');
  if (item.kind === 'expense' ? item.amount == null || item.amount < 0 : !item.amount || item.amount <= 0) missing.push('amount');
  if (item.reviewNote) missing.push('statement');
  const asset = settings?.assets.find((a) => a.id === item.assetId && !a.inactive);
  if (item.kind === 'expense') {
    if (!item.categoryId || (settings && !settings.categories.some((c) => c.id === item.categoryId && c.status === 'active'))) missing.push('category');
    if (item.cardId) {
      if (settings && !settings.cards.some((c) => c.id === item.cardId && c.status === 'active')) missing.push('paymentMethod');
      else if (item.hasPerformanceCondition !== false && item.includeInCardPerformance == null) missing.push('performance');
      else if (item.hasPerformanceCondition !== false && item.includeInCardPerformance === true && (item.cardDiscount ?? 0) > 0) missing.push('discount');
    } else if (!item.assetId || (settings && (!asset || !['bank_account', 'cash'].includes(asset.subtype)))) missing.push('paymentMethod');
  } else {
    if (!item.assetId || (settings && (!asset || asset.ownerMemberId !== item.memberId || !['bank_account', 'foreign_currency_account'].includes(asset.subtype)))) missing.push('asset');
    if (!item.incomeType) missing.push('incomeType');
    if (settings?.ledger.taxEnabled && item.incomeType === 'employment') missing.push('tax');
  }
  return missing;
};

export const prepareRule = (item: AiDraftItemDto, settings: LedgerSettingsResponseDto, months: readonly string[]): RecurringSubmission | undefined => {
  if (recurringMissingFields(item, settings, months).length) return;
  const form = ruleForm(item, settings, months);
  return { form, payload: buildRecurringPayload(settings, item.kind, form, false) };
};

export const ruleSummary = ({ form, payload }: RecurringSubmission, settings: LedgerSettingsResponseDto, kind: AiDraftItemDto['kind']) => {
  const income = kind === 'income';
  return {
    title: payload.title || payload.payer || '',
    payer: payload.payer,
    memberId: form.ownerMemberId,
    assetId: payload.assetId,
    cardId: payload.cardId,
    paymentMethodName: methodName(settings, payload),
    categoryId: payload.categoryId,
    categoryName: settings.categories.find((c) => c.id === payload.categoryId)?.name ?? null,
    amount: income ? sumIncomeLines(form.payments) - sumIncomeLines(form.deductions) : form.amount,
    incomeType: income ? INCOME_CODE_BY_KIND[form.incomeType] : null,
    cardDiscount: form.discountAmount,
    cardPoints: form.cardPoints,
    includeInCardPerformance: form.performanceIncluded,
    date: '',
    recurring: { day: payload.day, monthOffset: payload.monthOffset }
  };
};
