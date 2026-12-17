'use client';

import { EmptyState, FilterChipGroup, FilterMultiSelect, PeriodPicker, SummaryHeroCard, dialog, type PeriodMonthValue } from '@repo/ui-composition';
import { Badge, Button, Card, SearchInput, Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle, Tooltip, TooltipContent, TooltipTrigger, cn } from '@repo/ui-core';
import { Plus, Repeat, Settings, SlidersHorizontal } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode, type SubmitEvent } from 'react';

import { IncomeEditor } from '@/previews/income/IncomeEditor';
import { INCOME_KINDS, INCOME_OWNERS, INCOME_STATUSES, INITIAL_INCOMES, createIncome, getIncomeDepositAccountName, netIncome, sumIncomeLines, type IncomeRecord } from '@/previews/income/income-model';
import type { FixedIncomeRuleRecord } from '@/previews/settings/settings-model';
import { updateSettingsStore, useSettingsStore } from '@/previews/settings/settings-store';
import { BudgetEditOverlay, type BudgetEditCategoryItem, type BudgetEditPeriodTab } from '@/previews/settlement/BudgetEditOverlay';
import { ANNUAL_CATEGORIES, getAnnualExample, type AnnualCategory } from '@/previews/settlement/annual-settlement-data';
import { DesignAppShell } from '@/shared/DesignAppShell';
import { FilterResetButton } from '@/shared/FilterResetButton';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { SearchFilterToolbar } from '@/shared/SearchFilterToolbar';
import { TransactionListHeader, TransactionMobileRow } from '@/shared/TransactionListLayout';
import { isPastTransactionDate } from '@/shared/design-date';
import { formatWon } from '@/shared/design-format';
import { useActiveLedgerId, useTaxRecordingEnabled } from '@/shared/design-ledger-settings';
import { canCreateDesignMonth, getDesignCreatedMonthsThrough, getDesignMonthCellStatus, isDesignMonthCreated } from '@/shared/design-month-selector';

const formatMonth = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;
const formatDate = (date: string) => date.slice(5).replace('-', '.');
const statusBadge = (status: IncomeRecord['status']) => <Badge variant={status === '입금 완료' ? 'positive' : 'wine'}>{status}</Badge>;
const incomeDetailText = (record: IncomeRecord) => record.payer;
const recurringIcon = (record: IncomeRecord) =>
  record.recurring ? (
    <Tooltip delayDuration={120}>
      <TooltipTrigger asChild>
        <span role="img" aria-label="고정 수입" className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Repeat aria-hidden="true" className="size-3" />
        </span>
      </TooltipTrigger>
      <TooltipContent>고정 수입</TooltipContent>
    </Tooltip>
  ) : null;

export const IncomePreview = ({ initialPeriod = { year: 2026, month: 11 } }: { initialPeriod?: PeriodMonthValue }) => {
  const router = useRouter();
  const activeLedgerId = useActiveLedgerId();
  const taxRecordingEnabled = useTaxRecordingEnabled();
  const { assets, fixedIncomes } = useSettingsStore(activeLedgerId);
  const [month, setMonth] = useState<PeriodMonthValue>(initialPeriod);
  const [createdMonthKeys, setCreatedMonthKeys] = useState(() => getDesignCreatedMonthsThrough({ year: 2026, month: 11 }));
  const [incomes, setIncomes] = useState(INITIAL_INCOMES);
  const [editing, setEditing] = useState<IncomeRecord | null>(null);
  const [search, setSearch] = useState('');
  const [kinds, setKinds] = useState<Set<string>>(new Set());
  const [owners, setOwners] = useState<Set<string>>(new Set());
  const [statuses, setStatuses] = useState<Set<string>>(new Set());
  const [filterOpen, setFilterOpen] = useState(false);
  const [budgetOverrides, setBudgetOverrides] = useState<Record<string, number>>({});
  const [budgetTargets, setBudgetTargets] = useState<PeriodMonthValue[]>([]);
  const [activeBudgetKey, setActiveBudgetKey] = useState('');
  const [budgetDraftsByMonth, setBudgetDraftsByMonth] = useState<Record<string, Partial<Record<AnnualCategory, number | null>>>>({});
  const [budgetError, setBudgetError] = useState('');
  const [budgetConfirming, setBudgetConfirming] = useState(false);
  const monthKey = formatMonth(month);
  const renderOwnerOption = (option: string): ReactNode => <MemberAvatar name={option} size="xs" />;

  useEffect(() => {
    const handlePopState = () => {
      const value = new URLSearchParams(window.location.search).get('month');
      const match = value ? /^(202[56])-(0[1-9]|1[0-2])$/.exec(value) : null;
      setMonth(match ? { year: Number(match[1]), month: Number(match[2]) } : { year: 2026, month: 11 });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const filters = [
    { label: '분류', options: INCOME_KINDS, selected: kinds, onChange: setKinds },
    { label: '구성원', options: INCOME_OWNERS, selected: owners, onChange: setOwners, renderOption: renderOwnerOption },
    { label: '입금 상태', options: INCOME_STATUSES, selected: statuses, onChange: setStatuses }
  ];
  const filterCount = kinds.size + owners.size + statuses.size;
  const query = search.trim().toLowerCase();
  const activeFilters = Boolean(query || filterCount);
  const monthIncomes = incomes.filter((record) => record.month === monthKey);
  const visibleIncomes = monthIncomes
    .filter(
      (record) =>
        (!kinds.size || kinds.has(record.kind)) &&
        (!owners.size || owners.has(record.owner)) &&
        (!statuses.size || statuses.has(record.status)) &&
        (!query || [record.title, record.payer].some((value) => value.toLowerCase().includes(query)))
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const completed = visibleIncomes.filter((record) => record.status === '입금 완료').reduce((sum, record) => sum + netIncome(record), 0);
  const planned = visibleIncomes.filter((record) => record.status === '입금 예정').reduce((sum, record) => sum + netIncome(record), 0);
  const paymentTotal = visibleIncomes.reduce((sum, record) => sum + sumIncomeLines(record.payments), 0);
  const deductionTotal = visibleIncomes.reduce((sum, record) => sum + sumIncomeLines(record.deductions), 0);
  const recurringTotal = visibleIncomes.filter((record) => record.recurring).reduce((sum, record) => sum + netIncome(record), 0);
  const summaryGroups = [
    [
      { label: '지급 총액', amount: paymentTotal },
      { label: '공제 총액', amount: deductionTotal }
    ],
    [
      { label: '입금 완료', amount: completed },
      { label: '입금 예정', amount: planned }
    ],
    [{ label: '고정 수입', amount: recurringTotal }]
  ];
  const resetFilters = () => {
    setKinds(new Set());
    setOwners(new Set());
    setStatuses(new Set());
  };
  const resetSearch = () => {
    setSearch('');
    resetFilters();
  };
  const getCategoryBudgetsForPeriod = (period: PeriodMonthValue): BudgetEditCategoryItem[] => {
    const monthlyExample = getAnnualExample(period.year);
    const monthBudgets = monthlyExample.budgets.filter((entry) => entry.month === period.month);
    const targetCategories = monthBudgets.length ? ANNUAL_CATEGORIES.filter((category) => monthBudgets.some((entry) => entry.category === category.id)) : ANNUAL_CATEGORIES;
    return targetCategories.map((category) => ({
      id: category.id,
      name: category.name,
      budget: budgetOverrides[`${period.year}-${period.month}-${category.id}`] ?? monthBudgets.filter((entry) => entry.category === category.id).reduce((total, entry) => total + entry.amount, 0),
      carryOver:
        monthlyExample.budgets.filter((entry) => entry.month < period.month && entry.category === category.id).reduce((total, entry) => total + entry.amount, 0) -
        monthlyExample.expenses.filter((entry) => entry.month < period.month && entry.category === category.id).reduce((total, entry) => total + entry.amount, 0),
      spent: monthlyExample.expenses.filter((entry) => entry.month === period.month && entry.category === category.id).reduce((total, entry) => total + entry.amount, 0)
    }));
  };

  const parseMonthKey = (key: string): PeriodMonthValue => ({ year: Number(key.slice(0, -3)), month: Number(key.slice(-2)) });

  const activeBudgetTarget = budgetTargets.find((period) => formatMonth(period) === activeBudgetKey) ?? budgetTargets[0] ?? null;
  const activeBudgetMonthKey = activeBudgetTarget ? formatMonth(activeBudgetTarget) : '';
  const budgetTargetCategories = activeBudgetTarget ? getCategoryBudgetsForPeriod(activeBudgetTarget) : [];
  const budgetTargetIncomes = activeBudgetTarget ? incomes.filter((record) => record.month === activeBudgetMonthKey) : [];
  const budgetTargetIncomeTotal = budgetTargetIncomes.reduce((sum, record) => sum + netIncome(record), 0);
  const activeBudgetDraft = activeBudgetMonthKey ? (budgetDraftsByMonth[activeBudgetMonthKey] ?? {}) : {};

  const budgetPeriodTabs: BudgetEditPeriodTab[] = budgetTargets.map((period) => {
    const key = formatMonth(period);
    const categories = getCategoryBudgetsForPeriod(period);
    const draft = budgetDraftsByMonth[key] ?? {};
    const periodIncomes = incomes.filter((record) => record.month === key);
    const periodIncomeTotal = periodIncomes.reduce((sum, record) => sum + netIncome(record), 0);
    const hasError = categories.some((item) => {
      const value = draft[item.id];
      return value == null || !Number.isSafeInteger(value) || (value < 0 && value + item.carryOver - item.spent < 0);
    });
    const draftTotal = hasError ? null : categories.reduce((sum, item) => sum + (draft[item.id] ?? 0), 0);
    const isBalanced = !hasError && (periodIncomes.length === 0 || draftTotal === periodIncomeTotal);
    return {
      key,
      label: `${period.year}.${String(period.month).padStart(2, '0')}`,
      isBalanced,
      hasError
    };
  });

  const openBudgetModal = (periods: PeriodMonthValue[], initialKey: string) => {
    const drafts: Record<string, Partial<Record<AnnualCategory, number | null>>> = {};
    for (const period of periods) {
      const categories = getCategoryBudgetsForPeriod(period);
      drafts[formatMonth(period)] = Object.fromEntries(categories.map((item) => [item.id, item.budget]));
    }
    setBudgetDraftsByMonth(drafts);
    setBudgetError('');
    setBudgetTargets(periods);
    setActiveBudgetKey(initialKey);
  };

  const promptBudgetAdjustment = async (periods: PeriodMonthValue[], nextIncomes: IncomeRecord[], preferredMonthKey: string) => {
    const mismatchedPeriods = periods
      .map((period) => {
        const monthKey = formatMonth(period);
        const incomeTotal = nextIncomes.filter((record) => record.month === monthKey).reduce((total, record) => total + netIncome(record), 0);
        const budgetTotal = getCategoryBudgetsForPeriod(period).reduce((total, category) => total + category.budget, 0);
        return { period, monthKey, incomeTotal, budgetTotal, difference: incomeTotal - budgetTotal };
      })
      .filter((item) => item.difference !== 0);

    if (mismatchedPeriods.length === 0) return;

    const descriptionLines = mismatchedPeriods.map(({ period, difference }) => {
      const message = difference > 0 ? `예산이 수입보다 ${formatWon(difference)} 적어요.` : `예산이 수입보다 ${formatWon(-difference)} 많아요.`;
      return mismatchedPeriods.length > 1 ? `${period.year}년 ${period.month}월 ${message}` : message;
    });
    const confirmed = await dialog.confirm({
      title: '예산을 변경해 주세요',
      description: `${descriptionLines.join('\n')}\n바뀐 수입에 맞춰 예산을 조정할까요?`,
      confirmText: '예산 관리',
      cancelText: '나중에'
    });
    if (!confirmed) return;

    const targetPeriods = mismatchedPeriods.map(({ period }) => period);
    const targetKeys = new Set(targetPeriods.map(formatMonth));
    openBudgetModal(targetPeriods, targetKeys.has(preferredMonthKey) ? preferredMonthKey : formatMonth(targetPeriods[0]!));
  };

  const handleSaveBudget = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!budgetTargets.length) return;

    const mismatchMessages: string[] = [];
    for (const period of budgetTargets) {
      const key = formatMonth(period);
      const categories = getCategoryBudgetsForPeriod(period);
      const draft = budgetDraftsByMonth[key] ?? {};
      const invalid = categories.find((item) => {
        const value = draft[item.id];
        return value == null || !Number.isSafeInteger(value);
      });
      if (invalid) {
        setActiveBudgetKey(key);
        setBudgetError(`${invalid.name}: 정수 금액을 입력해 주세요.`);
        return;
      }
      const periodIncomes = incomes.filter((record) => record.month === key);
      const periodIncomeTotal = periodIncomes.reduce((sum, record) => sum + netIncome(record), 0);
      const draftTotal = categories.reduce((total, item) => total + (draft[item.id] ?? 0), 0);
      if (periodIncomes.length > 0 && draftTotal !== periodIncomeTotal) {
        const diff = periodIncomeTotal - draftTotal;
        const prefix = budgetTargets.length > 1 ? `${period.year}년 ${period.month}월 ` : '월 ';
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

    setBudgetOverrides((current) => {
      const next = { ...current };
      for (const period of budgetTargets) {
        const key = formatMonth(period);
        const categories = getCategoryBudgetsForPeriod(period);
        const draft = budgetDraftsByMonth[key] ?? {};
        for (const item of categories) {
          const value = draft[item.id];
          if (value != null) next[`${period.year}-${period.month}-${item.id}`] = value;
        }
      }
      return next;
    });
    setBudgetTargets([]);
    setActiveBudgetKey('');
  };

  const addIncome = () => setEditing(createIncome(monthKey, crypto.randomUUID(), taxRecordingEnabled ? '근로소득' : '기타 입금'));
  const applyFixedIncomes = (rules: readonly FixedIncomeRuleRecord[], reflectedRuleIds: readonly string[]) => {
    const reflectedRules = rules.filter((rule) => reflectedRuleIds.includes(rule.id));
    if (reflectedRules.length) {
      updateSettingsStore(activeLedgerId, (current) => ({
        ...current,
        assets: current.assets.map((asset) => {
          const amount = reflectedRules.filter((rule) => rule.accountId === asset.id).reduce((total, rule) => total + sumIncomeLines(rule.payments) - sumIncomeLines(rule.deductions), 0);
          return amount ? { ...asset, currentBalance: asset.currentBalance + amount, updatedAt: '방금' } : asset;
        })
      }));
    }

    const additions = rules.map((rule): IncomeRecord => {
      const budgetPeriod = parseMonthKey(monthKey);
      const paymentDate = new Date(budgetPeriod.year, budgetPeriod.month - 1 - (rule.budgetRule === 'next' ? 1 : 0), 1);
      const paymentDay = Math.min(rule.day, new Date(paymentDate.getFullYear(), paymentDate.getMonth() + 1, 0).getDate());
      paymentDate.setDate(paymentDay);
      const attributionDate = new Date(paymentDate.getFullYear(), paymentDate.getMonth() - (rule.attributionMonthRule === 'previous' ? 1 : 0), 1);
      const paymentMonth = formatMonth({ year: paymentDate.getFullYear(), month: paymentDate.getMonth() + 1 });

      return {
        ...createIncome(monthKey, crypto.randomUUID()),
        kind: rule.kind,
        title: rule.title,
        payer: rule.payer,
        owner: (INCOME_OWNERS.find((owner) => owner === rule.owner) ?? INCOME_OWNERS[0]) as IncomeRecord['owner'],
        accountId: rule.accountId,
        date: `${paymentMonth}-${String(paymentDay).padStart(2, '0')}`,
        month: monthKey,
        status: isPastTransactionDate(paymentDate) ? '입금 완료' : '입금 예정',
        attributionMonth: formatMonth({ year: attributionDate.getFullYear(), month: attributionDate.getMonth() + 1 }),
        businessId: rule.businessId,
        details: rule.details ? { ...rule.details } : undefined,
        recurring: true,
        sourceRuleId: rule.id,
        payments: rule.payments.map((item) => ({ ...item, id: crypto.randomUUID() })),
        deductions: rule.deductions.map((item) => ({ ...item, id: crypto.randomUUID() }))
      };
    });
    setIncomes((current) => {
      const alreadyApplied = new Set(
        current
          .filter((item) => item.month === monthKey)
          .map((item) => item.sourceRuleId)
          .filter(Boolean)
      );
      return [...current, ...additions.filter((item) => !alreadyApplied.has(item.sourceRuleId))];
    });
    setEditing(null);
  };
  const saveIncome = (record: IncomeRecord) => {
    const nextPeriod = parseMonthKey(record.month);
    const existingRecord = incomes.find((item) => item.id === record.id);
    const monthChanged = Boolean(existingRecord && existingRecord.month !== record.month);
    const shouldPromptBudget = !existingRecord || netIncome(existingRecord) !== netIncome(record) || monthChanged;
    const nextIncomes = existingRecord ? incomes.map((item) => (item.id === record.id ? record : item)) : [...incomes, record];

    setIncomes(nextIncomes);
    if (record.month !== monthKey) setMonth(nextPeriod);
    setEditing(null);

    if (shouldPromptBudget) {
      const affectedPeriods = monthChanged && existingRecord ? [parseMonthKey(existingRecord.month), nextPeriod] : [nextPeriod];
      void promptBudgetAdjustment(affectedPeriods, nextIncomes, record.month);
    }
  };
  const deleteIncome = async (record: IncomeRecord) => {
    const label = record.title.trim() || '이 수입';
    const notices: string[] = [];
    if (record.recurring) notices.push('이 달 내역만 삭제되고 고정 수입 설정은 유지돼요.');
    if (record.status === '입금 완료') notices.push('실제 계좌 잔액은 자동으로 차감되지 않아요.');

    const confirmed = await dialog.confirm({
      title: `${label} 내역을 삭제할까요?`,
      description: notices.join('\n'),
      cancelText: '취소',
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!confirmed) return;

    const nextIncomes = incomes.filter((item) => item.id !== record.id);
    setIncomes(nextIncomes);
    setEditing(null);

    if (netIncome(record) !== 0) {
      const targetPeriod = parseMonthKey(record.month);
      void promptBudgetAdjustment([targetPeriod], nextIncomes, record.month);
    }
  };
  const openFixedSettings = () => router.push(`/preview/settings/fixed${window.location.search}#fixed-income`);
  const handlePeriodChange = async (next: PeriodMonthValue) => {
    if (isDesignMonthCreated(next, createdMonthKeys)) {
      setMonth(next);
      const params = new URLSearchParams(window.location.search);
      params.set('month', formatMonth(next));
      params.delete('year');
      router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
      return;
    }
    if (!canCreateDesignMonth(next, createdMonthKeys)) return;
    const ok = await dialog.confirm({
      title: `${next.year}년 ${next.month}월 가계부를 만들까요?`,
      description: '이전월은 바로 다음월의 분류와 예산을 복사하고, 미래월은 현재 활성 분류와 기본 예산을 적용해요.',
      confirmText: '만들기'
    });
    if (!ok) return;
    setCreatedMonthKeys((current) => new Set(current).add(`${next.year}-${String(next.month).padStart(2, '0')}`));
    setMonth(next);
    const params = new URLSearchParams(window.location.search);
    params.set('month', formatMonth(next));
    params.delete('year');
    router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <DesignAppShell
      activeNav="income"
      title="수입 내역"
      periodControl={
        <PeriodPicker
          mode="month"
          valueWeight="semibold"
          value={month}
          onChange={(next) => void handlePeriodChange(next)}
          getCellStatus={(target) => getDesignMonthCellStatus(target, createdMonthKeys)}
        />
      }
      mobilePeriodInTitle
    >
      {monthIncomes.length > 0 ? (
        <SummaryHeroCard
          variant="hero-income"
          aria-label={activeFilters ? '검색 결과 수입 요약' : '월별 수입 요약'}
          title="실수령액 합계"
          action={
            activeFilters ? <span className="rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-2.5 py-0.5 text-[11px] font-semibold text-hero-foreground">검색 결과</span> : null
          }
          value={visibleIncomes.length ? formatWon(completed + planned) : '—'}
          mobileSummary={(summaryGroups[1] ?? []).map(({ label, amount }) => ({
            label,
            value: visibleIncomes.length ? formatWon(amount) : '—'
          }))}
          groups={summaryGroups.map((group, index) => ({
            key: group.map(({ label }) => label).join('-'),
            hideOnMobileDetails: index === 1,
            items: group.map(({ label, amount }) => ({
              label,
              value: visibleIncomes.length ? formatWon(amount) : '—'
            }))
          }))}
        />
      ) : null}

      <SearchFilterToolbar
        ariaLabel="수입 검색 및 필터"
        search={<SearchInput size="md" value={search} onValueChange={setSearch} placeholder="내역 검색" aria-label="수입 내역 검색" wrapperClassName="min-w-0 flex-1" />}
        mobileAction={
          <button
            type="button"
            aria-label={filterCount > 0 ? `상세 검색 ${filterCount}개 선택됨` : '상세 검색'}
            onClick={() => setFilterOpen(true)}
            className={cn(
              'inline-flex min-h-control-md shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors md:hidden',
              filterCount > 0 ? 'border-primary bg-primary-tint font-bold text-primary' : 'border-border-strong bg-card font-semibold text-foreground hover:bg-accent/40'
            )}
          >
            <SlidersHorizontal className="size-4 shrink-0" />
            <span className="hidden min-[360px]:inline">상세 검색</span>
            {filterCount > 0 ? (
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-extrabold text-primary-foreground tabular-nums">{filterCount}</span>
            ) : null}
          </button>
        }
        filters={
          <>
            {filters.map((filter) => (
              <FilterMultiSelect key={filter.label} {...filter} />
            ))}
            {activeFilters ? <FilterResetButton onClick={resetSearch} /> : null}
          </>
        }
        filtersClassName="md:gap-2"
      />

      <Card padding="none" className="gap-0 overflow-hidden" aria-label="수입 목록">
        <TransactionListHeader
          title="수입 목록"
          count={visibleIncomes.length}
          trailing={
            <>
              <Button variant="outline" size="sm" aria-label="고정 수입 설정" className="relative px-2.5 after:absolute after:-inset-y-1.5 after:inset-x-0" onClick={openFixedSettings}>
                <Settings />
                <span className="md:hidden">고정</span>
                <span className="hidden md:inline">고정 수입</span>
              </Button>
              <Button variant="income" size="sm" onClick={addIncome}>
                <Plus className="size-4" /> 추가
              </Button>
            </>
          }
        />
        {visibleIncomes.length ? (
          <>
            <ul className="divide-y divide-border md:hidden">
              {visibleIncomes.map((record) => {
                const detailText = incomeDetailText(record);
                const depositAccountName = getIncomeDepositAccountName(record.accountId);
                return (
                  <li key={record.id}>
                    <TransactionMobileRow
                      onClick={() => setEditing(record)}
                      date={<span className="text-xs font-medium text-muted-foreground tabular-nums">{formatDate(record.date)}</span>}
                      category={<span className="truncate text-xs font-medium text-muted-foreground">{record.kind}</span>}
                      content={
                        <div className="min-w-0 flex flex-col gap-0.5">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-foreground">{record.title}</span>
                            {recurringIcon(record)}
                          </div>
                          {detailText ? <span className="truncate text-xs text-muted-foreground">{detailText}</span> : null}
                        </div>
                      }
                      amount={<strong className="shrink-0 text-sm font-extrabold text-income tabular-nums">{formatWon(netIncome(record))}</strong>}
                      metadata={
                        <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                          <MemberAvatar name={record.owner} mode="icon-hover" size="xs" />
                          <span className="truncate">{depositAccountName ?? '—'}</span>
                        </div>
                      }
                      status={statusBadge(record.status)}
                    />
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                    <th scope="col" className="w-16 px-2 py-3 text-center font-medium text-muted-foreground whitespace-nowrap">
                      입금일
                    </th>
                    <th scope="col" className="w-24 px-2 py-3 text-center font-medium text-muted-foreground whitespace-nowrap">
                      분류
                    </th>
                    <th scope="col" className="px-3 py-3 text-left font-medium text-muted-foreground">
                      내용
                    </th>
                    <th scope="col" className="w-36 px-3 py-3 text-left font-medium text-muted-foreground whitespace-nowrap lg:w-44">
                      입금 계좌 · 구성원
                    </th>
                    <th scope="col" className="w-24 px-3 py-3 text-center font-medium text-muted-foreground whitespace-nowrap">
                      입금 상태
                    </th>
                    <th scope="col" className="w-28 py-3 pr-4 pl-2 text-right font-medium text-muted-foreground whitespace-nowrap">
                      실수령액
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleIncomes.map((record) => {
                    const detailText = incomeDetailText(record);
                    const depositAccountName = getIncomeDepositAccountName(record.accountId);
                    return (
                      <tr key={record.id} onClick={() => setEditing(record)} className="cursor-pointer transition-colors hover:bg-muted/40">
                        <td className="px-2 py-3.5 text-center text-xs text-muted-foreground tabular-nums whitespace-nowrap">{formatDate(record.date)}</td>
                        <td className="px-2 py-3.5 text-center align-middle text-xs font-medium text-foreground whitespace-nowrap">{record.kind}</td>
                        <td className="min-w-0 px-3 py-3.5">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate font-bold text-foreground">{record.title}</span>
                              {recurringIcon(record)}
                            </div>
                            {detailText ? <span className="truncate text-xs text-muted-foreground">{detailText}</span> : null}
                          </div>
                        </td>
                        <td className="min-w-0 px-3 py-3.5">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <p className="truncate text-xs font-medium text-foreground">{depositAccountName ?? '—'}</p>
                            <div className="flex min-w-0 items-center gap-1.5">
                              <MemberAvatar name={record.owner} mode="icon-hover" size="xs" />
                              <span className="truncate text-xs text-muted-foreground">{record.owner}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-center whitespace-nowrap">{statusBadge(record.status)}</td>
                        <td className="py-3.5 pr-4 pl-2 text-right whitespace-nowrap tabular-nums">
                          <strong className="font-extrabold text-income">{formatWon(netIncome(record))}</strong>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <EmptyState
            title={monthIncomes.length ? '조건에 맞는 수입이 없어요' : '이 달에 등록된 수입이 없어요'}
            actions={
              monthIncomes.length ? (
                <Button variant="outline" size="sm" onClick={resetSearch}>
                  필터 초기화
                </Button>
              ) : undefined
            }
          />
        )}
      </Card>

      <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
        <SheetContent side="bottom" aria-describedby={undefined}>
          <SheetHeader>
            <SheetTitle>상세 검색</SheetTitle>
          </SheetHeader>
          <SheetBody className="gap-4">
            {filters.map((filter) => (
              <FilterChipGroup key={filter.label} {...filter} />
            ))}
          </SheetBody>
          <SheetFooter className="grid grid-cols-3 gap-2">
            <Button variant="outline" disabled={!filterCount} onClick={resetFilters}>
              초기화
            </Button>
            <Button className="col-span-2 tabular-nums" onClick={() => setFilterOpen(false)}>
              {visibleIncomes.length}건 보기
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {editing ? (
        <IncomeEditor
          key={editing.id}
          record={editing}
          existing={incomes.some((item) => item.id === editing.id)}
          onClose={() => setEditing(null)}
          onSave={saveIncome}
          onReflectIncomeBalance={(accountId, delta) =>
            updateSettingsStore(activeLedgerId, (current) => ({
              ...current,
              assets: current.assets.map((asset) => (asset.id === accountId ? { ...asset, currentBalance: asset.currentBalance + delta, updatedAt: '방금' } : asset))
            }))
          }
          onApplyFixedIncomes={applyFixedIncomes}
          onDelete={(target) => void deleteIncome(target)}
          onViewAssets={() => router.push(`/preview/assets${window.location.search}`)}
          fixedIncomeRules={fixedIncomes}
          fixedIncomeAssets={assets}
          appliedFixedIncomeRuleIds={incomes.filter((item) => item.month === monthKey && item.sourceRuleId).map((item) => item.sourceRuleId!)}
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
        year={activeBudgetTarget?.year ?? month.year}
        month={activeBudgetTarget?.month ?? month.month}
        title={budgetTargets.length > 1 ? '예산 관리' : undefined}
        description={budgetTargets.length > 1 ? '반영월이 변경된 두 월의 예산을 함께 조정해요.' : undefined}
        periodTabs={budgetTargets.length > 1 ? budgetPeriodTabs : undefined}
        activePeriodKey={activeBudgetMonthKey}
        onSelectPeriod={(nextKey) => {
          setActiveBudgetKey(nextKey);
          setBudgetError('');
        }}
        categories={budgetTargetCategories}
        hasMonthIncome={budgetTargetIncomes.length > 0}
        budgetIncome={budgetTargetIncomeTotal}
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
        confirming={budgetConfirming}
        onSubmit={handleSaveBudget}
        onManageCategories={() => {
          setBudgetTargets([]);
          setActiveBudgetKey('');
          void dialog.alert({ title: '분류 관리', description: '가계부 설정의 분류 관리 화면은 아직 준비되지 않았어요.' });
        }}
      />
    </DesignAppShell>
  );
};
