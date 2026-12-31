'use client';

import type { PeriodMonthValue } from '@repo/ui-composition';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import {
  addMonthsToPeriod,
  fetchMonthlySettlement,
  monthlySettlementQueryKey,
  sumMemberDailyPoints,
  toSettlementIncomeEntry,
  type CategoryBudgetItem
} from '../../model/monthly-settlement-data';
import { SettlementOnboardingChecklist } from '../shared/SettlementOnboardingChecklist';
import { SettlementEmptyLedgerShell, SettlementErrorShell, SettlementLoadingShell, SettlementModeTabs, getSettlementOwnerFilters, useSettlementLedgerShell } from '../shared/SettlementShell';

import { MonthlySettlementView } from './MonthlySettlementView';

import { useLedgerMemberProfiles } from '@/entities/ledger';
import { monthlyIncomesQueryOptions } from '@/features/ledger-income';
import { LedgerMonthPicker, useLedgerMonthPeriod } from '@/features/settlement-budget';
import { AppShell } from '@/widgets/app-shell';

/** 월별 결산 페이지 엔트리 스크린: 가계부·월 선택, 월 생성 및 구성원·카드사 필터를 조합한다. */
export const MonthlySettlementScreen = ({ initialPeriod }: { initialPeriod?: PeriodMonthValue }) => {
  const router = useRouter();
  const { profile, activeLedgerId, shellLedgers, setSelectedLedgerId } = useSettlementLedgerShell();
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
  const { periodMonth, handlePeriodChange, getMonthCellStatus, ledgerMonthKeysQuery, isCreatingMonth, isPeriodPickerDisabled } = useLedgerMonthPeriod({
    ledgerId: activeLedgerId,
    initialPeriod
  });

  const [selectedOwners, setSelectedOwners] = useState<Set<string>>(() => new Set());
  const [cardCompanies, setCardCompanies] = useState<Set<string>>(() => new Set());
  const [budgetNatureFilter, setBudgetNatureFilter] = useState<'all' | 'consumption' | 'saving'>('all');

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

  const periodControl = <LedgerMonthPicker value={periodMonth} onChange={(val) => void handlePeriodChange(val)} getCellStatus={getMonthCellStatus} disabled={isPeriodPickerDisabled} />;

  if (
    profile.isPending ||
    (!activeLedgerId && profile.isFetching) ||
    (Boolean(activeLedgerId) && (settlementQuery.isPending || incomesQuery.isPending || memberProfiles.isPending || ledgerMonthKeysQuery.isPending))
  ) {
    return <SettlementLoadingShell title="월별 결산" mode="monthly" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId} periodControl={periodControl} />;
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
      savingSpent: acc.savingSpent + (item.nature === 'saving' ? item.spent : 0),
      filteredSavingSpent: acc.filteredSavingSpent + (item.nature === 'saving' ? item.filteredSpent : 0)
    }),
    { budget: 0, carryOver: 0, spent: 0, filteredSpent: 0, savingSpent: 0, filteredSavingSpent: 0 }
  );

  const sectionCategoryBudgets = budgetNatureFilter === 'all' ? categoryBudgets : categoryBudgets.filter((item) => item.nature === budgetNatureFilter);

  const budgetIncome = Object.values(data.incomeByMemberId).reduce((total, income) => total + income.net, 0);
  const monthIncomes = incomesQuery.data.incomes.map(toSettlementIncomeEntry);
  const filteredMonthIncomes = monthIncomes.filter((income) => isAllOwners || selectedOwnerIds.has(income.ownerMemberId));
  const { fixedIncome, variableIncome } = filteredMonthIncomes.reduce(
    (acc, income) => {
      const net = income.payments.reduce((total, item) => total + item.amount, 0) - income.deductions.reduce((total, item) => total + item.amount, 0);
      if (income.isFixed) acc.fixedIncome += net;
      else acc.variableIncome += net;
      return acc;
    },
    { fixedIncome: 0, variableIncome: 0 }
  );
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
      <SettlementOnboardingChecklist ledgerId={activeLedgerId} hasCards={data.cards.length > 0} onboarding={data.onboarding} />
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
        expenseCount={
          isAllOwners
            ? (data.expenseCount ?? 0)
            : [...selectedOwnerIds].reduce((sum, memberId) => sum + (data.expenseCountByMemberId?.[memberId] ?? 0), 0)
        }
        expenseStructure={data.expenseStructure}
        budgetNatureFilter={budgetNatureFilter}
        onChangeBudgetNatureFilter={setBudgetNatureFilter}
        sectionCategoryBudgets={sectionCategoryBudgets}
        isAllOwners={isAllOwners}
        hasSelectedOwners={hasSelectedOwners}
        selectedOwnerSummary={selectedOwnerSummary}
        selectedOwnerMemberIds={selectedOwnerIds}
        filteredPrevExpenseTotal={filteredPrevExpenseTotal}
        dailyCumulativeCurrent={isAllOwners ? data.dailyCumulativeCurrent : sumMemberDailyPoints(data.dailyCumulativeCurrentByMemberId ?? {}, selectedOwnerIds)}
        dailyCumulativePrevious={isAllOwners ? data.dailyCumulativePrevious : sumMemberDailyPoints(data.dailyCumulativePreviousByMemberId ?? {}, selectedOwnerIds)}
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
    </AppShell>
  );
};
