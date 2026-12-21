import type { QueryClient } from '@tanstack/react-query';

import type { AiDraftReviewItem } from '../ui/AiDraftReviewModal';
import type { ReviewItem } from '../ui/AiActionReview';

import { ledgerMemberProfilesQueryOptions } from '@/entities/ledger';
import {
  buildPaymentMethodOptions,
  formatIsoDate,
  getExpenseApprovedAmount,
  monthlyExpensesQueryOptions,
  toExpenseFormDraft,
  toExpenseMutationPayload,
  type ExpenseFormDraft
} from '@/features/ledger-expense';
import { INCOME_CODE_BY_KIND, monthlyIncomesQueryOptions, netIncomeRecord, toIncomeEditorDraft, toIncomeItemInputs, type IncomeEditorDraft } from '@/features/ledger-income';
import type { CreateIncomeRequest, ExpensesMonthlyResponseDto, IncomeRecordDto, IncomesMonthlyResponseDto, UpdateExpenseRequest } from '@/shared/types';

export type EditActionEntry = {
  index: number;
  item: ReviewItem;
};

const parseYearMonth = (monthKey: string) => {
  const [y, m] = monthKey.split('-').map(Number);
  return { year: y!, month: m! };
};

const patchExpenseDraft = (original: ExpenseFormDraft, item: ReviewItem): ExpenseFormDraft => {
  const { field, value, mode } = item;
  if (!value) return original;
  return {
    ...original,
    ...(field === 'name' ? { merchant: value } : {}),
    ...(field === 'memo' ? { memo: value } : {}),
    ...(field === 'cardId' || field === 'assetId' ? { paymentMethodKey: (field === 'cardId' ? 'card:' : 'asset:') + value } : {}),
    ...(field === 'categoryId' && original.splits.length === 1 ? { splits: original.splits.map((split) => ({ ...split, categoryId: value })) } : {}),
    ...(field === 'amount' && mode === 'set' && original.paymentPlan !== 'installment' && original.splits.length === 1 && /^\d{1,15}$/.test(value)
      ? { paymentAmount: Number(value), splits: original.splits.map((split) => ({ ...split, amount: Number(value) })) }
      : {})
  };
};

const patchIncomeDraft = (original: IncomeEditorDraft, item: ReviewItem): IncomeEditorDraft => {
  const { field, value, mode, paymentDate } = item;
  if (!value && !paymentDate) return original;
  return {
    ...original,
    ...(field === 'title' && value ? { title: value } : {}),
    ...(field === 'payer' && value ? { payer: value } : {}),
    ...(field === 'assetId' && value ? { accountId: value } : {}),
    ...(paymentDate ? { date: paymentDate } : {}),
    ...(field === 'status' && (value === 'pending' || value === 'received') ? { status: value } : {}),
    ...(field === 'amount' && mode === 'set' && original.payments.length === 1 && value && /^\d{1,15}$/.test(value)
      ? { payments: original.payments.map((row) => ({ ...row, amount: Number(value) })) }
      : {})
  };
};

const toIncomePayload = (draft: IncomeEditorDraft, record: IncomeRecordDto): CreateIncomeRequest => ({
  ownerMemberId: draft.ownerMemberId,
  assetId: draft.accountId,
  incomeType: INCOME_CODE_BY_KIND[draft.kind],
  title: draft.title.trim(),
  payer: draft.payer.trim() || null,
  paymentDate: draft.date,
  budgetMonth: draft.month || record.budgetMonth,
  attributionMonth: draft.attributionMonth || record.attributionMonth,
  status: draft.status,
  items: toIncomeItemInputs(draft.payments, draft.deductions)
});

/** 다건 지출 수정 액션을 원본 거래에 병합해 AiDraftReviewModal용 수정 초안 목록으로 변환한다. */
export const buildExpenseEditDrafts = async (
  queryClient: QueryClient,
  ledgerId: string,
  entries: readonly EditActionEntry[]
): Promise<{ drafts: AiDraftReviewItem[]; missingIndices: number[] }> => {
  const uniqueMonths = Array.from(new Set(entries.map(({ item }) => item.month).filter((m): m is string => Boolean(m))));
  const monthResponses = new Map<string, ExpensesMonthlyResponseDto>();
  const [profilesData] = await Promise.all([
    queryClient.fetchQuery(ledgerMemberProfilesQueryOptions(ledgerId)).catch(() => null),
    ...uniqueMonths.map(async (monthKey) => {
      const { year, month } = parseYearMonth(monthKey);
      const data = await queryClient.fetchQuery(monthlyExpensesQueryOptions(ledgerId, year, month));
      monthResponses.set(monthKey, data);
    })
  ]);
  const memberNamesById = new Map((profilesData?.profiles ?? []).map((p) => [p.id, p.name]));

  const drafts: AiDraftReviewItem[] = [];
  const missingIndices: number[] = [];

  for (const { index, item } of entries) {
    if (!item.month || !item.targetId) {
      missingIndices.push(index);
      continue;
    }
    const monthData = monthResponses.get(item.month);
    const record = monthData?.expenses.find((row) => row.id === item.targetId);
    if (!monthData || !record) {
      missingIndices.push(index);
      continue;
    }

    const period = parseYearMonth(item.month);
    const original = toExpenseFormDraft(record, period);
    const patched = patchExpenseDraft(original, item);
    const methods = buildPaymentMethodOptions(monthData.cards, monthData.accounts, memberNamesById);
    const expenseUpdate = toExpenseMutationPayload(patched, methods, [], []) as UpdateExpenseRequest;
    const categoryId = patched.splits[0]?.categoryId ?? null;
    const categoryName = monthData.categories.find((c) => c.id === categoryId)?.name ?? null;
    const methodMeta = methods.find((m) => m.key === patched.paymentMethodKey);
    const cardId = patched.paymentMethodKey.startsWith('card:') ? patched.paymentMethodKey.slice('card:'.length) : null;
    const assetId = patched.paymentMethodKey.startsWith('asset:') ? patched.paymentMethodKey.slice('asset:'.length) : null;

    drafts.push({
      id: `action-edit:${index}`,
      kind: 'expense',
      title: patched.merchant,
      date: patched.transactionDate ? formatIsoDate(patched.transactionDate) : record.transactionDate,
      amount: getExpenseApprovedAmount(patched),
      memberId: patched.userMemberId || null,
      memberName: memberNamesById.get(patched.userMemberId) ?? null,
      categoryId,
      categoryName,
      cardId,
      assetId,
      paymentMethodName: methodMeta?.label ?? null,
      memo: patched.memo || null,
      payer: null,
      incomeType: null,
      installmentMonths: patched.paymentPlan === 'installment' ? (patched.installmentMonths ?? null) : null,
      missingFields: [],
      cardDiscount: patched.cardDiscount ?? 0,
      cardPoints: patched.cardPoints ?? null,
      includeInCardPerformance: patched.includeInCardPerformance,
      hasPerformanceCondition: methodMeta?.hasPerformanceCondition,
      status: expenseUpdate.status,
      selected: true,
      updatedOccurrenceId: record.id,
      expenseDraft: patched,
      expenseUpdate
    });
  }

  return { drafts, missingIndices };
};

/** 다건 수입 수정 액션을 원본 수입에 병합해 AiDraftReviewModal용 수정 초안 목록으로 변환한다. */
export const buildIncomeEditDrafts = async (
  queryClient: QueryClient,
  ledgerId: string,
  entries: readonly EditActionEntry[]
): Promise<{ drafts: AiDraftReviewItem[]; missingIndices: number[] }> => {
  const uniqueMonths = Array.from(new Set(entries.map(({ item }) => item.month).filter((m): m is string => Boolean(m))));
  const monthResponses = new Map<string, IncomesMonthlyResponseDto>();
  const [profilesData] = await Promise.all([
    queryClient.fetchQuery(ledgerMemberProfilesQueryOptions(ledgerId)).catch(() => null),
    ...uniqueMonths.map(async (monthKey) => {
      const { year, month } = parseYearMonth(monthKey);
      const data = await queryClient.fetchQuery(monthlyIncomesQueryOptions(ledgerId, year, month));
      monthResponses.set(monthKey, data);
    })
  ]);
  const memberNamesById = new Map((profilesData?.profiles ?? []).map((p) => [p.id, p.name]));

  const drafts: AiDraftReviewItem[] = [];
  const missingIndices: number[] = [];

  for (const { index, item } of entries) {
    if (!item.month || !item.targetId) {
      missingIndices.push(index);
      continue;
    }
    const monthData = monthResponses.get(item.month);
    const record = monthData?.incomes.find((row) => row.id === item.targetId);
    if (!monthData || !record) {
      missingIndices.push(index);
      continue;
    }

    const original = toIncomeEditorDraft(record);
    const patched = patchIncomeDraft(original, item);
    const incomePayload = toIncomePayload(patched, record);
    const netAmount = patched.payments.reduce((sum, r) => sum + (r.amount ?? 0), 0) - patched.deductions.reduce((sum, r) => sum + (r.amount ?? 0), 0);
    const accountName = monthData.depositAccounts.find((a) => a.id === patched.accountId)?.name ?? null;
    const memberName = memberNamesById.get(patched.ownerMemberId) ?? null;

    drafts.push({
      id: `action-edit:${index}`,
      kind: 'income',
      title: patched.title,
      payer: patched.payer || null,
      date: patched.date,
      amount: netAmount,
      categoryId: null,
      categoryName: null,
      cardId: null,
      assetId: patched.accountId || null,
      paymentMethodName: accountName,
      memberId: patched.ownerMemberId || null,
      memberName,
      memo: null,
      incomeType: INCOME_CODE_BY_KIND[patched.kind],
      installmentMonths: null,
      missingFields: [],
      status: patched.status,
      selected: true,
      incomeDraft: patched,
      incomePayload,
      previousAccountId: record.assetId,
      previousReceivedAmount: record.status === 'received' ? netIncomeRecord(record) : 0
    });
  }

  return { drafts, missingIndices };
};
