'use client';

import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { BudgetEditOverlay } from '../ui/BudgetEditOverlay';

import type { BudgetEditCategoryItem, BudgetEditPeriodTab } from './types';
import { START_MONTH_CHANGED_NOTICE } from './use-ledger-month-period';

import { apiClient } from '@/shared/api';
import { formatWon } from '@/shared/lib';
import type { AffectedMonthIncomeSummaryDto, MonthlySettlementResponseDto, SettlementMonthSaveDto } from '@/shared/types';

const parseMonthKey = (key: string): PeriodMonthValue => ({ year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) });

type BudgetTargetState = {
  period: PeriodMonthValue;
  monthKey: string;
  categories: BudgetEditCategoryItem[];
  hasMonthIncome: boolean;
  budgetIncome: number;
};

/** 수입 변경 후 영향 월의 예산 합계를 확인하고 조정 안내·편집 오버레이를 연다. */
export const useBudgetAdjustment = ({
  activeLedgerId,
  fallbackPeriod,
  fetchHasMonthIncome
}: {
  activeLedgerId: string;
  fallbackPeriod: PeriodMonthValue;
  fetchHasMonthIncome: (ledgerId: string, period: PeriodMonthValue) => Promise<boolean>;
}) => {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [budgetTargets, setBudgetTargets] = useState<BudgetTargetState[]>([]);
  const [activeBudgetKey, setActiveBudgetKey] = useState('');
  const [budgetDraftsByMonth, setBudgetDraftsByMonth] = useState<Record<string, Record<string, number | null | undefined>>>({});
  const [budgetError, setBudgetError] = useState('');
  const [budgetConfirming, setBudgetConfirming] = useState(false);

  const promptBudgetAdjustment = async (affectedMonths: AffectedMonthIncomeSummaryDto[], preferredMonthKey: string, role: string) => {
    if (!activeLedgerId || role === 'member' || affectedMonths.length === 0) return;

    try {
      const targets = await Promise.all(
        affectedMonths.map(async ({ month, netTotal }) => {
          const period = parseMonthKey(month);
          const [{ data }, hasMonthIncome] = await Promise.all([
            apiClient.get<MonthlySettlementResponseDto>(`/ledgers/${activeLedgerId}/settlement/monthly`, { params: { year: period.year, month: period.month } }),
            fetchHasMonthIncome(activeLedgerId, period)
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
            hasMonthIncome,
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

  const saveBudgetsMutation = useMutation({
    mutationFn: async (targets: Array<{ year: number; month: number; budgets: Array<{ categoryId: string; amount: number }> }>) => {
      const results = await Promise.allSettled(targets.map((target) => apiClient.patch<SettlementMonthSaveDto>(`/ledgers/${activeLedgerId}/settlement/monthly/budgets`, target)));
      const firstMonthChanged = results.some((result) => result.status === 'fulfilled' && result.value.data.firstMonthChanged);
      if (firstMonthChanged) toast(START_MONTH_CHANGED_NOTICE);
      if (results.some((result) => result.status === 'fulfilled')) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['ledgers', activeLedgerId, 'settlement'] }),
          queryClient.invalidateQueries({ queryKey: ['ledgers', activeLedgerId, 'incomes'] }),
          queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] })
        ]);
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

  const overlay =
    budgetTargets.length > 0 ? (
      <BudgetEditOverlay
        open
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setBudgetTargets([]);
            setActiveBudgetKey('');
          }
        }}
        year={activeBudgetTarget?.period.year ?? fallbackPeriod.year}
        month={activeBudgetTarget?.period.month ?? fallbackPeriod.month}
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
    ) : null;

  return { promptBudgetAdjustment, overlay };
};
