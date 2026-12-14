'use client';

import { CATEGORY_NATURE_LABELS } from '@repo/domain';
import { FilterMultiSelect, PeriodPicker, SummaryHeroCard, dialog, type PeriodCellStatus, type PeriodMonthValue } from '@repo/ui-composition';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  NoticeBox,
  ProgressBar,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn
} from '@repo/ui-core';
import { AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type CSSProperties, type SubmitEvent } from 'react';

import { IncomeDetails } from '@/previews/settlement/AnnualIncomeTable';
import { AnnualSettlementNotice, AnnualSettlementView } from '@/previews/settlement/AnnualSettlementView';
import { BudgetEditOverlay } from '@/previews/settlement/BudgetEditOverlay';
import { InitialCarryoverEditor, type InitialCarryovers } from '@/previews/settlement/InitialCarryoverEditor';
import { MonthlyCardAccountPayments } from '@/previews/settlement/MonthlyCardAccountPayments';
import { MonthlyCardPayments } from '@/previews/settlement/MonthlyCardPayments';
import { MONTHLY_CHART_COLORS, MonthlySpendingChart } from '@/previews/settlement/MonthlySpendingChart';
import { SettlementOnboardingChecklist } from '@/previews/settlement/SettlementOnboardingChecklist';
import { ANNUAL_CATEGORIES, ANNUAL_OWNERS, FIRST_DEMO_LEDGER_MONTH, annualIncomeNet, getAnnualExample, type AnnualCategory, type AnnualOwner } from '@/previews/settlement/annual-settlement-data';
import { MONTHLY_CARDS, buildMonthlyCardPerformanceRules } from '@/previews/settlement/monthly-card-data';
import { CardPerformanceCard } from '@/shared/CardPerformanceCard';
import { CategoryIcon } from '@/shared/CategoryIcon';
import { DesignAppShell } from '@/shared/DesignAppShell';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { formatSignedWon, formatWon } from '@/shared/design-format';
import { useActiveLedgerId } from '@/shared/design-ledger-settings';
import { addMonthsToPeriod, formatYearMonth } from '@/shared/expense-form/expense-form-model';

const tableWon = (amount: number) => formatWon(amount).replace(/원$/, '');
const budgetDifferenceSummary = (difference: number) => (difference > 0 ? `월 예산이 수입보다 ${formatWon(difference)} 적어요.` : `월 예산이 수입보다 ${formatWon(-difference)} 많아요.`);

type SettlementTab = 'monthly' | 'yearly';
type SettlementOwnerId = Exclude<AnnualOwner, 'all'>;

const selectableSettlementOwners = ANNUAL_OWNERS.filter((item): item is { id: SettlementOwnerId; label: string } => item.id !== 'all');
const settlementOwnerOptions = selectableSettlementOwners.map((item) => item.label);

type CategoryBudgetItem = {
  id: AnnualCategory;
  name: string;
  budget: number;
  carryOver: number;
  spent: number;
  filteredSpent: number;
};

const getMonthCellStatus = ({ year, month }: { year: number; month?: number }): PeriodCellStatus | undefined => {
  if (!month) {
    return undefined;
  }
  if (year === 2025 || (year === 2026 && month <= 11)) {
    return { badge: '생성 완료', tone: 'default' };
  }
  if (year === 2026 && month === 12) {
    return { badge: '미생성', tone: 'muted' };
  }
  return { disabled: true, tone: 'muted' };
};

export const SettlementPreview = ({
  initialBudgetOpen,
  initialPeriod = { year: 2026, month: 11 },
  initialYear,
  initialMode = 'monthly'
}: {
  initialBudgetOpen?: boolean;
  initialPeriod?: PeriodMonthValue;
  initialYear?: number;
  initialMode?: SettlementTab;
} = {}) => {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SettlementTab>(initialMode);

  const [periodMonth, setPeriodMonth] = useState(initialPeriod);
  const [periodYear, setPeriodYear] = useState(initialYear ?? initialPeriod.year);
  const activeLedgerId = useActiveLedgerId();
  const [initialCarryoversByLedger, setInitialCarryoversByLedger] = useState<Record<string, InitialCarryovers>>({});
  const initialCarryovers = initialCarryoversByLedger[activeLedgerId] ?? {};
  const isFirstLedgerMonth = periodMonth.year === FIRST_DEMO_LEDGER_MONTH.year && periodMonth.month === FIRST_DEMO_LEDGER_MONTH.month;
  const [selectedOwners, setSelectedOwners] = useState<Set<string>>(() => new Set());
  const [cardCompanies, setCardCompanies] = useState<Set<string>>(() => new Set());
  const [budgetNatureFilter, setBudgetNatureFilter] = useState<'all' | 'consumption' | 'saving'>('all');

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const month = params.get('month');
      const monthMatch = month ? /^(202[56])-(0[1-9]|1[0-2])$/.exec(month) : null;
      const year = params.get('year');
      const yearMatch = year ? /^(202[56])$/.exec(year) : null;

      if (monthMatch) {
        setPeriodMonth({ year: Number(monthMatch[1]), month: Number(monthMatch[2]) });
        setActiveTab('monthly');
      } else if (yearMatch) {
        setPeriodYear(Number(yearMatch[1]));
        setActiveTab('yearly');
      } else {
        setPeriodMonth({ year: 2026, month: 11 });
        setPeriodYear(2026);
        setActiveTab('monthly');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const selectedOwnerItems = selectableSettlementOwners.filter((item) => selectedOwners.has(item.label));
  const isAllOwners = selectedOwnerItems.length === 0 || selectedOwnerItems.length === selectableSettlementOwners.length;
  const hasSelectedOwners = !isAllOwners;
  const selectedOwnerIds = selectedOwnerItems.map((item) => item.id);
  const selectedOwnerLabels = selectedOwnerItems.map((item) => item.label);
  const selectedOwnerSummary = selectedOwnerLabels.length <= 2 ? selectedOwnerLabels.join(', ') : `${selectedOwnerLabels[0]} 외 ${selectedOwnerLabels.length - 1}개`;
  const ownerSelection: SettlementOwnerId[] | null = isAllOwners ? null : selectedOwnerIds;
  const ownerCards = MONTHLY_CARDS.filter((card) => isAllOwners || selectedOwners.has(card.owner));
  const hasCreditCard = ownerCards.some((card) => card.kind === 'credit');
  const cardCompanyOptions = [...new Set(ownerCards.map((card) => card.company))];
  const currentPeriodKey = formatYearMonth(periodMonth);
  const visibleCards = ownerCards
    .filter((card) => cardCompanies.size === 0 || cardCompanies.has(card.company))
    .sort((a, b) => {
      const perfDiff = (b.performance[currentPeriodKey] ?? 0) - (a.performance[currentPeriodKey] ?? 0);
      if (perfDiff !== 0) return perfDiff;
      return (b.bills[currentPeriodKey]?.amount ?? 0) - (a.bills[currentPeriodKey]?.amount ?? 0);
    });
  const previousMonth = addMonthsToPeriod(periodMonth, -1);
  const [budgetOverrides, setBudgetOverrides] = useState<Record<string, number>>({});
  const [budgetEditOpen, setBudgetEditOpen] = useState(() => Boolean(initialBudgetOpen));
  const [budgetDraft, setBudgetDraft] = useState<Partial<Record<AnnualCategory, number | null>>>(() => {
    if (!initialBudgetOpen) return {};
    const initialMonthBudgets = getAnnualExample(initialPeriod.year).budgets.filter((entry) => entry.month === initialPeriod.month);
    return Object.fromEntries(
      ANNUAL_CATEGORIES.filter((category) => initialMonthBudgets.some((entry) => entry.category === category.id)).map((category) => [
        category.id,
        initialMonthBudgets.filter((entry) => entry.category === category.id).reduce((total, entry) => total + entry.amount, 0)
      ])
    );
  });
  const [budgetError, setBudgetError] = useState('');
  const [budgetConfirming, setBudgetConfirming] = useState(false);
  const [budgetDetailsOpen, setBudgetDetailsOpen] = useState(false);
  const monthlyExample = getAnnualExample(periodMonth.year);
  const monthBudgets = monthlyExample.budgets.filter((entry) => entry.month === periodMonth.month);
  const categoryBudgets: (CategoryBudgetItem & { nature: 'consumption' | 'saving' })[] = ANNUAL_CATEGORIES.filter(
    (category) => monthBudgets.some((entry) => entry.category === category.id) || initialCarryovers[category.id] != null
  ).map((category) => {
    const monthCategoryExpenses = monthlyExample.expenses.filter((entry) => entry.month === periodMonth.month && entry.category === category.id);
    const defaultBudget = monthBudgets.filter((entry) => entry.category === category.id).reduce((total, entry) => total + entry.amount, 0);
    return {
      id: category.id,
      name: category.name,
      nature: category.nature,
      budget: budgetOverrides[`${periodMonth.year}-${periodMonth.month}-${category.id}`] ?? defaultBudget,
      defaultBudget,
      carryOver:
        (initialCarryovers[category.id] ?? 0) +
        monthlyExample.budgets.filter((entry) => entry.month < periodMonth.month && entry.category === category.id).reduce((total, entry) => total + entry.amount, 0) -
        monthlyExample.expenses.filter((entry) => entry.month < periodMonth.month && entry.category === category.id).reduce((total, entry) => total + entry.amount, 0),
      spent: monthCategoryExpenses.reduce((total, entry) => total + entry.amount, 0),
      filteredSpent: monthCategoryExpenses.filter((entry) => isAllOwners || selectedOwnerIds.includes(entry.owner)).reduce((total, entry) => total + entry.amount, 0)
    };
  });
  const totals = categoryBudgets.reduce(
    (acc, item) => ({
      budget: acc.budget + item.budget,
      carryOver: acc.carryOver + item.carryOver,
      spent: acc.spent + item.spent,
      filteredSpent: acc.filteredSpent + item.filteredSpent,
      savingSpent: acc.savingSpent + (item.nature === 'saving' ? item.spent : 0)
    }),
    {
      budget: 0,
      carryOver: 0,
      spent: 0,
      filteredSpent: 0,
      savingSpent: 0
    }
  );
  const totalConsumptionSpent = Math.max(0, totals.spent - totals.savingSpent);
  const remainingTotal = totals.budget + totals.carryOver - totals.spent;
  const totalAvailable = totals.budget + totals.carryOver;
  const sectionCategoryBudgets = budgetNatureFilter === 'all' ? categoryBudgets : categoryBudgets.filter((item) => item.nature === budgetNatureFilter);
  const sectionTotals = sectionCategoryBudgets.reduce(
    (acc, item) => ({
      budget: acc.budget + item.budget,
      carryOver: acc.carryOver + item.carryOver,
      spent: acc.spent + item.spent,
      filteredSpent: acc.filteredSpent + item.filteredSpent
    }),
    { budget: 0, carryOver: 0, spent: 0, filteredSpent: 0 }
  );
  const sectionRemainingTotal = sectionTotals.budget + sectionTotals.carryOver - sectionTotals.spent;
  const sectionTotalAvailable = sectionTotals.budget + sectionTotals.carryOver;
  const sectionTotalUsage = sectionTotalAvailable > 0 ? Math.round((sectionTotals.spent / sectionTotalAvailable) * 100) : null;
  const sectionExceededCategories = sectionCategoryBudgets.filter((item) => item.spent > item.budget + item.carryOver).length;
  const draftValues = categoryBudgets.map((item) => budgetDraft[item.id]);
  const draftTotal = draftValues.every((value) => value != null && Number.isSafeInteger(value)) ? draftValues.reduce<number>((total, value) => total + (value ?? 0), 0) : null;
  const monthIncomes = monthlyExample.incomes.filter((income) => income.month === periodMonth.month);
  const budgetIncome = monthIncomes.reduce((total, income) => total + annualIncomeNet(income), 0);
  const filteredMonthIncomes = monthIncomes.filter((income) => isAllOwners || selectedOwnerIds.includes(income.owner));
  const filteredIncomeTotal = filteredMonthIncomes.reduce((total, income) => total + annualIncomeNet(income), 0);
  const prevYearExample = getAnnualExample(previousMonth.year);
  const prevMonthIncomes = prevYearExample.incomes.filter((income) => income.month === previousMonth.month);
  const filteredPrevMonthIncomes = prevMonthIncomes.filter((income) => isAllOwners || selectedOwnerIds.includes(income.owner));
  const filteredPrevIncomeTotal = filteredPrevMonthIncomes.reduce((total, income) => total + annualIncomeNet(income), 0);
  const incomeMonthDiff = filteredMonthIncomes.length > 0 && filteredPrevMonthIncomes.length > 0 ? filteredIncomeTotal - filteredPrevIncomeTotal : null;

  const prevMonthExpenses = prevYearExample.expenses.filter((entry) => entry.month === previousMonth.month);
  const filteredPrevExpenseTotal = prevMonthExpenses
    .filter((entry) => {
      if (!isAllOwners && !selectedOwnerIds.includes(entry.owner)) return false;
      if (budgetNatureFilter === 'all') return true;
      const categoryMeta = ANNUAL_CATEGORIES.find((category) => category.id === entry.category);
      return (categoryMeta?.nature ?? 'consumption') === budgetNatureFilter;
    })
    .reduce((total, entry) => total + entry.amount, 0);
  const isCurrentDemoMonth = periodMonth.year === 2026 && periodMonth.month === 11;
  const currMonthLastDay = new Date(periodMonth.year, periodMonth.month, 0).getDate();
  const prevMonthLastDay = new Date(previousMonth.year, previousMonth.month, 0).getDate();
  const referenceDay = isCurrentDemoMonth ? 24 : currMonthLastDay;
  // 당월 말일(2/28·2/29·30·31일)이거나 전월에 해당 일자가 없으면 전월 말일과 비교
  const prevReferenceDay = referenceDay >= currMonthLastDay ? prevMonthLastDay : Math.min(referenceDay, prevMonthLastDay);
  const isMonthEndComparison = referenceDay >= currMonthLastDay || prevReferenceDay >= prevMonthLastDay;
  // 일별 누적 지출 비교 포인트 (1일 ~ 말일, 자연스러운 일별 지출 변동 반영)
  const cumulativePaceCheckpoints = (() => {
    const prevAnchors = [
      { day: 1, ratio: 0.08 },
      { day: 5, ratio: 0.22 },
      { day: 10, ratio: 0.41 },
      { day: 15, ratio: 0.58 },
      { day: 20, ratio: 0.74 },
      { day: 24, ratio: 0.86 },
      { day: currMonthLastDay, ratio: 1.0 }
    ];
    const currAnchors = [
      { day: 1, ratio: 0.1 },
      { day: 5, ratio: 0.26 },
      { day: 10, ratio: 0.44 },
      { day: 15, ratio: 0.62 },
      { day: 20, ratio: 0.84 },
      { day: referenceDay, ratio: 1.0 },
      { day: currMonthLastDay, ratio: 1.0 }
    ];
    const ratioAtDay = (day: number, anchors: Array<{ day: number; ratio: number }>) => [...anchors].reverse().find((anchor) => day >= anchor.day)?.ratio ?? 0;
    return Array.from({ length: currMonthLastDay }, (_, idx) => {
      const day = idx + 1;
      return {
        day,
        prevRatio: ratioAtDay(day, prevAnchors),
        currRatio: ratioAtDay(day, currAnchors)
      };
    });
  })();
  const prevSameDayAmount = Math.round(filteredPrevExpenseTotal * (isMonthEndComparison ? 1 : 0.86));
  const expenseSameDayDiff = filteredPrevExpenseTotal > 0 ? sectionTotals.filteredSpent - prevSameDayAmount : null;

  const incomeOwners = [...new Set(filteredMonthIncomes.map((income) => income.owner))];
  const totalPayments = filteredMonthIncomes.flatMap((income) => income.payments);
  const totalDeductions = filteredMonthIncomes.flatMap((income) => income.deductions);
  const totalPaymentAmount = totalPayments.reduce((sum, item) => sum + item.amount, 0);
  const totalDeductionAmount = totalDeductions.reduce((sum, item) => sum + item.amount, 0);
  const deductionRate = totalPaymentAmount > 0 ? Math.round((totalDeductionAmount / totalPaymentAmount) * 100) : null;
  const netIncomeRate = deductionRate !== null ? Math.max(0, 100 - deductionRate) : null;
  const monthIncomeSection = (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle>수입 · 공제</CardTitle>
      </CardHeader>
      <CardContent>
        {filteredMonthIncomes.length ? (
          <div>
            <div>
              {deductionRate !== null && netIncomeRate !== null ? (
                <div className="mb-3.5 border-b border-border pb-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs tabular-nums">
                    <span className="font-semibold text-muted-foreground">지급액 대비 실수령 · 공제</span>
                    {incomeMonthDiff !== null ? (
                      <Badge size="sm" variant={incomeMonthDiff < 0 ? 'expense' : 'income'} className="font-bold tabular-nums">
                        {incomeMonthDiff === 0 ? `${previousMonth.month}월과 동일` : `${previousMonth.month}월 대비 ${formatSignedWon(incomeMonthDiff)}`}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                    <div title={`실수령 ${netIncomeRate}%`} className="h-full bg-income first:rounded-l-full last:rounded-r-full" style={{ width: `${netIncomeRate}%` }} />
                    {deductionRate > 0 ? (
                      <div title={`공제 ${deductionRate}%`} className="h-full bg-muted-foreground/45 first:rounded-l-full last:rounded-r-full" style={{ width: `${deductionRate}%` }} />
                    ) : null}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-income" />
                      <span>
                        실수령 <strong className="font-semibold text-foreground">{netIncomeRate}%</strong>
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-muted-foreground/45" />
                      <span>
                        공제 <strong className="font-semibold text-foreground">{deductionRate}%</strong>
                      </span>
                    </span>
                  </div>
                </div>
              ) : null}
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <span className="text-sm font-bold text-foreground">수입 합계</span>
                <span className="text-lg font-extrabold text-income">{tableWon(filteredIncomeTotal)}</span>
              </div>
              <dl className="mt-3 space-y-1.5 text-sm tabular-nums">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">지급액</dt>
                  <dd className="font-semibold">{totalPayments.length ? tableWon(totalPayments.reduce((sum, item) => sum + item.amount, 0)) : '—'}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">공제액</dt>
                  <dd className="font-semibold">{totalDeductions.length ? tableWon(totalDeductions.reduce((sum, item) => sum + item.amount, 0)) : '—'}</dd>
                </div>
              </dl>
              <details className="group/total mt-3 border-t border-border">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
                  <span>지급 · 공제 내역</span>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/total:rotate-180" />
                </summary>
                <div className="pb-1">
                  <IncomeDetails records={filteredMonthIncomes} />
                </div>
              </details>
            </div>
            <details className="group/members border-t border-border">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
                <span>구성원별 내역</span>
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/members:rotate-180" />
              </summary>
              <div className="space-y-2">
                {incomeOwners.map((owner) => {
                  const ownerRecords = filteredMonthIncomes.filter((income) => income.owner === owner);
                  const kinds = [...new Set(ownerRecords.map((income) => income.kind))];
                  return (
                    <details key={owner} className="group/owner overflow-hidden rounded-md border border-border bg-background">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-bold tabular-nums [&::-webkit-details-marker]:hidden">
                        <MemberAvatar name={ANNUAL_OWNERS.find((item) => item.id === owner)?.label ?? owner} size="sm" />
                        <span className="ml-auto text-income">{tableWon(ownerRecords.reduce((total, income) => total + annualIncomeNet(income), 0))}</span>
                        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-open/owner:rotate-180" />
                      </summary>
                      <div className="divide-y divide-border border-t border-border">
                        {kinds.map((kind) => {
                          const records = ownerRecords.filter((income) => income.kind === kind);
                          return (
                            <div key={kind} className="px-3 py-3">
                              <div className="mb-3 flex items-center justify-between gap-3 text-sm font-semibold tabular-nums">
                                <span>{kind}</span>
                                <span className="text-income">{tableWon(records.reduce((total, income) => total + annualIncomeNet(income), 0))}</span>
                              </div>
                              <IncomeDetails records={records} />
                            </div>
                          );
                        })}
                      </div>
                    </details>
                  );
                })}
              </div>
            </details>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">등록된 수입이 없어요.</p>
        )}
      </CardContent>
    </Card>
  );

  const handlePeriodChange = async (next: PeriodMonthValue) => {
    if (next.year === 2026 && next.month === 12) {
      const ok = await dialog.confirm({
        title: '2026년 12월 가계부를 만들까요?',
        description: '현재 고정 지출과 예산 설정을 그대로 복사해 시작해요.',
        confirmText: '만들기'
      });
      if (!ok) {
        return;
      }
    }
    setPeriodMonth(next);
    const params = new URLSearchParams(window.location.search);
    params.set('month', formatYearMonth(next));
    params.delete('year');
    router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  };

  const handlePeriodYearChange = (year: number) => {
    setPeriodYear(year);
    const params = new URLSearchParams(window.location.search);
    params.set('year', String(year));
    params.delete('month');
    router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  };

  const handleSettlementTabChange = (value: string) => {
    const nextTab = value as SettlementTab;
    setActiveTab(nextTab);
    const params = new URLSearchParams(window.location.search);
    if (nextTab === 'yearly') {
      params.set('year', String(periodYear));
      params.delete('month');
    } else {
      params.set('month', formatYearMonth(periodMonth));
      params.delete('year');
    }
    router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  };

  const handleEditBudget = () => {
    setBudgetDraft(Object.fromEntries(categoryBudgets.map((item) => [item.id, item.budget])));
    setBudgetError('');
    setBudgetEditOpen(true);
  };

  const handleSaveBudget = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const invalid = categoryBudgets.find((item) => {
      const value = budgetDraft[item.id];
      return value == null || !Number.isSafeInteger(value);
    });
    if (invalid) {
      setBudgetError(`${invalid.name}: 정수 금액을 입력해 주세요.`);
      return;
    }
    if (monthIncomes.length && draftTotal !== null && draftTotal !== budgetIncome) {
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
    setBudgetOverrides((current) => {
      const next = { ...current };
      for (const item of categoryBudgets) {
        const value = budgetDraft[item.id];
        if (value != null) next[`${periodMonth.year}-${periodMonth.month}-${item.id}`] = value;
      }
      return next;
    });
    setBudgetEditOpen(false);
  };

  const settlementTabsControl = (
    <Tabs variant="segment" value={activeTab} onValueChange={handleSettlementTabChange} className="w-auto">
      <TabsList className="w-auto">
        <TabsTrigger value="monthly" className="px-3.5 md:px-4">
          월별
        </TabsTrigger>
        <TabsTrigger value="yearly" className="px-3.5 md:px-4">
          연간
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );

  const headerTitle = activeTab === 'yearly' ? '연간 결산' : '월별 결산';

  const ownerFilter = (mobile: boolean) => (
    <FilterMultiSelect
      label="구성원"
      options={settlementOwnerOptions}
      selected={selectedOwners}
      onChange={(nextOwners) => {
        setSelectedOwners(nextOwners);
        const availableCompanies = new Set(MONTHLY_CARDS.filter((card) => nextOwners.size === 0 || nextOwners.has(card.owner)).map((card) => card.company));
        setCardCompanies((previous) => new Set([...previous].filter((company) => availableCompanies.has(company))));
      }}
      renderOption={(option) => <MemberAvatar name={option} size="xs" />}
      align="end"
      variant="ghost"
      className={mobile ? '-mr-2 min-h-9 max-w-none' : undefined}
    />
  );

  const topNotice =
    activeTab === 'yearly' ? (
      <AnnualSettlementNotice year={periodYear} />
    ) : monthBudgets.length > 0 && monthIncomes.length > 0 && budgetIncome !== totals.budget ? (
      <NoticeBox variant="warning">
        <div className="flex items-start justify-between gap-3 leading-5">
          <p className="min-w-0 font-bold">{budgetDifferenceSummary(budgetIncome - totals.budget)}</p>
          <button type="button" onClick={handleEditBudget} className="inline-flex shrink-0 cursor-pointer font-bold underline underline-offset-2">
            예산 관리
          </button>
        </div>
      </NoticeBox>
    ) : null;

  const periodControl =
    activeTab === 'yearly' ? (
      <PeriodPicker mode="year" value={periodYear} onChange={handlePeriodYearChange} valueWeight="semibold" />
    ) : (
      <PeriodPicker mode="month" value={periodMonth} onChange={(val) => void handlePeriodChange(val)} getCellStatus={getMonthCellStatus} valueWeight="semibold" />
    );

  return (
    <DesignAppShell
      activeNav="settlement"
      title={headerTitle}
      topNotice={topNotice}
      beforePeriodRow={<SettlementOnboardingChecklist />}
      periodControl={periodControl}
      desktopPeriodRow={
        <>
          {periodControl}
          {ownerFilter(false)}
        </>
      }
      mobileActions={settlementTabsControl}
      mobilePeriodRight={ownerFilter(true)}
      desktopActions={settlementTabsControl}
    >
      <Tabs value={activeTab} onValueChange={handleSettlementTabChange}>
        <TabsContent value="monthly" className="-mt-2.5 flex flex-col gap-stack-mobile lg:-mt-3.5 lg:gap-stack-desktop">
          {monthBudgets.length ? (
            <>
              <section aria-label="월별 예산 요약">
                <SummaryHeroCard
                  variant="hero"
                  title="남은 생활비"
                  titleAs="span"
                  helpLabel="남은 생활비 계산 기준 보기"
                  helpText={
                    <div className="space-y-2.5">
                      <p className="font-bold text-foreground">남은 생활비는 어떻게 계산되나요?</p>
                      <p className="text-muted-foreground">
                        카드값·계좌·현금 지출과 예정 지출을 모두 빼서 <strong className="font-bold text-foreground">지금 실제로 써도 되는 돈</strong>을 보여드려요.
                      </p>
                      <dl className="space-y-1 rounded-lg bg-muted/50 p-2.5 text-[11px] tabular-nums">
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">전월 이월금</dt>
                          <dd className="font-semibold text-foreground">{formatSignedWon(totals.carryOver)}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">이번 달 예산</dt>
                          <dd className="font-semibold text-foreground">{formatSignedWon(totals.budget)}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">지출 (카드·예정 포함)</dt>
                          <dd className="font-semibold text-expense">-{formatWon(totals.spent)}</dd>
                        </div>
                        <div className="flex justify-between gap-2 border-t border-border pt-1.5 font-bold">
                          <dt className="text-foreground">남은 생활비</dt>
                          <dd className="text-primary">{formatWon(remainingTotal)}</dd>
                        </div>
                      </dl>
                    </div>
                  }
                  badge={
                    remainingTotal < 0 || !isAllOwners ? (
                      <>
                        {remainingTotal < 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-400/25 px-2.5 py-0.5 text-[11px] font-semibold text-rose-100">
                            <AlertTriangle aria-hidden="true" className="size-3" />
                            예산 초과
                          </span>
                        ) : null}
                        {!isAllOwners ? <span className="rounded-full bg-hero-foreground/15 px-2 py-0.5 text-[11px] font-semibold text-hero-foreground">구성원 전체 기준</span> : null}
                      </>
                    ) : null
                  }
                  action={
                    <button
                      type="button"
                      onClick={() => router.push(`/preview/assets${window.location.search}`)}
                      className="-my-2 inline-flex min-h-9 cursor-pointer items-center gap-0.5 text-xs font-bold text-hero-foreground/90 hover:underline"
                    >
                      자산 현황 <ChevronRight aria-hidden="true" className="size-4" />
                    </button>
                  }
                  value={formatWon(remainingTotal)}
                  subContent={remainingTotal < 0 ? <p className="text-xs text-hero-foreground/85 break-keep">이월 포함 예산을 {formatWon(-remainingTotal)} 초과했어요.</p> : null}
                  items={[
                    { label: '수입', value: formatWon(budgetIncome) },
                    { label: '예산', value: formatWon(totalAvailable), helpLabel: '예산 기준 안내', helpText: '전월 이월금과 이번 달 예산을 합산한 금액이에요.' },
                    { label: '지출', value: formatWon(totals.spent), helpLabel: '지출 기준 안내', helpText: '소비 지출과 저축·투자 금액이 모두 포함된 금액이에요.' }
                  ]}
                />
              </section>

              {/* Section 1.5: Visual Overview (Income vs Expense & Category Spending Share) */}
              {(() => {
                const incomeAmount = monthIncomes.length ? budgetIncome : 0;
                const expenseAmount = totals.spent;
                const savingSpent = totals.savingSpent;
                const consumptionSpent = totalConsumptionSpent;
                const maxFlow = Math.max(incomeAmount, expenseAmount, 1);
                const incomePct = Math.round((incomeAmount / maxFlow) * 100);
                const expensePct = Math.round((expenseAmount / maxFlow) * 100);
                const consumptionPct = Math.round((consumptionSpent / maxFlow) * 100);
                const savingPct = Math.max(0, expensePct - consumptionPct);
                const spendToIncomePct = incomeAmount > 0 ? Math.round((expenseAmount / incomeAmount) * 100) : null;
                const savingToIncomePct = incomeAmount > 0 ? Math.round((savingSpent / incomeAmount) * 100) : null;
                const netBalance = incomeAmount - expenseAmount;

                const rankedCategories = categoryBudgets
                  .map((item, index) => ({
                    id: item.id,
                    name: item.name,
                    nature: item.nature,
                    spent: item.filteredSpent,
                    color: MONTHLY_CHART_COLORS[index % MONTHLY_CHART_COLORS.length] ?? 'hsl(var(--primary))'
                  }))
                  .filter((item) => item.spent > 0)
                  .sort((a, b) => b.spent - a.spent);
                const totalCategorySpent = rankedCategories.reduce((sum, item) => sum + item.spent, 0);
                const topLegendCategories =
                  rankedCategories.length > 4
                    ? [
                        ...rankedCategories.slice(0, 3),
                        {
                          id: '__rest__',
                          name: `외 ${rankedCategories.length - 3}개`,
                          nature: 'consumption' as const,
                          spent: rankedCategories.slice(3).reduce((sum, item) => sum + item.spent, 0),
                          color: 'hsl(var(--muted-foreground) / 0.45)'
                        }
                      ]
                    : rankedCategories;

                return (
                  <section aria-label="월간 지출 요약 그래프" className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <Card className="flex flex-col justify-between gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-foreground">수입 대비 지출</h3>
                        {spendToIncomePct !== null ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={spendToIncomePct > 100 ? 'expense' : 'neutral'} className="font-bold tabular-nums">
                              지출 {spendToIncomePct}%
                            </Badge>
                            {savingToIncomePct !== null && savingSpent > 0 ? (
                              <Badge variant="income" className="font-bold tabular-nums">
                                저축률 {savingToIncomePct}%
                              </Badge>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex flex-col gap-2.5 text-xs tabular-nums">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-muted-foreground">수입</span>
                            <span className="font-bold text-income">{formatWon(incomeAmount)}</span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-income transition-all" style={{ width: `${incomePct}%` }} />
                          </div>
                        </div>

                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-muted-foreground">지출</span>
                            <span className="font-bold text-expense">{formatWon(expenseAmount)}</span>
                          </div>
                          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                            {savingSpent > 0 ? (
                              <>
                                <div className="h-full bg-expense transition-all" style={{ width: `${consumptionPct}%` }} />
                                <div className="h-full bg-income transition-all" style={{ width: `${savingPct}%` }} />
                              </>
                            ) : (
                              <div className="h-full rounded-full bg-expense transition-all" style={{ width: `${expensePct}%` }} />
                            )}
                          </div>
                          {savingSpent > 0 ? (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                              <span className="inline-flex items-center gap-1.5">
                                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-expense" />
                                <span>소비 {formatWon(consumptionSpent)}</span>
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-income" />
                                <span>
                                  {CATEGORY_NATURE_LABELS.saving_investment} {formatWon(savingSpent)}
                                </span>
                              </span>
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {monthIncomes.length > 0 ? (
                        <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs tabular-nums">
                          <span className="text-muted-foreground">수입 − 지출</span>
                          <span className={cn('font-bold', netBalance >= 0 ? 'text-income' : 'text-expense')}>{formatSignedWon(netBalance)}</span>
                        </div>
                      ) : null}
                    </Card>

                    <Card className="flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-foreground">분류별 지출 비율</h3>
                        {totalCategorySpent > 0 ? (
                          <Dialog>
                            <DialogTrigger asChild>
                              <button type="button" className="-my-1 inline-flex cursor-pointer items-center gap-0.5 text-xs font-semibold text-primary hover:underline">
                                <span>전체 보기</span>
                                <ChevronRight aria-hidden="true" className="size-3.5" />
                              </button>
                            </DialogTrigger>
                            <DialogContent
                              aria-describedby={undefined}
                              onOpenAutoFocus={(event) => {
                                event.preventDefault();
                                (event.target as HTMLElement).querySelector<HTMLButtonElement>('button[aria-label="닫기"]')?.focus();
                              }}
                            >
                              <DialogHeader>
                                <DialogTitle>분류별 지출 비율</DialogTitle>
                              </DialogHeader>
                              <DialogBody>
                                <MonthlySpendingChart categories={categoryBudgets.map((item) => ({ id: item.id, name: item.name, spent: item.filteredSpent }))} />
                              </DialogBody>
                            </DialogContent>
                          </Dialog>
                        ) : null}
                      </div>

                      {totalCategorySpent > 0 ? (
                        <>
                          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                            {rankedCategories.map((item) => (
                              <div
                                key={item.id}
                                title={`${item.name} ${Math.round((item.spent / totalCategorySpent) * 100)}%`}
                                style={{ width: `${(item.spent / totalCategorySpent) * 100}%`, backgroundColor: item.color }}
                                className="h-full first:rounded-l-full last:rounded-r-full"
                              />
                            ))}
                          </div>
                          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs tabular-nums">
                            {topLegendCategories.map((item) => {
                              const pct = Math.round((item.spent / totalCategorySpent) * 100);
                              return (
                                <div key={item.id} className="flex min-w-0 items-center justify-between gap-1.5">
                                  <dt className="flex min-w-0 items-center gap-1.5">
                                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                                    <span className="truncate text-muted-foreground">{item.name}</span>
                                    {item.nature === 'saving' ? (
                                      <Badge size="sm" variant="income" className="shrink-0">
                                        {CATEGORY_NATURE_LABELS.saving_investment}
                                      </Badge>
                                    ) : null}
                                  </dt>
                                  <dd className="shrink-0 font-bold text-foreground">{pct}%</dd>
                                </div>
                              );
                            })}
                          </dl>
                        </>
                      ) : (
                        <p className="py-4 text-center text-xs text-muted-foreground">이번 달 지출 내역이 없어요.</p>
                      )}
                    </Card>
                  </section>
                );
              })()}

              <MonthlyCardAccountPayments cards={MONTHLY_CARDS} period={periodMonth} selectedOwners={isAllOwners ? null : selectedOwners} />

              {/* Section 2: Category Budget & Spending */}
              <Card>
                <CardHeader className="flex flex-col gap-2 pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>예산 · 지출</CardTitle>
                    <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                      {isFirstLedgerMonth && (activeLedgerId === 'home' || activeLedgerId === 'personal') ? (
                        <InitialCarryoverEditor
                          key={activeLedgerId}
                          amounts={initialCarryovers}
                          onSave={(amounts) => setInitialCarryoversByLedger((current) => ({ ...current, [activeLedgerId]: amounts }))}
                        />
                      ) : null}
                      <Button type="button" variant="primary" size="sm" onClick={handleEditBudget}>
                        예산 관리
                      </Button>
                    </div>
                  </div>
                  <div role="tablist" aria-label="분류 유형 필터" className="grid w-full grid-cols-3 rounded-lg bg-muted p-0.5 text-xs">
                    {(
                      [
                        { id: 'all', label: '전체' },
                        { id: 'consumption', label: CATEGORY_NATURE_LABELS.consumption },
                        { id: 'saving', label: CATEGORY_NATURE_LABELS.saving_investment }
                      ] as const
                    ).map((tab) => {
                      const active = budgetNatureFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setBudgetNatureFilter(tab.id)}
                          className={cn(
                            'min-h-8 cursor-pointer rounded-md px-2.5 font-semibold transition-colors',
                            active ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                  {isAllOwners && sectionExceededCategories > 0 ? <p className="text-xs font-semibold text-foreground">{sectionExceededCategories}개 분류 예산 초과</p> : null}
                </CardHeader>

                <CardContent>
                  <div>
                    <div>
                      {sectionTotals.filteredSpent > 0 ? (
                        <div className="mb-3.5 border-b border-border pb-3.5">
                          {expenseSameDayDiff !== null ? (
                            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs tabular-nums">
                              <span className="font-semibold text-muted-foreground">
                                {isCurrentDemoMonth
                                  ? isMonthEndComparison
                                    ? `${previousMonth.month}월 전체 대비`
                                    : `전월 동기(${previousMonth.month}.1~${prevReferenceDay}) 대비`
                                  : `${previousMonth.month}월 대비`}
                              </span>
                              <span className={cn('font-bold', expenseSameDayDiff < 0 ? 'text-positive' : expenseSameDayDiff > 0 ? 'text-expense' : 'text-foreground')}>
                                {expenseSameDayDiff === 0 ? '동일' : formatSignedWon(expenseSameDayDiff)}
                              </span>
                            </div>
                          ) : null}
                          {(() => {
                            const maxLineVal = Math.max(filteredPrevExpenseTotal, sectionTotals.filteredSpent, 1);
                            const compactWon = (amount: number) => (Math.abs(amount) >= 10_000 ? `${Math.round(amount / 10_000).toLocaleString('ko-KR')}만` : formatWon(amount));
                            const padTop = 18;
                            const padBottom = 10;
                            const plotH = 100 - padTop - padBottom;
                            const toXPct = (day: number) => 2 + ((day - 1) / Math.max(1, currMonthLastDay - 1)) * 96;
                            const toX = (day: number) => toXPct(day) * 12;
                            const toY = (val: number) => padTop + plotH - (val / maxLineVal) * plotH;

                            const prevPoints = cumulativePaceCheckpoints.map((pt) => {
                              const amount = Math.round(filteredPrevExpenseTotal * pt.prevRatio);
                              return { day: pt.day, amount, x: toX(pt.day), xPct: toXPct(pt.day), y: toY(amount) };
                            });
                            const currPoints = cumulativePaceCheckpoints
                              .filter((pt) => pt.day <= referenceDay)
                              .map((pt) => {
                                const amount = Math.round(sectionTotals.filteredSpent * pt.currRatio);
                                return { day: pt.day, amount, x: toX(pt.day), xPct: toXPct(pt.day), y: toY(amount) };
                              });
                            const lastCurr = currPoints[currPoints.length - 1];
                            const lastPrev = prevPoints[prevPoints.length - 1];
                            const prevRefPoint = isCurrentDemoMonth && !isMonthEndComparison ? prevPoints.find((p) => p.day === prevReferenceDay) : undefined;
                            const prevComparePoint = prevRefPoint ?? lastPrev;
                            const pointAlignClass = (xPct: number) => (xPct > 88 ? '-translate-x-full' : xPct < 12 ? 'translate-x-0' : '-translate-x-1/2');
                            const tickClassForDay = (day: number) => {
                              if (day === 1 || day === currMonthLastDay) return 'inline';
                              const nearEnd = day >= currMonthLastDay - 1;
                              const onMobile = day === 15;
                              const onSm = !nearEnd && day % 5 === 0;
                              const onMd = !nearEnd && (day - 1) % 3 === 0;
                              const onLg = !nearEnd && day % 2 === 1;
                              return cn(onMobile ? 'inline' : 'hidden', onSm ? 'sm:inline' : 'sm:hidden', onMd ? 'md:inline' : 'md:hidden', onLg ? 'lg:inline' : 'lg:hidden', 'xl:inline');
                            };
                            const dotVisibleClass = (day: number, isEnd: boolean) => {
                              if (isEnd || day === 1 || day === currMonthLastDay) return 'block';
                              const nearEnd = day >= currMonthLastDay - 1;
                              const onMobile = day === 15;
                              const onSm = !nearEnd && day % 5 === 0;
                              const onMd = !nearEnd && (day - 1) % 3 === 0;
                              const onLg = !nearEnd && day % 2 === 1;
                              return cn(onMobile ? 'block' : 'hidden', onSm ? 'sm:block' : 'sm:hidden', onMd ? 'md:block' : 'md:hidden', onLg ? 'lg:block' : 'lg:hidden', 'xl:block');
                            };

                            return (
                              <div className="mt-2">
                                <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                                  {filteredPrevExpenseTotal > 0 ? (
                                    <span className="inline-flex items-center gap-1">
                                      <span aria-hidden="true" className="inline-block h-0.5 w-3 border-t border-dashed border-muted-foreground/70" />
                                      {previousMonth.month}월 누적{lastPrev ? ` (${compactWon(lastPrev.amount)})` : ''}
                                    </span>
                                  ) : null}
                                  <span className="inline-flex items-center gap-1 font-semibold text-expense">
                                    <span aria-hidden="true" className="inline-block size-2 rounded-full bg-expense" />
                                    {periodMonth.month}월 누적{isCurrentDemoMonth ? ` (~${referenceDay}일)` : ''}
                                  </span>
                                </div>
                                <div
                                  className="relative h-24 w-full md:h-28"
                                  role="img"
                                  aria-label={filteredPrevExpenseTotal > 0 ? '전월 대비 누적 지출 추이 그래프' : '이번 달 누적 지출 추이 그래프'}
                                >
                                  <svg viewBox="0 0 1200 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
                                    <line
                                      x1="0"
                                      y1={padTop + plotH / 2}
                                      x2="1200"
                                      y2={padTop + plotH / 2}
                                      stroke="hsl(var(--border))"
                                      strokeWidth="1"
                                      strokeDasharray="3 3"
                                      vectorEffect="non-scaling-stroke"
                                    />
                                    <line x1="0" y1={padTop + plotH} x2="1200" y2={padTop + plotH} stroke="hsl(var(--border-strong))" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                                    {filteredPrevExpenseTotal > 0 ? (
                                      <polyline
                                        fill="none"
                                        stroke="hsl(var(--muted-foreground) / 0.5)"
                                        strokeWidth="2"
                                        strokeDasharray="5 4"
                                        vectorEffect="non-scaling-stroke"
                                        points={prevPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                                      />
                                    ) : null}
                                    <polyline
                                      fill="none"
                                      stroke="hsl(var(--expense))"
                                      strokeWidth="2.5"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      vectorEffect="non-scaling-stroke"
                                      points={currPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                                    />
                                  </svg>
                                  {filteredPrevExpenseTotal > 0
                                    ? prevPoints.map((p) => {
                                        const isRef = Boolean(prevRefPoint && p.day === prevRefPoint.day);
                                        const isLast = p.day === currMonthLastDay;
                                        return (
                                          <span
                                            key={`prev-${p.day}`}
                                            aria-hidden="true"
                                            className={cn(
                                              'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full',
                                              isRef ? 'size-2 bg-muted-foreground' : 'size-1.5 bg-muted-foreground/55',
                                              dotVisibleClass(p.day, isLast || isRef)
                                            )}
                                            style={{ left: `${p.xPct}%`, top: `${p.y}%` }}
                                          />
                                        );
                                      })
                                    : null}
                                  {currPoints.map((p) => {
                                    const isLast = Boolean(lastCurr && p.day === lastCurr.day);
                                    return (
                                      <span
                                        key={`curr-${p.day}`}
                                        aria-hidden="true"
                                        className={cn(
                                          'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-expense',
                                          isLast ? 'size-2.5 bg-expense' : 'size-1.5 bg-card',
                                          dotVisibleClass(p.day, isLast)
                                        )}
                                        style={{ left: `${p.xPct}%`, top: `${p.y}%` }}
                                      />
                                    );
                                  })}
                                  {lastCurr ? (
                                    <span
                                      aria-hidden="true"
                                      className={cn(
                                        'pointer-events-none absolute -translate-y-full -mt-1.5 rounded bg-card/85 px-1 text-[10px] leading-tight font-bold whitespace-nowrap text-expense tabular-nums',
                                        pointAlignClass(lastCurr.xPct)
                                      )}
                                      style={{ left: `${lastCurr.xPct}%`, top: `${lastCurr.y}%` }}
                                    >
                                      {compactWon(lastCurr.amount)}
                                    </span>
                                  ) : null}
                                  {filteredPrevExpenseTotal > 0 && prevComparePoint ? (
                                    <span
                                      aria-hidden="true"
                                      className={cn(
                                        'pointer-events-none absolute mt-1.5 rounded bg-card/85 px-1 text-[10px] leading-tight font-semibold whitespace-nowrap text-muted-foreground tabular-nums',
                                        pointAlignClass(prevComparePoint.xPct)
                                      )}
                                      style={{ left: `${prevComparePoint.xPct}%`, top: `${prevComparePoint.y}%` }}
                                    >
                                      {compactWon(prevComparePoint.amount)}
                                    </span>
                                  ) : null}
                                </div>
                                <div aria-hidden="true" className="relative mt-1.5 h-4 text-[10px] text-muted-foreground tabular-nums">
                                  {cumulativePaceCheckpoints.map(({ day }) => (
                                    <span
                                      key={day}
                                      className={cn('absolute whitespace-nowrap', day === 1 ? 'left-0' : day === currMonthLastDay ? 'right-0' : '-translate-x-1/2', tickClassForDay(day))}
                                      style={day === 1 || day === currMonthLastDay ? undefined : { left: `${toXPct(day)}%` }}
                                    >
                                      {day === 1 ? '1일' : day === currMonthLastDay ? `${currMonthLastDay}일` : day}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      ) : null}
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="flex min-w-0 items-baseline gap-1.5 text-sm font-bold text-foreground">
                          <span className="shrink-0 whitespace-nowrap">{budgetNatureFilter === 'consumption' ? '소비 지출 합계' : budgetNatureFilter === 'saving' ? '저축 합계' : '지출 합계'}</span>
                          {hasSelectedOwners ? <span className="truncate text-xs font-medium text-muted-foreground">({selectedOwnerSummary})</span> : null}
                        </span>
                        <span className="text-lg font-extrabold whitespace-nowrap text-expense tabular-nums">{tableWon(sectionTotals.filteredSpent)}</span>
                      </div>
                      {isAllOwners ? (
                        <>
                          <div className="mt-3">
                            <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                              <span>
                                소진율 <span className="whitespace-nowrap">(예산 + 이월 대비 지출)</span>
                              </span>
                              <span className="font-semibold tabular-nums">{sectionTotalUsage === null ? '—' : `${sectionTotalUsage}%`}</span>
                            </div>
                            {sectionTotalUsage !== null ? (
                              <ProgressBar aria-label="예산과 이월 대비 지출 소진율" value={sectionTotalUsage} variant={sectionRemainingTotal < 0 ? 'over' : 'expense'} />
                            ) : null}
                          </div>
                          <div className="mt-3 space-y-1.5 text-sm tabular-nums">
                            <div className="flex justify-between gap-3">
                              <span className="text-muted-foreground">월 예산</span>
                              <span className="font-semibold">{tableWon(sectionTotals.budget)}</span>
                            </div>
                            <div className="flex justify-between gap-3">
                              <span className="text-muted-foreground">전월 이월</span>
                              <span className="font-semibold">{tableWon(sectionTotals.carryOver)}</span>
                            </div>
                            <div className="flex justify-between gap-3">
                              <span className="font-semibold text-foreground">{sectionRemainingTotal < 0 ? '초과 금액' : '남은 예산'}</span>
                              <span className={cn('font-bold', sectionRemainingTotal < 0 && 'text-destructive')}>{tableWon(Math.abs(sectionRemainingTotal))}</span>
                            </div>
                          </div>
                        </>
                      ) : null}
                    </div>
                    <div className="mt-3 border-t border-border">
                      <button
                        type="button"
                        className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 text-left text-sm font-semibold text-primary"
                        aria-expanded={budgetDetailsOpen}
                        aria-controls="monthly-budget-details"
                        onClick={() => setBudgetDetailsOpen((open) => !open)}
                      >
                        <span>분류별 내역</span>
                        <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 transition-transform', budgetDetailsOpen && 'rotate-180')} />
                      </button>
                    </div>
                    <div id="monthly-budget-details" className={cn('pt-2', !budgetDetailsOpen && 'hidden')}>
                      {/* Mobile Stacked Category List */}
                      <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-background px-3.5 md:hidden">
                        {sectionCategoryBudgets.map((item, index) => {
                          const available = item.budget + item.carryOver;
                          const remaining = available - item.spent;
                          const pct = available > 0 ? Math.round((item.spent / available) * 100) : null;
                          const isOver = remaining < 0;

                          return (
                            <div key={item.id} className="flex flex-col gap-2.5 py-3.5">
                              <div className="flex items-start justify-between gap-3">
                                <span className="inline-flex min-w-0 items-center gap-2 text-sm font-bold text-foreground">
                                  <CategoryIcon name={item.name} size="xs" withChip />
                                  <span className="truncate">{item.name}</span>
                                  {item.nature === 'saving' ? (
                                    <Badge size="sm" variant="income" className="shrink-0">
                                      {CATEGORY_NATURE_LABELS.saving_investment}
                                    </Badge>
                                  ) : null}
                                </span>
                                <span className="text-sm font-bold tabular-nums text-expense">{tableWon(item.filteredSpent)}</span>
                              </div>
                              {isAllOwners ? (
                                <div className="space-y-1.5">
                                  <div className="flex justify-between gap-2 text-xs text-muted-foreground">
                                    <span>소진율 (예산 + 이월 대비 지출)</span>
                                    <span className="tabular-nums">{pct === null ? '—' : `${pct}%`}</span>
                                  </div>
                                  {pct !== null ? (
                                    <ProgressBar
                                      aria-label={`${item.name} 예산과 이월 대비 지출 소진율`}
                                      value={pct}
                                      className="[&>div]:bg-[var(--category-color)]"
                                      style={{ '--category-color': MONTHLY_CHART_COLORS[index % MONTHLY_CHART_COLORS.length] } as CSSProperties}
                                    />
                                  ) : null}
                                </div>
                              ) : null}
                              {isAllOwners ? (
                                <dl className="space-y-1.5 text-xs tabular-nums">
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">예산</dt>
                                    <dd>{tableWon(item.budget)}</dd>
                                  </div>
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">전월 이월</dt>
                                    <dd>{tableWon(item.carryOver)}</dd>
                                  </div>
                                  <div className="flex justify-between gap-3">
                                    <dt className="font-semibold text-foreground">{isOver ? '초과 금액' : '남은 예산'}</dt>
                                    <dd className={cn('text-[13px] font-semibold text-foreground', isOver && 'text-destructive')}>{tableWon(Math.abs(remaining))}</dd>
                                  </div>
                                </dl>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>

                      {/* Tablet / PC Table */}
                      <div className="hidden overflow-x-auto md:block">
                        <table className="w-full border-collapse text-sm">
                          <thead>
                            <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                              <th className="py-2 pr-3 text-left font-medium">분류</th>
                              {isAllOwners ? <th className="px-3 py-2 text-right font-medium">월 예산</th> : null}
                              {isAllOwners ? <th className="px-3 py-2 text-right font-medium">전월 이월</th> : null}
                              <th className="px-3 py-2 text-right font-medium">{hasSelectedOwners ? `${selectedOwnerSummary} 지출` : '지출'}</th>
                              {isAllOwners ? <th className="w-40 px-3 py-2 text-left font-medium">소진율</th> : null}
                              {isAllOwners ? <th className="py-2 pl-3 text-right font-medium">남은 예산</th> : null}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {sectionCategoryBudgets.map((item, index) => {
                              const available = item.budget + item.carryOver;
                              const remaining = available - item.spent;
                              const pct = Math.round((item.spent / Math.max(1, available)) * 100);
                              const isOver = remaining < 0;

                              return (
                                <tr key={item.id}>
                                  <td className="py-3 pr-3 font-semibold text-foreground">
                                    <span className="inline-flex items-center gap-2">
                                      <CategoryIcon name={item.name} size="xs" withChip />
                                      <span>{item.name}</span>
                                      {item.nature === 'saving' ? (
                                        <Badge size="sm" variant="income" className="shrink-0">
                                          {CATEGORY_NATURE_LABELS.saving_investment}
                                        </Badge>
                                      ) : null}
                                    </span>
                                  </td>
                                  {isAllOwners ? <td className="px-3 py-3 text-right tabular-nums text-foreground">{tableWon(item.budget)}</td> : null}
                                  {isAllOwners ? <td className="px-3 py-3 text-right font-medium tabular-nums text-foreground">{tableWon(item.carryOver)}</td> : null}
                                  <td className="px-3 py-3 text-right tabular-nums text-expense">{tableWon(item.filteredSpent)}</td>
                                  {isAllOwners ? (
                                    <td className="px-3 py-3">
                                      <ProgressBar
                                        value={pct}
                                        className="[&>div]:bg-[var(--category-color)]"
                                        style={{ '--category-color': MONTHLY_CHART_COLORS[index % MONTHLY_CHART_COLORS.length] } as CSSProperties}
                                      />
                                    </td>
                                  ) : null}
                                  {isAllOwners ? <td className={cn('py-3 pl-3 text-right font-bold tabular-nums', isOver ? 'text-destructive' : 'text-foreground')}>{tableWon(remaining)}</td> : null}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : (
            <Card>
              <p className="text-sm text-muted-foreground">선택한 월의 예산이 없어요.</p>
            </Card>
          )}

          {monthIncomeSection}

          {hasCreditCard ? (
            <Card>
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 pb-3">
                <CardTitle>카드 현황</CardTitle>
                <div className="flex flex-wrap gap-2">
                  <FilterMultiSelect label="카드사" options={cardCompanyOptions} selected={cardCompanies} onChange={setCardCompanies} />
                </div>
              </CardHeader>
              <CardContent>
                {visibleCards.length ? (
                  (() => {
                    const renderCard = (card: (typeof visibleCards)[number]) => {
                      const { id, name, company, kind, last4, owner, tiers, needsReview, benefitGuide, officialUrl, performance, bills } = card;
                      return (
                        <CardPerformanceCard
                          key={id}
                          card={{
                            id,
                            name,
                            issuer: company,
                            last4,
                            kind,
                            tiers,
                            rules: buildMonthlyCardPerformanceRules(card, periodMonth, previousMonth),
                            needsReview,
                            benefitGuide,
                            officialUrl,
                            meta: (
                              <span className="inline-flex flex-wrap items-center gap-1.5 tabular-nums">
                                <MemberAvatar name={owner} size="xs" />
                                <span>{last4}</span>
                              </span>
                            ),
                            totalAmount: performance[formatYearMonth(periodMonth)] ?? null
                          }}
                          paymentSummary={kind === 'credit' ? <MonthlyCardPayments cardName={name} period={periodMonth} bills={bills} /> : undefined}
                          period={{ month: periodMonth.month, previousMonth: previousMonth.month, previousAmount: performance[formatYearMonth(previousMonth)] ?? null }}
                        />
                      );
                    };

                    const { leftCards, rightCards } = visibleCards.reduce<{
                      leftWeight: number;
                      rightWeight: number;
                      leftCards: typeof visibleCards;
                      rightCards: typeof visibleCards;
                    }>(
                      (acc, card) => {
                        const weight = 1 + card.performanceRules.length * 2 + (card.kind === 'credit' ? 1 : 0);
                        if (acc.leftWeight <= acc.rightWeight) {
                          acc.leftCards.push(card);
                          acc.leftWeight += weight;
                        } else {
                          acc.rightCards.push(card);
                          acc.rightWeight += weight;
                        }
                        return acc;
                      },
                      { leftWeight: 0, rightWeight: 0, leftCards: [], rightCards: [] }
                    );

                    return (
                      <>
                        <div className="flex flex-col gap-3 md:hidden">{visibleCards.map(renderCard)}</div>
                        <div className="hidden items-start gap-3 md:grid md:grid-cols-2">
                          <div className="flex min-w-0 flex-col gap-3">{leftCards.map(renderCard)}</div>
                          <div className="flex min-w-0 flex-col gap-3">{rightCards.map(renderCard)}</div>
                        </div>
                      </>
                    );
                  })()
                ) : (
                  <p className="py-4 text-center text-sm text-muted-foreground">조건에 맞는 카드가 없어요.</p>
                )}
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        <TabsContent value="yearly" className="-mt-2.5 flex flex-col gap-3 lg:-mt-3.5">
          <AnnualSettlementView year={periodYear} ownerSelection={ownerSelection} />
        </TabsContent>
      </Tabs>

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
        confirming={budgetConfirming}
        onSubmit={handleSaveBudget}
        onManageCategories={() => {
          setBudgetEditOpen(false);
          const params = new URLSearchParams(window.location.search);
          params.delete('openBudget');
          const query = params.toString();
          router.push(query ? `/preview/settings/budget?${query}` : '/preview/settings/budget');
        }}
      />
    </DesignAppShell>
  );
};
