'use client';

import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ComponentType, type FormEvent } from 'react';

import { assetStatesQueryKey, assetsOverviewQueryKey, updateAssetState } from '@/entities/asset';
import { resolveIncomeKind } from '@/features/ledger-budget';
import {
  IncomeEditor,
  INCOME_CODE_BY_KIND,
  isPastTransactionDate,
  createEmptyIncomeDraft,
  createIncomeRequest,
  deleteIncomeRequest,
  ledgerIncomesQueryKey,
  monthlyIncomesQueryOptions,
  netIncomeRecord,
  toIncomeEditorDraft,
  updateIncomeRequest,
  type IncomeEditorDraft,
  type IncomeEditorProps,
  type IncomeStatusCode
} from '@/features/ledger-income';
import { BudgetEditOverlay, START_MONTH_CHANGED_NOTICE, type BudgetEditCategoryItem, type BudgetEditPeriodTab } from '@/features/settlement-budget';
import { apiClient } from '@/shared/api';
import { formatWon } from '@/shared/lib';
import type { AffectedMonthIncomeSummaryDto, CreateIncomeRequest, IncomeRecordDto, IncomesMonthlyResponseDto, MonthlySettlementResponseDto, SettlementMonthSaveDto } from '@/shared/types';
const formatMonth = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;
const parseMonthKey = (key: string): PeriodMonthValue => ({ year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) });

type BudgetTargetState = {
  period: PeriodMonthValue;
  monthKey: string;
  categories: BudgetEditCategoryItem[];
  hasMonthIncome: boolean;
  budgetIncome: number;
};

/** 수입 내역과 결산 캘린더가 공유하는 편집·잔액 반영·예산 조정 흐름. */
export const useIncomeEditorController = ({
  activeLedgerId,
  periodMonth,
  setPeriodMonth,
  data,
  assetStates,
  fixedIncomeRules,
  createdMonthKeys,
  Editor = IncomeEditor,
  onSaveSuccess
}: {
  activeLedgerId: string;
  periodMonth: PeriodMonthValue;
  setPeriodMonth?: (period: PeriodMonthValue) => void;
  data: IncomesMonthlyResponseDto | undefined;
  assetStates: IncomeEditorProps['assetStates'] | undefined;
  fixedIncomeRules: IncomeEditorProps['fixedIncomeRules'];
  createdMonthKeys: ReadonlySet<string>;
  Editor?: ComponentType<IncomeEditorProps>;
  onSaveSuccess?: (info: { incomeId: string; isEdit: boolean; label: string; netAmount: number; budgetMonth: string }) => void | Promise<void>;
}) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [deleteOnOpen, setDeleteOnOpen] = useState(false);
  const [proposedIncome, setProposedIncome] = useState<IncomeEditorDraft>();
  const [editingDraft, setEditingDraft] = useState<IncomeEditorDraft | null>(null);
  const reviewCompletedRef = useRef<(() => void) | null>(null);

  const [budgetTargets, setBudgetTargets] = useState<BudgetTargetState[]>([]);
  const [activeBudgetKey, setActiveBudgetKey] = useState('');
  const [budgetDraftsByMonth, setBudgetDraftsByMonth] = useState<Record<string, Record<string, number | null | undefined>>>({});
  const [budgetError, setBudgetError] = useState('');
  const [budgetConfirming, setBudgetConfirming] = useState(false);

  const promptBudgetAdjustment = async (affectedMonths: AffectedMonthIncomeSummaryDto[], preferredMonthKey: string, role: string) => {
    if (role === 'member' || affectedMonths.length === 0) return;

    try {
      const targets = await Promise.all(
        affectedMonths.map(async ({ month, netTotal }) => {
          const period = parseMonthKey(month);
          const [{ data }, monthlyIncomes] = await Promise.all([
            apiClient.get<MonthlySettlementResponseDto>(`/ledgers/${activeLedgerId}/settlement/monthly`, { params: { year: period.year, month: period.month } }),
            queryClient.fetchQuery(monthlyIncomesQueryOptions(activeLedgerId, period.year, period.month))
          ]);
          return {
            period,
            monthKey: month,
            categories: data.categories.map((category) => ({
              id: category.id,
              name: category.name,
              budget: category.budget,
              carryOver: category.carryOver,
              spent: category.spent
            })),
            hasMonthIncome: monthlyIncomes.incomes.length > 0,
            budgetIncome: netTotal
          } satisfies BudgetTargetState;
        })
      );
      const mismatchedTargets = targets.filter(({ categories, budgetIncome }) => categories.reduce((total, category) => total + category.budget, 0) !== budgetIncome);
      if (mismatchedTargets.length === 0) return;

      const mismatchText = mismatchedTargets.map(({ period, categories, budgetIncome }) => {
        const budgetTotal = categories.reduce((total, category) => total + category.budget, 0);
        const difference = budgetIncome - budgetTotal;
        const message = difference > 0 ? `예산이 수입보다 ${formatWon(difference)} 적어요.` : `예산이 수입보다 ${formatWon(-difference)} 많아요.`;
        return mismatchedTargets.length > 1 ? `${period.year}년 ${period.month}월 ${message}` : message;
      });
      const description = mismatchText.length === 1 ? `${mismatchText[0]} 바뀐 수입에 맞춰 월 예산을 조정할까요?` : `${mismatchText.join('\n')}\n해당 월 예산을 조정할까요?`;
      const confirmed = await dialog.confirm({
        title: '예산을 변경해 주세요',
        description,
        confirmText: '예산 관리',
        cancelText: '나중에'
      });
      if (!confirmed) return;

      const drafts = Object.fromEntries(mismatchedTargets.map((target) => [target.monthKey, Object.fromEntries(target.categories.map((category) => [category.id, category.budget]))]));
      setBudgetDraftsByMonth(drafts);
      setBudgetError('');
      setBudgetTargets(mismatchedTargets);
      setActiveBudgetKey(mismatchedTargets.some((target) => target.monthKey === preferredMonthKey) ? preferredMonthKey : mismatchedTargets[0]!.monthKey);
    } catch {
      void dialog.alert({ title: '예산 정보를 불러오지 못했어요', description: '결산 화면에서 예산을 수정해 주세요.' });
    }
  };

  const invalidateIncomeAndSettlement = async (ledgerId = activeLedgerId, refreshExpectedIncome = false) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ledgerIncomesQueryKey(ledgerId) }),
      queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'funds', 'confirmations'] }),
      queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] }),
      refreshExpectedIncome ? queryClient.invalidateQueries({ queryKey: assetsOverviewQueryKey(ledgerId) }) : undefined
    ]);
  };

  const saveIncomeMutation = useMutation({
    mutationFn: async ({
      ledgerId,
      payload,
      options
    }: {
      ledgerId: string;
      payload: CreateIncomeRequest;
      options: {
        existing: boolean;
        id: string | null;
        version: string | null;
        previousStatus: IncomeStatusCode;
        reflectAccountBalance?: boolean;
        balanceAccountVersion?: string;
        previousBalanceAccountVersion?: string;
      };
    }) => {
      if (options.existing && options.id && options.version) {
        return updateIncomeRequest(ledgerId, options.id, {
          ...payload,
          version: options.version,
          ...(options.reflectAccountBalance
            ? {
                reflectAccountBalance: true,
                balanceAccountVersion: options.balanceAccountVersion,
                ...(options.previousBalanceAccountVersion ? { previousBalanceAccountVersion: options.previousBalanceAccountVersion } : {})
              }
            : {})
        });
      }
      return createIncomeRequest(ledgerId, {
        ...payload,
        ...(options.reflectAccountBalance ? { reflectAccountBalance: true, balanceAccountVersion: options.balanceAccountVersion } : {})
      });
    },
    onSuccess: async (result, variables) => {
      if (result.adjustedAccount) await updateAssetState(queryClient, variables.ledgerId, result.adjustedAccount);
      if (variables.options.previousBalanceAccountVersion) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(variables.ledgerId) }),
          queryClient.invalidateQueries({ queryKey: assetsOverviewQueryKey(variables.ledgerId) })
        ]);
      }
      const affectsExpectedIncome = variables.payload.status === 'pending' || (variables.options.existing && variables.options.previousStatus === 'pending');
      if (variables.ledgerId !== activeLedgerId) {
        await invalidateIncomeAndSettlement(variables.ledgerId, affectsExpectedIncome);
        return;
      }
      const previousRecord = variables.options.existing ? data?.incomes.find((income) => income.id === variables.options.id) : undefined;
      const nextNetTotal = variables.payload.items.reduce((total, item) => {
        const amount = typeof item.amount === 'string' ? Number(item.amount) : 0;
        return total + (item.itemType === 'payment' ? amount : item.itemType === 'deduction' ? -amount : 0);
      }, 0);
      const takeHomeChanged = !previousRecord || netIncomeRecord(previousRecord) !== nextNetTotal || previousRecord.budgetMonth !== variables.payload.budgetMonth;
      const targetPeriod = parseMonthKey(variables.payload.budgetMonth);
      setEditingDraft(null);
      reviewCompletedRef.current?.();
      reviewCompletedRef.current = null;
      if (formatMonth(periodMonth) !== variables.payload.budgetMonth) {
        setPeriodMonth?.(targetPeriod);
      }
      await invalidateIncomeAndSettlement(variables.ledgerId, affectsExpectedIncome || Boolean(result.adjustedAccount));
      if (onSaveSuccess) {
        const label = variables.payload.payer || variables.payload.title || '수입';
        await onSaveSuccess({
          incomeId: result.id,
          isEdit: Boolean(variables.options.existing),
          label,
          netAmount: nextNetTotal,
          budgetMonth: variables.payload.budgetMonth
        });
      } else {
        toast({ title: variables.options.existing ? '수입을 수정했어요' : '수입을 추가했어요' });
      }

      const role = data?.role ?? 'member';
      if (takeHomeChanged) promptBudgetAdjustment(result.affectedMonths, variables.payload.budgetMonth, role);
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setEditingDraft(null);
        void dialog.alert({ title: '수입 내역이 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 수정해 주세요.' });
        void invalidateIncomeAndSettlement(variables.ledgerId);
        if (variables.options.reflectAccountBalance) void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(variables.ledgerId) });
        return;
      }
      void dialog.alert({ title: '수입을 저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const deleteIncomeMutation = useMutation({
    mutationFn: ({
      id,
      version,
      reflectAccountBalance,
      balanceAccountVersion
    }: {
      id: string;
      version: string;
      month: string;
      status: IncomeStatusCode;
      previousNetTotal: number;
      reflectAccountBalance?: boolean;
      balanceAccountVersion?: string;
    }) => deleteIncomeRequest(activeLedgerId, id, version, { reflectAccountBalance, balanceAccountVersion }),
    onSuccess: async (result, variables) => {
      if (result.adjustedAccount) await updateAssetState(queryClient, activeLedgerId, result.adjustedAccount);
      setEditingDraft(null);
      reviewCompletedRef.current?.();
      reviewCompletedRef.current = null;
      toast({ title: '수입을 삭제했어요' });
      await invalidateIncomeAndSettlement(activeLedgerId, variables.status === 'pending' || Boolean(result.adjustedAccount));

      const role = data?.role ?? 'member';
      if (variables.previousNetTotal !== 0) promptBudgetAdjustment(result.affectedMonths, variables.month, role);
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setEditingDraft(null);
        void dialog.alert({ title: '수입 내역이 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 시도해 주세요.' });
        void invalidateIncomeAndSettlement();
        if (variables.reflectAccountBalance) void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(activeLedgerId) });
        return;
      }
      void dialog.alert({ title: '수입을 삭제하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const saveBudgetsMutation = useMutation({
    mutationFn: async (targets: Array<{ year: number; month: number; budgets: Array<{ categoryId: string; amount: number }> }>) => {
      const results = await Promise.allSettled(targets.map((target) => apiClient.patch<SettlementMonthSaveDto>(`/ledgers/${activeLedgerId}/settlement/monthly/budgets`, target)));
      const firstMonthChanged = results.some((result) => result.status === 'fulfilled' && result.value.data.firstMonthChanged);
      if (firstMonthChanged) toast(START_MONTH_CHANGED_NOTICE);
      if (results.some((result) => result.status === 'fulfilled')) {
        await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledgers', activeLedgerId, 'settlement'] }), queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] })]);
      }
      const failure = results.find((result) => result.status === 'rejected');
      if (failure) throw failure.reason;
      return firstMonthChanged;
    },
    onSuccess: (firstMonthChanged) => {
      setBudgetTargets([]);
      setActiveBudgetKey('');
      if (!firstMonthChanged) toast({ title: '예산을 저장했어요' });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '예산을 저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const handleAddIncome = () => {
    if (!data) return;
    const defaultOwner = data.members.find((m) => m.id === data.myMemberId)?.id ?? data.members[0]?.id ?? '';
    setDeleteOnOpen(false);
    setProposedIncome(undefined);
    setEditingDraft(createEmptyIncomeDraft(formatMonth(periodMonth), defaultOwner, data.taxRecordingEnabled));
  };

  const openEdit = (record: IncomeRecordDto, review?: { deleteOnOpen: boolean; proposed?: IncomeEditorDraft; onCompleted?: () => void }) => {
    reviewCompletedRef.current = review?.onCompleted ?? null;
    setDeleteOnOpen(review?.deleteOnOpen ?? false);
    setProposedIncome(review?.proposed);
    setEditingDraft(toIncomeEditorDraft(record));
  };

  const handleDeleteIncome = async (draft: IncomeEditorDraft, options?: { confirmed?: boolean; reflectAccountBalance?: boolean; balanceAccountVersion?: string }) => {
    if (!draft.id || !draft.version) return;
    const record = data?.incomes.find((item) => item.id === draft.id);
    const label = draft.title.trim() || draft.payer.trim() || '이 수입';
    const notices: string[] = [];
    if (record?.recurring) notices.push('이 달 내역만 삭제되고 고정 수입 설정은 유지돼요.');

    if (!options?.confirmed) {
      const confirmed = await dialog.confirm({
        title: `${label} 내역을 삭제할까요?`,
        description: notices.join('\n'),
        cancelText: '취소',
        confirmText: '삭제',
        variant: 'destructive'
      });
      if (!confirmed) {
        if (deleteOnOpen) setEditingDraft(null);
        return;
      }
    }

    await deleteIncomeMutation.mutateAsync({
      id: draft.id,
      version: draft.version,
      month: draft.month,
      status: draft.existingStatus,
      previousNetTotal: record ? netIncomeRecord(record) : 0,
      ...(options?.reflectAccountBalance ? { reflectAccountBalance: true, balanceAccountVersion: options.balanceAccountVersion } : {})
    });
  };

  const handleApplyFixedIncomes = async (rules: NonNullable<IncomeEditorProps['fixedIncomeRules']>, reflectRuleIds: readonly string[]) => {
    const monthParts = parseMonthKey(formatMonth(periodMonth));
    const budgetMonth = formatMonth(periodMonth);
    const createdRuleIds: string[] = [];
    const balanceVersions = new Map<string, string>();
    for (const rule of rules) {
      const paidMonthDate = new Date(monthParts.year, monthParts.month - 1 - rule.monthOffset, 1);
      const paymentMonth = { year: paidMonthDate.getFullYear(), month: paidMonthDate.getMonth() + 1 };
      const paymentDay = Math.min(rule.day, new Date(paymentMonth.year, paymentMonth.month, 0).getDate());
      const paymentDate = `${paymentMonth.year}-${String(paymentMonth.month).padStart(2, '0')}-${String(paymentDay).padStart(2, '0')}`;
      const previousAttribution = rule.incomeDetails?.attributionMonthRule === 'previous';
      const attributionDate = new Date(paymentMonth.year, paymentMonth.month - (previousAttribution ? 2 : 1), 1);
      const attributionMonth = `${attributionDate.getFullYear()}-${String(attributionDate.getMonth() + 1).padStart(2, '0')}`;
      const status: IncomeStatusCode = isPastTransactionDate(new Date(paymentDate)) ? 'received' : 'pending';
      const assetId = rule.assetId;
      if (!assetId) continue;
      const details = { ...(rule.incomeDetails ?? {}) };
      delete details.attributionMonthRule;
      const reflectAccountBalance = status === 'received' && reflectRuleIds.includes(rule.id);
      if (reflectAccountBalance && !balanceVersions.has(assetId)) balanceVersions.set(assetId, assetStates?.[assetId]?.version ?? '');
      try {
        const result = await createIncomeRequest(activeLedgerId, {
          ownerMemberId: rule.ownerMemberId,
          assetId,
          incomeType: INCOME_CODE_BY_KIND[resolveIncomeKind(rule.incomeType ?? '')],
          title: rule.title || rule.payer || '고정 수입',
          payer: rule.payer,
          paymentDate,
          budgetMonth,
          attributionMonth,
          status,
          sourceRuleId: rule.id,
          ...(reflectAccountBalance ? { reflectAccountBalance: true, balanceAccountVersion: balanceVersions.get(assetId) } : {}),
          ...(Object.keys(details).length > 0 ? { details } : {}),
          items: rule.items.map((item) => ({
            itemType: item.itemType,
            label: item.label,
            amount: item.amount,
            taxClass: item.taxClass === 'taxable' || item.taxClass === 'non_taxable' ? item.taxClass : null,
            templateCode: item.templateCode
          }))
        });
        if (result.adjustedAccount) {
          await updateAssetState(queryClient, activeLedgerId, result.adjustedAccount);
          balanceVersions.set(assetId, result.adjustedAccount.version);
        }
      } catch {
        await invalidateIncomeAndSettlement(activeLedgerId, true);
        if (reflectRuleIds.length > 0) void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(activeLedgerId) });
        void dialog.alert({
          title: '고정 수입을 모두 추가하지 못했어요',
          description: createdRuleIds.length ? `${createdRuleIds.length}개 항목은 저장됐어요. 목록을 새로고침한 뒤 남은 항목을 다시 선택해 주세요.` : '최신 설정을 다시 불러온 뒤 다시 시도해 주세요.'
        });
        setEditingDraft(null);
        return;
      }
      createdRuleIds.push(rule.id);
    }

    setEditingDraft(null);
    toast({ title: `${createdRuleIds.length}개 고정 수입을 추가했어요` });
    await invalidateIncomeAndSettlement(activeLedgerId, true);
  };

  const activeBudgetTarget = budgetTargets.find((target) => target.monthKey === activeBudgetKey) ?? budgetTargets[0] ?? null;
  const activeBudgetMonthKey = activeBudgetTarget?.monthKey ?? '';
  const activeBudgetDraft = activeBudgetMonthKey ? (budgetDraftsByMonth[activeBudgetMonthKey] ?? {}) : {};

  const budgetPeriodTabs: BudgetEditPeriodTab[] = budgetTargets.map((target) => {
    const draft = budgetDraftsByMonth[target.monthKey] ?? {};
    const hasError = target.categories.some((item) => {
      const value = draft[item.id];
      return value == null || !Number.isSafeInteger(value) || (value < 0 && value + item.carryOver - item.spent < 0);
    });
    const draftTotal = hasError ? null : target.categories.reduce((sum, item) => sum + (draft[item.id] ?? 0), 0);
    const isBalanced = !hasError && (!target.hasMonthIncome || draftTotal === target.budgetIncome);
    return {
      key: target.monthKey,
      label: `${target.period.year}.${String(target.period.month).padStart(2, '0')}`,
      isBalanced,
      hasError
    };
  });
  const changedBudgetTargets = budgetTargets.filter((target) => {
    const draft = budgetDraftsByMonth[target.monthKey] ?? {};
    return target.categories.some((item) => draft[item.id] !== item.budget);
  });

  const handleSaveBudget = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!budgetTargets.length) return;

    const mismatchMessages: string[] = [];
    for (const target of budgetTargets) {
      const draft = budgetDraftsByMonth[target.monthKey] ?? {};
      const invalid = target.categories.find((item) => {
        const value = draft[item.id];
        return value == null || !Number.isSafeInteger(value);
      });
      if (invalid) {
        setActiveBudgetKey(target.monthKey);
        setBudgetError(`${invalid.name}: 정수 금액을 입력해 주세요.`);
        return;
      }
    }

    if (changedBudgetTargets.length === 0) return;

    for (const target of changedBudgetTargets) {
      const draft = budgetDraftsByMonth[target.monthKey] ?? {};
      const draftTotal = target.categories.reduce((total, item) => total + (draft[item.id] ?? 0), 0);
      if (target.hasMonthIncome && draftTotal !== target.budgetIncome) {
        const diff = target.budgetIncome - draftTotal;
        const prefix = budgetTargets.length > 1 ? `${target.period.year}년 ${target.period.month}월 ` : '월 ';
        mismatchMessages.push(diff > 0 ? `${prefix}예산이 수입보다 ${formatWon(diff)} 적어요.` : `${prefix}예산이 수입보다 ${formatWon(-diff)} 많아요.`);
      }
    }

    if (mismatchMessages.length > 0) {
      setBudgetConfirming(true);
      let confirmed = false;
      try {
        confirmed = await dialog.confirm({
          title: '이대로 저장할까요?',
          description: mismatchMessages.join('\n'),
          confirmText: '저장',
          cancelText: '취소'
        });
      } finally {
        setBudgetConfirming(false);
      }
      if (!confirmed) return;
    }

    await saveBudgetsMutation.mutateAsync(
      changedBudgetTargets.map((target) => {
        const draft = budgetDraftsByMonth[target.monthKey] ?? {};
        return {
          year: target.period.year,
          month: target.period.month,
          budgets: target.categories.map((item) => ({
            categoryId: item.id,
            amount: draft[item.id] ?? 0
          }))
        };
      })
    );
  };

  const overlays = (
    <>
      {editingDraft && data && assetStates ? (
        <Editor
          key={editingDraft.id ?? 'new-income'}
          ledgerId={activeLedgerId}
          initialDraft={editingDraft}
          confirmDeleteOnOpen={deleteOnOpen}
          reviewDraft={proposedIncome}
          members={data.members}
          depositAccounts={data.depositAccounts}
          assetStates={assetStates}
          relatedAssets={data.relatedAssets}
          recurringIncome={Boolean(data.incomes.find((income) => income.id === editingDraft.id)?.recurring)}
          linkedRecurringRuleId={data.incomes.find((income) => income.id === editingDraft.id)?.sourceRuleId ?? null}
          fixedIncomeRules={fixedIncomeRules}
          appliedFixedIncomeRuleIds={data.incomes.flatMap((income) => (income.sourceRuleId ? [income.sourceRuleId] : []))}
          createdMonthKeys={createdMonthKeys}
          taxRecordingEnabled={data.taxRecordingEnabled}
          saving={saveIncomeMutation.isPending || deleteIncomeMutation.isPending}
          onClose={() => {
            reviewCompletedRef.current = null;
            setEditingDraft(null);
          }}
          onSave={async (payload, options) => {
            await saveIncomeMutation.mutateAsync({ ledgerId: activeLedgerId, payload, options });
            if (options.existing && options.syncToRecurringRule && options.id) {
              const sourceRuleId = data.incomes.find((income) => income.id === options.id)?.sourceRuleId;
              const rule = sourceRuleId ? fixedIncomeRules?.find((item) => item.id === sourceRuleId && item.status !== 'deleted') : undefined;
              if (rule) {
                const items = (payload.items ?? [])
                  .filter((item): item is Record<string, unknown> & { label: string } => typeof item.label === 'string' && item.label.trim().length > 0)
                  .map((item) => ({
                    itemType: item.itemType,
                    label: item.label.trim(),
                    amount: item.amount !== null && item.amount !== undefined ? String(item.amount) : null,
                    taxClass: item.taxClass ?? null,
                    templateCode: item.templateCode ?? null
                  }));
                const details = payload.details ? { ...payload.details } : null;
                if (details) {
                  delete details.serviceStart;
                  delete details.serviceEnd;
                }
                try {
                  await apiClient.patch(`/ledgers/${activeLedgerId}/recurring-rules/${encodeURIComponent(rule.id)}`, {
                    title: payload.title.trim(),
                    payer: payload.payer?.trim() || null,
                    amount: null,
                    ownerMemberId: payload.ownerMemberId,
                    personId: null,
                    assetId: payload.assetId ?? null,
                    fundingAssetId: null,
                    cardId: null,
                    categoryId: null,
                    incomeType: payload.incomeType,
                    day: rule.day,
                    holidayAdjustment: rule.holidayAdjustment ?? 'none',
                    monthOffset: rule.monthOffset,
                    incomeDetails: data.taxRecordingEnabled && details && Object.keys(details).length > 0 ? details : null,
                    items,
                    status: rule.status,
                    version: rule.version
                  });
                  await queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] });
                  toast({ title: '고정 수입 설정에도 반영했어요' });
                } catch {
                  toast({
                    title: '고정 수입 설정을 업데이트하지 못했어요',
                    description: '이 달 내역은 저장됐어요. 고정 수입 화면에서 직접 확인해 주세요.',
                    variant: 'destructive'
                  });
                }
              }
            }
          }}
          onDelete={handleDeleteIncome}
          onApplyFixedIncomes={handleApplyFixedIncomes}
        />
      ) : null}

      <BudgetEditOverlay
        open={budgetTargets.length > 0}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setBudgetTargets([]);
            setActiveBudgetKey('');
          }
        }}
        year={activeBudgetTarget?.period.year ?? periodMonth.year}
        month={activeBudgetTarget?.period.month ?? periodMonth.month}
        title={budgetTargets.length > 1 ? '예산 관리' : undefined}
        description={budgetTargets.length > 1 ? '반영월이 변경된 두 월의 예산을 함께 조정해요.' : undefined}
        periodTabs={budgetTargets.length > 1 ? budgetPeriodTabs : undefined}
        activePeriodKey={activeBudgetMonthKey}
        onSelectPeriod={(nextKey) => {
          setActiveBudgetKey(nextKey);
          setBudgetError('');
        }}
        categories={activeBudgetTarget?.categories ?? []}
        hasMonthIncome={activeBudgetTarget?.hasMonthIncome ?? false}
        budgetIncome={activeBudgetTarget?.budgetIncome ?? 0}
        draft={activeBudgetDraft}
        onDraftChange={(updater) => {
          if (!activeBudgetMonthKey) return;
          setBudgetDraftsByMonth((current) => ({
            ...current,
            [activeBudgetMonthKey]: updater(current[activeBudgetMonthKey] ?? {})
          }));
        }}
        error={budgetError}
        onClearError={() => setBudgetError('')}
        confirming={budgetConfirming || saveBudgetsMutation.isPending}
        canSubmit={changedBudgetTargets.length > 0}
        onSubmit={(event) => void handleSaveBudget(event)}
        onManageCategories={() => {
          setBudgetTargets([]);
          setActiveBudgetKey('');
          router.push('/settings/budget');
        }}
      />
    </>
  );

  return { openCreate: handleAddIncome, openEdit, overlays };
};
