'use client';

import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useEffect, useRef, useState, type ComponentType } from 'react';

import { createExpenseRequest, deleteExpenseRequest, invalidateExpenseRelatedQueries, updateExpenseRequest } from '../api/expenseQueries';
import { ExpenseFormOverlay, type ExpenseFormOverlayProps } from '../ui/ExpenseFormOverlay';

import { buildPaymentMethodOptions, createEmptyExpenseDraft, toExpenseFormDraft, toExpenseMutationPayload } from './calculations';
import { prepareExpenseSaveReflectionPlan, type ExpenseSaveAdjustmentItem, type PendingBalanceSelection } from './expenseSaveReflection';
import { formatMonthKey, type ExpenseFormDraft } from './types';

import { assetStatesQueryKey, updateAssetState, type AssetStates } from '@/entities/asset';
import { apiClient } from '@/shared/api';
import type { CreateExpenseRequest, ExpenseOccurrenceRecordDto, ExpensesMonthlyResponseDto, LedgerSettingsResponseDto, UpdateExpenseRequest } from '@/shared/types';
import { BalanceReflectionDialog, type BalanceReflectionItem } from '@/shared/ui';

type PendingBalanceState = {
  items: BalanceReflectionItem[];
  description?: string;
  resolve: (selected: PendingBalanceSelection | null) => void;
};

export type UseExpenseEditorControllerParams = {
  activeLedgerId: string;
  initialDraft?: ExpenseFormDraft;
  renderSecondaryActions?: ExpenseFormOverlayProps['renderSecondaryActions'];
  initialNotice?: ExpenseFormOverlayProps['reviewContent'];
  periodMonth: PeriodMonthValue;
  expenseMeta: ExpensesMonthlyResponseDto | undefined;
  memberNamesById: Map<string, string>;
  assetStates: AssetStates | undefined;
  fixedExpenseRules: LedgerSettingsResponseDto['recurringRules'][number][];
  appliedFixedExpenseRuleIds: string[];
  createdMonthKeys?: ReadonlySet<string>;
  defaultPaymentPlanOnCreate?: 'lump-sum' | 'installment';
  conflictAlertTitle?: string;
  findPrevRecord: (draft: ExpenseFormDraft) => ExpenseOccurrenceRecordDto | undefined;
  loadAdjustments: (targetPeriod: PeriodMonthValue) => Promise<readonly ExpenseSaveAdjustmentItem[]>;
  invalidateAfterMutation?: (ledgerId: string) => Promise<void>;
  onSaveSuccess?: (info: { occurrenceId: string; isEdit: boolean; payload: CreateExpenseRequest | UpdateExpenseRequest }) => Promise<void> | void;
  onResetEditingContext?: () => void;
  review?: { directSave?: boolean; content: ExpenseFormOverlayProps['reviewContent']; draft?: ExpenseFormDraft; onApply: (draft: ExpenseFormDraft, payload: UpdateExpenseRequest) => void };
  FormOverlayComponent?: ComponentType<ExpenseFormOverlayProps>;
};

/** 지출 내역·할부 현황·납부 관리·1/N 정산 화면이 공유하는 지출 등록/수정/삭제, 고정 지출 적용 및 자산 현황 반영 모달 컨트롤러. */
export const useExpenseEditorController = ({
  activeLedgerId,
  initialDraft,
  initialNotice,
  renderSecondaryActions,
  periodMonth,
  expenseMeta,
  memberNamesById,
  assetStates,
  fixedExpenseRules,
  appliedFixedExpenseRuleIds,
  createdMonthKeys,
  defaultPaymentPlanOnCreate = 'lump-sum',
  conflictAlertTitle = '지출 내역이 변경되었어요',
  findPrevRecord,
  loadAdjustments,
  invalidateAfterMutation,
  onSaveSuccess,
  onResetEditingContext,
  review,
  FormOverlayComponent = ExpenseFormOverlay
}: UseExpenseEditorControllerParams) => {
  const queryClient = useQueryClient();
  const cards = expenseMeta?.cards ?? [];
  const accounts = expenseMeta?.accounts ?? [];
  const categories = expenseMeta?.categories ?? [];
  const members = expenseMeta?.members ?? [];
  const myMemberId = expenseMeta?.myMemberId ?? '';
  const taxRecordingEnabled = expenseMeta?.taxRecordingEnabled ?? false;
  const runInvalidate = invalidateAfterMutation ?? ((ledgerId: string) => invalidateExpenseRelatedQueries(queryClient, ledgerId));
  const [formOpen, setFormOpen] = useState(Boolean(initialDraft));
  const [formDraft, setFormDraft] = useState<ExpenseFormDraft | null>(initialDraft ?? null);
  const [formBaselineDraft, setFormBaselineDraft] = useState<ExpenseFormDraft | undefined>(undefined);
  const [pendingBalance, setPendingBalance] = useState<PendingBalanceState | null>(null);
  const balanceResolverRef = useRef<((selected: PendingBalanceSelection | null) => void) | null>(null);

  // 반영 모달 응답 대기 중 화면을 이탈하면 await 중인 저장 흐름이 영구 대기하지 않도록 null로 취소한다.
  useEffect(
    () => () => {
      balanceResolverRef.current?.(null);
      balanceResolverRef.current = null;
    },
    []
  );

  const resetEditor = () => {
    setFormOpen(false);
    setFormDraft(null);
    setFormBaselineDraft(undefined);
    onResetEditingContext?.();
  };

  const requestBalanceReflection = (items: BalanceReflectionItem[], description?: string) =>
    new Promise<PendingBalanceSelection | null>((resolve) => {
      balanceResolverRef.current?.(null);
      balanceResolverRef.current = resolve;
      setPendingBalance({ items, description, resolve });
    });

  const completeBalanceReflection = (selected: PendingBalanceSelection | null) => {
    const resolve = balanceResolverRef.current;
    balanceResolverRef.current = null;
    setPendingBalance(null);
    resolve?.(selected);
  };

  const saveExpenseMutation = useMutation({
    mutationFn: async ({ ledgerId, occurrenceId, payload }: { ledgerId: string; occurrenceId?: string; payload: CreateExpenseRequest | UpdateExpenseRequest }) => {
      if (occurrenceId && 'version' in payload) {
        return updateExpenseRequest(ledgerId, occurrenceId, payload);
      }
      return createExpenseRequest(ledgerId, payload);
    },
    onSuccess: async (result, variables) => {
      for (const account of result.adjustedAccounts) {
        await updateAssetState(queryClient, variables.ledgerId, account);
      }
      const isEdit = Boolean(variables.occurrenceId);
      await runInvalidate(variables.ledgerId);
      resetEditor();
      if (onSaveSuccess) {
        await onSaveSuccess({ occurrenceId: result.occurrenceId, isEdit, payload: variables.payload });
      } else {
        toast({ title: isEdit ? '지출을 수정했어요' : '지출을 추가했어요' });
      }
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        resetEditor();
        void dialog.alert({ title: conflictAlertTitle, description: '최신 데이터를 다시 불러왔으니 확인 후 다시 수정해 주세요.' });
        void runInvalidate(variables.ledgerId);
        void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(variables.ledgerId) });
        return;
      }
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '지출을 저장하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  const deleteExpenseMutation = useMutation({
    mutationFn: ({ ledgerId, occurrenceId, version }: { ledgerId: string; occurrenceId: string; version: string }) => deleteExpenseRequest(ledgerId, occurrenceId, version),
    onSuccess: async (_result, variables) => {
      await runInvalidate(variables.ledgerId);
      resetEditor();
      toast({ title: '지출을 삭제했어요' });
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        resetEditor();
        void dialog.alert({ title: conflictAlertTitle, description: '최신 데이터를 다시 불러왔으니 확인 후 다시 시도해 주세요.' });
        void runInvalidate(variables.ledgerId);
        return;
      }
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '지출을 삭제하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  const openCreate = () => {
    onResetEditingContext?.();
    const empty = createEmptyExpenseDraft(periodMonth, { cards, accounts, categories, members, memberNamesById }, myMemberId);
    setFormBaselineDraft(undefined);
    setFormDraft(defaultPaymentPlanOnCreate === 'installment' ? { ...empty, paymentPlan: 'installment' } : empty);
    setFormOpen(true);
  };

  const openEdit = (
    record: ExpenseOccurrenceRecordDto,
    viewedPeriod: PeriodMonthValue = periodMonth,
    proposal?: Partial<Pick<ExpenseFormDraft, 'merchant' | 'memo' | 'paymentMethodKey' | 'splits' | 'paymentAmount' | 'cardPoints'>>
  ) => {
    const pending = review?.draft;
    const original = toExpenseFormDraft(record, viewedPeriod);
    const isPending = pending?.id === record.id && pending.version === record.version;
    setFormBaselineDraft(!isPending && proposal ? original : undefined);
    setFormDraft(isPending ? pending : { ...original, ...proposal });
    setFormOpen(true);
  };

  const handleSaveExpense = async (savedDraft: ExpenseFormDraft, saveOptions?: { syncToRecurringRule?: boolean }) => {
    if (!assetStates) return;
    const methods = buildPaymentMethodOptions(cards, accounts, memberNamesById);
    const isEdit = savedDraft.mode === 'edit' && Boolean(savedDraft.id);
    const targetPeriod = formDraft?.viewedMonth ?? periodMonth;
    const prevRecord = isEdit ? findPrevRecord(savedDraft) : undefined;
    const prevDraft = prevRecord ? toExpenseFormDraft(prevRecord, targetPeriod) : undefined;

    const reflectionPlan = await prepareExpenseSaveReflectionPlan({
      prevDraft,
      savedDraft,
      methods,
      accounts,
      assetStates,
      isEdit,
      memberNamesById,
      loadAdjustments: () => loadAdjustments(targetPeriod)
    });

    let effectiveDraft = savedDraft;
    let balanceReflections: Array<{ accountId: string; delta: number; accountVersion: string }> = [];
    let adjustmentReflections: Array<{ assetId: string; sourceAssetId?: string | null; delta: number }> = [];

    if (reflectionPlan) {
      const selected = await requestBalanceReflection(reflectionPlan.items, reflectionPlan.description);
      if (selected === null) return;
      ({ effectiveDraft, balanceReflections, adjustmentReflections } = reflectionPlan.resolveSelection(selected));
    }

    const payload = toExpenseMutationPayload(effectiveDraft, methods, balanceReflections, adjustmentReflections);
    // 다건 검토의 개별 수정은 초안에만 반영한다. 실제 지출과 계좌 잔액은 목록에서 저장할 때 변경한다.
    if (review && !review.directSave) {
      if (isEdit && 'version' in payload) {
        review.onApply(effectiveDraft, payload);
        resetEditor();
      }
      return;
    }
    await saveExpenseMutation.mutateAsync({
      ledgerId: activeLedgerId,
      occurrenceId: isEdit ? savedDraft.id : undefined,
      payload
    });

    if (isEdit && saveOptions?.syncToRecurringRule && savedDraft.sourceRuleId) {
      const rule = fixedExpenseRules.find((item) => item.id === savedDraft.sourceRuleId && item.status !== 'deleted');
      if (rule) {
        const firstSplit = savedDraft.splits[0];
        const cardId = savedDraft.paymentMethodKey.startsWith('card:') ? savedDraft.paymentMethodKey.slice('card:'.length) : null;
        const assetId = savedDraft.paymentMethodKey.startsWith('asset:') ? savedDraft.paymentMethodKey.slice('asset:'.length) : null;
        const methodOwnerId =
          (cardId ? expenseMeta?.cards.find((c) => c.id === cardId)?.ownerMemberId : assetId ? expenseMeta?.accounts.find((a) => a.id === assetId)?.ownerMemberId : undefined) ??
          rule.ownerMemberId;
        const discountVal = savedDraft.cardDiscount !== null && savedDraft.cardDiscount > 0 ? String(savedDraft.cardDiscount) : null;
        const pointsVal = savedDraft.cardPoints !== null && savedDraft.cardPoints > 0 ? String(savedDraft.cardPoints) : null;
        const tax = savedDraft.taxInfo;
        const expenseDetails = tax
          ? {
              ...(tax.taxScope ? { taxScope: tax.taxScope } : {}),
              ...(tax.yearEndTaxType ? { yearEndTaxType: tax.yearEndTaxType } : {}),
              ...(tax.cashReceiptType ? { cashReceiptType: tax.cashReceiptType } : {}),
              ...(typeof tax.isBusinessExpense === 'boolean' ? { isBusinessExpense: tax.isBusinessExpense } : {}),
              ...(tax.businessId ? { businessId: tax.businessId } : {}),
              ...(tax.proofType ? { proofType: tax.proofType } : {}),
              ...(tax.inputVatAmount !== null && tax.inputVatAmount !== undefined && Number.isInteger(tax.inputVatAmount) && tax.inputVatAmount >= 0
                ? { inputVatAmount: String(tax.inputVatAmount) }
                : {})
            }
          : null;
        try {
          await apiClient.patch(`/ledgers/${activeLedgerId}/recurring-rules/${encodeURIComponent(rule.id)}`, {
            title: savedDraft.merchant.trim(),
            payer: rule.payer,
            amount: firstSplit?.amount !== null && firstSplit?.amount !== undefined ? String(firstSplit.amount) : null,
            ownerMemberId: methodOwnerId,
            personId: savedDraft.userMemberId && savedDraft.userMemberId !== methodOwnerId ? savedDraft.userMemberId : null,
            assetId,
            fundingAssetId: assetId ? (rule.fundingAssetId ?? null) : null,
            cardId,
            categoryId: firstSplit?.categoryId || null,
            incomeType: null,
            day: rule.day,
            holidayAdjustment: rule.holidayAdjustment ?? 'none',
            monthOffset: rule.monthOffset,
            discountAmount: discountVal,
            cardPoints: pointsVal,
            performanceIncluded: cardId ? savedDraft.includeInCardPerformance : null,
            discountPerformanceRule: cardId && savedDraft.includeInCardPerformance && discountVal ? (savedDraft.discountPerformanceRule ?? null) : null,
            expenseDetails: expenseMeta?.taxRecordingEnabled && expenseDetails && Object.keys(expenseDetails).length > 0 ? expenseDetails : null,
            status: rule.status,
            version: rule.version
          });
          await queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] });
          toast({ title: '고정 지출 설정에도 반영했어요' });
        } catch {
          toast({
            title: '고정 지출 설정을 업데이트하지 못했어요',
            description: '이 달 내역은 저장됐어요. 고정 지출 화면에서 직접 확인해 주세요.',
            variant: 'destructive'
          });
        }
      }
    }
  };

  const handleDeleteExpense = async (targetDraft: ExpenseFormDraft) => {
    if (!targetDraft.id || !targetDraft.version) return;
    const currentInitialStatus = targetDraft.initialPaymentStatus ?? targetDraft.paymentStatus;
    if (currentInitialStatus !== '납부 준비') {
      await dialog.alert({
        title: '지출 삭제 불가',
        description: `${currentInitialStatus} 상태의 거래는 삭제할 수 없어요. 납부 상태를 납부 준비로 먼저 변경해 저장한 뒤 삭제해 주세요.`
      });
      return;
    }

    const isInstallmentDelete = targetDraft.paymentPlan === 'installment';
    if (isInstallmentDelete) {
      if ((targetDraft.initialInstallmentRound ?? targetDraft.installmentRound ?? 1) > (targetDraft.installmentStartNo ?? 1)) {
        await dialog.alert({ title: '지출 삭제 불가', description: '첫 등록 회차 이후 할부 거래는 삭제할 수 없어요.' });
        return;
      }
      if (targetDraft.hasLockedSiblingRounds) {
        await dialog.alert({ title: '지출 삭제 불가', description: '납부 대기·납부 완료 상태의 다른 회차가 있어 삭제할 수 없어요.' });
        return;
      }
    }

    if (targetDraft.recoveries.some((rec) => (rec.receivedAmount ?? 0) > 0)) {
      await dialog.alert({
        title: '지출 삭제 불가',
        description: '이미 받은 금액이 기록된 지출은 삭제할 수 없어요. 받은 금액을 0원으로 먼저 정정해 주세요.'
      });
      return;
    }

    const label = targetDraft.merchant.trim() || '이 지출';
    const notice = targetDraft.isFixedExpenseGenerated ? '이 달의 고정 지출 1건만 삭제되며 가계부 설정의 고정 지출 설정은 유지돼요.' : undefined;
    const ok = await dialog.confirm({
      title: isInstallmentDelete ? `${label} 할부 전체를 삭제할까요?` : `${label} 내역을 삭제할까요?`,
      description: isInstallmentDelete
        ? '1회차와 함께 등록된 남은 할부 회차도 모두 삭제되며 목록과 생활비·카드 실적 합계에서 제외돼요.'
        : '삭제한 지출 내역은 목록과 이 달 생활비·카드 실적 합계에서 제외돼요.',
      notice,
      cancelText: '취소',
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!ok) return;

    await deleteExpenseMutation.mutateAsync({ ledgerId: activeLedgerId, occurrenceId: targetDraft.id, version: targetDraft.version });
  };

  const handleApplyFixedExpenses = async (rules: readonly LedgerSettingsResponseDto['recurringRules'][number][]) => {
    const budgetMonth = formatMonthKey(periodMonth);
    const maxDay = new Date(periodMonth.year, periodMonth.month, 0).getDate();
    let createdCount = 0;

    for (const rule of rules) {
      const day = Math.min(rule.day, maxDay);
      const transactionDate = `${budgetMonth}-${String(day).padStart(2, '0')}`;
      const approvedAmount = String(Math.max(0, Number(rule.amount ?? '0') || 0));
      const cardDiscount = String(rule.cardId ? Math.max(0, Number(rule.discountAmount ?? '0') || 0) : 0);
      const categoryId = rule.categoryId ?? categories.find((c) => c.status === 'active')?.id ?? categories[0]?.id;
      if (!categoryId || (!rule.cardId && !rule.assetId)) continue;

      const card = rule.cardId ? cards.find((c) => c.id === rule.cardId) : undefined;
      const fundingAssetId = card?.fundingAssetId ?? rule.fundingAssetId ?? rule.assetId;
      const status = fundingAssetId === (card?.paymentAssetId ?? rule.assetId) ? 'pending' : 'needs_preparation';

      try {
        await createExpenseRequest(activeLedgerId, {
          cardId: rule.cardId,
          assetId: rule.cardId ? null : rule.assetId,
          userMemberId: rule.personId ?? rule.ownerMemberId,
          transactionDate,
          budgetMonth,
          merchant: rule.payer || rule.title || '고정 지출',
          memo: rule.title && rule.payer && rule.title !== rule.payer ? rule.title : null,
          approvedAmount,
          cardDiscount,
          discountPerformanceRule: rule.cardId && Number(cardDiscount) > 0 ? (rule.discountPerformanceRule ?? null) : null,
          cardPoints: rule.cardPoints ?? null,
          paymentPlan: 'lump_sum',
          status,
          fundingAssetId,
          includeInCardPerformance: Boolean(rule.cardId && (rule.performanceIncluded ?? true)),
          sourceKind: 'recurring',
          sourceRuleId: rule.id,
          splits: [
            {
              categoryId,
              grossAmount: approvedAmount,
              discountAmount: cardDiscount,
              feeAmount: '0',
              ...(rule.expenseDetails ? { taxFacts: rule.expenseDetails } : {})
            }
          ],
          recoveries: []
        });
        createdCount += 1;
      } catch {
        await runInvalidate(activeLedgerId);
        void dialog.alert({
          title: '고정 지출을 모두 추가하지 못했어요',
          description: createdCount > 0 ? `${createdCount}건은 저장됐어요. 목록을 새로고침한 뒤 남은 항목을 다시 시도해 주세요.` : '설정을 확인한 뒤 다시 시도해 주세요.'
        });
        setFormOpen(false);
        return;
      }
    }

    resetEditor();
    toast({ title: `${createdCount}개 고정 지출을 추가했어요` });
    await runInvalidate(activeLedgerId);
  };

  const overlays = (
    <>
      {formDraft ? (
        <FormOverlayComponent
          open={formOpen}
          onOpenChange={(open) => {
            setFormOpen(open);
            if (!open) onResetEditingContext?.();
          }}
          ledgerId={activeLedgerId}
          draft={formDraft}
          baselineDraft={formBaselineDraft}
          onDraftChange={setFormDraft}
          cards={cards}
          accounts={accounts}
          categories={categories}
          members={members}
          memberNamesById={memberNamesById}
          taxRecordingEnabled={taxRecordingEnabled}
          fixedExpenseRules={fixedExpenseRules}
          appliedFixedExpenseRuleIds={appliedFixedExpenseRuleIds}
          createdMonthKeys={createdMonthKeys}
          saving={saveExpenseMutation.isPending || deleteExpenseMutation.isPending}
          onSave={handleSaveExpense}
          renderSecondaryActions={renderSecondaryActions}
          reviewContent={review?.content ?? initialNotice}
          submitLabel={review && !review.directSave ? '적용' : '저장'}
          onDelete={review ? undefined : handleDeleteExpense}
          onApplyFixedExpenses={review || initialDraft ? undefined : handleApplyFixedExpenses}
        />
      ) : null}
      {pendingBalance ? (
        <BalanceReflectionDialog
          items={pendingBalance.items}
          description={pendingBalance.description}
          confirmVariant="expense"
          confirmLabel={review && !review.directSave ? '적용' : undefined}
          saving={saveExpenseMutation.isPending}
          showCombinedSummary
          onClose={() => completeBalanceReflection(null)}
          onConfirm={(balanceIds, adjustmentIds, accountOverrides) => completeBalanceReflection({ balanceIds, adjustmentIds, accountOverrides })}
        />
      ) : null}
    </>
  );

  return { openCreate, openEdit, confirmDelete: handleDeleteExpense, overlays };
};
