'use client';

import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import { addMonthsToPeriod, fetchMonthlySettlement, getSeoulCurrentPeriod, monthlySettlementQueryKey, toSettlementIncomeEntry, type CategoryBudgetItem } from '../../model/monthly-settlement-data';
import { SettlementOnboardingChecklist } from '../shared/SettlementOnboardingChecklist';
import { SettlementEmptyLedgerShell, SettlementErrorShell, SettlementLoadingShell, SettlementModeTabs, getSettlementOwnerFilters, useSettlementLedgerShell } from '../shared/SettlementShell';

import { MonthlySettlementView } from './MonthlySettlementView';

import { useLedgerMemberProfiles } from '@/entities/ledger';
import { monthlyIncomesQueryOptions } from '@/features/ledger-income';
import {
  BudgetEditOverlay,
  LedgerMonthPicker,
  START_MONTH_CHANGED_NOTICE,
  confirmMonthDeletion,
  deleteLedgerMonth,
  refreshCreatedMonth,
  showMonthDeletionError,
  useLedgerMonthPeriod
} from '@/features/settlement-budget';
import { apiClient } from '@/shared/api';
import { useAssistantReview, formatWon } from '@/shared/lib';
import type { SettlementMonthSaveDto } from '@/shared/types';
import { AppShell } from '@/widgets/app-shell';

const budgetDifferenceSummary = (difference: number) => (difference > 0 ? `월 예산이 수입보다 ${formatWon(difference)} 적어요.` : `월 예산이 수입보다 ${formatWon(-difference)} 많아요.`);

/** 월별 결산 페이지 엔트리 스크린: 가계부·월 선택, 월 생성, 예산 편집 및 구성원·카드사 필터를 조합한다. */
export const MonthlySettlementScreen = ({ initialPeriod }: { initialPeriod?: PeriodMonthValue }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { profile, activeLedgerId, shellLedgers, setSelectedLedgerId } = useSettlementLedgerShell();
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
  const { periodMonth, setPeriodMonth, replacePeriodMonth, handlePeriodChange, getMonthCellStatus, ledgerMonthKeysQuery, isCreatingMonth, isPeriodPickerDisabled } = useLedgerMonthPeriod({
    ledgerId: activeLedgerId,
    initialPeriod
  });

  const [selectedOwners, setSelectedOwners] = useState<Set<string>>(() => new Set());
  const [cardCompanies, setCardCompanies] = useState<Set<string>>(() => new Set());
  const [budgetNatureFilter, setBudgetNatureFilter] = useState<'all' | 'consumption' | 'saving'>('all');

  const [budgetEditOpen, setBudgetEditOpen] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState<Record<string, number | null | undefined>>({});
  const [budgetError, setBudgetError] = useState('');
  const [budgetConfirming, setBudgetConfirming] = useState(false);

  useEffect(() => {
    if (profile.isSuccess && !profile.isFetching && profile.data.ledgers.length === 0) router.replace('/onboarding');
  }, [profile.data?.ledgers.length, profile.isFetching, profile.isSuccess, router]);

  const settlementQuery = useQuery({
    queryKey: monthlySettlementQueryKey(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId),
    queryFn: () => fetchMonthlySettlement(activeLedgerId, periodMonth.year, periodMonth.month)
  });
  const incomesQuery = useQuery({
    ...monthlyIncomesQueryOptions(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });

  const refreshAfterBudgetSave = async (ledgerId: string) => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] }), queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] })]);
  };

  const deleteMonthMutation = useMutation({
    mutationFn: deleteLedgerMonth,
    onSuccess: async (_result, { ledgerId, period }) => {
      setBudgetEditOpen(false);
      const fallback = addMonthsToPeriod(period, -1);
      if (activeLedgerId === ledgerId) {
        replacePeriodMonth(fallback);
      }
      toast({ title: `${period.year}년 ${period.month}월 장부를 삭제했어요` });
      await refreshCreatedMonth(queryClient, ledgerId);
    },
    onError: showMonthDeletionError
  });

  const saveBudgetsMutation = useMutation({
    mutationFn: async ({ ledgerId, period, budgets }: { ledgerId: string; period: PeriodMonthValue; budgets: Array<{ categoryId: string; amount: number }> }) =>
      (await apiClient.patch<SettlementMonthSaveDto>(`/ledgers/${ledgerId}/settlement/monthly/budgets`, { ...period, budgets })).data,
    onSuccess: async ({ firstMonthChanged }, { ledgerId }) => {
      setBudgetEditOpen(false);
      toast(firstMonthChanged ? START_MONTH_CHANGED_NOTICE : { title: '예산을 저장했어요' });
      await refreshAfterBudgetSave(ledgerId);
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '예산을 저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  useAssistantReview(
    settlementQuery.data && incomesQuery.data && memberProfiles.data && ledgerMonthKeysQuery.data ? activeLedgerId : undefined,
    ['monthlyBudget'],
    ({ targetId, after }) => {
      const categories = settlementQuery.data?.categories;
      if (!categories?.some((row) => row.id === targetId)) return;
      setBudgetDraft(Object.fromEntries(categories.map((row) => [row.id, row.id === targetId && after ? Number(after) : row.budget])));
      setBudgetError('');
      setBudgetEditOpen(true);
    },
    { periodMonth, setPeriodMonth }
  );

  const periodControl = <LedgerMonthPicker value={periodMonth} onChange={(val) => void handlePeriodChange(val)} getCellStatus={getMonthCellStatus} disabled={isPeriodPickerDisabled} />;

  if (profile.isPending || (!activeLedgerId && profile.isFetching) || (Boolean(activeLedgerId) && (settlementQuery.isPending || incomesQuery.isPending || memberProfiles.isPending || ledgerMonthKeysQuery.isPending))) {
    return (
      <SettlementLoadingShell
        title="월별 결산"
        mode="monthly"
        ledgers={shellLedgers}
        ledgerId={activeLedgerId}
        onLedgerChange={setSelectedLedgerId}
        periodControl={periodControl}
      />
    );
  }

  if (profile.isError || (Boolean(activeLedgerId) && (settlementQuery.isError || incomesQuery.isError || memberProfiles.isError || ledgerMonthKeysQuery.isError))) {
    return (
      <SettlementErrorShell
        title="월별 결산"
        mode="monthly"
        ledgers={shellLedgers}
        ledgerId={activeLedgerId}
        onLedgerChange={setSelectedLedgerId}
        periodControl={periodControl}
        message="월별 결산을 불러오지 못했어요."
        onRetry={() => {
          if (profile.isError) void profile.refetch();
          else if (settlementQuery.isError) void settlementQuery.refetch();
          else if (incomesQuery.isError) void incomesQuery.refetch();
          else if (ledgerMonthKeysQuery.isError) void ledgerMonthKeysQuery.refetch();
          else void memberProfiles.refetch();
        }}
      />
    );
  }

  if (!activeLedgerId || !settlementQuery.data || !incomesQuery.data || !memberProfiles.data || !ledgerMonthKeysQuery.data) {
    return <SettlementEmptyLedgerShell title="월별 결산" mode="monthly" />;
  }

  const data = settlementQuery.data;
  const members = memberProfiles.data.profiles;
  const settlementOwnerOptions = members.map((member) => member.id);
  const selectedOwnerItems = members.filter((item) => selectedOwners.has(item.id));
  const isAllOwners = selectedOwnerItems.length === 0 || selectedOwnerItems.length === members.length;
  const hasSelectedOwners = !isAllOwners;
  const selectedOwnerIds = new Set(selectedOwnerItems.map((item) => item.id));
  const selectedOwnerLabels = selectedOwnerItems.map((item) => item.name);
  const selectedOwnerSummary = selectedOwnerLabels.length <= 2 ? selectedOwnerLabels.join(', ') : `${selectedOwnerLabels[0]} 외 ${selectedOwnerLabels.length - 1}명`;

  const previousMonth = addMonthsToPeriod(periodMonth, -1);

  const categoryBudgets: CategoryBudgetItem[] = data.categories.map((category) => ({
    ...category,
    filteredSpent: isAllOwners
      ? category.spent
      : Object.entries(category.spentByMemberId)
          .filter(([memberId]) => selectedOwnerIds.has(memberId))
          .reduce((sum, [, amount]) => sum + amount, 0)
  }));

  const totals = categoryBudgets.reduce(
    (acc, item) => ({
      budget: acc.budget + item.budget,
      carryOver: acc.carryOver + item.carryOver,
      spent: acc.spent + item.spent,
      filteredSpent: acc.filteredSpent + item.filteredSpent,
      savingSpent: acc.savingSpent + (item.nature === 'saving' ? item.spent : 0)
    }),
    { budget: 0, carryOver: 0, spent: 0, filteredSpent: 0, savingSpent: 0 }
  );

  const sectionCategoryBudgets = budgetNatureFilter === 'all' ? categoryBudgets : categoryBudgets.filter((item) => item.nature === budgetNatureFilter);

  const budgetIncome = Object.values(data.incomeByMemberId).reduce((total, income) => total + income.net, 0);
  const monthIncomes = incomesQuery.data.incomes.map(toSettlementIncomeEntry);
  const { fixedIncome, variableIncome } = monthIncomes.reduce(
    (acc, income) => {
      const net = income.payments.reduce((total, item) => total + item.amount, 0) - income.deductions.reduce((total, item) => total + item.amount, 0);
      if (income.isFixed) acc.fixedIncome += net;
      else acc.variableIncome += net;
      return acc;
    },
    { fixedIncome: 0, variableIncome: 0 }
  );
  const filteredMonthIncomes = monthIncomes.filter((income) => isAllOwners || selectedOwnerIds.has(income.ownerMemberId));
  const filteredIncomeTotal = Object.entries(data.incomeByMemberId)
    .filter(([memberId]) => isAllOwners || selectedOwnerIds.has(memberId))
    .reduce((total, [, income]) => total + income.net, 0);
  const prevIncomeEntries = Object.entries(data.previousMonthIncomeByMemberId).filter(([memberId]) => isAllOwners || selectedOwnerIds.has(memberId));
  const filteredPrevIncomeTotal = prevIncomeEntries.reduce((sum, [, amount]) => sum + amount, 0);
  const incomeMonthDiff = filteredMonthIncomes.length > 0 && prevIncomeEntries.length > 0 ? filteredIncomeTotal - filteredPrevIncomeTotal : null;

  const filteredPrevExpenseTotal = data.categories
    .filter((cat) => budgetNatureFilter === 'all' || cat.nature === budgetNatureFilter)
    .reduce((sum, cat) => {
      const prevByMember = data.previousMonthExpenseByCategoryAndMember[cat.id] ?? {};
      return (
        sum +
        Object.entries(prevByMember)
          .filter(([memberId]) => isAllOwners || selectedOwnerIds.has(memberId))
          .reduce((s, [, amt]) => s + amt, 0)
      );
    }, 0);

  const ownerCards = data.cards.filter((card) => isAllOwners || selectedOwnerIds.has(card.ownerMemberId));
  const cardCompanyOptions = [...new Set(ownerCards.map((card) => card.issuer).filter(Boolean))];
  const visibleCards = ownerCards.filter((card) => cardCompanies.size === 0 || cardCompanies.has(card.issuer));

  const draftValues = categoryBudgets.map((item) => budgetDraft[item.id]);
  const draftTotal = draftValues.every((value) => value != null && Number.isSafeInteger(value)) ? draftValues.reduce<number>((total, value) => total + (value ?? 0), 0) : null;
  const monthKey = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;

  // 수입이 등록된 월에서 수입 합계와 다른 예산을 저장할 때는 의도된 차액인지 재확인한다.
  const handleSaveBudget = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!categoryBudgets.some((item) => budgetDraft[item.id] !== item.budget)) return;
    const invalid = categoryBudgets.find((item) => {
      const value = budgetDraft[item.id];
      return value == null || !Number.isSafeInteger(value) || value < 0;
    });
    if (invalid) {
      setBudgetError(`${invalid.name}: 0원 이상의 정수 금액을 입력해 주세요.`);
      return;
    }
    if (monthIncomes.length > 0 && draftTotal !== null && draftTotal !== budgetIncome) {
      setBudgetConfirming(true);
      let confirmed = false;
      try {
        confirmed = await dialog.confirm({
          title: '이대로 저장할까요?',
          description: budgetDifferenceSummary(budgetIncome - draftTotal),
          confirmText: '저장',
          cancelText: '취소',
          variant: 'destructive'
        });
      } finally {
        setBudgetConfirming(false);
      }
      if (!confirmed) return;
    }
    saveBudgetsMutation.mutate({
      ledgerId: activeLedgerId,
      period: periodMonth,
      budgets: categoryBudgets.map((item) => ({ categoryId: item.id, amount: budgetDraft[item.id] ?? item.budget }))
    });
  };

  const ownerFilters = getSettlementOwnerFilters(activeLedgerId, settlementOwnerOptions, selectedOwners, (nextOwnerIds) => {
    setSelectedOwners(nextOwnerIds);
    const availableCompanies = new Set(data.cards.filter((card) => nextOwnerIds.size === 0 || nextOwnerIds.has(card.ownerMemberId)).map((card) => card.issuer));
    setCardCompanies((previous) => new Set([...previous].filter((company) => availableCompanies.has(company))));
  });

  const tabs = <SettlementModeTabs mode="monthly" />;
  const settlementActions = (
    <>
      {ownerFilters.desktop}
      {tabs}
    </>
  );

  return (
    <AppShell
      activeNav="settlement"
      title="월별 결산"
      ledgers={shellLedgers}
      ledgerId={activeLedgerId}
      onLedgerChange={(id) => {
        setSelectedLedgerId(id);
        setSelectedOwners(new Set());
        setCardCompanies(new Set());
      }}
      periodControl={periodControl}
      mobileTitleAction={tabs}
      mobileActions={ownerFilters.mobile}
      desktopActions={settlementActions}
    >
      <SettlementOnboardingChecklist ledgerId={activeLedgerId} hasCards={ownerCards.length > 0} onboarding={data.onboarding} />
      <MonthlySettlementView
        ledgerId={activeLedgerId}
        periodMonth={periodMonth}
        previousMonth={previousMonth}
        hasMonthBudgets={data.hasMonthBudgets}
        activeCategoryCount={data.activeCategoryCount}
        hasMonthIncome={monthIncomes.length > 0}
        budgetIncome={budgetIncome}
        fixedIncome={fixedIncome}
        variableIncome={variableIncome}
        categoryBudgets={categoryBudgets}
        totals={totals}
        plannedSpent={data.plannedSpent}
        expenseStructure={data.expenseStructure}
        budgetNatureFilter={budgetNatureFilter}
        onChangeBudgetNatureFilter={setBudgetNatureFilter}
        sectionCategoryBudgets={sectionCategoryBudgets}
        isAllOwners={isAllOwners}
        hasSelectedOwners={hasSelectedOwners}
        selectedOwnerSummary={selectedOwnerSummary}
        selectedOwnerMemberIds={selectedOwnerIds}
        filteredPrevExpenseTotal={filteredPrevExpenseTotal}
        dailyCumulativeCurrent={data.dailyCumulativeCurrent}
        dailyCumulativePrevious={data.dailyCumulativePrevious}
        referenceDay={data.referenceDay}
        filteredMonthIncomes={filteredMonthIncomes}
        filteredIncomeTotal={filteredIncomeTotal}
        incomeMonthDiff={incomeMonthDiff}
        accountPayments={data.accountPayments}
        hasAnyCards={ownerCards.length > 0}
        visibleCards={visibleCards}
        cardCompanyOptions={cardCompanyOptions}
        cardCompanies={cardCompanies}
        onChangeCardCompanies={setCardCompanies}
        initialCarryover={data.initialCarryover}
        onCreateMonth={() => void handlePeriodChange(periodMonth)}
        creatingMonth={isCreatingMonth}
      />
      <BudgetEditOverlay
        open={budgetEditOpen}
        onOpenChange={setBudgetEditOpen}
        year={periodMonth.year}
        month={periodMonth.month}
        categories={categoryBudgets}
        hasMonthIncome={monthIncomes.length > 0}
        budgetIncome={budgetIncome}
        draft={budgetDraft}
        onDraftChange={setBudgetDraft}
        error={budgetError}
        onClearError={() => setBudgetError('')}
        confirming={budgetConfirming || saveBudgetsMutation.isPending}
        canSubmit={categoryBudgets.some((item) => budgetDraft[item.id] !== item.budget)}
        onSubmit={handleSaveBudget}
        onManageCategories={() => {
          setBudgetEditOpen(false);
          router.push('/settings/budget');
        }}
        canDeleteMonth={(() => {
          const today = getSeoulCurrentPeriod();
          const isFuture = periodMonth.year > today.year || (periodMonth.year === today.year && periodMonth.month > today.month);
          if (!isFuture) return false;
          const keys = ledgerMonthKeysQuery.data?.createdMonthKeys ?? [];
          const currentKey = `${periodMonth.year}-${String(periodMonth.month).padStart(2, '0')}`;
          return keys.length > 1 && keys[keys.length - 1] === currentKey;
        })()}
        deletingMonth={deleteMonthMutation.isPending}
        onDeleteMonth={() => {
          void (async () => {
            if (!activeLedgerId || deleteMonthMutation.isPending) return;
            const confirmed = await confirmMonthDeletion(activeLedgerId, periodMonth);
            if (confirmed) deleteMonthMutation.mutate({ ledgerId: activeLedgerId, period: periodMonth });
          })();
        }}
      />
    </AppShell>
  );
};
