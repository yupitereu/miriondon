'use client';

import { FilterMultiSelect, PeriodPicker, dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { NoticeBox } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import { addMonthsToPeriod, fetchMonthlySettlement, getSeoulCurrentPeriod, monthlySettlementQueryKey, toSettlementIncomeEntry, type CategoryBudgetItem } from '../../model/monthly-settlement-data';
import { SettlementOnboardingChecklist } from '../shared/SettlementOnboardingChecklist';
import { SettlementEmptyLedgerShell, SettlementErrorShell, SettlementLoadingShell, SettlementModeTabs, useSettlementLedgerShell } from '../shared/SettlementShell';

import { MonthlySettlementView } from './MonthlySettlementView';

import { MemberAvatar, useLedgerMemberProfiles, useLedgerMonthKeys } from '@/entities/ledger';
import { monthlyIncomesQueryOptions } from '@/features/ledger-income';
import {
  BudgetEditOverlay,
  canSelectLedgerMonth,
  confirmMonthCreation,
  confirmMonthDeletion,
  createLedgerMonth,
  deleteLedgerMonth,
  refreshCreatedMonth,
  showMonthCreationError,
  showMonthDeletionError,
  getLedgerMonthCellStatus,
  resolveAccessibleLedgerPeriod,
  START_MONTH_CHANGED_NOTICE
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
  const [periodMonth, setPeriodMonth] = useState<PeriodMonthValue>(() => initialPeriod ?? getSeoulCurrentPeriod());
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
  const ledgerMonthKeysQuery = useLedgerMonthKeys(activeLedgerId);

  useEffect(() => {
    const keys = ledgerMonthKeysQuery.data?.createdMonthKeys;
    if (!keys?.length) return;
    const fallback = resolveAccessibleLedgerPeriod(periodMonth, new Set(keys));
    if (!fallback) return;
    toast({ title: `${periodMonth.year}년 ${periodMonth.month}월 장부가 아직 생성되지 않았어요`, description: `${fallback.year}년 ${fallback.month}월로 이동했어요.` });
    setPeriodMonth(fallback);
    const params = new URLSearchParams(window.location.search);
    params.set('month', `${fallback.year}-${String(fallback.month).padStart(2, '0')}`);
    params.delete('year');
    router.replace(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  }, [ledgerMonthKeysQuery.data?.createdMonthKeys, periodMonth, router]);

  const refreshAfterBudgetSave = async (ledgerId: string) => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] }), queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] })]);
  };
  const createMonthMutation = useMutation({
    mutationFn: createLedgerMonth,
    onSuccess: async ({ firstMonthChanged }, { ledgerId, period }) => {
      await refreshCreatedMonth(queryClient, ledgerId);
      if (activeLedgerId === ledgerId) {
        setPeriodMonth(period);
        const params = new URLSearchParams(window.location.search);
        params.set('month', `${period.year}-${String(period.month).padStart(2, '0')}`);
        params.delete('year');
        router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
      }
      if (firstMonthChanged) toast(START_MONTH_CHANGED_NOTICE);
    },
    onError: showMonthCreationError
  });

  const deleteMonthMutation = useMutation({
    mutationFn: deleteLedgerMonth,
    onSuccess: async (_result, { ledgerId, period }) => {
      setBudgetEditOpen(false);
      const fallback = addMonthsToPeriod(period, -1);
      if (activeLedgerId === ledgerId) {
        setPeriodMonth(fallback);
        const params = new URLSearchParams(window.location.search);
        params.set('month', `${fallback.year}-${String(fallback.month).padStart(2, '0')}`);
        params.delete('year');
        router.replace(`${window.location.pathname}?${params.toString()}`, { scroll: false });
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
    settlementQuery.data?.initialCarryover ? ['monthlyBudget'] : ['monthlyBudget', 'carryover'],
    ({ kind, targetId, after }) => {
      // 최초 월로 이동한 뒤에는 이월금 전용 편집기가 요청을 소비한다.
      if (kind === 'carryover') return;
      const categories = settlementQuery.data?.categories;
      if (!categories?.some((row) => row.id === targetId)) return;
      setBudgetDraft(Object.fromEntries(categories.map((row) => [row.id, row.id === targetId && after ? Number(after) : row.budget])));
      setBudgetError('');
      setBudgetEditOpen(true);
    },
    { periodMonth, setPeriodMonth }
  );

  if (profile.isPending || (!activeLedgerId && profile.isFetching) || (Boolean(activeLedgerId) && (settlementQuery.isPending || incomesQuery.isPending || memberProfiles.isPending || ledgerMonthKeysQuery.isPending))) {
    return <SettlementLoadingShell title="월별 결산" mode="monthly" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId} />;
  }

  if (profile.isError || (Boolean(activeLedgerId) && (settlementQuery.isError || incomesQuery.isError || memberProfiles.isError || ledgerMonthKeysQuery.isError))) {
    return (
      <SettlementErrorShell
        title="월별 결산"
        mode="monthly"
        ledgers={shellLedgers}
        ledgerId={activeLedgerId}
        onLedgerChange={setSelectedLedgerId}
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
  const settlementOwnerOptions = members.map((member) => member.name).filter(Boolean);
  const selectedOwnerItems = members.filter((item) => selectedOwners.has(item.name));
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

  const createdMonthKeys = new Set(ledgerMonthKeysQuery.data.createdMonthKeys);
  const monthKey = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;
  const getMonthCellStatus = (target: { year: number; month?: number }) => getLedgerMonthCellStatus(target, createdMonthKeys);

  // 기존 월 또는 기존 월에 인접한 월만 선택해 장부를 한 달씩 생성한다.
  const handlePeriodChange = async (next: PeriodMonthValue) => {
    const selectPeriod = () => {
      setPeriodMonth(next);
      const params = new URLSearchParams(window.location.search);
      params.set('month', monthKey(next));
      params.delete('year');
      router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
    };

    if (!createdMonthKeys.has(monthKey(next))) {
      if (!canSelectLedgerMonth(next, createdMonthKeys)) return;
      const previewToken = await confirmMonthCreation(activeLedgerId, next);
      if (previewToken) createMonthMutation.mutate({ ledgerId: activeLedgerId, period: next, previewToken });
      return;
    }
    selectPeriod();
  };

  const handleEditBudget = () => {
    setBudgetDraft(Object.fromEntries(categoryBudgets.map((item) => [item.id, item.budget])));
    setBudgetError('');
    setBudgetEditOpen(true);
  };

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

  const ownerFilter = (mobile: boolean) =>
    settlementOwnerOptions.length > 1 ? (
      <FilterMultiSelect
        label="구성원"
        options={settlementOwnerOptions}
        selected={selectedOwners}
        onChange={(nextOwners) => {
          setSelectedOwners(nextOwners);
          const nextOwnerIds = new Set(members.filter((m) => nextOwners.has(m.name)).map((m) => m.id));
          const availableCompanies = new Set(data.cards.filter((card) => nextOwners.size === 0 || nextOwnerIds.has(card.ownerMemberId)).map((card) => card.issuer));
          setCardCompanies((previous) => new Set([...previous].filter((company) => availableCompanies.has(company))));
        }}
        renderOption={(option) => {
          const member = members.find((item) => item.name === option);
          return member ? <MemberAvatar ledgerId={activeLedgerId} memberId={member.id} size="xs" variant="compact" /> : <span>{option}</span>;
        }}
        align="end"
        variant="ghost"
        className={mobile ? '-mr-2 min-h-9 max-w-none' : undefined}
      />
    ) : null;

  const topNotice =
    data.hasMonthBudgets && monthIncomes.length > 0 && budgetIncome !== totals.budget ? (
      <NoticeBox variant="warning">
        <div className="flex items-start justify-between gap-3 leading-5">
          <p className="min-w-0 font-bold">{budgetDifferenceSummary(budgetIncome - totals.budget)}</p>
          <button type="button" onClick={handleEditBudget} className="inline-flex shrink-0 cursor-pointer font-bold underline underline-offset-2">
            {periodMonth.month}월 예산 관리
          </button>
        </div>
      </NoticeBox>
    ) : null;

  const tabs = <SettlementModeTabs mode="monthly" />;
  const periodControl = (
    <PeriodPicker
      mode="month"
      valueWeight="semibold"
      value={periodMonth}
      onChange={(val) => void handlePeriodChange(val)}
      getCellStatus={getMonthCellStatus}
      minYear={Math.min(2024, initialPeriod?.year ?? 2024)}
      maxYear={Math.max(2030, initialPeriod?.year ?? 2030)}
    />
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
      topNotice={topNotice}
      beforePeriodRow={<SettlementOnboardingChecklist ledgerId={activeLedgerId} hasCards={ownerCards.length > 0} onboarding={data.onboarding} />}
      periodControl={periodControl}
      desktopPeriodRow={
        <>
          {periodControl}
          {ownerFilter(false)}
        </>
      }
      mobileActions={tabs}
      mobilePeriodRight={ownerFilter(true)}
      desktopActions={tabs}
    >
      <MonthlySettlementView
        ledgerId={activeLedgerId}
        periodMonth={periodMonth}
        previousMonth={previousMonth}
        hasMonthBudgets={data.hasMonthBudgets}
        activeCategoryCount={data.activeCategoryCount}
        hasMonthIncome={monthIncomes.length > 0}
        budgetIncome={budgetIncome}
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
        onEditBudget={handleEditBudget}
        initialCarryover={data.initialCarryover}
        onCreateMonth={() => void handlePeriodChange(periodMonth)}
        creatingMonth={createMonthMutation.isPending}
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
