'use client';

import { FilterMultiSelect, PeriodPicker, dialog, type PeriodCellStatus, type PeriodMonthValue } from '@repo/ui-composition';
import { Button, Card, CardContent, NoticeBox, Tabs, TabsList, TabsTrigger } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { addMonthsToPeriod, fetchMonthlySettlement, getSeoulCurrentPeriod, monthlySettlementQueryKey, settlementIncomeNet, type CategoryBudgetItem } from '../model/monthly-settlement-data';

import { AnnualSettlementView } from './annual/AnnualSettlementView';
import { MonthlySettlementView } from './monthly/MonthlySettlementView';

import { LEDGER_ICON_OPTIONS, MemberAvatar, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import { BudgetEditOverlay } from '@/features/settlement-budget';
import { apiClient } from '@/shared/api';
import { formatWon } from '@/shared/lib';
import type { ProfileSettingsDto } from '@/shared/types';
import { AppShell, AppShellSpinner } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';
const budgetDifferenceSummary = (difference: number) => (difference > 0 ? `월 예산이 수입보다 ${formatWon(difference)} 적어요.` : `월 예산이 수입보다 ${formatWon(-difference)} 많아요.`);

export const SettlementView = ({ mode }: { mode: 'monthly' | 'annual' }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [periodMonth, setPeriodMonth] = useState<PeriodMonthValue>(() => getSeoulCurrentPeriod());
  const [periodYear, setPeriodYear] = useState(() => getSeoulCurrentPeriod().year);
  const [selectedLedgerId, setSelectedLedgerId] = useState<string | null>(null);
  const [selectedOwners, setSelectedOwners] = useState<Set<string>>(() => new Set());
  const [cardCompanies, setCardCompanies] = useState<Set<string>>(() => new Set());
  const [budgetNatureFilter, setBudgetNatureFilter] = useState<'all' | 'consumption' | 'saving'>('all');

  const [budgetEditOpen, setBudgetEditOpen] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState<Record<string, number | null | undefined>>({});
  const [budgetError, setBudgetError] = useState('');
  const [budgetConfirming, setBudgetConfirming] = useState(false);

  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: async () => (await apiClient.get<ProfileSettingsDto>('/profile')).data
  });

  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = selectedLedgerId ?? profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '';
  const shellLedgers: LedgerSummary[] = ledgers.map((ledger) => ({
    id: ledger.id,
    name: ledger.name,
    iconKey: resolveIconKey(ledger.icon),
    role: '구성원'
  }));

  const settlementQuery = useQuery({
    queryKey: monthlySettlementQueryKey(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: mode === 'monthly' && Boolean(activeLedgerId),
    queryFn: () => fetchMonthlySettlement(activeLedgerId, periodMonth.year, periodMonth.month)
  });

  const createMonthMutation = useMutation({
    mutationFn: async (target: PeriodMonthValue) => (await apiClient.post(`/ledgers/${activeLedgerId}/settlement/months`, { year: target.year, month: target.month })).data,
    onSuccess: async (_data, target) => {
      setPeriodMonth(target);
      await queryClient.invalidateQueries({ queryKey: monthlySettlementQueryKey(activeLedgerId, target.year, target.month) });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '월별 예산을 만들지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const saveBudgetsMutation = useMutation({
    mutationFn: async (budgets: Array<{ categoryId: string; amount: number }>) =>
      (await apiClient.patch(`/ledgers/${activeLedgerId}/settlement/monthly/budgets`, { year: periodMonth.year, month: periodMonth.month, budgets })).data,
    onSuccess: async () => {
      setBudgetEditOpen(false);
      await queryClient.invalidateQueries({ queryKey: monthlySettlementQueryKey(activeLedgerId, periodMonth.year, periodMonth.month) });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '예산을 저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const tabs = (
    <Tabs variant="segment" value={mode} className="w-auto">
      <TabsList className="w-auto">
        <TabsTrigger value="monthly" asChild className="px-3.5 md:px-4">
          <Link href="/settlement/monthly">월별</Link>
        </TabsTrigger>
        <TabsTrigger value="annual" asChild className="px-3.5 md:px-4">
          <Link href="/settlement/annual">연간</Link>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );

  if (mode === 'annual') {
    return (
      <AppShell
        activeNav="settlement"
        title="연간 결산"
        ledgers={shellLedgers}
        ledgerId={activeLedgerId}
        onLedgerChange={setSelectedLedgerId}
        periodControl={<PeriodPicker mode="year" value={periodYear} onChange={setPeriodYear} minYear={2025} maxYear={2026} />}
        mobileActions={tabs}
        desktopActions={tabs}
      >
        <NoticeBox variant="warning">연간 결산 화면의 금액은 예시이며 실제 가계부 데이터가 아니에요.</NoticeBox>
        <AnnualSettlementView year={periodYear} />
      </AppShell>
    );
  }

  if (profile.isPending || (Boolean(activeLedgerId) && settlementQuery.isPending)) {
    return (
      <AppShell activeNav="settlement" title="월별 결산" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId} mobileActions={tabs} desktopActions={tabs}>
        <AppShellSpinner />
      </AppShell>
    );
  }

  if (profile.isError || (Boolean(activeLedgerId) && settlementQuery.isError)) {
    return (
      <AppShell activeNav="settlement" title="월별 결산" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId} mobileActions={tabs} desktopActions={tabs}>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">월별 결산을 불러오지 못했어요.</p>
            <Button
              variant="outline"
              onClick={() => {
                if (profile.isError) void profile.refetch();
                else void settlementQuery.refetch();
              }}
            >
              다시 불러오기
            </Button>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  if (!activeLedgerId || !settlementQuery.data) {
    return (
      <AppShell activeNav="settlement" title="월별 결산" mobileActions={tabs} desktopActions={tabs}>
        <Card className="py-8 text-center">
          <p className="text-sm font-semibold text-foreground">등록된 가계부가 없어요.</p>
          <p className="mt-1 text-xs text-muted-foreground">가계부를 만든 뒤 월별 결산을 확인할 수 있어요.</p>
        </Card>
      </AppShell>
    );
  }

  const data = settlementQuery.data;
  const settlementOwnerOptions = data.members.map((member) => member.name).filter(Boolean);
  const selectedOwnerItems = data.members.filter((item) => selectedOwners.has(item.name));
  const isAllOwners = selectedOwnerItems.length === 0 || selectedOwnerItems.length === data.members.length;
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

  const budgetIncome = data.incomes.reduce((total, income) => total + settlementIncomeNet(income), 0);
  const filteredMonthIncomes = data.incomes.filter((income) => isAllOwners || selectedOwnerIds.has(income.ownerMemberId));
  const filteredIncomeTotal = filteredMonthIncomes.reduce((total, income) => total + settlementIncomeNet(income), 0);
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
  const visibleCards = ownerCards.filter((card) => cardCompanies.size === 0 || cardCompanies.has(card.issuer)).sort((a, b) => (b.currentPerformance ?? 0) - (a.currentPerformance ?? 0));

  const draftValues = categoryBudgets.map((item) => budgetDraft[item.id]);
  const draftTotal = draftValues.every((value) => value != null && Number.isSafeInteger(value)) ? draftValues.reduce<number>((total, value) => total + (value ?? 0), 0) : null;

  const createdSet = new Set(data.createdMonths);
  const getMonthCellStatus = ({ year, month }: { year: number; month?: number }): PeriodCellStatus | undefined => {
    if (!month) return undefined;
    if (year === data.year && createdSet.has(month)) return { badge: '생성됨', tone: 'default' };
    return { badge: '미생성', tone: 'muted' };
  };

  const handlePeriodChange = async (next: PeriodMonthValue) => {
    if (next.year === data.year && !createdSet.has(next.month)) {
      const ok = await dialog.confirm({
        title: `${next.year}년 ${next.month}월 가계부를 만들까요?`,
        description: '현재 분류와 기본 예산 설정을 그대로 복사해 시작해요.',
        confirmText: '만들기'
      });
      if (!ok) return;
      createMonthMutation.mutate(next);
      return;
    }
    setPeriodMonth(next);
  };

  const handleEditBudget = () => {
    setBudgetDraft(Object.fromEntries(categoryBudgets.map((item) => [item.id, item.budget])));
    setBudgetError('');
    setBudgetEditOpen(true);
  };

  const handleSaveBudget = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const invalid = categoryBudgets.find((item) => {
      const value = budgetDraft[item.id];
      return value == null || !Number.isSafeInteger(value) || value < 0;
    });
    if (invalid) {
      setBudgetError(`${invalid.name}: 0원 이상의 정수 금액을 입력해 주세요.`);
      return;
    }
    if (data.incomes.length > 0 && draftTotal !== null && draftTotal !== budgetIncome) {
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
    saveBudgetsMutation.mutate(categoryBudgets.map((item) => ({ categoryId: item.id, amount: budgetDraft[item.id] ?? item.budget })));
  };

  const ownerFilter = (mobile: boolean) =>
    settlementOwnerOptions.length > 1 ? (
      <FilterMultiSelect
        label="구성원"
        options={settlementOwnerOptions}
        selected={selectedOwners}
        onChange={(nextOwners) => {
          setSelectedOwners(nextOwners);
          const nextOwnerIds = new Set(data.members.filter((m) => nextOwners.has(m.name)).map((m) => m.id));
          const availableCompanies = new Set(data.cards.filter((card) => nextOwners.size === 0 || nextOwnerIds.has(card.ownerMemberId)).map((card) => card.issuer));
          setCardCompanies((previous) => new Set([...previous].filter((company) => availableCompanies.has(company))));
        }}
        renderOption={(option) => <MemberAvatar name={option} size="xs" />}
        align="end"
        variant={mobile ? 'ghost' : 'outlined'}
        className={mobile ? '-mr-2 min-h-9 max-w-none' : undefined}
      />
    ) : null;

  const topNotice =
    data.hasMonthBudgets && data.incomes.length > 0 && budgetIncome !== totals.budget ? (
      <NoticeBox variant="warning">
        <div className="flex items-start justify-between gap-3 leading-5">
          <p className="min-w-0 font-bold">{budgetDifferenceSummary(budgetIncome - totals.budget)}</p>
          <button type="button" onClick={handleEditBudget} className="inline-flex shrink-0 cursor-pointer font-bold underline underline-offset-2">
            예산 관리
          </button>
        </div>
      </NoticeBox>
    ) : null;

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
      periodControl={<PeriodPicker mode="month" value={periodMonth} onChange={(val) => void handlePeriodChange(val)} getCellStatus={getMonthCellStatus} minYear={2024} maxYear={2030} />}
      mobileActions={tabs}
      mobilePeriodRight={ownerFilter(true)}
      desktopActions={
        <>
          {ownerFilter(false)}
          {tabs}
        </>
      }
    >
      <MonthlySettlementView
        ledgerId={activeLedgerId}
        periodMonth={periodMonth}
        previousMonth={previousMonth}
        hasMonthBudgets={data.hasMonthBudgets}
        activeCategoryCount={data.activeCategoryCount}
        hasMonthIncome={data.incomes.length > 0}
        budgetIncome={budgetIncome}
        members={data.members}
        categoryBudgets={categoryBudgets}
        totals={totals}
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
        onCreateMonth={() => createMonthMutation.mutate(periodMonth)}
        creatingMonth={createMonthMutation.isPending}
      />
      <BudgetEditOverlay
        open={budgetEditOpen}
        onOpenChange={setBudgetEditOpen}
        year={periodMonth.year}
        month={periodMonth.month}
        categories={categoryBudgets}
        hasMonthIncome={data.incomes.length > 0}
        budgetIncome={budgetIncome}
        draft={budgetDraft}
        onDraftChange={setBudgetDraft}
        error={budgetError}
        onClearError={() => setBudgetError('')}
        confirming={budgetConfirming || saveBudgetsMutation.isPending}
        onSubmit={handleSaveBudget}
        onManageCategories={() => {
          setBudgetEditOpen(false);
          router.push('/settings/budget');
        }}
      />
    </AppShell>
  );
};
