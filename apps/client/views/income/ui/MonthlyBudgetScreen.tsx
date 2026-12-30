'use client';

import { CATEGORY_NATURE_LABELS, getKstDateParts } from '@repo/domain';
import { EmptyState, SummaryHeroCard, TransactionListHeader, dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Badge, Button, Card, CardContent, NoticeBox, NumberInput, cn } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { ChevronRight, RotateCcw, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';

import { LEDGER_ICON_OPTIONS, useLedgerSelection, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import { useRequiredLedgerProfile } from '@/features/auth-session';
import { CategoryIconChip, getCategoryColorValue } from '@/features/ledger-budget';
import { monthlyIncomesQueryOptions, netIncomeRecord } from '@/features/ledger-income';
import {
  LedgerMonthPicker,
  START_MONTH_CHANGED_NOTICE,
  confirmMonthDeletion,
  deleteLedgerMonth,
  refreshCreatedMonth,
  showMonthDeletionError,
  useLedgerMonthPeriod
} from '@/features/settlement-budget';
import { apiClient } from '@/shared/api';
import { formatSignedWon, formatWon, useAssistantReview } from '@/shared/lib';
import type { AnnualSettlementResponseDto, MonthlySettlementResponseDto, SettlementMonthSaveDto } from '@/shared/types';
import { useUnsavedChanges } from '@/shared/ui';
import { AppShell, AppShellSpinner } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';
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
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger } = useLedgerSelection();
  const [draft, setDraft] = useState<Record<string, number | null | undefined>>({});
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const hasChangesRef = useRef(false);
  const reviewCompletedRef = useRef<(() => void) | null>(null);

  const profile = useRequiredLedgerProfile();
  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = selectedLedgerId && ledgers.some((l) => l.id === selectedLedgerId) ? selectedLedgerId : (profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '');
  const shellLedgers: LedgerSummary[] = ledgers.map((ledger) => ({
    id: ledger.id,
    name: ledger.name,
    iconKey: resolveIconKey(ledger.icon),
    role: '구성원'
  }));

  const { periodMonth, setPeriodMonth, replacePeriodMonth, handlePeriodChange, getMonthCellStatus, ledgerMonthKeysQuery, isPeriodPickerDisabled } = useLedgerMonthPeriod({
    ledgerId: activeLedgerId,
    initialPeriod,
    confirmBeforeChange: async () => {
      if (!hasChangesRef.current) return true;
      return dialog.confirm({
        title: '저장하지 않은 변경사항이 있어요',
        description: '월을 변경하면 입력 중인 예산 변경사항이 사라져요.',
        confirmText: '이동',
        cancelText: '계속 수정'
      });
    }
  });

  const settlementQuery = useQuery({
    queryKey: ['ledgers', activeLedgerId, 'settlement', 'monthly', periodMonth.year, periodMonth.month] as const,
    queryFn: () => fetchMonthlySettlement(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });

  const incomesQuery = useQuery({
    ...monthlyIncomesQueryOptions(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });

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
  hasChangesRef.current = hasChanges;
  const hasDefaultBudgets = categories.some((item) => item.defaultBudget !== undefined);
  const canApplyDefaultBudgets = categories.some((item) => item.defaultBudget !== undefined && draft[item.id] !== item.defaultBudget);
  useUnsavedChanges(hasChanges);

  const saveBudgetsMutation = useMutation({
    mutationFn: async (input: { ledgerId: string; period: PeriodMonthValue; budgets: { categoryId: string; amount: number }[] }) => {
      const { data } = await apiClient.patch<SettlementMonthSaveDto>(`/ledgers/${input.ledgerId}/settlement/monthly/budgets`, {
        year: input.period.year,
        month: input.period.month,
        budgets: input.budgets
      });
      return data;
    },
    onSuccess: async (result, input) => {
      reviewCompletedRef.current?.();
      reviewCompletedRef.current = null;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ledgers', input.ledgerId, 'settlement'] }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', input.ledgerId, 'incomes'] }),
        queryClient.invalidateQueries({ queryKey: ['ledger-settings', input.ledgerId] })
      ]);
      toast(result.firstMonthChanged ? START_MONTH_CHANGED_NOTICE : { title: `${input.period.month}월 예산을 저장했어요` });
    },
    onError: (err) => {
      const message = axios.isAxiosError<{ message?: string }>(err) ? (err.response?.data?.message ?? '예산을 저장하지 못했어요.') : '예산을 저장하지 못했어요.';
      setError(message);
      toast({ title: '예산을 저장하지 못했어요', description: message, variant: 'destructive' });
    }
  });

  const deleteMonthMutation = useMutation({
    mutationFn: deleteLedgerMonth,
    onSuccess: async (_result, { ledgerId, period }) => {
      const fallbackDate = new Date(period.year, period.month - 2, 1);
      const fallback = { year: fallbackDate.getFullYear(), month: fallbackDate.getMonth() + 1 };
      if (activeLedgerId === ledgerId) {
        replacePeriodMonth(fallback);
      }
      toast({ title: `${period.year}년 ${period.month}월 장부를 삭제했어요` });
      await refreshCreatedMonth(queryClient, ledgerId);
    },
    onError: showMonthDeletionError
  });

  useAssistantReview(
    settlementQuery.data && incomesQuery.data && ledgerMonthKeysQuery.data ? activeLedgerId : undefined,
    ['monthlyBudget'],
    (action) => {
      const proposals = action.budgetItems ?? [action];
      const nextUpdates: Record<string, number> = {};
      let firstMatchedId: string | null = null;
      for (const proposal of proposals) {
        if (!proposal.targetId || proposal.after == null) continue;
        const amount = Number(proposal.after);
        if (!Number.isSafeInteger(amount) || amount < 0) continue;
        if (!categories.some((item) => item.id === proposal.targetId)) continue;
        nextUpdates[proposal.targetId] = amount;
        if (!firstMatchedId) firstMatchedId = proposal.targetId;
      }
      if (!firstMatchedId) return;
      reviewCompletedRef.current = action.onCompleted ?? null;
      setDraft((current) => ({ ...current, ...nextUpdates }));
      setError('');
      Array.from(document.querySelectorAll<HTMLElement>('[data-budget-id]'))
        .find((el) => el.dataset.budgetId === firstMatchedId && el.getClientRects().length)
        ?.scrollIntoView({ block: 'center' });
    },
    { periodMonth, setPeriodMonth }
  );

  const canDeleteMonth = (() => {
    const today = getKstDateParts();
    const isFuture = periodMonth.year > today.year || (periodMonth.year === today.year && periodMonth.month > today.month);
    if (!isFuture) return false;
    const keys = ledgerMonthKeysQuery.data?.createdMonthKeys ?? [];
    const currentKey = `${periodMonth.year}-${String(periodMonth.month).padStart(2, '0')}`;
    return keys.length > 1 && keys[keys.length - 1] === currentKey;
  })();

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

  const periodControl = <LedgerMonthPicker value={periodMonth} onChange={(next) => void handlePeriodChange(next)} getCellStatus={getMonthCellStatus} disabled={isPeriodPickerDisabled} />;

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
  const diffDescriptionText =
    !hasMonthIncome || difference === null
      ? `${periodMonth.month}월 수입을 등록하면 예산 합계와 바로 비교해 드려요.`
      : difference === 0
        ? `${periodMonth.month}월 수입을 예산에 모두 배분했어요.`
        : difference > 0
          ? `${periodMonth.month}월 수입 중 아직 예산으로 배분하지 않은 여유 금액이에요.`
          : `예산 합계가 ${periodMonth.month}월 수입보다 많아요.`;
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
            <span>수입과 예산이 일치하지 않는 월이 있습니다. ({formatMismatchSummary(mismatchMonths)})</span>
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
                    className={cn('flex w-full cursor-pointer items-center justify-between gap-3 py-1.5 text-left text-xs tabular-nums transition-opacity hover:opacity-80', isCurrent && 'font-bold')}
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
          subContent={<p className="text-xs text-hero-foreground/85 break-keep">{diffDescriptionText}</p>}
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
                  <Button asChild variant="outline" size="sm" className="shrink-0">
                    <Link href="/settings/budget">분류·기본 예산</Link>
                  </Button>
                  {hasDefaultBudgets ? (
                    <Button type="button" variant="outline" size="sm" disabled={!canApplyDefaultBudgets} onClick={handleApplyDefaultBudgets}>
                      기본 예산 적용
                    </Button>
                  ) : null}
                </div>
              }
            />

            {categories.length === 0 ? (
              <EmptyState
                description="분류를 먼저 등록하면 월 예산을 설정할 수 있어요."
                actions={
                  <Button asChild variant="outline" size="sm">
                    <Link href="/settings/budget">분류·기본 예산</Link>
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
                      <div key={item.id} data-budget-id={item.id} className="flex flex-col gap-section-gap p-3">
                        <div className="flex items-center gap-2">
                          <CategoryIconChip name={item.name} iconKey={item.iconKey} color={colorValue} />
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

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label htmlFor={`mobile-monthly-budget-${item.id}`} className="shrink-0 text-xs text-muted-foreground">
                            월 예산
                          </label>
                          <div className="ml-auto flex items-center gap-1.5">
                            {canApplyDifference && adjustedValue !== null && difference !== null ? (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setDraft((current) => ({ ...current, [item.id]: adjustedValue }));
                                  setError('');
                                }}
                                className="h-7 min-h-7 shrink-0 px-2 py-0 text-[11px] text-primary shadow-none tabular-nums hover:text-primary"
                              >
                                {difference > 0 ? `+${formatWon(difference)}` : formatSignedWon(difference)}
                              </Button>
                            ) : null}
                            <NumberInput
                              id={`mobile-monthly-budget-${item.id}`}
                              size="md"
                              placeholder="0"
                              suffix="원"
                              allowNegative={false}
                              wrapperClassName="w-36 shrink-0 sm:w-40"
                              value={draftValue}
                              onValueChange={(value) => {
                                setDraft((current) => ({ ...current, [item.id]: value }));
                                setError('');
                              }}
                            />
                          </div>
                        </div>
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
                        <th scope="col" className="w-48 px-3 py-list-y text-right font-medium whitespace-nowrap lg:w-56">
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
                          <tr key={item.id} data-budget-id={item.id}>
                            <td className="px-3 py-list-y">
                              <div className="flex min-w-0 items-center gap-2">
                                <CategoryIconChip name={item.name} iconKey={item.iconKey} color={colorValue} />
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
                                {delta !== 0 ? (
                                  <span className={cn('text-[11px] font-semibold whitespace-nowrap', delta > 0 ? 'text-primary' : 'text-muted-foreground')}>{formatSignedWon(delta)}</span>
                                ) : null}
                              </div>
                            </td>
                            <td className={cn('px-2 py-list-y text-right font-medium whitespace-nowrap tabular-nums', item.spent > 0 ? 'text-foreground' : 'text-muted-foreground')}>
                              {formatWon(item.spent)}
                            </td>
                            <td
                              className={cn(
                                'px-2 py-list-y text-right font-semibold whitespace-nowrap tabular-nums',
                                projectedRemaining !== null && projectedRemaining < 0 ? 'text-destructive' : 'text-foreground'
                              )}
                            >
                              {projectedRemaining === null ? '—' : formatWon(projectedRemaining)}
                            </td>
                            <td className="px-3 py-list-y">
                              <div className="flex items-center justify-end gap-1.5">
                                {canApplyDifference && adjustedValue !== null && difference !== null ? (
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => {
                                      setDraft((current) => ({ ...current, [item.id]: adjustedValue }));
                                      setError('');
                                    }}
                                    className="h-7 min-h-7 shrink-0 px-2 py-0 text-[11px] text-primary shadow-none tabular-nums hover:text-primary"
                                  >
                                    {difference > 0 ? `+${formatWon(difference)}` : formatSignedWon(difference)}
                                  </Button>
                                ) : null}
                                <NumberInput
                                  id={`monthly-budget-${item.id}`}
                                  size="md"
                                  placeholder="0"
                                  suffix="원"
                                  allowNegative={false}
                                  wrapperClassName="w-36 shrink-0"
                                  value={draftValue}
                                  onValueChange={(value) => {
                                    setDraft((current) => ({ ...current, [item.id]: value }));
                                    setError('');
                                  }}
                                />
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

          {categories.length > 0 ? (
            <div className="sticky bottom-[calc(var(--spacing-bottom-nav)+0.75rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-2 md:static md:justify-end">
              <Button type="button" variant="outline" size="md" disabled={confirming || saveBudgetsMutation.isPending || !hasChanges} onClick={handleResetDraft} className="flex-1 gap-1.5 bg-card shadow-md md:flex-none md:min-w-28 md:shadow-none">
                <RotateCcw aria-hidden="true" className="size-3.5" />
                원래대로
              </Button>
              <Button type="submit" form={formId} variant="primary" size="md" className="flex-1 shadow-md md:flex-none md:min-w-28 md:shadow-none" disabled={confirming || saveBudgetsMutation.isPending || !hasChanges}>
                {saveBudgetsMutation.isPending ? '저장 중…' : '저장'}
              </Button>
            </div>
          ) : null}

          {canDeleteMonth ? (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-destructive"
                disabled={deleteMonthMutation.isPending}
                onClick={() => {
                  void (async () => {
                    if (!activeLedgerId || deleteMonthMutation.isPending) return;
                    const confirmed = await confirmMonthDeletion(activeLedgerId, periodMonth);
                    if (confirmed) deleteMonthMutation.mutate({ ledgerId: activeLedgerId, period: periodMonth });
                  })();
                }}
              >
                <Trash2 aria-hidden="true" className="size-3.5" />
                {deleteMonthMutation.isPending ? '삭제 중…' : '이 달 장부 삭제'}
              </Button>
            </div>
          ) : null}
        </form>
      </div>
    </AppShell>
  );
};
