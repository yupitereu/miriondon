'use client';

import { CATEGORY_NATURE_LABELS, getKstYearMonth } from '@repo/domain';
import { EmptyState, PeriodPicker, SummaryHeroCard, TransactionListHeader, dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Badge, Button, Card, CardContent, NoticeBox, NumberInput, cn } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ChevronRight, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';

import { CategoryIcon, LEDGER_ICON_OPTIONS, useLedgerMonthKeys, useLedgerSelection, type CategoryIconKey, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import { useRequiredLedgerProfile } from '@/features/auth-session';
import { getCategoryChipToneClass, getCategoryColorValue } from '@/features/ledger-budget';
import { monthlyIncomesQueryOptions, netIncomeRecord } from '@/features/ledger-income';
import {
  START_MONTH_CHANGED_NOTICE,
  canSelectLedgerMonth,
  confirmMonthCreation,
  createLedgerMonth,
  getLedgerMonthCellStatus,
  refreshCreatedMonth,
  resolveAccessibleLedgerPeriod,
  showMonthCreationError
} from '@/features/settlement-budget';
import { apiClient } from '@/shared/api';
import { formatSignedWon, formatWon } from '@/shared/lib';
import type { AnnualSettlementResponseDto, MonthlySettlementResponseDto, SettlementMonthSaveDto } from '@/shared/types';
import { AppShell, AppShellSpinner } from '@/widgets/app-shell';
import { useUnsavedChanges } from '@/shared/ui';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';
const formatMonthKey = (period: PeriodMonthValue) => `${period.year}-${String(period.month).padStart(2, '0')}`;
const budgetDifferenceSummary = (difference: number) => (difference > 0 ? `월 예산이 수입보다 ${formatWon(difference)} 적어요.` : `월 예산이 수입보다 ${formatWon(-difference)} 많아요.`);

const fetchMonthlySettlement = async (ledgerId: string, year: number, month: number): Promise<MonthlySettlementResponseDto> => {
  const { data } = await apiClient.get<MonthlySettlementResponseDto>(`/ledgers/${ledgerId}/settlement/monthly`, { params: { year, month } });
  return data;
};

const fetchAnnualSettlement = async (ledgerId: string, year: number): Promise<AnnualSettlementResponseDto> => {
  const { data } = await apiClient.get<AnnualSettlementResponseDto>(`/ledgers/${ledgerId}/settlement/annual`, { params: { year } });
  return data;
};

const computeMismatchMonthsForYear = (data: AnnualSettlementResponseDto): Array<{ year: number; month: number; amount: number }> => {
  const createdMonthSet = new Set(data.createdMonths);
  const result: Array<{ year: number; month: number; amount: number }> = [];
  for (let month = 1; month <= 12; month += 1) {
    if (!createdMonthSet.has(month)) continue;
    const hasIncome = data.incomes.some((income) => income.month === month);
    if (!hasIncome) continue;
    const budgetItems = data.budgets.filter((budget) => budget.month === month);
    if (budgetItems.length === 0) continue;
    const incomeRow = data.monthlyIncomeTotals.find((row) => row.month === month);
    const monthIncomeNet = incomeRow ? Object.values(incomeRow.byMemberId).reduce((sum, item) => sum + item.net, 0) : 0;
    const diff = monthIncomeNet - budgetItems.reduce((sum, budget) => sum + Number(budget.amount || 0), 0);
    if (diff !== 0) result.push({ year: data.year, month, amount: diff });
  }
  return result;
};

/** 선택한 월의 수입 합계에 맞춰 분류별 월 예산을 조회·수정하는 전용 화면. */
export const MonthlyBudgetScreen = ({ initialPeriod }: { initialPeriod?: PeriodMonthValue }) => {
  const formId = useId();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger } = useLedgerSelection();
  const [periodMonth, setPeriodMonth] = useState<PeriodMonthValue>(() => initialPeriod ?? getKstYearMonth());
  const [draft, setDraft] = useState<Record<string, number | null | undefined>>({});
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);

  const profile = useRequiredLedgerProfile();
  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = selectedLedgerId && ledgers.some((l) => l.id === selectedLedgerId) ? selectedLedgerId : (profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '');
  const shellLedgers: LedgerSummary[] = ledgers.map((ledger) => ({
    id: ledger.id,
    name: ledger.name,
    iconKey: resolveIconKey(ledger.icon),
    role: '구성원'
  }));

  const settlementQuery = useQuery({
    queryKey: ['ledgers', activeLedgerId, 'settlement', 'monthly', periodMonth.year, periodMonth.month] as const,
    queryFn: () => fetchMonthlySettlement(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });

  const incomesQuery = useQuery({
    ...monthlyIncomesQueryOptions(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });

  const ledgerMonthKeysQuery = useLedgerMonthKeys(activeLedgerId);

  const createdYears = useMemo(() => {
    const years = new Set((ledgerMonthKeysQuery.data?.createdMonthKeys ?? []).map((key) => Number(key.slice(0, 4))).filter((y) => Number.isFinite(y)));
    return Array.from(years).sort((a, b) => a - b);
  }, [ledgerMonthKeysQuery.data?.createdMonthKeys]);

  const allMismatchMonthsQuery = useQuery({
    queryKey: ['ledgers', activeLedgerId, 'settlement', 'budget-mismatches', createdYears] as const,
    queryFn: async () => {
      const annuals = await Promise.all(createdYears.map((year) => fetchAnnualSettlement(activeLedgerId, year)));
      return annuals.flatMap(computeMismatchMonthsForYear);
    },
    enabled: Boolean(activeLedgerId) && createdYears.length > 0
  });

  useEffect(() => {
    const keys = ledgerMonthKeysQuery.data?.createdMonthKeys;
    if (!keys?.length) return;
    const fallback = resolveAccessibleLedgerPeriod(periodMonth, new Set(keys));
    if (!fallback) return;
    toast({ title: `${periodMonth.year}년 ${periodMonth.month}월 장부가 아직 생성되지 않았어요`, description: `${fallback.year}년 ${fallback.month}월로 이동했어요.` });
    setPeriodMonth(fallback);
    const params = new URLSearchParams(window.location.search);
    params.set('month', formatMonthKey(fallback));
    router.replace(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  }, [ledgerMonthKeysQuery.data?.createdMonthKeys, periodMonth, router]);

  const categories = useMemo(
    () =>
      (settlementQuery.data?.categories ?? []).map((item) => ({
        id: item.id,
        name: item.name,
        nature: item.nature,
        color: item.color,
        iconKey: item.iconKey,
        budget: Number(item.budget) || 0,
        defaultBudget: item.defaultBudget != null ? Number(item.defaultBudget) || 0 : undefined,
        spent: Number(item.spent) || 0,
        carryOver: Number(item.carryOver) || 0
      })),
    [settlementQuery.data?.categories]
  );

  // 조회 월/가계부 데이터가 바뀔 때만 입력 초안을 서버 값으로 초기화한다.
  useEffect(() => {
    setDraft(Object.fromEntries(categories.map((item) => [item.id, item.budget])));
    setError('');
  }, [activeLedgerId, periodMonth.year, periodMonth.month, settlementQuery.data?.hasMonthBudgets, categories]);

  const monthIncomes = incomesQuery.data?.incomes ?? [];
  const hasMonthIncome = monthIncomes.length > 0;
  const budgetIncome = monthIncomes.reduce((sum, record) => sum + netIncomeRecord(record), 0);
  const draftValues = categories.map((item) => draft[item.id]);
  const draftTotal = draftValues.every((value) => value != null && Number.isSafeInteger(value)) ? draftValues.reduce<number>((sum, value) => sum + (value ?? 0), 0) : null;
  const difference = hasMonthIncome && draftTotal !== null ? budgetIncome - draftTotal : null;
  const hasChanges = categories.some((item) => (draft[item.id] ?? item.budget) !== item.budget);
  const hasDefaultBudgets = categories.some((item) => item.defaultBudget !== undefined);
  const canApplyDefaultBudgets = categories.some((item) => item.defaultBudget !== undefined && draft[item.id] !== item.defaultBudget);
  useUnsavedChanges(hasChanges);

  const createMonthMutation = useMutation({
    mutationFn: createLedgerMonth,
    onSuccess: async ({ firstMonthChanged }, { ledgerId, period }) => {
      await refreshCreatedMonth(queryClient, ledgerId);
      if (activeLedgerId === ledgerId) {
        setPeriodMonth(period);
        const params = new URLSearchParams(window.location.search);
        params.set('month', formatMonthKey(period));
        router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
      }
      if (firstMonthChanged) toast(START_MONTH_CHANGED_NOTICE);
    },
    onError: showMonthCreationError
  });

  const saveBudgetsMutation = useMutation({
    mutationFn: async (input: { ledgerId: string; period: PeriodMonthValue; budgets: { categoryId: string; amount: number }[] }) => {
      const { data } = await apiClient.put<SettlementMonthSaveDto>(`/ledgers/${input.ledgerId}/settlement/monthly/budgets`, {
        year: input.period.year,
        month: input.period.month,
        budgets: input.budgets
      });
      return data;
    },
    onSuccess: async (_result, input) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ledgers', input.ledgerId, 'settlement'] }),
        queryClient.invalidateQueries({ queryKey: ['ledger-settings', input.ledgerId] })
      ]);
      toast({ title: `${input.period.month}월 예산을 저장했어요` });
    },
    onError: (err) => {
      const message = axios.isAxiosError<{ message?: string }>(err) ? (err.response?.data?.message ?? '예산을 저장하지 못했어요.') : '예산을 저장하지 못했어요.';
      setError(message);
    }
  });

  const createdMonthKeys = useMemo(() => new Set(ledgerMonthKeysQuery.data?.createdMonthKeys ?? []), [ledgerMonthKeysQuery.data?.createdMonthKeys]);
  const getMonthCellStatus = (target: { year: number; month?: number }) => getLedgerMonthCellStatus(target, createdMonthKeys);

  const handlePeriodChange = async (next: PeriodMonthValue) => {
    if (hasChanges) {
      const confirmed = await dialog.confirm({
        title: '저장하지 않은 변경사항이 있어요',
        description: '월을 변경하면 입력 중인 예산 변경사항이 사라져요.',
        confirmText: '이동',
        cancelText: '계속 수정'
      });
      if (!confirmed) return;
    }
    if (!createdMonthKeys.has(formatMonthKey(next))) {
      if (!canSelectLedgerMonth(next, createdMonthKeys)) return;
      const previewToken = await confirmMonthCreation(activeLedgerId, next);
      if (previewToken) createMonthMutation.mutate({ ledgerId: activeLedgerId, period: next, previewToken });
      return;
    }
    setPeriodMonth(next);
    const params = new URLSearchParams(window.location.search);
    params.set('month', formatMonthKey(next));
    router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  };

  const handleResetDraft = () => {
    setDraft(Object.fromEntries(categories.map((item) => [item.id, item.budget])));
    setError('');
  };

  const handleApplyDefaultBudgets = () => {
    setDraft(Object.fromEntries(categories.map((item) => [item.id, item.defaultBudget ?? item.budget])));
    setError('');
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!hasChanges) return;
    const invalid = categories.find((item) => {
      const value = draft[item.id];
      return value == null || !Number.isSafeInteger(value) || value < 0;
    });
    if (invalid) {
      setError(`${invalid.name}: 0원 이상의 정수 금액을 입력해 주세요.`);
      return;
    }
    if (hasMonthIncome && draftTotal !== null && draftTotal !== budgetIncome) {
      setConfirming(true);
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
        setConfirming(false);
      }
      if (!confirmed) return;
    }
    saveBudgetsMutation.mutate({
      ledgerId: activeLedgerId,
      period: periodMonth,
      budgets: categories.map((item) => ({ categoryId: item.id, amount: draft[item.id] ?? item.budget }))
    });
  };

  const periodControl = <PeriodPicker mode="month" valueWeight="semibold" value={periodMonth} onChange={(next) => void handlePeriodChange(next)} getCellStatus={getMonthCellStatus} />;

  if (profile.isPending || (!activeLedgerId && profile.isFetching) || (Boolean(activeLedgerId) && (settlementQuery.isPending || incomesQuery.isPending || ledgerMonthKeysQuery.isPending))) {
    return (
      <AppShell
        activeNav="income"
        title="월 예산 관리"
        back={{ label: '수입 내역', ariaLabel: '수입 내역으로 돌아가기', href: '/income' }}
        ledgers={shellLedgers}
        ledgerId={activeLedgerId}
        onLedgerChange={selectLedger}
        periodControl={periodControl}
        mobilePeriodInTitle
      >
        <AppShellSpinner />
      </AppShell>
    );
  }

  if (profile.isError || (Boolean(activeLedgerId) && (settlementQuery.isError || incomesQuery.isError || ledgerMonthKeysQuery.isError))) {
    return (
      <AppShell
        activeNav="income"
        title="월 예산 관리"
        back={{ label: '수입 내역', ariaLabel: '수입 내역으로 돌아가기', href: '/income' }}
        ledgers={shellLedgers}
        ledgerId={activeLedgerId}
        onLedgerChange={selectLedger}
        periodControl={periodControl}
        mobilePeriodInTitle
      >
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">월 예산 정보를 불러오지 못했어요.</p>
            <Button
              variant="outline"
              onClick={() => {
                void profile.refetch();
                void settlementQuery.refetch();
                void incomesQuery.refetch();
              }}
            >
              다시 불러오기
            </Button>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  const diffValueText = !hasMonthIncome || difference === null ? '—' : difference === 0 ? '0원' : difference > 0 ? `+${formatWon(difference)}` : formatSignedWon(difference);
  const mismatchMonths = allMismatchMonthsQuery.data ?? [];
  const formatMismatchSummary = (items: typeof mismatchMonths) => {
    const label = (item: (typeof mismatchMonths)[number]) => `${item.year}.${String(item.month).padStart(2, '0')}`;
    return items.length <= 4 ? items.map(label).join(', ') : `${items.slice(0, 3).map(label).join(', ')} 외 ${items.length - 3}개월`;
  };
  const topNotice = mismatchMonths.length ? (
    <NoticeBox variant="warning">
      <Accordion type="single" collapsible>
        <AccordionItem value="mismatch" className="border-b-0">
          <AccordionTrigger className="items-start py-0 text-left leading-5 font-bold hover:no-underline [&>svg]:mt-0.5">
            <span>
              수입과 예산이 일치하지 않는 월이 있습니다. ({formatMismatchSummary(mismatchMonths)})
            </span>
          </AccordionTrigger>
          <AccordionContent className="[&>div]:pb-0">
            <div className="mt-2.5 divide-y divide-warning/20 border-t border-warning/20 pt-1">
              {mismatchMonths.map((item) => {
                const isCurrent = item.year === periodMonth.year && item.month === periodMonth.month;
                return (
                  <button
                    key={`${item.year}-${item.month}`}
                    type="button"
                    onClick={() => void handlePeriodChange({ year: item.year, month: item.month })}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between gap-3 py-1.5 text-left text-xs tabular-nums transition-opacity hover:opacity-80',
                      isCurrent && 'font-bold'
                    )}
                  >
                    <span>
                      {item.year}년 {item.month}월{isCurrent ? ' (현재)' : ''}
                    </span>
                    <span className="flex items-center gap-1">
                      <strong>{formatSignedWon(item.amount)}</strong>
                      <ChevronRight aria-hidden="true" className="size-3.5 opacity-70" />
                    </span>
                  </button>
                );
              })}
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </NoticeBox>
  ) : null;

  return (
    <AppShell
      activeNav="income"
      title="월 예산 관리"
      back={{ label: '수입 내역', ariaLabel: '수입 내역으로 돌아가기', href: '/income' }}
      ledgers={shellLedgers}
      ledgerId={activeLedgerId}
      onLedgerChange={selectLedger}
      topNotice={topNotice}
      periodControl={periodControl}
      mobilePeriodInTitle
    >
      <div className="flex w-full flex-col gap-section-gap">
        <SummaryHeroCard
          variant="hero-income"
          aria-label="월 예산 요약"
          title="수입 대비 차액"
          action={
            hasMonthIncome && difference !== null ? (
              <span className="rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-2.5 py-0.5 text-[11px] font-semibold text-hero-foreground">
                {difference === 0 ? '일치' : difference > 0 ? '추가 배정 필요' : '초과 배정'}
              </span>
            ) : null
          }
          value={diffValueText}
          mobileSummary={[
            { label: '수입 합계', value: hasMonthIncome ? formatWon(budgetIncome) : '미등록' },
            { label: '예산 합계', value: draftTotal === null ? '—' : formatWon(draftTotal) }
          ]}
          groups={[
            {
              key: 'income-total',
              hideOnMobileDetails: true,
              items: [{ label: '수입 합계', value: hasMonthIncome ? formatWon(budgetIncome) : '미등록' }]
            },
            {
              key: 'budget-total',
              hideOnMobileDetails: true,
              items: [{ label: '예산 합계', value: draftTotal === null ? '—' : formatWon(draftTotal) }]
            }
          ]}
        />

        <form id={formId} onSubmit={(e) => void handleSave(e)} className="flex w-full flex-col gap-section-gap">
          <Card padding="none" className="gap-0 overflow-hidden" aria-label="분류별 월 예산">
            <TransactionListHeader
              title="분류별 예산"
              count={categories.length}
              trailing={
                <div className="flex items-center gap-1.5">
                  {hasDefaultBudgets ? (
                    <Button type="button" variant="outline" size="sm" disabled={!canApplyDefaultBudgets} onClick={handleApplyDefaultBudgets}>
                      기본 예산 적용
                    </Button>
                  ) : null}
                  {hasChanges ? (
                    <Button type="button" variant="outline" size="sm" aria-label="원래대로" title="원래대로" onClick={handleResetDraft} className="shrink-0 gap-1 px-2 text-muted-foreground sm:px-3">
                      <RotateCcw aria-hidden="true" className="size-3.5" />
                      <span className="hidden sm:inline">원래대로</span>
                    </Button>
                  ) : null}
                  <Button type="submit" form={formId} variant="income" size="sm" className="shrink-0" disabled={confirming || saveBudgetsMutation.isPending || !hasChanges}>
                    {saveBudgetsMutation.isPending ? '저장 중…' : '저장'}
                  </Button>
                </div>
              }
            />

            {categories.length === 0 ? (
              <EmptyState
                description="분류를 먼저 등록하면 월 예산을 설정할 수 있어요."
                actions={
                  <Button asChild variant="outline" size="sm">
                    <Link href="/settings/budget">분류 관리</Link>
                  </Button>
                }
                className="p-6"
              />
            ) : (
              <>
                {/* 모바일 목록 */}
                <div className="divide-y divide-border md:hidden">
                {categories.map((item) => {
                  const draftValue = draft[item.id] ?? null;
                  const isValidInt = draftValue !== null && Number.isSafeInteger(draftValue);
                  const delta = isValidInt ? draftValue - item.budget : 0;
                  const projectedRemaining = isValidInt ? draftValue + item.carryOver - item.spent : null;
                  const adjustedValue = difference !== null && difference !== 0 && isValidInt ? draftValue + difference : null;
                  const canApplyDifference = adjustedValue !== null && Number.isSafeInteger(adjustedValue) && adjustedValue >= 0;
                  const colorValue = getCategoryColorValue(item.color);

                  return (
                    <div key={item.id} className="flex flex-col gap-section-gap p-3">
                      <div className="flex items-center gap-2">
                        {colorValue ? (
                          <span aria-hidden="true" className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-md', getCategoryChipToneClass(colorValue))} style={{ backgroundColor: colorValue }}>
                            <CategoryIcon name={item.name} iconKey={item.iconKey as CategoryIconKey | undefined} size="xs" />
                          </span>
                        ) : (
                          <CategoryIcon name={item.name} iconKey={item.iconKey as CategoryIconKey | undefined} size="xs" withChip />
                        )}
                        <strong className="truncate text-sm font-bold text-foreground">{item.name}</strong>
                        <Badge size="sm" variant={item.nature === 'saving' ? 'income' : 'neutral'} className="shrink-0">
                          {item.nature === 'saving' ? CATEGORY_NATURE_LABELS.saving_investment : CATEGORY_NATURE_LABELS.consumption}
                        </Badge>
                      </div>

                      <div className="flex flex-col gap-1 text-xs tabular-nums">
                        <div className="flex items-center justify-between gap-2 text-muted-foreground">
                          <span>기존 월 예산</span>
                          <span className={cn('font-semibold', delta !== 0 ? 'text-primary' : 'text-foreground')}>
                            {delta !== 0 ? `${formatWon(item.budget)} (${formatSignedWon(delta)})` : formatWon(item.budget)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-muted-foreground">
                          <span>당월 지출</span>
                          <span className={cn('font-semibold', item.spent > 0 ? 'text-foreground' : 'text-muted-foreground')}>{formatWon(item.spent)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-muted-foreground">
                          <span>예상 잔액</span>
                          <span className={cn('font-semibold', projectedRemaining !== null && projectedRemaining < 0 ? 'text-destructive' : 'text-foreground')}>
                            {projectedRemaining === null ? '—' : formatWon(projectedRemaining)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <label htmlFor={`mobile-monthly-budget-${item.id}`} className="shrink-0 text-xs text-muted-foreground">
                          월 예산
                        </label>
                        <NumberInput
                          id={`mobile-monthly-budget-${item.id}`}
                          size="md"
                          placeholder="0"
                          suffix="원"
                          allowNegative={false}
                          wrapperClassName="flex-1"
                          value={draftValue}
                          onValueChange={(value) => {
                            setDraft((current) => ({ ...current, [item.id]: value }));
                            setError('');
                          }}
                        />
                      </div>

                      {canApplyDifference && adjustedValue !== null && difference !== null ? (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setDraft((current) => ({ ...current, [item.id]: adjustedValue }));
                              setError('');
                            }}
                            className="inline-flex cursor-pointer items-center rounded-md border border-border-strong bg-background px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-primary tabular-nums transition-colors hover:bg-primary-tint/50"
                          >
                            {difference > 0 ? `+${formatWon(difference)}` : formatSignedWon(difference)} 맞춤
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* 태블릿/PC 테이블 */}
              <div className="hidden md:block">
                <table className="w-full border-collapse text-sm">
                  <thead className="bg-muted/40 text-xs text-muted-foreground">
                    <tr className="border-b border-border">
                      <th scope="col" className="px-3 py-list-y text-left font-medium whitespace-nowrap">
                        분류
                      </th>
                      <th scope="col" className="w-24 px-2 py-list-y text-right font-medium whitespace-nowrap lg:w-28">
                        기존 예산
                      </th>
                      <th scope="col" className="w-24 px-2 py-list-y text-right font-medium whitespace-nowrap">
                        당월 지출
                      </th>
                      <th scope="col" className="w-24 px-2 py-list-y text-right font-medium whitespace-nowrap lg:w-28">
                        예상 잔액
                      </th>
                      <th scope="col" className="w-32 px-3 py-list-y text-right font-medium whitespace-nowrap lg:w-40">
                        월 예산
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {categories.map((item) => {
                      const draftValue = draft[item.id] ?? null;
                      const isValidInt = draftValue !== null && Number.isSafeInteger(draftValue);
                      const delta = isValidInt ? draftValue - item.budget : 0;
                      const projectedRemaining = isValidInt ? draftValue + item.carryOver - item.spent : null;
                      const adjustedValue = difference !== null && difference !== 0 && isValidInt ? draftValue + difference : null;
                      const canApplyDifference = adjustedValue !== null && Number.isSafeInteger(adjustedValue) && adjustedValue >= 0;
                      const colorValue = getCategoryColorValue(item.color);

                      return (
                        <tr key={item.id}>
                          <td className="px-3 py-list-y">
                            <div className="flex min-w-0 items-center gap-2">
                              {colorValue ? (
                                <span aria-hidden="true" className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-md', getCategoryChipToneClass(colorValue))} style={{ backgroundColor: colorValue }}>
                                  <CategoryIcon name={item.name} iconKey={item.iconKey as CategoryIconKey | undefined} size="xs" />
                                </span>
                              ) : (
                                <CategoryIcon name={item.name} iconKey={item.iconKey as CategoryIconKey | undefined} size="xs" withChip />
                              )}
                              <label htmlFor={`monthly-budget-${item.id}`} className="font-semibold whitespace-nowrap text-foreground">
                                {item.name}
                              </label>
                              <Badge size="sm" variant={item.nature === 'saving' ? 'income' : 'neutral'} className="hidden shrink-0 lg:inline-flex">
                                {item.nature === 'saving' ? CATEGORY_NATURE_LABELS.saving_investment : CATEGORY_NATURE_LABELS.consumption}
                              </Badge>
                            </div>
                          </td>
                          <td className="px-2 py-list-y text-right tabular-nums">
                            <div className="flex flex-col items-end">
                              <span className="font-medium text-foreground whitespace-nowrap">{formatWon(item.budget)}</span>
                              {delta !== 0 ? <span className={cn('text-[11px] font-semibold whitespace-nowrap', delta > 0 ? 'text-primary' : 'text-muted-foreground')}>{formatSignedWon(delta)}</span> : null}
                            </div>
                          </td>
                          <td className={cn('px-2 py-list-y text-right font-medium whitespace-nowrap tabular-nums', item.spent > 0 ? 'text-foreground' : 'text-muted-foreground')}>{formatWon(item.spent)}</td>
                          <td className={cn('px-2 py-list-y text-right font-semibold whitespace-nowrap tabular-nums', projectedRemaining !== null && projectedRemaining < 0 ? 'text-destructive' : 'text-foreground')}>
                            {projectedRemaining === null ? '—' : formatWon(projectedRemaining)}
                          </td>
                          <td className="px-3 py-list-y">
                            <div className="flex flex-col items-end gap-1">
                              <NumberInput
                                id={`monthly-budget-${item.id}`}
                                size="md"
                                placeholder="0"
                                suffix="원"
                                allowNegative={false}
                                wrapperClassName="w-full"
                                value={draftValue}
                                onValueChange={(value) => {
                                  setDraft((current) => ({ ...current, [item.id]: value }));
                                  setError('');
                                }}
                              />
                              {canApplyDifference && adjustedValue !== null && difference !== null ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDraft((current) => ({ ...current, [item.id]: adjustedValue }));
                                    setError('');
                                  }}
                                  className="inline-flex cursor-pointer items-center rounded-md border border-border-strong bg-background px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-primary tabular-nums transition-colors hover:bg-primary-tint/50"
                                >
                                  {difference > 0 ? `+${formatWon(difference)}` : formatSignedWon(difference)} 맞춤
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
          </Card>

          {error ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href="/settings/budget" className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary">
              분류 · 기본 예산 관리
              <ChevronRight aria-hidden="true" className="size-3.5" />
            </Link>
          </div>
        </form>
      </div>
    </AppShell>
  );
};
