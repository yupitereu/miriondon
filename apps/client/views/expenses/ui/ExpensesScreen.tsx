'use client';

import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Button, Card, CardContent } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import { ExpensesView } from './ExpensesView';

import { assetStatesQueryKey, assetsOverviewQueryKey, getAssetBalance, updateAssetState, useAssetStates } from '@/entities/asset';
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
  BalanceReflectionDialog,
  ExpenseFormOverlay,
  buildPaymentMethodOptions,
  computeRecoveryBalanceDeltas,
  createEmptyExpenseDraft,
  createExpenseRequest,
  deleteExpenseRequest,
  formatMonthKey,
  ledgerExpensesQueryKey,
  monthlyExpensesQueryOptions,
  toExpenseFormDraft,
  toExpenseMutationPayload,
  updateExpenseRequest,
  type BalanceReflectionItem,
  type ExpenseFormDraft,
  type ExpenseFormOverlayProps
} from '@/features/ledger-expense';
import { START_MONTH_CHANGED_NOTICE, canSelectLedgerMonth, getLedgerMonthCellStatus } from '@/features/settlement-budget';
import { apiClient } from '@/shared/api';
import type { CreateExpenseRequest, ExpenseOccurrenceRecordDto, LedgerSettingsResponseDto, ProfileSettingsDto, SettlementMonthSaveDto, UpdateExpenseRequest } from '@/shared/types';
import { AppShell, AppShellSpinner, useOpenAssistant } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';

const getSeoulCurrentPeriod = (): PeriodMonthValue => {
  const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return { year: kstNow.getUTCFullYear(), month: kstNow.getUTCMonth() + 1 };
};

type PendingBalanceState = {
  items: BalanceReflectionItem[];
  resolve: (selected: string[] | null) => void;
};

const ExpenseFormOverlayWithAssistant = (props: ExpenseFormOverlayProps) => {
  const openAssistant = useOpenAssistant();
  return <ExpenseFormOverlay {...props} onOpenAssistant={openAssistant ?? undefined} />;
};

/** 지출 내역 화면의 조회, 월 전환/생성, CRUD 및 잔액 반영 흐름을 조율한다. */
export const ExpensesScreen = ({ initialPeriod }: { initialPeriod?: PeriodMonthValue }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger } = useLedgerSelection();
  const [periodMonth, setPeriodMonth] = useState<PeriodMonthValue>(() => initialPeriod ?? getSeoulCurrentPeriod());
  const [formOpen, setFormOpen] = useState(false);
  const [formDraft, setFormDraft] = useState<ExpenseFormDraft | null>(null);
  const [pendingBalance, setPendingBalance] = useState<PendingBalanceState | null>(null);
  const balanceResolverRef = useRef<((selected: string[] | null) => void) | null>(null);

  useEffect(() => {
    const handlePopState = () => {
      const value = new URLSearchParams(window.location.search).get('month');
      const match = value ? /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.exec(value) : null;
      setPeriodMonth(match ? { year: Number(match[1]), month: Number(match[2]) } : getSeoulCurrentPeriod());
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      balanceResolverRef.current?.(null);
      balanceResolverRef.current = null;
    };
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

  const expensesQuery = useQuery({
    ...monthlyExpensesQueryOptions(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
  const ledgerSettingsQuery = useQuery(ledgerSettingsQueryOptions(activeLedgerId));
  const ledgerMonthKeysQuery = useLedgerMonthKeys(activeLedgerId);
  const assetStates = useAssetStates(activeLedgerId);

  const memberNamesById = useMemo(() => new Map((memberProfiles.data?.profiles ?? []).map((member) => [member.id, member.name])), [memberProfiles.data?.profiles]);

  const invalidateExpenseAndSettlement = async (ledgerId: string, refreshAssets = false) => {
    await Promise.all([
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

  const saveExpenseMutation = useMutation({
    mutationFn: async ({ ledgerId, occurrenceId, payload }: { ledgerId: string; occurrenceId?: string; payload: CreateExpenseRequest | UpdateExpenseRequest }) => {
      if (occurrenceId && 'version' in payload) {
        return updateExpenseRequest(ledgerId, occurrenceId, payload);
      }
      return createExpenseRequest(ledgerId, payload);
    },
    onSuccess: async (result, variables) => {
      for (const account of result.adjustedAccounts) {
        await updateAssetState(queryClient, variables.ledgerId, account);
      }
      setFormOpen(false);
      setFormDraft(null);
      toast({ title: variables.occurrenceId ? '지출을 수정했어요' : '지출을 추가했어요' });
      await invalidateExpenseAndSettlement(variables.ledgerId, result.adjustedAccounts.length > 0);
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setFormOpen(false);
        setFormDraft(null);
        void dialog.alert({ title: '지출 내역이 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 수정해 주세요.' });
        void invalidateExpenseAndSettlement(variables.ledgerId, true);
        void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(variables.ledgerId) });
        return;
      }
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '지출을 저장하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  const deleteExpenseMutation = useMutation({
    mutationFn: ({ ledgerId, occurrenceId, version }: { ledgerId: string; occurrenceId: string; version: string }) => deleteExpenseRequest(ledgerId, occurrenceId, version),
    onSuccess: async (_result, variables) => {
      setFormOpen(false);
      setFormDraft(null);
      toast({ title: '지출을 삭제했어요' });
      await invalidateExpenseAndSettlement(variables.ledgerId, false);
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setFormOpen(false);
        setFormDraft(null);
        void dialog.alert({ title: '지출 내역이 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 시도해 주세요.' });
        void invalidateExpenseAndSettlement(variables.ledgerId, false);
        return;
      }
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '지출을 삭제하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  if (
    profile.isPending ||
    (Boolean(activeLedgerId) && (expensesQuery.isPending || assetStates.isPending || memberProfiles.isPending || ledgerSettingsQuery.isPending || ledgerMonthKeysQuery.isPending))
  ) {
    return (
      <AppShell activeNav="expenses" title="지출 내역" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={selectLedger}>
        <AppShellSpinner />
      </AppShell>
    );
  }

  if (profile.isError || (Boolean(activeLedgerId) && (expensesQuery.isError || assetStates.isError || memberProfiles.isError || ledgerSettingsQuery.isError || ledgerMonthKeysQuery.isError))) {
    return (
      <AppShell activeNav="expenses" title="지출 내역" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={selectLedger}>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">
              {assetStates.isError
                ? '계좌 정보를 불러오지 못했어요.'
                : ledgerSettingsQuery.isError
                  ? '가계부 설정을 불러오지 못했어요.'
                  : ledgerMonthKeysQuery.isError
                    ? '장부 월 목록을 불러오지 못했어요.'
                    : '지출 내역을 불러오지 못했어요.'}
            </p>
            <Button
              variant="outline"
              onClick={() => {
                if (profile.isError) void profile.refetch();
                else {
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

  if (!activeLedgerId || !expensesQuery.data || !assetStates.data || !memberProfiles.data || !ledgerSettingsQuery.data || !ledgerMonthKeysQuery.data) {
    return (
      <AppShell activeNav="expenses" title="지출 내역" ledgers={[]} ledgerId="">
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">가계부를 먼저 만들어 주세요.</CardContent>
        </Card>
      </AppShell>
    );
  }

  const data = expensesQuery.data;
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
      description: '현재 고정 지출과 예산 설정을 그대로 복사해 시작해요.',
      confirmText: '만들기'
    });
    if (confirmed) createMonthMutation.mutate({ ledgerId: activeLedgerId, period: next });
  };

  const requestBalanceReflection = (items: BalanceReflectionItem[]) =>
    new Promise<string[] | null>((resolve) => {
      balanceResolverRef.current?.(null);
      balanceResolverRef.current = resolve;
      setPendingBalance({ items, resolve });
    });

  const completeBalanceReflection = (selected: string[] | null) => {
    const resolve = balanceResolverRef.current;
    balanceResolverRef.current = null;
    setPendingBalance(null);
    resolve?.(selected);
  };

  const handleOpenCreate = () => {
    setFormDraft(
      createEmptyExpenseDraft(
        periodMonth,
        {
          cards: data.cards,
          accounts: data.accounts,
          categories: data.categories,
          members: data.members,
          memberNamesById
        },
        data.myMemberId
      )
    );
    setFormOpen(true);
  };

  const handleOpenEdit = (record: ExpenseOccurrenceRecordDto) => {
    setFormDraft(toExpenseFormDraft(record, periodMonth));
    setFormOpen(true);
  };

  const handleSaveExpense = async (savedDraft: ExpenseFormDraft) => {
    const methods = buildPaymentMethodOptions(data.cards, data.accounts, memberNamesById);
    const isEdit = savedDraft.mode === 'edit' && Boolean(savedDraft.id);
    const prevRecord = isEdit ? data.expenses.find((item) => item.id === savedDraft.id) : undefined;
    const prevDraft = prevRecord ? toExpenseFormDraft(prevRecord, periodMonth) : undefined;
    const balanceDeltas = computeRecoveryBalanceDeltas(prevDraft?.recoveries ?? [], savedDraft.recoveries);

    const balanceReflections: Array<{ accountId: string; delta: number; accountVersion: string }> = [];
    if (isEdit && balanceDeltas.length > 0) {
      const items: BalanceReflectionItem[] = balanceDeltas.map((delta) => {
        const account = data.accounts.find((a) => a.id === delta.accountId);
        const state = assetStates.data[delta.accountId];
        const canReflect = Boolean(account && state && account.valuationMode === 'manual') && (data.role === 'owner' || data.role === 'admin' || account?.ownerMemberId === data.myMemberId);
        const before = getAssetBalance(state) ?? 0;
        return {
          id: `recovery:${delta.accountId}`,
          kind: 'recovery',
          title: account?.name ?? '계좌',
          detail: '회수한 금액 변경',
          defaultChecked: false,
          amount: delta.amount,
          amountLabel: '잔액 반영 금액',
          unavailableReason: canReflect ? undefined : '이 계좌에는 잔액을 자동 반영할 수 없어요.',
          preview: { accountId: delta.accountId, accountName: account?.name ?? '계좌', before, delta: delta.amount }
        };
      });

      const selected = await requestBalanceReflection(items);
      if (selected === null) return;
      for (const delta of balanceDeltas) {
        if (!selected.includes(`recovery:${delta.accountId}`)) continue;
        const state = assetStates.data[delta.accountId];
        if (!state) continue;
        balanceReflections.push({ accountId: delta.accountId, delta: delta.amount, accountVersion: state.version });
      }
    }

    const payload = toExpenseMutationPayload(savedDraft, methods, balanceReflections);
    await saveExpenseMutation.mutateAsync({
      ledgerId: activeLedgerId,
      occurrenceId: isEdit ? savedDraft.id : undefined,
      payload
    });
  };

  const handleDeleteExpense = async (targetDraft: ExpenseFormDraft) => {
    if (!targetDraft.id || !targetDraft.version) return;
    const currentInitialStatus = targetDraft.initialPaymentStatus ?? targetDraft.paymentStatus;
    if (currentInitialStatus !== '납부 준비 필요') {
      await dialog.alert({
        title: '지출 삭제 불가',
        description: `${currentInitialStatus} 상태의 거래는 삭제할 수 없어요. 납부 상태를 납부 준비 필요로 먼저 변경해 저장한 뒤 삭제해 주세요.`
      });
      return;
    }

    const isInstallmentDelete = targetDraft.paymentPlan === 'installment';
    if (isInstallmentDelete) {
      if ((targetDraft.initialInstallmentRound ?? targetDraft.installmentRound ?? 1) >= 2) {
        await dialog.alert({ title: '지출 삭제 불가', description: '2회차 이후 할부 거래는 삭제할 수 없어요.' });
        return;
      }
      if (targetDraft.hasLockedSiblingRounds) {
        await dialog.alert({ title: '지출 삭제 불가', description: '납부 대기·납부 완료 상태의 다른 회차가 있어 삭제할 수 없어요.' });
        return;
      }
    }

    if (targetDraft.recoveries.some((rec) => (rec.receivedAmount ?? 0) > 0)) {
      await dialog.alert({
        title: '지출 삭제 불가',
        description: '이미 회수한 금액이 기록된 지출은 삭제할 수 없어요. 회수한 금액을 0원으로 먼저 정정해 주세요.'
      });
      return;
    }

    const label = targetDraft.merchant.trim() || '이 지출';
    const notice = targetDraft.isFixedExpenseGenerated ? '이 달의 고정 지출 1건만 삭제되며 가계부 설정의 고정 지출 설정은 유지돼요.' : undefined;
    const ok = await dialog.confirm({
      title: isInstallmentDelete ? `${label} 할부 전체를 삭제할까요?` : `${label} 내역을 삭제할까요?`,
      description: isInstallmentDelete
        ? '1회차와 함께 등록된 남은 할부 회차도 모두 삭제되며 목록과 생활비·카드 실적 합계에서 제외돼요.'
        : '삭제한 지출 내역은 목록과 이 달 생활비·카드 실적 합계에서 제외돼요.',
      notice,
      cancelText: '취소',
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!ok) return;

    await deleteExpenseMutation.mutateAsync({ ledgerId: activeLedgerId, occurrenceId: targetDraft.id, version: targetDraft.version });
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
      const categoryId = rule.categoryId ?? data.categories.find((c) => c.status === 'active')?.id ?? data.categories[0]?.id;
      if (!categoryId || (!rule.cardId && !rule.assetId)) continue;

      const card = rule.cardId ? data.cards.find((c) => c.id === rule.cardId) : undefined;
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
        await invalidateExpenseAndSettlement(activeLedgerId, false);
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
    await invalidateExpenseAndSettlement(activeLedgerId, false);
  };

  const fixedExpenseRules = ledgerSettingsQuery.data.recurringRules.filter((rule) => rule.kind === 'expense');
  const appliedFixedExpenseRuleIds = data.expenses.flatMap((item) => (item.sourceRuleId ? [item.sourceRuleId] : []));

  const overlays = (
    <>
      {formDraft ? (
        <ExpenseFormOverlayWithAssistant
          open={formOpen}
          onOpenChange={setFormOpen}
          ledgerId={activeLedgerId}
          draft={formDraft}
          onDraftChange={setFormDraft}
          cards={data.cards}
          accounts={data.accounts}
          categories={data.categories}
          members={data.members}
          memberNamesById={memberNamesById}
          taxRecordingEnabled={data.taxRecordingEnabled}
          fixedExpenseRules={fixedExpenseRules}
          appliedFixedExpenseRuleIds={appliedFixedExpenseRuleIds}
          saving={saveExpenseMutation.isPending || deleteExpenseMutation.isPending}
          onSave={handleSaveExpense}
          onDelete={handleDeleteExpense}
          onApplyFixedExpenses={handleApplyFixedExpenses}
        />
      ) : null}
      {pendingBalance ? <BalanceReflectionDialog items={pendingBalance.items} onClose={() => completeBalanceReflection(null)} onConfirm={completeBalanceReflection} /> : null}
    </>
  );

  return (
    <ExpensesView
      data={data}
      memberProfiles={memberProfiles.data.profiles}
      periodMonth={periodMonth}
      onChangePeriodMonth={(next) => void handlePeriodChange(next)}
      getMonthCellStatus={getMonthCellStatus}
      ledgers={shellLedgers}
      activeLedgerId={activeLedgerId}
      onLedgerChange={selectLedger}
      onAddExpense={handleOpenCreate}
      onEditExpense={handleOpenEdit}
      overlays={overlays}
    />
  );
};
