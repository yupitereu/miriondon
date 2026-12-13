'use client';

import type { ExpensePaymentStatusCode } from '@repo/domain';
import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Button, Card, CardContent } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { FundsView } from './FundsView';

import { assetStatesQueryKey, assetsOverviewQueryKey, updateAssetState, useAssetStates } from '@/entities/asset';
import {
  LEDGER_ICON_OPTIONS,
  ledgerMonthKeysQueryKey,
  ledgerSettingsQueryOptions,
  useLedgerMemberProfiles,
  useLedgerMonthKeys,
  useLedgerSelection,
  type LedgerIconKey,
  type LedgerSummary
} from '@/entities/ledger';
import {
  ExpenseFormOverlay,
  buildPaymentMethodOptions,
  createEmptyExpenseDraft,
  createExpenseRequest,
  formatMonthKey,
  ledgerExpensesQueryKey,
  monthlyExpensesQueryOptions,
  toExpenseMutationPayload,
  type ExpenseFormDraft,
  type ExpenseFormOverlayProps
} from '@/features/ledger-expense';
import { ledgerFundsQueryKey, monthlyFundsQueryOptions, saveFundAdjustmentRequest, transitionFundStatusRequest, type FundBalanceReflection, type FundPeriodScope } from '@/features/ledger-funds';
import { START_MONTH_CHANGED_NOTICE, canSelectLedgerMonth, getLedgerMonthCellStatus } from '@/features/settlement-budget';
import { apiClient } from '@/shared/api';
import type { CreateExpenseRequest, LedgerSettingsResponseDto, ProfileSettingsDto, SettlementMonthSaveDto } from '@/shared/types';
import { AppShell, AppShellSpinner, useOpenAssistant } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';

const getSeoulCurrentPeriod = (): PeriodMonthValue => {
  const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return { year: kstNow.getUTCFullYear(), month: kstNow.getUTCMonth() + 1 };
};

const ExpenseFormOverlayWithAssistant = (props: ExpenseFormOverlayProps) => {
  const openAssistant = useOpenAssistant();
  return <ExpenseFormOverlay {...props} onOpenAssistant={openAssistant ?? undefined} />;
};

/** 납부 관리 화면의 월별 조회, 조정액 저장, 상태 일괄 전이 및 지출 추가 흐름을 조율한다. */
export const FundsScreen = ({ initialPeriod }: { initialPeriod?: PeriodMonthValue }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger } = useLedgerSelection();
  const currentPeriod = useMemo(() => getSeoulCurrentPeriod(), []);
  const [periodMonth, setPeriodMonth] = useState<PeriodMonthValue>(() => initialPeriod ?? getSeoulCurrentPeriod());
  const [formOpen, setFormOpen] = useState(false);
  const [formDraft, setFormDraft] = useState<ExpenseFormDraft | null>(null);

  useEffect(() => {
    const handlePopState = () => {
      const value = new URLSearchParams(window.location.search).get('month');
      const match = value ? /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.exec(value) : null;
      setPeriodMonth(match ? { year: Number(match[1]), month: Number(match[2]) } : getSeoulCurrentPeriod());
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const pushPeriodQuery = (period: PeriodMonthValue) => {
    const params = new URLSearchParams(window.location.search);
    params.set('month', formatMonthKey(period));
    params.delete('year');
    router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  };

  const profile = useQuery({
    queryKey: ['profile'],
    queryFn: async () => (await apiClient.get<ProfileSettingsDto>('/profile')).data
  });

  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = selectedLedgerId && ledgers.some((l) => l.id === selectedLedgerId) ? selectedLedgerId : (profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '');
  const shellLedgers: LedgerSummary[] = ledgers.map((ledger) => ({
    id: ledger.id,
    name: ledger.name,
    iconKey: resolveIconKey(ledger.icon),
    role: '구성원'
  }));

  const fundsQuery = useQuery({
    ...monthlyFundsQueryOptions(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });
  const expensesQuery = useQuery({
    ...monthlyExpensesQueryOptions(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
  const ledgerSettingsQuery = useQuery(ledgerSettingsQueryOptions(activeLedgerId));
  const ledgerMonthKeysQuery = useLedgerMonthKeys(activeLedgerId);
  const assetStates = useAssetStates(activeLedgerId);

  const memberNamesById = useMemo(() => new Map((memberProfiles.data?.profiles ?? []).map((member) => [member.id, member.name])), [memberProfiles.data?.profiles]);

  const invalidateAllRelated = async (ledgerId: string, refreshAssets = false) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ledgerFundsQueryKey(ledgerId) }),
      queryClient.invalidateQueries({ queryKey: ledgerExpensesQueryKey(ledgerId) }),
      queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] }),
      refreshAssets ? queryClient.invalidateQueries({ queryKey: assetsOverviewQueryKey(ledgerId) }) : undefined
    ]);
  };

  const createMonthMutation = useMutation({
    mutationFn: async ({ ledgerId, period }: { ledgerId: string; period: PeriodMonthValue }) => (await apiClient.post<SettlementMonthSaveDto>(`/ledgers/${ledgerId}/settlement/months`, period)).data,
    onSuccess: async ({ firstMonthChanged }, { ledgerId, period }) => {
      if (activeLedgerId === ledgerId) {
        setPeriodMonth(period);
        pushPeriodQuery(period);
      }
      if (firstMonthChanged) toast(START_MONTH_CHANGED_NOTICE);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ledgerMonthKeysQueryKey(ledgerId) }),
        queryClient.invalidateQueries({ queryKey: ledgerFundsQueryKey(ledgerId) }),
        queryClient.invalidateQueries({ queryKey: ledgerExpensesQueryKey(ledgerId) }),
        queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] })
      ]);
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        void dialog.alert({ title: '인접한 월부터 만들 수 있어요', description: '미생성 월을 한 달씩 차례로 만들어 주세요.' });
        return;
      }
      void dialog.alert({ title: '월별 예산을 만들지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const adjustmentMutation = useMutation({
    mutationFn: ({ ledgerId, assetId, amount, memo }: { ledgerId: string; assetId: string; amount: number; memo: string }) =>
      saveFundAdjustmentRequest(ledgerId, { assetId, amount: String(amount), ...(memo ? { memo } : {}) }),
    onSuccess: async (_result, variables) => {
      toast({ title: '계좌별 조정 금액을 저장했어요' });
      await invalidateAllRelated(variables.ledgerId, false);
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '조정 금액을 저장하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  const transitionMutation = useMutation({
    mutationFn: ({
      ledgerId,
      targetStatus,
      items,
      balanceReflections
    }: {
      ledgerId: string;
      targetStatus: ExpensePaymentStatusCode;
      items: Array<{ occurrenceId: string; version: string }>;
      balanceReflections: FundBalanceReflection[];
    }) =>
      transitionFundStatusRequest(ledgerId, {
        targetStatus,
        items,
        ...(balanceReflections.length > 0 ? { balanceReflections } : {})
      }),
    onSuccess: async (result, variables) => {
      for (const account of result.adjustedAccounts) {
        await updateAssetState(queryClient, variables.ledgerId, account);
      }
      const statusLabel = variables.targetStatus === 'pending' ? '납부 대기' : variables.targetStatus === 'paid' ? '납부 완료' : '납부 준비 필요';
      toast({ title: `${result.updatedIds.length}건을 ${statusLabel}로 변경했어요` });
      await invalidateAllRelated(variables.ledgerId, result.adjustedAccounts.length > 0);
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        void dialog.alert({ title: '내역 또는 계좌 잔액이 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 시도해 주세요.' });
        void invalidateAllRelated(variables.ledgerId, true);
        void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(variables.ledgerId) });
        return;
      }
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '납부 상태를 변경하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  const saveExpenseMutation = useMutation({
    mutationFn: ({ ledgerId, payload }: { ledgerId: string; payload: CreateExpenseRequest }) => createExpenseRequest(ledgerId, payload),
    onSuccess: async (_result, variables) => {
      setFormOpen(false);
      setFormDraft(null);
      toast({ title: '지출을 추가했어요' });
      await invalidateAllRelated(variables.ledgerId, false);
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '지출을 저장하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  if (
    profile.isPending ||
    (Boolean(activeLedgerId) &&
      (fundsQuery.isPending || expensesQuery.isPending || assetStates.isPending || memberProfiles.isPending || ledgerSettingsQuery.isPending || ledgerMonthKeysQuery.isPending))
  ) {
    return (
      <AppShell activeNav="expenses" title="납부 관리" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={selectLedger}>
        <AppShellSpinner />
      </AppShell>
    );
  }

  if (
    profile.isError ||
    (Boolean(activeLedgerId) && (fundsQuery.isError || expensesQuery.isError || assetStates.isError || memberProfiles.isError || ledgerSettingsQuery.isError || ledgerMonthKeysQuery.isError))
  ) {
    return (
      <AppShell activeNav="expenses" title="납부 관리" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={selectLedger}>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">납부 관리 내역을 불러오지 못했어요.</p>
            <Button
              variant="outline"
              onClick={() => {
                if (profile.isError) void profile.refetch();
                else {
                  if (fundsQuery.isError) void fundsQuery.refetch();
                  if (expensesQuery.isError) void expensesQuery.refetch();
                  if (assetStates.isError) void assetStates.refetch();
                  if (memberProfiles.isError) void memberProfiles.refetch();
                  if (ledgerSettingsQuery.isError) void ledgerSettingsQuery.refetch();
                  if (ledgerMonthKeysQuery.isError) void ledgerMonthKeysQuery.refetch();
                }
              }}
            >
              다시 불러오기
            </Button>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  if (!activeLedgerId || !fundsQuery.data || !expensesQuery.data || !assetStates.data || !memberProfiles.data || !ledgerSettingsQuery.data || !ledgerMonthKeysQuery.data) {
    return (
      <AppShell activeNav="expenses" title="납부 관리" ledgers={[]} ledgerId="">
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">가계부를 먼저 만들어 주세요.</CardContent>
        </Card>
      </AppShell>
    );
  }

  const fundsData = fundsQuery.data;
  const expenseMeta = expensesQuery.data;
  const createdMonthKeys = new Set(ledgerMonthKeysQuery.data.createdMonthKeys);
  const getMonthCellStatus = (target: { year: number; month?: number }) => getLedgerMonthCellStatus(target, createdMonthKeys);

  const handlePeriodChange = async (next: PeriodMonthValue) => {
    const nextKey = formatMonthKey(next);
    if (createdMonthKeys.has(nextKey)) {
      setPeriodMonth(next);
      pushPeriodQuery(next);
      return;
    }
    if (!canSelectLedgerMonth(next, createdMonthKeys) || createMonthMutation.isPending) return;
    const confirmed = await dialog.confirm({
      title: `${next.year}년 ${next.month}월 가계부를 만들까요?`,
      description: '고정 지출과 할부 예정 회차를 미리 생성해 납부 관리에서 바로 준비할 수 있어요.',
      confirmText: '만들기'
    });
    if (confirmed) createMonthMutation.mutate({ ledgerId: activeLedgerId, period: next });
  };

  const handleOpenCreateExpense = () => {
    setFormDraft(
      createEmptyExpenseDraft(
        periodMonth,
        {
          cards: expenseMeta.cards,
          accounts: expenseMeta.accounts,
          categories: expenseMeta.categories,
          members: expenseMeta.members,
          memberNamesById
        },
        expenseMeta.myMemberId
      )
    );
    setFormOpen(true);
  };

  const handleSaveExpense = async (savedDraft: ExpenseFormDraft) => {
    const methods = buildPaymentMethodOptions(expenseMeta.cards, expenseMeta.accounts, memberNamesById);
    const payload = toExpenseMutationPayload(savedDraft, methods, []);
    await saveExpenseMutation.mutateAsync({ ledgerId: activeLedgerId, payload });
  };

  const handleApplyFixedExpenses = async (rules: readonly LedgerSettingsResponseDto['recurringRules'][number][]) => {
    const budgetMonth = formatMonthKey(periodMonth);
    const maxDay = new Date(periodMonth.year, periodMonth.month, 0).getDate();
    let createdCount = 0;

    for (const rule of rules) {
      const day = Math.min(rule.day, maxDay);
      const transactionDate = `${budgetMonth}-${String(day).padStart(2, '0')}`;
      const approvedAmount = String(Math.max(0, Number(rule.amount ?? '0') || 0));
      const cardDiscount = String(rule.cardId ? Math.max(0, Number(rule.discountAmount ?? '0') || 0) : 0);
      const categoryId = rule.categoryId ?? expenseMeta.categories.find((c) => c.status === 'active')?.id ?? expenseMeta.categories[0]?.id;
      if (!categoryId || (!rule.cardId && !rule.assetId)) continue;

      const card = rule.cardId ? expenseMeta.cards.find((c) => c.id === rule.cardId) : undefined;
      const status = card && card.paymentAssetId === card.fundingAssetId ? 'pending' : 'needs_preparation';

      try {
        await createExpenseRequest(activeLedgerId, {
          cardId: rule.cardId,
          assetId: rule.cardId ? null : rule.assetId,
          userMemberId: rule.personId ?? rule.ownerMemberId,
          transactionDate,
          budgetMonth,
          merchant: rule.payer || rule.title || '고정 지출',
          memo: rule.title && rule.payer && rule.title !== rule.payer ? rule.title : null,
          approvedAmount,
          cardDiscount,
          cardPoints: rule.cardPoints ?? null,
          paymentPlan: 'lump_sum',
          status,
          fundingAssetId: null,
          includeInCardPerformance: Boolean(rule.cardId && (rule.performanceIncluded ?? true)),
          sourceKind: 'recurring',
          sourceRuleId: rule.id,
          splits: [
            {
              categoryId,
              grossAmount: approvedAmount,
              discountAmount: cardDiscount,
              feeAmount: '0',
              ...(rule.expenseDetails ? { taxFacts: rule.expenseDetails } : {})
            }
          ],
          recoveries: []
        });
        createdCount += 1;
      } catch {
        await invalidateAllRelated(activeLedgerId, false);
        void dialog.alert({
          title: '고정 지출을 모두 추가하지 못했어요',
          description: createdCount > 0 ? `${createdCount}건은 저장됐어요. 목록을 새로고침한 뒤 남은 항목을 다시 시도해 주세요.` : '설정을 확인한 뒤 다시 시도해 주세요.'
        });
        setFormOpen(false);
        return;
      }
    }

    setFormOpen(false);
    setFormDraft(null);
    toast({ title: `${createdCount}개 고정 지출을 추가했어요` });
    await invalidateAllRelated(activeLedgerId, false);
  };

  const fixedExpenseRules = ledgerSettingsQuery.data.recurringRules.filter((rule) => rule.kind === 'expense');
  const appliedFixedExpenseRuleIds = expenseMeta.expenses.flatMap((item) => (item.sourceRuleId ? [item.sourceRuleId] : []));
  const viewedYmNum = periodMonth.year * 12 + periodMonth.month;
  const currentYmNum = currentPeriod.year * 12 + currentPeriod.month;
  const defaultPeriodScope: FundPeriodScope = viewedYmNum <= currentYmNum ? 'all-unpaid' : 'current-only';

  const overlays = formDraft ? (
    <ExpenseFormOverlayWithAssistant
      open={formOpen}
      onOpenChange={setFormOpen}
      ledgerId={activeLedgerId}
      draft={formDraft}
      onDraftChange={setFormDraft}
      cards={expenseMeta.cards}
      accounts={expenseMeta.accounts}
      categories={expenseMeta.categories}
      members={expenseMeta.members}
      memberNamesById={memberNamesById}
      taxRecordingEnabled={expenseMeta.taxRecordingEnabled}
      fixedExpenseRules={fixedExpenseRules}
      appliedFixedExpenseRuleIds={appliedFixedExpenseRuleIds}
      saving={saveExpenseMutation.isPending}
      onSave={handleSaveExpense}
      onApplyFixedExpenses={handleApplyFixedExpenses}
    />
  ) : null;

  return (
    <FundsView
      data={fundsData}
      periodMonth={periodMonth}
      onChangePeriodMonth={(next) => void handlePeriodChange(next)}
      getMonthCellStatus={getMonthCellStatus}
      defaultPeriodScope={defaultPeriodScope}
      ledgers={shellLedgers}
      activeLedgerId={activeLedgerId}
      onLedgerChange={selectLedger}
      backHref={`/expenses?month=${formatMonthKey(periodMonth)}`}
      onAddExpense={handleOpenCreateExpense}
      onSaveAdjustment={async (assetId, amount, memo) => {
        await adjustmentMutation.mutateAsync({ ledgerId: activeLedgerId, assetId, amount, memo });
      }}
      onTransitionStatus={async (targetStatus, items, balanceReflections) => {
        await transitionMutation.mutateAsync({ ledgerId: activeLedgerId, targetStatus, items, balanceReflections });
      }}
      isAdjustmentPending={adjustmentMutation.isPending}
      isTransitionPending={transitionMutation.isPending}
      overlays={overlays}
    />
  );
};
