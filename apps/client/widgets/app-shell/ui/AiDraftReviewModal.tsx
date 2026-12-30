'use client';

import { INCOME_TYPE_LABELS, getKstYearMonth } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  TransactionMobileRow
} from '@repo/ui-composition';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Badge, Button, NoticeBox, Switch, cn } from '@repo/ui-core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { Loader2 } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';

import { incomeBalanceItems } from '../model/ai-income-balance';
import { dayLabel, draftLabel, incomeLines, matchingRules, prepareRule, recurringMissingFields, ruleForm, ruleSummary } from '../model/ai-recurring-review';

import { AiIncomeOrRuleComparison } from './AiDraftComparison';
import { AiDraftActions } from './AiDraftProgress';
import { AiExpenseComparison } from './AiExpenseComparison';

import { type AssetStates, assetStatesQueryKey, assetsOverviewQueryKey, updateAssetState, useAssetStates } from '@/entities/asset';
import { MemberAvatar, useLedgerMemberProfiles, ledgerSettingsQueryOptions, ledgerMonthKeysQueryOptions } from '@/entities/ledger';
import { sumIncomeLines, RecurringRuleDialog, saveRecurringRuleRequest, type RecurringSubmission, type RecurringRule } from '@/features/ledger-budget';
import {
  ExpenseFormOverlay,
  useExpenseEditorController,
  buildPaymentMethodOptions,
  createEmptyExpenseDraft,
  getExpenseApprovedAmount,
  createExpenseRequest,
  importExpensesRequest,
  updateExpenseRequest,
  formatIsoDate,
  invalidateExpenseRelatedQueries,
  monthlyExpensesQueryOptions,
  parseIsoDate,
  resolvePaymentMethodFromDraft,
  toExpenseMutationPayload,
  toPrepaidDraft,
  toPrepaidPayload,
  toTaxFactsPayload,
  type ExpenseTaxInfo,
  toPaymentStatusCode,
  toPaymentStatusLabel,
  type ExpenseFormContext,
  type ExpenseFormDraft
} from '@/features/ledger-expense';
import { monthlyFundsQueryOptions } from '@/features/ledger-funds';
import {
  IncomeEditor,
  createEmptyIncomeDraft,
  createIncomeRequest,
  updateIncomeRequest,
  toIncomeItemInputs,
  getIncomeKindLabel,
  ledgerIncomesQueryKey,
  monthlyIncomesQueryOptions,
  type IncomeEditorDraft
} from '@/features/ledger-income';
import { showValidationAlert } from '@/shared/lib';
import type { AffectedMonthIncomeSummaryDto, ExpensesMonthlyResponseDto, AiDraftItemDto, CreateExpenseRequest, CreateIncomeRequest, UpdateExpenseRequest } from '@/shared/types';
import { BalanceReflectionDialog, type BalanceReflectionItem, type RenderSecondaryActions } from '@/shared/ui';

export type AiDraftReviewItem = AiDraftItemDto & {
  selected: boolean;
  saved?: boolean;
  skippedAtSave?: boolean;
  expenseUpdate?: UpdateExpenseRequest;
  updatedOccurrenceId?: string;
  saveError?: string | null;
  duplicateDecision?: 'include' | 'exclude' | null;
  expenseDraft?: ExpenseFormDraft;
  incomeDraft?: IncomeEditorDraft;
  previousAccountId?: string;
  previousReceivedAmount?: number;
  incomePayload?: CreateIncomeRequest & { previousBalanceAccountVersion?: string };
  ruleMissing?: string[];
  recurringReview?: RecurringSubmission;
};

export const editTarget = (item: AiDraftReviewItem) => item.recurringReview?.existing?.id ?? item.incomeDraft?.id ?? item.updatedOccurrenceId;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const INCOME_STATUS_LABELS: Record<'pending' | 'received', string> = {
  pending: '입금 예정',
  received: '입금 완료'
};

const formatWon = (amount: number) => `${amount.toLocaleString('ko-KR')}원`;

const formatMonthDay = (isoDate: string) => {
  if (!ISO_DATE_PATTERN.test(isoDate)) return isoDate || '날짜 미확인';
  return `${isoDate.slice(5, 7)}.${isoDate.slice(8, 10)}`;
};

const MISSING_REASON_LABELS: Record<string, string> = {
  day: '예정일 확인',
  payer: '사용처/지급처 확인',
  incomeType: '수입 종류 확인',
  tax: '세무 정보 확인',
  date: '날짜 입력',
  title: '사용처/제목 입력',
  amount: '금액 입력',
  member: '구성원 선택',
  category: '분류 선택',
  paymentMethod: '결제수단 선택',
  asset: '입금 계좌 선택',
  discount: '할인 실적 선택',
  performance: '카드 실적 포함 여부 선택',
  recovery: '정산 상대·회수액·입금 계좌 확인',
  installment: '할부 회차 및 납부원금 확인',
  statement: '거래 금액 및 원본 확인',
  duplicate: '중복 내역 여부 확인'
};

export const getDraftMissingFields = (item: AiDraftReviewItem): string[] => {
  const hasUnresolvedDuplicate = Boolean(item.duplicateCandidates && item.duplicateCandidates.length > 0 && item.duplicateDecision !== 'include');

  if (item.recurring) return [...(item.recurringReview ? [] : (item.ruleMissing ?? recurringMissingFields(item))), ...(hasUnresolvedDuplicate ? ['duplicate'] : [])];
  if (item.kind === 'expense' && item.expenseDraft) {
    const d = item.expenseDraft;
    const missing: string[] = [];
    if (!d.transactionDate) missing.push('date');
    if (!d.merchant.trim()) missing.push('title');
    if (getExpenseApprovedAmount(d) <= 0) missing.push('amount');
    if (!d.userMemberId) missing.push('member');
    if (!d.paymentMethodKey) missing.push('paymentMethod');
    if (d.splits.length === 0 || d.splits.some((s) => !s.categoryId)) missing.push('category');
    if (d.paymentMethodKey.startsWith('card:') && d.needsPerformanceChoice && item.hasPerformanceCondition !== false) {
      missing.push('performance');
    }
    if (d.paymentMethodKey.startsWith('card:') && (d.cardDiscount ?? 0) > 0 && d.includeInCardPerformance && !d.discountPerformanceRule && item.hasPerformanceCondition !== false) {
      missing.push('discount');
    }
    if (hasUnresolvedDuplicate) missing.push('duplicate');
    return missing;
  }

  const missing: string[] = [];
  if (!ISO_DATE_PATTERN.test(item.date)) missing.push('date');
  if (!item.title.trim()) missing.push('title');
  if (!item.amount || !Number.isInteger(item.amount) || item.amount <= 0) missing.push('amount');
  if (!item.memberId) missing.push('member');

  if (item.kind === 'expense') {
    if (item.splits?.length ? item.splits.some((split) => !split.categoryId) : !item.categoryId) missing.push('category');
    if (item.installmentMonths || item.installmentRound) missing.push('installment');
    if (item.recoveries?.length) missing.push('recovery');
    if (item.reviewNote) missing.push('statement');
    if (item.cardId && item.hasPerformanceCondition !== false && item.includeInCardPerformance == null && !hasUnresolvedDuplicate) missing.push('performance');
    if (item.cardId && item.cardDiscount && item.hasPerformanceCondition !== false && item.includeInCardPerformance === true && !item.discountPerformanceRule) missing.push('discount');
    if (!item.cardId && !item.assetId) missing.push('paymentMethod');
  } else {
    if (!item.assetId) missing.push('asset');
    if (item.reviewNote) missing.push('statement');
  }
  if (hasUnresolvedDuplicate) missing.push('duplicate');
  return missing;
};

const reviewRowClassName = (excluded: boolean, needsReview: boolean) =>
  cn(
    'relative overflow-hidden rounded-xl border border-border-strong border-l-[3px]',
    excluded ? 'border-l-border-strong bg-muted/35' : needsReview ? 'border-l-warning bg-card' : 'border-l-positive bg-card'
  );

const toExpenseTaxInfoFromAi = (raw?: AiDraftItemDto['taxInfo']): ExpenseTaxInfo | undefined => {
  if (!raw) return undefined;
  const info: ExpenseTaxInfo = {
    ...(raw.taxScope ? { taxScope: raw.taxScope } : {}),
    ...(raw.yearEndTaxType ? { yearEndTaxType: raw.yearEndTaxType } : {}),
    ...(raw.cashReceiptType ? { cashReceiptType: raw.cashReceiptType } : {}),
    ...(raw.isBusinessExpense ? { isBusinessExpense: true } : {}),
    ...(raw.businessId ? { businessId: raw.businessId } : {}),
    ...(raw.proofType ? { proofType: raw.proofType } : {}),
    ...(typeof raw.inputVatAmount === 'number' && raw.inputVatAmount > 0 ? { inputVatAmount: raw.inputVatAmount } : {})
  };
  return Object.keys(info).length ? info : undefined;
};

const toExpenseDraftFromAiItem = (item: AiDraftReviewItem, context: ExpenseFormContext): ExpenseFormDraft => {
  // 수정 초안의 원본 ID·버전과 적립값을 유지해 재편집 후에도 같은 거래를 갱신한다.
  if (item.expenseDraft) return item.expenseDraft;
  const parsedDate = parseIsoDate(item.date);
  const now = getKstYearMonth();
  const viewedMonth = parsedDate ? { year: parsedDate.getFullYear(), month: parsedDate.getMonth() + 1 } : { year: now.year, month: now.month };
  const base = createEmptyExpenseDraft(viewedMonth, context, item.memberId ?? '');
  const paymentMethodKey = item.cardId ? `card:${item.cardId}` : item.assetId ? `asset:${item.assetId}` : '';
  const isInstallment = Boolean(item.installmentMonths && item.installmentMonths >= 2);
  const statusCode = item.status === 'paid' || item.status === 'pending' || item.status === 'needs_preparation' ? item.status : 'needs_preparation';

  return {
    ...base,
    id: item.id,
    mode: 'create',
    sourceKind: 'payment_assist',
    paymentAmount: item.amount == null ? null : item.amount,
    cardDiscount: item.cardDiscount ?? 0,
    prepaidAmount: item.prepaidAmount,
    prepaidReceiptType: item.prepaidReceiptType,
    prepaidReceiptAmount: item.prepaidReceiptAmount,
    taxInfo: toExpenseTaxInfoFromAi(item.taxInfo),
    cardPoints: item.cardPoints ?? null,
    merchant: item.title,
    memo: item.memo ?? '',
    paymentMethodKey,
    recommendedCardIds: item.recommendedCardIds,
    transactionDate: parsedDate,
    paymentPlan: isInstallment ? 'installment' : 'lump-sum',
    installmentMonths: isInstallment ? item.installmentMonths : null,
    installmentRound: isInstallment ? (item.installmentRound ?? 1) : null,
    installmentPrincipal: item.installmentPrincipal ?? null,
    installmentFee: item.installmentFee ?? null,
    installmentType: item.installmentKind === 'interest' ? 'interest' : 'interest-free',
    fundingAssetId: context.cards.find((card) => card.id === item.cardId)?.fundingAssetId ?? item.assetId ?? '',
    recoveries: (item.recoveries ?? []).map((r, i) => ({
      id: item.id + '-rec-' + i,
      counterpartyMemberId: r.counterpartyMemberId,
      counterpartyName: r.memberName,
      isCustomPerson: !r.counterpartyMemberId,
      targetAmount: r.amount,
      receivedAmount: r.receivedAmount,
      depositAccountId: r.depositAccountId ?? ''
    })),
    userMemberId: item.memberId ?? '',
    paymentStatus: toPaymentStatusLabel(statusCode),
    includeInCardPerformance: item.includeInCardPerformance === true,
    discountPerformanceRule: item.discountPerformanceRule ?? null,
    needsPerformanceChoice: Boolean(item.cardId && item.hasPerformanceCondition !== false && item.includeInCardPerformance == null),
    splits: (item.splits?.length ? item.splits : [{ categoryId: item.categoryId, amount: isInstallment ? (item.installmentPrincipal ?? null) : item.amount, discount: item.cardDiscount ?? 0 }]).map(
      (split, index) => ({
        id: `${item.id}-split-${index + 1}`,
        categoryId: split.categoryId ?? '',
        amount: split.amount,
        discount: isInstallment ? null : split.discount,
        installmentFee: isInstallment && index === 0 ? (item.installmentFee ?? null) : null
      })
    )
  };
};

const toIncomeDraftFromAiItem = (item: AiDraftReviewItem, taxRecordingEnabled: boolean): IncomeEditorDraft => {
  if (item.incomeDraft) return item.incomeDraft;
  const month = ISO_DATE_PATTERN.test(item.date) ? item.date.slice(0, 7) : `${getKstYearMonth().year}-${String(getKstYearMonth().month).padStart(2, '0')}`;
  const kind = getIncomeKindLabel(item.incomeType ?? 'other_income');
  const base = createEmptyIncomeDraft(month, item.memberId ?? '', taxRecordingEnabled);
  return {
    ...base,
    kind,
    details: kind === base.kind ? base.details : {},
    accountId: item.assetId ?? '',
    title: item.title,
    payer: item.payer ?? '',
    date: item.date,
    month,
    attributionMonth: month,
    status: item.status === 'pending' ? 'pending' : 'received',
    ...incomeLines(item)
  };
};

/** 단건 지출은 일반 지출 폼에서 잔액 반영까지 처리하고, 저장에 성공하면 초안에 결과를 기록한다. */
const SingleExpense = ({
  ledgerId,
  item,
  context,
  assets,
  progress,
  renderSecondaryActions,
  memberNamesById,
  onClose,
  onSaved
}: {
  ledgerId: string;
  item: AiDraftReviewItem;
  context: ExpensesMonthlyResponseDto;
  assets: AssetStates;
  progress?: ReactNode;
  renderSecondaryActions?: RenderSecondaryActions;
  memberNamesById: Map<string, string>;
  onClose: () => void;
  onSaved: (payload: CreateExpenseRequest) => void;
}) => {
  const client = useQueryClient();
  const [initialDraft] = useState(() => toExpenseDraftFromAiItem(item, { ...context, memberNamesById }));
  const editor = useExpenseEditorController({
    activeLedgerId: ledgerId,
    periodMonth: initialDraft.viewedMonth,
    initialDraft,
    renderSecondaryActions,
    initialNotice: (
      <>
        {progress}
        {item.reviewNote && <NoticeBox>{item.reviewNote}</NoticeBox>}
      </>
    ),
    expenseMeta: context,
    memberNamesById,
    assetStates: assets,
    fixedExpenseRules: [],
    appliedFixedExpenseRuleIds: [],
    findPrevRecord: () => undefined,
    loadAdjustments: async ({ year, month }) => (await client.fetchQuery(monthlyFundsQueryOptions(ledgerId, year, month))).adjustments,
    onResetEditingContext: onClose,
    onSaveSuccess: ({ payload }) => onSaved(payload)
  });
  return editor.overlays;
};

/** 한 유형의 초안을 검토한다. 단건은 폼에서 바로 저장하고, 다건은 개별 편집 결과를 모아 선택한 항목만 저장한다. */
export const AiDraftReviewModal = ({
  open,
  ledgerId,
  items,
  progress,
  importMode = false,
  onChangeItems,
  onIncomeBudgetChanged,
  onClose
}: {
  open: boolean;
  ledgerId: string;
  items: AiDraftReviewItem[];
  progress?: ReactNode;
  importMode?: boolean;
  onChangeItems: (next: AiDraftReviewItem[]) => void;
  onIncomeBudgetChanged?: (affectedMonths: AffectedMonthIncomeSummaryDto[], preferredMonthKey: string, role: string) => void;
  onClose: () => void;
}) => {
  const queryClient = useQueryClient();
  const [visibleRows, setVisibleRows] = useState(50);
  const [savedCount, setSavedCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  // 일부 저장 후 한 건만 남아도 목록에서 실패 항목을 재시도할 수 있도록 최초 단계의 건수를 기준으로 한다.
  const single = items.length === 1 && !items[0]?.saved ? items[0] : undefined;
  const [comparison, setComparing] = useState<AiDraftReviewItem | null>(() => (single?.duplicateCandidates?.length ? single : null));
  const [reflection, setReflection] = useState<{ entries: BalanceReflectionItem[]; states: AssetStates; targets: AiDraftReviewItem[] } | null>(null);
  const [expenseSelection, setEditingExpense] = useState<{ itemId: string; draft?: ExpenseFormDraft } | null>(null);
  const [incomeEditor, setEditingIncome] = useState<{ itemId: string; draft: IncomeEditorDraft } | null>(null);

  const [ruleEditor, setEditingRule] = useState<{ item: AiDraftReviewItem; rule?: RecurringRule } | null>(null);
  const pendingItems = items.filter((item) => !item.saved && !item.skippedAtSave);
  const hasExpenses = pendingItems.some((i) => !i.recurring && i.kind === 'expense');
  const hasIncomes = pendingItems.some((i) => !i.recurring && i.kind === 'income');
  const hasRules = pendingItems.some((i) => i.recurring);
  const settingsQuery = useQuery({ ...ledgerSettingsQueryOptions(ledgerId), enabled: open && hasRules });
  const monthsQuery = useQuery({ ...ledgerMonthKeysQueryOptions(ledgerId), enabled: open && hasRules });
  const settings = settingsQuery.data;
  const months = monthsQuery.data?.createdMonthKeys;
  const rulesReady = !!settings && !!months && (single?.recurring || (!settingsQuery.isFetching && !monthsQuery.isFetching)) && !settingsQuery.isError && !monthsQuery.isError;
  const { year, month } = getKstYearMonth();

  const expenseContextQuery = useQuery({
    ...monthlyExpensesQueryOptions(ledgerId, year, month),
    enabled: open && Boolean(ledgerId) && hasExpenses
  });
  const incomeContextQuery = useQuery({
    ...monthlyIncomesQueryOptions(ledgerId, year, month),
    enabled: open && Boolean(ledgerId) && hasIncomes
  });
  const needsAssets = hasIncomes || (single?.kind === 'expense' && !single.recurring) || pendingItems.some((i) => i.recurringReview?.applyToExistingMonths);
  const assetStatesQuery = useAssetStates(ledgerId, open && Boolean(ledgerId) && needsAssets);
  const profilesQuery = useLedgerMemberProfiles(ledgerId, open && Boolean(ledgerId));

  const memberNamesById = useMemo(() => new Map((profilesQuery.data?.profiles ?? []).map((p) => [p.id, p.name])), [profilesQuery.data?.profiles]);

  const expenseContext = expenseContextQuery.data;
  const incomeContext = incomeContextQuery.data;

  const paymentMethods = useMemo(
    () => (expenseContext?.cards && expenseContext?.accounts ? buildPaymentMethodOptions(expenseContext.cards, expenseContext.accounts, memberNamesById) : []),
    [expenseContext, memberNamesById]
  );

  const categoryNameById = useMemo(() => new Map((expenseContext?.categories ?? []).map((c) => [c.id, c.name])), [expenseContext?.categories]);

  const reviewItems = pendingItems.map((item) =>
    item.recurring
      ? {
          ...item,
          ruleMissing: recurringMissingFields(item, settings, months),
          duplicateCandidates: rulesReady ? matchingRules(item, settings, item.recurringReview?.existing?.id) : [],
          recurringReview: rulesReady ? (item.recurringReview ?? prepareRule(item, settings, months)) : undefined
        }
      : item.cardId && expenseContext?.cards.find((card) => card.id === item.cardId)?.hasPerformanceCondition === false
        ? { ...item, hasPerformanceCondition: false, includeInCardPerformance: false, performanceReason: undefined }
        : item
  );
  const singleRule = single?.recurring && rulesReady && !ruleEditor ? reviewItems[0] : undefined;
  const comparing = comparison ?? (singleRule?.duplicateCandidates?.length ? singleRule : null);
  const editingRule = ruleEditor ?? (singleRule && !comparing ? { item: singleRule, rule: undefined } : null);
  const needsReview = reviewItems.filter((item) => item.selected && getDraftMissingFields(item).length > 0);
  const ready = reviewItems.filter((item) => item.selected && getDraftMissingFields(item).length === 0);
  const suspected = needsReview.filter((item) => item.duplicateCandidates?.length && item.duplicateDecision !== 'include');
  const incomplete = needsReview.filter((item) => !suspected.includes(item));
  const excluded = reviewItems.filter((item) => !item.selected);
  const duplicateExcluded = excluded.filter((item) => item.autoExcluded || item.duplicateDecision === 'exclude');

  const modalTitle = draftLabel(items[0]!) + (hasRules ? ' 검토' : ' 내역 검토');

  // 혼합 등록에서만 단계를 건너뛴다. 일부 저장에 성공한 내역은 유지하고 나머지는 입력 검증과 저장 요청 없이 제외한다.
  const skipStep = progress
    ? () => {
        if (saving) return;
        onChangeItems(items.map((row) => (row.saved || row.skippedAtSave ? row : { ...row, selected: false, skippedAtSave: true, saveError: null })));
      }
    : undefined;

  // 단건은 폼이 곧 단계 화면이다. 다건에서는 개별 편집을 닫아도 목록으로 돌아와야 하므로 목록에만 단계 버튼을 둔다.
  const renderSecondaryActions: RenderSecondaryActions | undefined = single && skipStep ? (actions) => <AiDraftActions {...actions} onSkip={skipStep} /> : undefined;

  const updateItem = (id: string, patch: Partial<AiDraftReviewItem>) => {
    setBannerError(null);
    onChangeItems(items.map((item) => (item.id === id ? { ...item, ...patch, saveError: null } : item)));
  };

  // 결제수단 조회보다 먼저 누른 행도 기억하고, 조회가 끝나면 최신 초안으로 편집창을 연다.
  const selectedExpense = expenseSelection && items.find((item) => item.id === expenseSelection.itemId && !item.saved && !item.skippedAtSave);
  const editingExpense = useMemo(() => {
    if (!selectedExpense || !expenseContext) return null;
    return { itemId: selectedExpense.id, draft: expenseSelection?.draft ?? toExpenseDraftFromAiItem(selectedExpense, { ...expenseContext, memberNamesById }) };
  }, [selectedExpense, expenseSelection, expenseContext, memberNamesById]);

  const openDraft = (item: AiDraftReviewItem) => {
    if (item.recurring) {
      if (rulesReady) setEditingRule({ item });
    } else if (item.kind === 'expense') {
      setEditingExpense({ itemId: item.id });
      if (expenseContextQuery.isError) void expenseContextQuery.refetch();
    } else if (incomeContext)
      setEditingIncome({ itemId: item.id, draft: toIncomeDraftFromAiItem(item.incomeDraft?.existing ? { ...item, incomeDraft: undefined } : item, incomeContext.taxRecordingEnabled) });
  };
  const handleSave = async () => {
    if (saving) return;
    if (needsReview.length > 0 && (!ready.length || hasRules || hasIncomes)) {
      const reasons = needsReview.slice(0, 5).map((item) => {
        const label = item.title.trim() || '제목 없음';
        const fields = getDraftMissingFields(item)
          .map((key) => MISSING_REASON_LABELS[key] ?? key)
          .join(', ');
        return `[${label}] ${fields}`;
      });
      if (needsReview.length > 5) {
        reasons.push(`외 ${needsReview.length - 5}건의 확인 필요 항목이 더 있어요.`);
      }
      await showValidationAlert(reasons, '확인 필요한 항목이 있어 저장할 수 없어요');
      return;
    }
    if (ready.length === 0) return;

    const editIds = ready.map(editTarget).filter(Boolean);
    if (new Set(editIds).size !== editIds.length) {
      setBannerError('같은 기존 내역을 여러 번 수정할 수 없어요. 해당 내역에 적용할 초안을 하나만 선택해 주세요.');
      return;
    }
    const states = assetStatesQuery.data ?? {};
    const entries = incomeBalanceItems(ready, states, incomeContext?.depositAccounts ?? [], settings, months);
    if (entries.length) {
      setReflection({ entries, states, targets: ready });
      return;
    }
    await saveTargets(ready);
  };
  const saveTargets = async (targets: AiDraftReviewItem[], selectedIds: string[] = [], states: AssetStates = {}) => {
    if (saving) return;
    setSaving(true);
    setSavedCount(0);
    setBannerError(null);

    let nextItems = single ? [...targets] : [...items];
    let savedAnyExpense = false;
    let savedAnyIncome = false;
    let savedRule = false;
    const affectedMonthsByKey = new Map<string, AffectedMonthIncomeSummaryDto>();
    let lastIncomeBudgetMonth = '';
    const versions = new Map<string, string>();
    let failedCount = 0;

    const bulk: { id: string; input: CreateExpenseRequest }[] = [];
    for (const target of targets) {
      try {
        const reflect = selectedIds.includes(target.id);
        const accountVersion = (id?: string | null) => (id && reflect ? (versions.get(id) ?? states[id]?.version) : undefined);
        if (target.recurring) {
          const submission = target.recurringReview;
          if (!submission) throw new Error('고정 거래 정보를 확인해 주세요.');
          const result = await saveRecurringRuleRequest(ledgerId, target.kind, { ...submission, balanceAccountVersion: accountVersion(submission.payload.assetId) });
          if (result.adjustedAccount) {
            versions.set(result.adjustedAccount.id, result.adjustedAccount.version);
            void updateAssetState(queryClient, ledgerId, result.adjustedAccount);
          }
          savedRule = true;
          if (submission.applyToExistingMonths) savedAnyIncome = true;
        } else if (target.kind === 'expense') {
          if (target.updatedOccurrenceId || target.expenseUpdate || target.expenseDraft?.mode === 'edit') {
            const id = target.updatedOccurrenceId;
            if (!id || !target.expenseUpdate || target.expenseDraft?.id !== id || target.expenseDraft.version !== target.expenseUpdate.version) throw new Error('수정할 지출을 다시 확인해 주세요.');
            const result = await updateExpenseRequest(ledgerId, id, target.expenseUpdate);
            for (const account of result.adjustedAccounts) void updateAssetState(queryClient, ledgerId, account);
          } else {
            let payload: CreateExpenseRequest;
            if (target.expenseDraft) {
              if (!paymentMethods.length) throw new Error('결제수단이 필요해요.');
              payload = toExpenseMutationPayload(target.expenseDraft, paymentMethods, [], []) as CreateExpenseRequest;
            } else {
              if (target.recoveries?.length || target.installmentRound || target.installmentMonths) throw new Error('할부·정산 정보를 검토해 주세요.');
              if (target.cardId && target.hasPerformanceCondition !== false && target.includeInCardPerformance == null) throw new Error('카드 실적 포함 여부를 선택해 주세요.');
              const amountStr = String(target.amount!);
              const budgetMonth = target.date.slice(0, 7);
              const taxFacts = toTaxFactsPayload(toExpenseTaxInfoFromAi(target.taxInfo));
              payload = {
                cardId: target.cardId ?? null,
                assetId: target.cardId ? null : (target.assetId ?? null),
                userMemberId: target.memberId!,
                transactionDate: target.date,
                budgetMonth,
                merchant: target.title.trim(),
                memo: target.memo?.trim() || null,
                approvedAmount: amountStr,
                cardDiscount: String(target.cardDiscount ?? 0),
                ...toPrepaidPayload(target),
                cardPoints: target.cardId && target.cardPoints != null ? String(target.cardPoints) : null,
                paymentPlan: 'lump_sum',
                status: target.status === 'paid' || target.status === 'pending' || target.status === 'needs_preparation' ? target.status : 'paid',
                includeInCardPerformance: target.includeInCardPerformance === true,
                discountPerformanceRule: target.cardDiscount && target.includeInCardPerformance === false ? 'excluded' : (target.discountPerformanceRule ?? null),
                sourceKind: 'payment_assist',
                splits: target.splits?.length
                  ? target.splits.map((split, index) => ({
                      categoryId: split.categoryId!,
                      grossAmount: String(split.amount),
                      discountAmount: String(split.discount),
                      feeAmount: '0',
                      ...(index === 0 && taxFacts ? { taxFacts } : {})
                    }))
                  : [{ categoryId: target.categoryId!, grossAmount: amountStr, discountAmount: String(target.cardDiscount ?? 0), feeAmount: '0', ...(taxFacts ? { taxFacts } : {}) }],
                recoveries: []
              };
            }
            if (importMode && !single && !payload.recoveries.length && !payload.balanceReflections?.length && !('adjustmentReflections' in payload) && !payload.sourceRuleId) {
              bulk.push({ id: target.id, input: payload });
              continue;
            }
            await createExpenseRequest(ledgerId, payload);
          }
          savedAnyExpense = true;
        } else {
          const { payments, deductions } = target.incomeDraft ?? incomeLines(target);
          const payload: CreateIncomeRequest = target.incomePayload ?? {
            ownerMemberId: target.memberId!,
            assetId: target.assetId!,
            incomeType: target.incomeType ?? 'other_income',
            title: target.title.trim(),
            payer: target.payer?.trim() || null,
            paymentDate: target.date,
            budgetMonth: target.date.slice(0, 7),
            attributionMonth: target.date.slice(0, 7),
            status: target.status === 'pending' ? 'pending' : 'received',
            items: toIncomeItemInputs(payments, deductions)
          };
          const draft = target.incomeDraft;
          const reverting = draft?.existingStatus === 'received' && payload.status === 'pending';
          const switching = draft?.existingStatus === 'received' && payload.status === 'received' && target.previousAccountId !== payload.assetId;
          const version = accountVersion(reverting ? target.previousAccountId : payload.assetId);
          const priorVersion = switching ? accountVersion(target.previousAccountId) : undefined;
          const input = single ? payload : { ...payload, reflectAccountBalance: version ? true : undefined, balanceAccountVersion: version, previousBalanceAccountVersion: priorVersion };
          if (draft?.existing && (!draft.id || !draft.version || !target.incomePayload)) throw new Error('수정할 수입을 다시 확인해 주세요.');
          const result = draft?.existing ? await updateIncomeRequest(ledgerId, draft.id!, { ...input, version: draft.version! }) : await createIncomeRequest(ledgerId, input);
          for (const summary of result.affectedMonths ?? []) affectedMonthsByKey.set(summary.month, summary);
          lastIncomeBudgetMonth = payload.budgetMonth;
          if (result.adjustedAccount) {
            versions.set(result.adjustedAccount.id, result.adjustedAccount.version);
            // 입금 계좌 변경 시 서버가 양쪽 버전을 한 번씩 증가시키고 새 계좌만 반환한다.
            if (priorVersion && target.previousAccountId) versions.set(target.previousAccountId, String(BigInt(priorVersion) + BigInt(1)));
            void updateAssetState(queryClient, ledgerId, result.adjustedAccount);
          }
          savedAnyIncome = true;
        }

        nextItems = nextItems.map((item) => (item.id === target.id ? { ...item, saved: true, selected: false, saveError: null } : item));
      } catch (error) {
        failedCount += 1;
        if (axios.isAxiosError(error) && error.response?.status === 409) {
          void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(ledgerId) });
          if (target.recurring) void queryClient.invalidateQueries({ queryKey: ledgerSettingsQueryOptions(ledgerId).queryKey });
          else if (target.kind === 'income') void queryClient.invalidateQueries({ queryKey: ledgerIncomesQueryKey(ledgerId) });
        }
        const serverMessage = axios.isAxiosError<{ message?: unknown }>(error) ? error.response?.data?.message : undefined;
        const message = typeof serverMessage === 'string' ? serverMessage : undefined;
        nextItems = nextItems.map((item) => (item.id === target.id ? { ...item, saveError: message ?? '저장에 실패했어요. 항목을 눌러 확인해 주세요.' } : item));
      }
    }

    // 각 묶음은 한 트랜잭션이다. 응답이 유실돼도 같은 초안 ID로 재요청한다.
    while (bulk.length) {
      const group: typeof bulk = [];
      let rounds = 0;
      let bytes = 0;
      while (bulk.length && group.length < 50) {
        const item = bulk[0]!;
        rounds += item.input.installmentMonths ?? 1;
        bytes += new TextEncoder().encode(JSON.stringify(item)).length;
        if (group.length && (rounds > 1000 || bytes > 90000)) break;
        group.push(item);
        bulk.shift();
      }
      const ids = new Set(group.map((r) => r.id));
      try {
        await importExpensesRequest(ledgerId, group);
        nextItems = nextItems.map((item) => (ids.has(item.id) ? { ...item, saved: true, selected: false, saveError: null } : item));
        savedAnyExpense = true;
        setSavedCount((count) => count + group.length);
        if (bulk.length) onChangeItems(nextItems);
      } catch (error) {
        const reason = axios.isAxiosError<{ message?: string }>(error) ? error.response?.data?.message : undefined;
        failedCount += group.length;
        nextItems = nextItems.map((item) => (ids.has(item.id) ? { ...item, saveError: reason ?? '저장되지 않은 묶음이에요. 다시 시도해 주세요.' } : item));
      }
    }
    if (savedRule || savedAnyExpense || savedAnyIncome) {
      nextItems = nextItems.map((item) => (!item.selected && !item.saved ? { ...item, skippedAtSave: true } : item));
    }
    if (savedRule) await queryClient.invalidateQueries({ queryKey: ledgerSettingsQueryOptions(ledgerId).queryKey });
    if (savedAnyExpense) {
      await invalidateExpenseRelatedQueries(queryClient, ledgerId);
    }
    if (savedAnyIncome) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ledgerIncomesQueryKey(ledgerId) }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] }),
        queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(ledgerId) }),
        queryClient.invalidateQueries({ queryKey: assetsOverviewQueryKey(ledgerId) })
      ]);
    }

    setSaving(false);
    setReflection(null);
    onChangeItems(nextItems);

    if (affectedMonthsByKey.size > 0 && onIncomeBudgetChanged) {
      onIncomeBudgetChanged(Array.from(affectedMonthsByKey.values()), lastIncomeBudgetMonth, incomeContext?.role ?? 'member');
    }

    if (failedCount > 0) {
      if (single) {
        onClose();
        await showValidationAlert([nextItems[0]?.saveError ?? '저장에 실패했어요.']);
        return;
      }
      setBannerError(`${failedCount}건 저장에 실패했어요. 실패한 항목을 눌러 수정한 뒤 다시 저장해 주세요.`);
    }
  };

  const renderGroupCards = (rows: AiDraftReviewItem[]) => (
    <ul className="space-y-2.5">
      {rows.slice(0, visibleRows).map((row) => {
        const missing = !row.selected ? [] : getDraftMissingFields(row);
        const isExpense = row.kind === 'expense';
        const discount = isExpense ? (row.cardDiscount ?? 0) : 0;
        const incomeForm = row.incomeDraft ?? row.recurringReview?.form ?? (row.incomeItems?.length ? incomeLines(row) : undefined);
        const lines = row.kind === 'income' ? (incomeForm ? [...incomeForm.payments, ...incomeForm.deductions].filter((line) => line.amount != null) : row.incomeItems) : undefined;
        const showPerformance = isExpense && row.cardId && row.hasPerformanceCondition !== false;
        const included = row.expenseDraft?.includeInCardPerformance ?? row.includeInCardPerformance;

        const splitCategoryNames =
          isExpense && row.expenseDraft
            ? [...new Set(row.expenseDraft.splits.map((s) => categoryNameById.get(s.categoryId)).filter((n): n is string => Boolean(n)))]
            : row.splits?.length
              ? row.splits.flatMap((split) => (split.categoryName ? [split.categoryName] : []))
              : row.categoryName
                ? [row.categoryName]
                : [];

        const status = row.recurring ? (
          missing.length ? null : (
            <Badge variant="neutral">{row.recurringReview?.existing?.status === 'paused' ? '중지 유지' : row.recurringReview?.applyToExistingMonths ? '기존 월에도 추가' : '신규 월부터'}</Badge>
          )
        ) : !isExpense ? (
          <Badge variant={row.status === 'received' ? 'positive' : 'wine'}>{INCOME_STATUS_LABELS[row.status === 'pending' ? 'pending' : 'received']}</Badge>
        ) : missing.includes('performance') || missing.includes('discount') ? (
          <Badge variant="destructive">{missing.includes('performance') ? '실적 포함 여부' : '할인 실적 선택'}</Badge>
        ) : showPerformance && included != null ? (
          <Badge variant={included ? 'positive' : 'neutral'} size="sm">
            {included ? '실적 포함' : '실적 제외'}
          </Badge>
        ) : null;

        return (
          <li key={row.id} className={reviewRowClassName(!row.selected, missing.length > 0)}>
            <Switch
              aria-label={`${row.title || '초안'} 적용`}
              checked={row.selected}
              disabled={saving}
              onCheckedChange={(checked) => updateItem(row.id, { selected: checked, ...(checked && row.duplicateDecision === 'exclude' ? { duplicateDecision: null } : {}) })}
              wrapperClassName="absolute left-1.5 top-0.5 z-10"
              className="relative h-[18px] w-[30px] after:absolute after:inset-x-[-8px] after:inset-y-[-14px] [&>span]:size-3 [&>span[data-state=checked]]:translate-x-3"
            />
            <TransactionMobileRow
              buttonClassName={cn('py-3 [&>div:first-child]:min-h-6 [&>div:first-child]:pl-9', !row.selected && 'opacity-60')}
              onClick={() => {
                if (saving) return;
                if (row.duplicateCandidates?.length) setComparing(row);
                else openDraft(row);
              }}
              date={
                missing.includes('day') ? (
                  <Badge variant="destructive">예정일 확인</Badge>
                ) : (
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    {row.recurring ? dayLabel(row.recurring.day) : [formatMonthDay(row.date), row.approvalTime].filter(Boolean).join(' ')}
                  </span>
                )
              }
              category={
                <span className="flex flex-wrap justify-end gap-1">
                  {isExpense ? (
                    <>
                      {missing.includes('category') ? <Badge variant="destructive">{row.recurring ? '분류 확인' : '분류 선택'}</Badge> : null}
                      {splitCategoryNames.map((catName) => (
                        <Badge key={catName} variant="neutral">
                          {catName}
                        </Badge>
                      ))}
                    </>
                  ) : (
                    <Badge variant="neutral">{INCOME_TYPE_LABELS[row.incomeType ?? 'other_income']}</Badge>
                  )}
                </span>
              }
              content={
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-sm">{row.title || '내역 미입력'}</strong>
                    {missing.includes('recovery') ? <Badge variant="destructive">1/N 정산 {row.recoveries?.length}명 확인</Badge> : null}
                    {missing.includes('installment') ? (
                      <Badge variant="destructive" title={MISSING_REASON_LABELS.installment}>
                        {row.installmentRound
                          ? `${row.installmentRound}/${row.installmentMonths ?? '?'}회차 · ${row.installmentPrincipal ? formatWon(row.installmentPrincipal) : '원금'} 확인`
                          : '할부 확인'}
                      </Badge>
                    ) : isExpense && row.installmentMonths && row.installmentMonths >= 2 ? (
                      <Badge variant="neutral">
                        {row.expenseDraft?.installmentRound ?? 1}/{row.installmentMonths}회차
                      </Badge>
                    ) : null}
                  </span>
                  {row.recurring?.monthOffset ? <span className="text-xs text-muted-foreground">익월 예산</span> : null}
                  {row.memo ? <span className="truncate text-xs text-muted-foreground">{row.memo}</span> : null}
                  {!isExpense && row.payer ? <span className="truncate text-xs text-muted-foreground">{row.payer}</span> : null}
                </span>
              }
              amount={
                <span className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
                  {row.amount !== null && (row.amount > 0 || (Boolean(row.recurring) && isExpense && row.amount === 0)) ? (
                    <strong className={isExpense ? 'text-sm text-expense' : 'text-sm text-income'}>{formatWon(row.amount - discount)}</strong>
                  ) : null}
                  {isExpense && row.cardPoints != null && row.cardPoints > 0 ? <span className="text-xs text-primary">예상 적립 {row.cardPoints.toLocaleString('ko-KR')}P</span> : null}
                  {missing.includes('amount') ? <Badge variant="destructive">{row.recurring ? (isExpense ? '지출 금액 확인' : '수입 금액 확인') : '금액 확인'}</Badge> : null}
                  {discount > 0 && row.amount !== null && row.amount > 0 ? <span className="shrink-0 text-xs text-muted-foreground tabular-nums">승인 {formatWon(row.amount)}</span> : null}
                </span>
              }
              metadata={
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  {memberNamesById.size > 1 && row.memberId && memberNamesById.has(row.memberId) ? (
                    <>
                      <MemberAvatar ledgerId={ledgerId} memberId={row.memberId} size="xs" variant="avatar" />
                      <span className="shrink-0 whitespace-nowrap">{memberNamesById.get(row.memberId)}</span>
                    </>
                  ) : memberNamesById.size > 1 && row.memberName ? (
                    <span className="shrink-0 whitespace-nowrap">{row.memberName}</span>
                  ) : null}
                  {(row.cardId || row.assetId) && row.paymentMethodName ? <span className="min-w-0 truncate">{row.paymentMethodName}</span> : null}
                  {missing.includes('paymentMethod') ? <Badge variant="destructive">{row.recurring ? '결제 수단 확인' : '결제수단 확인'}</Badge> : null}
                  {row.recurring &&
                    missing
                      .filter((field) => ['payer', 'member', 'performance', 'tax', 'incomeType'].includes(field))
                      .map((field) => (
                        <Badge key={field} variant="destructive">
                          {field === 'payer' ? (isExpense ? '사용처 확인' : '지급처 확인') : MISSING_REASON_LABELS[field]}
                        </Badge>
                      ))}
                  {missing.includes('asset') ? <Badge variant="destructive">입금 계좌 확인</Badge> : null}
                </span>
              }
              status={status}
            />

            {!!lines?.length && (
              <p className="px-3.5 pb-2 text-xs text-muted-foreground">
                {lines.map((line) => (line.itemType === 'deduction' ? '공제 ' : '지급 ') + line.label + ' ' + formatWon(line.amount ?? 0)).join(' · ')}
              </p>
            )}
            {missing.includes('statement') && <p className="px-3.5 pb-2 text-xs font-medium text-warning">{row.reviewNote}</p>}
            <div className="flex flex-wrap items-center gap-1 border-t border-border/60 bg-background/40 px-3.5 py-2 empty:hidden">
              {!row.selected && row.userExcluded ? <Badge variant="neutral">요청으로 제외</Badge> : null}
              {!row.selected && !row.userExcluded && row.autoExcluded ? <Badge variant="neutral">중복 자동 제외</Badge> : null}
              {!row.autoExcluded && row.duplicateDecision === 'exclude' ? <Badge variant="neutral">중복 제외</Badge> : null}
              {missing.includes('duplicate') ? <Badge variant="wine">중복 의심</Badge> : null}
              {row.selected && editTarget(row) ? <Badge variant="positive">기존 {draftLabel(row)} 수정 예정</Badge> : null}
              {row.saveError ? <Badge variant="destructive">{row.saveError}</Badge> : null}
            </div>
          </li>
        );
      })}
      {rows.length > visibleRows && (
        <li>
          <Button type="button" variant="outline" size="sm" onClick={() => setVisibleRows((n) => n + 50)}>
            다음 {Math.min(50, rows.length - visibleRows)}건 보기
          </Button>
        </li>
      )}
    </ul>
  );

  const editingIncome =
    incomeEditor ??
    (single?.kind === 'income' && !single.recurring && !comparing && incomeContext ? { itemId: single.id, draft: toIncomeDraftFromAiItem(single, incomeContext.taxRecordingEnabled) } : null);
  const savedExpense = (payload: CreateExpenseRequest | UpdateExpenseRequest, updatedOccurrenceId?: string) => {
    if (!single) return;
    updateItem(single.id, {
      saved: true,
      selected: false,
      updatedOccurrenceId,
      title: payload.merchant,
      date: payload.transactionDate,
      amount: Number(payload.approvedAmount),
      cardDiscount: Number(payload.cardDiscount),
      cardPoints: payload.cardPoints == null ? null : Number(payload.cardPoints)
    });
  };
  const editingIncomeItem = items.find((i) => i.id === editingIncome?.itemId);
  const comparisonActions =
    comparing && comparing.duplicateCandidates?.length
      ? {
          ledgerId,
          item: comparing,
          progress,
          renderSecondaryActions,
          candidates: comparing.duplicateCandidates,
          memberNamesById,
          onClose: () => (single ? onClose() : setComparing(null)),
          onExclude: () => {
            updateItem(comparing.id, { selected: false, duplicateDecision: 'exclude' });
            if (single) onClose();
            setComparing(null);
          },
          onCreate: () => {
            if (!single || comparing.recurring) openDraft(comparing);
            setComparing(null);
          }
        }
      : null;

  return (
    <>
      {reflection && (
        <BalanceReflectionDialog
          items={reflection.entries}
          showCombinedSummary
          description="계좌 잔액에 반영할 수입을 선택해 주세요. 기존 입금을 취소하면 해당 금액이 차감돼요."
          saving={saving}
          onClose={() => setReflection(null)}
          onConfirm={(ids) => void saveTargets(reflection.targets, ids, reflection.states)}
        />
      )}
      {single && !comparing && (single.recurring ? !rulesReady : single.kind === 'expense' ? !expenseContext || !assetStatesQuery.data : !incomeContext || assetStatesQuery.isPending) && (
        <ResponsiveOverlay
          open
          onOpenChange={(next) => {
            if (!next) onClose();
          }}
        >
          <ResponsiveOverlayContent aria-describedby={undefined}>
            <ResponsiveOverlayHeader>
              <ResponsiveOverlayTitle>
                {settingsQuery.isError || monthsQuery.isError || expenseContextQuery.isError || incomeContextQuery.isError || assetStatesQuery.isError
                  ? '입력 정보를 불러오지 못했어요. 다시 열어 주세요.'
                  : '입력 정보를 불러오고 있어요.'}
              </ResponsiveOverlayTitle>
            </ResponsiveOverlayHeader>
            <ResponsiveOverlayFooter>
              <AiDraftActions saving={saving} onClose={onClose} onSkip={skipStep} />
            </ResponsiveOverlayFooter>
          </ResponsiveOverlayContent>
        </ResponsiveOverlay>
      )}
      {single?.kind === 'expense' && !single.recurring && !comparing && expenseContext && assetStatesQuery.data && (
        <SingleExpense
          renderSecondaryActions={renderSecondaryActions}
          progress={progress}
          ledgerId={ledgerId}
          item={single}
          context={expenseContext}
          assets={assetStatesQuery.data}
          memberNamesById={memberNamesById}
          onClose={onClose}
          onSaved={savedExpense}
        />
      )}
      {!single && (
        <ResponsiveOverlay open={open} onOpenChange={(nextOpen) => (!nextOpen && !saving ? onClose() : undefined)}>
          <ResponsiveOverlayContent size="lg" aria-describedby={undefined}>
            <ResponsiveOverlayHeader>
              <ResponsiveOverlayTitle>{modalTitle}</ResponsiveOverlayTitle>
              {progress}
            </ResponsiveOverlayHeader>
            <ResponsiveOverlayBody>
              <p className="text-xs text-muted-foreground">
                전체 {reviewItems.length}건 · 적용 {ready.length + needsReview.length}건 · 적용 안 함 {excluded.length}건
              </p>
              {hasRules && !rulesReady && (
                <NoticeBox>{settingsQuery.isError || monthsQuery.isError ? '고정 거래 설정과 생성월을 불러오지 못했어요. 다시 열어 주세요.' : '고정 거래 설정과 생성월을 확인하고 있어요.'}</NoticeBox>
              )}
              {selectedExpense && !expenseContext && <NoticeBox>{expenseContextQuery.isError ? '결제수단을 불러오지 못했어요. 거래를 다시 눌러 주세요.' : '결제수단을 불러오고 있어요.'}</NoticeBox>}
              {bannerError ? (
                <NoticeBox variant="error" className="mt-2">
                  {bannerError}
                </NoticeBox>
              ) : null}
              <Accordion type="multiple" defaultValue={['needs-review', 'ready']} className="mt-3 space-y-0">
                {needsReview.length > 0 ? (
                  <AccordionItem value="needs-review" className="rounded-xl border border-warning/50 bg-warning-tint/10 px-3">
                    <AccordionTrigger className="py-3 font-semibold text-warning hover:no-underline focus-visible:ring-0 focus-visible:bg-muted/60">확인 필요 {needsReview.length}건</AccordionTrigger>
                    <AccordionContent>
                      {suspected.length > 0 && (
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-muted-foreground">중복 의심 {suspected.length}건 · 눌러서 기존 내역과 비교</p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={saving}
                            onClick={() => {
                              setBannerError(null);
                              onChangeItems(items.map((item) => (suspected.some((row) => row.id === item.id) ? { ...item, selected: false, duplicateDecision: 'exclude', saveError: null } : item)));
                            }}
                          >
                            중복 의심 일괄 제외
                          </Button>
                        </div>
                      )}
                      {renderGroupCards([...suspected, ...incomplete])}
                    </AccordionContent>
                  </AccordionItem>
                ) : null}
                {ready.length > 0 ? (
                  <>
                    {needsReview.length > 0 && <div aria-hidden="true" className="my-4 border-t border-border" />}
                    <AccordionItem value="ready" className={cn('rounded-xl border border-positive/50 bg-positive-tint/10 px-3')}>
                      <AccordionTrigger className="py-3 font-semibold text-positive hover:no-underline focus-visible:ring-0 focus-visible:bg-muted/60">저장 가능 {ready.length}건</AccordionTrigger>
                      <AccordionContent>{renderGroupCards(ready)}</AccordionContent>
                    </AccordionItem>
                  </>
                ) : null}
                {excluded.length > 0 ? (
                  <>
                    {(needsReview.length > 0 || ready.length > 0) && <div aria-hidden="true" className="my-4 border-t border-border" />}
                    <AccordionItem value="excluded" className={cn('rounded-xl border border-border bg-muted/30 px-3')}>
                      <AccordionTrigger className="py-3 font-semibold text-muted-foreground hover:no-underline focus-visible:ring-0 focus-visible:bg-muted/60">
                        적용 안 함 {excluded.length}건
                      </AccordionTrigger>
                      <AccordionContent>
                        {duplicateExcluded.length > 0 && <p className="mb-2 text-xs text-muted-foreground">중복 제외 {duplicateExcluded.length}건 포함</p>}
                        {renderGroupCards(excluded)}
                      </AccordionContent>
                    </AccordionItem>
                  </>
                ) : null}
              </Accordion>
            </ResponsiveOverlayBody>
            <ResponsiveOverlayFooter>
              <AiDraftActions saving={saving} onClose={onClose} onSkip={skipStep} />
              <Button
                disabled={
                  saving ||
                  (Boolean(selectedExpense) && !expenseContext) ||
                  (hasIncomes && incomeContextQuery.isPending) ||
                  (needsAssets && assetStatesQuery.isFetching) ||
                  (hasRules && !rulesReady) ||
                  (needsReview.length === 0 && ready.length === 0) ||
                  (ready.some((item) => item.expenseDraft?.mode === 'create') && !paymentMethods.length)
                }
                onClick={() => void handleSave()}
              >
                {saving ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
                {saving && savedCount ? `${savedCount}건 저장 완료` : !hasRules && !hasIncomes && needsReview.length && ready.length ? `저장 가능 ${ready.length}건만 저장` : '저장'}
              </Button>
            </ResponsiveOverlayFooter>
          </ResponsiveOverlayContent>
        </ResponsiveOverlay>
      )}

      {editingRule && settings && months && (
        <RecurringRuleDialog
          settings={settings}
          kind={editingRule.item.kind}
          rule={editingRule.rule}
          onClose={single ? onClose : () => setEditingRule(null)}
          review={{
            directSave: !!single,
            renderSecondaryActions,
            content: progress,
            form:
              editingRule.item.recurringReview?.existing?.id === editingRule.rule?.id &&
              editingRule.item.recurringReview?.existing?.version === editingRule.rule?.version &&
              editingRule.item.recurringReview
                ? editingRule.item.recurringReview.form
                : ruleForm(editingRule.item, settings, months, editingRule.rule),
            applyToExistingMonths: editingRule.item.recurringReview?.applyToExistingMonths,
            note: editingRule.rule
              ? `초안 · ${editingRule.item.title} · ${dayLabel(editingRule.item.recurring?.day ?? null)} · ${formatWon(editingRule.item.amount ?? 0)}`
              : editingRule.item.reviewNote,
            onApply: (submission) => {
              updateItem(editingRule.item.id, {
                ...ruleSummary(submission, settings, editingRule.item.kind),
                memberName: memberNamesById.get(submission.form.ownerMemberId) ?? null,
                recurringReview: submission,
                selected: !single,
                saved: !!single,
                duplicateDecision: 'include',
                autoExcluded: false,
                reviewNote: undefined
              });
              setEditingRule(null);
            }
          }}
        />
      )}
      {comparisonActions && comparing ? (
        comparing.recurring || comparing.kind === 'income' ? (
          <AiIncomeOrRuleComparison
            {...comparisonActions}
            rules={settings?.recurringRules}
            onRule={(rule) => {
              setEditingRule({ item: comparing, rule });
              setComparing(null);
            }}
            onIncome={(draft) => {
              setEditingIncome({ itemId: comparing.id, draft });
              setComparing(null);
            }}
          />
        ) : (
          <AiExpenseComparison
            onSaved={single ? savedExpense : undefined}
            {...comparisonActions}
            onApply={(draft, payload) => {
              const categoryId = typeof payload.splits[0]?.categoryId === 'string' ? payload.splits[0].categoryId : null;
              updateItem(comparing.id, {
                selected: true,
                duplicateDecision: 'include',
                autoExcluded: false,
                updatedOccurrenceId: draft.id,
                expenseUpdate: payload,
                includeInCardPerformance: payload.includeInCardPerformance,
                hasPerformanceCondition: paymentMethods.find((method) => method.cardId === payload.cardId)?.hasPerformanceCondition,
                performanceReason: undefined,
                title: payload.merchant,
                date: payload.transactionDate,
                amount: Number(payload.approvedAmount),
                cardDiscount: Number(payload.cardDiscount),
                ...toPrepaidDraft(payload),
                cardPoints: payload.cardPoints == null ? null : Number(payload.cardPoints),
                cardId: payload.cardId ?? null,
                assetId: payload.assetId ?? null,
                installmentMonths: payload.installmentMonths ?? null,
                categoryId,
                categoryName: categoryNameById.get(categoryId ?? '') ?? null,
                status: payload.status,
                memberId: payload.userMemberId,
                memberName: memberNamesById.get(payload.userMemberId) ?? null,
                paymentMethodName: paymentMethods.find((method) => (payload.cardId ? method.cardId === payload.cardId : method.assetId === payload.assetId))?.label ?? null,
                memo: payload.memo ?? null,
                expenseDraft: draft
              });
              setComparing(null);
            }}
          />
        )
      ) : null}
      {editingExpense && expenseContext ? (
        <ExpenseFormOverlay
          submitLabel="적용"
          open
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setEditingExpense(null);
          }}
          ledgerId={ledgerId}
          draft={editingExpense.draft}
          onDraftChange={(nextDraft) => setEditingExpense((prev) => (prev ? { ...prev, draft: nextDraft } : null))}
          cards={expenseContext.cards}
          accounts={expenseContext.accounts}
          categories={expenseContext.categories}
          members={expenseContext.members}
          memberNamesById={memberNamesById}
          taxRecordingEnabled={expenseContext.taxRecordingEnabled}

          onSave={async (savedDraft) => {
            const method = resolvePaymentMethodFromDraft(savedDraft, paymentMethods);
            const firstCategoryId = savedDraft.splits[0]?.categoryId || null;
            const dateIso = formatIsoDate(savedDraft.transactionDate);
            updateItem(editingExpense.itemId, {
              expenseDraft: savedDraft,
              includeInCardPerformance: savedDraft.includeInCardPerformance,
              hasPerformanceCondition: method.hasPerformanceCondition,
              performanceReason: undefined,
              expenseUpdate: savedDraft.mode === 'edit' ? (toExpenseMutationPayload(savedDraft, paymentMethods, [], []) as UpdateExpenseRequest) : undefined,
              updatedOccurrenceId: savedDraft.mode === 'edit' ? savedDraft.id : undefined,
              selected: true,
              duplicateDecision: 'include',
              autoExcluded: false,
              cardDiscount: savedDraft.cardDiscount,
              prepaidAmount: savedDraft.prepaidAmount,
              prepaidReceiptType: savedDraft.prepaidReceiptType,
              prepaidReceiptAmount: savedDraft.prepaidReceiptAmount,
              taxInfo: savedDraft.taxInfo ?? null,
              cardPoints: savedDraft.cardPoints,
              date: dateIso || editingExpense.draft.viewedMonth.year + '-' + String(editingExpense.draft.viewedMonth.month).padStart(2, '0') + '-01',
              title: savedDraft.merchant.trim(),
              amount: getExpenseApprovedAmount(savedDraft),
              categoryId: firstCategoryId,
              categoryName: firstCategoryId ? (categoryNameById.get(firstCategoryId) ?? null) : null,
              cardId: method.cardId,
              assetId: method.assetId,
              paymentMethodName: method.label || null,
              memberId: savedDraft.userMemberId || null,
              memberName: savedDraft.userMemberId ? (memberNamesById.get(savedDraft.userMemberId) ?? null) : null,
              memo: savedDraft.memo.trim() || null,
              status: toPaymentStatusCode(savedDraft.paymentStatus),
              installmentMonths: savedDraft.paymentPlan === 'installment' ? savedDraft.installmentMonths : null
            });
            setEditingExpense(null);
          }}
        />
      ) : null}

      {editingIncome && incomeContext && (!single || !assetStatesQuery.isPending) ? (
        <IncomeEditor
          renderSecondaryActions={renderSecondaryActions}
          fromAssistant
          saving={saving}
          submitLabel={single ? '저장' : '적용'}
          ledgerId={ledgerId}
          initialDraft={editingIncome.draft}
          reviewDraft={
            editingIncome.draft.existing && editingIncomeItem?.incomeDraft?.id === editingIncome.draft.id && editingIncomeItem.incomeDraft.version === editingIncome.draft.version
              ? editingIncomeItem.incomeDraft
              : undefined
          }
          members={incomeContext.members}
          depositAccounts={incomeContext.depositAccounts}
          assetStates={assetStatesQuery.data ?? {}}
          relatedAssets={incomeContext.relatedAssets}
          taxRecordingEnabled={incomeContext.taxRecordingEnabled}
          reviewContent={
            <>
              {progress}
              {editingIncome.draft.existing && editingIncomeItem ? (
                <NoticeBox>
                  초안 · {editingIncomeItem.title} · {editingIncomeItem.date} · {formatWon(editingIncomeItem.amount ?? 0)}
                </NoticeBox>
              ) : (
                editingIncomeItem?.reviewNote
              )}
            </>
          }
          onClose={() => {
            if (single) onClose();
            else setEditingIncome(null);
          }}
          onSave={async (payload, options, draft) => {
            const gross = payload.items.filter((i) => i.itemType === 'payment').reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
            const ded = payload.items.filter((i) => i.itemType === 'deduction').reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
            const accountName = incomeContext.depositAccounts.find((a) => a.id === payload.assetId)?.name ?? null;
            const patch: Partial<AiDraftReviewItem> = {
              incomePayload: {
                ...payload,
                ...(options.reflectAccountBalance
                  ? { reflectAccountBalance: true, balanceAccountVersion: options.balanceAccountVersion, previousBalanceAccountVersion: options.previousBalanceAccountVersion }
                  : {})
              },
              previousAccountId: editingIncome.draft.accountId,
              previousReceivedAmount: editingIncome.draft.existingStatus === 'received' ? sumIncomeLines(editingIncome.draft.payments) - sumIncomeLines(editingIncome.draft.deductions) : 0,
              incomeDraft: draft ?? editingIncome.draft,
              reviewNote: undefined,
              selected: true,
              duplicateDecision: 'include',
              autoExcluded: false,
              date: payload.paymentDate,
              title: payload.title,
              amount: Math.max(0, gross - ded),
              assetId: payload.assetId,
              paymentMethodName: accountName,
              memberId: payload.ownerMemberId,
              memberName: memberNamesById.get(payload.ownerMemberId) ?? null,
              incomeType: payload.incomeType as AiDraftReviewItem['incomeType'],
              status: payload.status,
              payer: payload.payer ?? null
            };
            if (single) {
              await saveTargets([{ ...single, ...patch }]);
              return;
            }
            updateItem(editingIncome.itemId, patch);
            setEditingIncome(null);
          }}
        />
      ) : null}
    </>
  );
};
