import type { QueryClient } from '@tanstack/react-query';

import type { AiDraftReviewItem } from '../ui/AiDraftReviewModal';
import type { ReviewItem } from '../ui/AiActionReview';

import { ledgerMemberProfilesQueryOptions } from '@/entities/ledger';
import {
  applyExpenseAssistantPatch,
  buildPaymentMethodOptions,
  formatIsoDate,
  getExpenseApprovedAmount,
  monthlyExpensesQueryOptions,
  toExpenseFormDraft,
  toExpenseMutationPayload
} from '@/features/ledger-expense';
import {
  INCOME_CODE_BY_KIND,
  applyIncomeAssistantPatch,
  monthlyIncomesQueryOptions,
  netIncomeRecord,
  toIncomeEditorDraft,
  toIncomeItemInputs
} from '@/features/ledger-income';
import type { CreateIncomeRequest, ExpensesMonthlyResponseDto, IncomesMonthlyResponseDto, UpdateExpenseRequest } from '@/shared/types';

export type EditActionEntry = {
  index: number;
  item: ReviewItem;
};

const parseYearMonth = (monthKey: string) => {
  const [y, m] = monthKey.split('-').map(Number);
  return { year: y!, month: m! };
};

const loadMonthlyEditContext = async <T,>(
  queryClient: QueryClient,
  ledgerId: string,
  entries: readonly EditActionEntry[],
  fetchMonth: (year: number, month: number) => Promise<T>
) => {
  const uniqueMonths = Array.from(new Set(entries.map(({ item }) => item.month).filter((m): m is string => Boolean(m))));
  const monthResponses = new Map<string, T>();
  const [profilesData] = await Promise.all([
    queryClient.fetchQuery(ledgerMemberProfilesQueryOptions(ledgerId)).catch(() => null),
    ...uniqueMonths.map(async (monthKey) => {
      const { year, month } = parseYearMonth(monthKey);
      monthResponses.set(monthKey, await fetchMonth(year, month));
    })
  ]);
  return {
    monthResponses,
    memberNamesById: new Map((profilesData?.profiles ?? []).map((p) => [p.id, p.name]))
  };
};

/** 다건 지출 수정 액션을 원본 거래에 병합해 AiDraftReviewModal용 수정 초안 목록으로 변환한다. */
export const buildExpenseEditDrafts = async (
  queryClient: QueryClient,
  ledgerId: string,
  entries: readonly EditActionEntry[]
): Promise<{ drafts: AiDraftReviewItem[]; missingIndices: number[] }> => {
  const { monthResponses, memberNamesById } = await loadMonthlyEditContext<ExpensesMonthlyResponseDto>(queryClient, ledgerId, entries, (year, month) =>
    queryClient.fetchQuery(monthlyExpensesQueryOptions(ledgerId, year, month))
  );

  const drafts: AiDraftReviewItem[] = [];
  const missingIndices: number[] = [];

  for (const { index, item } of entries) {
    const monthData = item.month ? monthResponses.get(item.month) : undefined;
    const record = item.targetId ? monthData?.expenses.find((row) => row.id === item.targetId) : undefined;
    if (!item.month || !monthData || !record) {
      missingIndices.push(index);
      continue;
    }

    const original = toExpenseFormDraft(record, parseYearMonth(item.month));
    const patched = { ...original, ...applyExpenseAssistantPatch(original, item) };
    const methods = buildPaymentMethodOptions(monthData.cards, monthData.accounts, memberNamesById);
    const expenseUpdate = toExpenseMutationPayload(patched, methods, [], []) as UpdateExpenseRequest;
    const categoryId = patched.splits[0]?.categoryId ?? null;
    const methodMeta = methods.find((m) => m.key === patched.paymentMethodKey);

    drafts.push({
      id: `action-edit:${index}`,
      kind: 'expense',
      title: patched.merchant,
      date: patched.transactionDate ? formatIsoDate(patched.transactionDate) : record.transactionDate,
      amount: getExpenseApprovedAmount(patched),
      memberId: patched.userMemberId || null,
      memberName: memberNamesById.get(patched.userMemberId) ?? null,
      categoryId,
      categoryName: monthData.categories.find((c) => c.id === categoryId)?.name ?? null,
      cardId: patched.paymentMethodKey.startsWith('card:') ? patched.paymentMethodKey.slice('card:'.length) : null,
      assetId: patched.paymentMethodKey.startsWith('asset:') ? patched.paymentMethodKey.slice('asset:'.length) : null,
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
  const { monthResponses, memberNamesById } = await loadMonthlyEditContext<IncomesMonthlyResponseDto>(queryClient, ledgerId, entries, (year, month) =>
    queryClient.fetchQuery(monthlyIncomesQueryOptions(ledgerId, year, month))
  );

  const drafts: AiDraftReviewItem[] = [];
  const missingIndices: number[] = [];

  for (const { index, item } of entries) {
    const monthData = item.month ? monthResponses.get(item.month) : undefined;
    const record = item.targetId ? monthData?.incomes.find((row) => row.id === item.targetId) : undefined;
    if (!monthData || !record) {
      missingIndices.push(index);
      continue;
    }

    const original = toIncomeEditorDraft(record);
    const patched = applyIncomeAssistantPatch(original, item) ?? original;
    const incomeType = INCOME_CODE_BY_KIND[patched.kind];
    const incomePayload: CreateIncomeRequest = {
      ownerMemberId: patched.ownerMemberId,
      assetId: patched.accountId,
      incomeType,
      title: patched.title.trim(),
      payer: patched.payer.trim() || null,
      paymentDate: patched.date,
      budgetMonth: patched.month || record.budgetMonth,
      attributionMonth: patched.attributionMonth || record.attributionMonth,
      status: patched.status,
      items: toIncomeItemInputs(patched.payments, patched.deductions)
    };
    const netAmount = patched.payments.reduce((sum, r) => sum + (r.amount ?? 0), 0) - patched.deductions.reduce((sum, r) => sum + (r.amount ?? 0), 0);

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
      paymentMethodName: monthData.depositAccounts.find((a) => a.id === patched.accountId)?.name ?? null,
      memberId: patched.ownerMemberId || null,
      memberName: memberNamesById.get(patched.ownerMemberId) ?? null,
      memo: null,
      incomeType,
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
