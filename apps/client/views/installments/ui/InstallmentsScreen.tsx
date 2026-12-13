'use client';

import type { ExpensePaymentStatusCode } from '@repo/domain';
import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Button, Card, CardContent } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useMemo, useRef, useState } from 'react';

import { InstallmentsView } from './InstallmentsView';

import { assetStatesQueryKey, assetsOverviewQueryKey, getAssetBalance, updateAssetState, useAssetStates } from '@/entities/asset';
import { LEDGER_ICON_OPTIONS, ledgerSettingsQueryOptions, useLedgerMemberProfiles, useLedgerSelection, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import {
  BalanceReflectionDialog,
  ExpenseFormOverlay,
  buildPaymentMethodOptions,
  computeRecoveryBalanceDeltas,
  createEmptyExpenseDraft,
  createExpenseRequest,
  deleteExpenseRequest,
  formatIsoDate,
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
import { ledgerFundsQueryKey } from '@/features/ledger-funds';
import {
  deleteInstallmentRequest,
  earlyPayoffInstallmentRequest,
  installmentsQueryOptions,
  ledgerInstallmentsQueryKey,
  toExpenseOccurrenceRecord,
  type InstallmentTabKey
} from '@/features/ledger-installments';
import { apiClient } from '@/shared/api';
import type { CreateExpenseRequest, InstallmentPlanDto, InstallmentRoundDto, LedgerSettingsResponseDto, ProfileSettingsDto, UpdateExpenseRequest } from '@/shared/types';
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

/** 할부 현황 화면의 데이터 조회, 회차 수정/삭제, 조기 완납, 할부 삭제 흐름을 조율한다. */
export const InstallmentsScreen = ({ initialTab }: { initialTab?: InstallmentTabKey }) => {
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger } = useLedgerSelection();
  const currentPeriod = useMemo(() => getSeoulCurrentPeriod(), []);
  const [formOpen, setFormOpen] = useState(false);
  const [formDraft, setFormDraft] = useState<ExpenseFormDraft | null>(null);
  const [editingRound, setEditingRound] = useState<InstallmentRoundDto | null>(null);
  const [pendingBalance, setPendingBalance] = useState<PendingBalanceState | null>(null);
  const balanceResolverRef = useRef<((selected: string[] | null) => void) | null>(null);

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

  const installmentsQuery = useQuery({
    ...installmentsQueryOptions(activeLedgerId),
    enabled: Boolean(activeLedgerId)
  });
  const expensesQuery = useQuery({
    ...monthlyExpensesQueryOptions(activeLedgerId, currentPeriod.year, currentPeriod.month),
    enabled: Boolean(activeLedgerId)
  });
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
  const ledgerSettingsQuery = useQuery(ledgerSettingsQueryOptions(activeLedgerId));
  const assetStates = useAssetStates(activeLedgerId);

  const memberNamesById = useMemo(() => new Map((memberProfiles.data?.profiles ?? []).map((member) => [member.id, member.name])), [memberProfiles.data?.profiles]);

  const invalidateAllRelated = async (ledgerId: string, refreshAssets = false) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ledgerInstallmentsQueryKey(ledgerId) }),
      queryClient.invalidateQueries({ queryKey: ledgerExpensesQueryKey(ledgerId) }),
      queryClient.invalidateQueries({ queryKey: ledgerFundsQueryKey(ledgerId) }),
      queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] }),
      refreshAssets ? queryClient.invalidateQueries({ queryKey: assetsOverviewQueryKey(ledgerId) }) : undefined
    ]);
  };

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
      const wasCreateLumpSum = !variables.occurrenceId && variables.payload.paymentPlan === 'lump_sum';
      const wasConvertedToLumpSum = Boolean(variables.occurrenceId) && editingRound?.occurrenceRecord.installmentTotalCount !== null && variables.payload.paymentPlan === 'lump_sum';

      setFormOpen(false);
      setFormDraft(null);
      setEditingRound(null);
      await invalidateAllRelated(variables.ledgerId, result.adjustedAccounts.length > 0);

      if (wasConvertedToLumpSum) {
        await dialog.alert({
          title: '일시불 전환 안내',
          description: '납부방식을 일시불로 변경하여 할부 현황 목록에서 제외하고 지출 내역으로 이동했어요.'
        });
      } else if (wasCreateLumpSum) {
        await dialog.alert({
          title: '일시불 지출 저장 안내',
          description: '일시불 지출로 저장한 내역은 할부 목록 대신 지출 내역 화면에서 확인할 수 있어요.'
        });
      } else {
        toast({ title: variables.occurrenceId ? '할부 회차를 수정했어요' : '할부 지출을 추가했어요' });
      }
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setFormOpen(false);
        setFormDraft(null);
        setEditingRound(null);
        void dialog.alert({ title: '할부 내역이 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 수정해 주세요.' });
        void invalidateAllRelated(variables.ledgerId, true);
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
      setEditingRound(null);
      toast({ title: '지출을 삭제했어요' });
      await invalidateAllRelated(variables.ledgerId, false);
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setFormOpen(false);
        setFormDraft(null);
        setEditingRound(null);
        void dialog.alert({ title: '할부 내역이 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 시도해 주세요.' });
        void invalidateAllRelated(variables.ledgerId, false);
        return;
      }
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '지출을 삭제하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  const earlyPayoffMutation = useMutation({
    mutationFn: ({
      ledgerId,
      installmentId,
      payoffAmount,
      budgetMonth,
      payoffDate,
      status
    }: {
      ledgerId: string;
      installmentId: string;
      payoffAmount: number;
      budgetMonth: string;
      payoffDate: Date;
      status: ExpensePaymentStatusCode;
    }) =>
      earlyPayoffInstallmentRequest(ledgerId, installmentId, {
        payoffAmount: String(payoffAmount),
        budgetMonth,
        payoffDate: formatIsoDate(payoffDate),
        status
      }),
    onSuccess: async (_result, variables) => {
      toast({ title: '할부를 조기 완납 처리했어요' });
      await invalidateAllRelated(variables.ledgerId, false);
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '조기 완납하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  const deletePlanMutation = useMutation({
    mutationFn: ({ ledgerId, installmentId }: { ledgerId: string; installmentId: string }) => deleteInstallmentRequest(ledgerId, installmentId),
    onSuccess: async (_result, variables) => {
      toast({ title: '할부 내역을 삭제했어요' });
      await invalidateAllRelated(variables.ledgerId, false);
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '할부를 삭제하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  if (
    profile.isPending ||
    (Boolean(activeLedgerId) && (installmentsQuery.isPending || expensesQuery.isPending || assetStates.isPending || memberProfiles.isPending || ledgerSettingsQuery.isPending))
  ) {
    return (
      <AppShell activeNav="expenses" title="할부 현황" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={selectLedger}>
        <AppShellSpinner />
      </AppShell>
    );
  }

  if (profile.isError || (Boolean(activeLedgerId) && (installmentsQuery.isError || expensesQuery.isError || assetStates.isError || memberProfiles.isError || ledgerSettingsQuery.isError))) {
    return (
      <AppShell activeNav="expenses" title="할부 현황" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={selectLedger}>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">할부 현황을 불러오지 못했어요.</p>
            <Button
              variant="outline"
              onClick={() => {
                if (profile.isError) void profile.refetch();
                else {
                  if (installmentsQuery.isError) void installmentsQuery.refetch();
                  if (expensesQuery.isError) void expensesQuery.refetch();
                  if (assetStates.isError) void assetStates.refetch();
                  if (memberProfiles.isError) void memberProfiles.refetch();
                  if (ledgerSettingsQuery.isError) void ledgerSettingsQuery.refetch();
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

  if (!activeLedgerId || !installmentsQuery.data || !expensesQuery.data || !assetStates.data || !memberProfiles.data || !ledgerSettingsQuery.data) {
    return (
      <AppShell activeNav="expenses" title="할부 현황" ledgers={[]} ledgerId="">
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">가계부를 먼저 만들어 주세요.</CardContent>
        </Card>
      </AppShell>
    );
  }

  const expenseMeta = expensesQuery.data;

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
    setEditingRound(null);
    const empty = createEmptyExpenseDraft(
      currentPeriod,
      {
        cards: expenseMeta.cards,
        accounts: expenseMeta.accounts,
        categories: expenseMeta.categories,
        members: expenseMeta.members,
        memberNamesById
      },
      expenseMeta.myMemberId
    );
    setFormDraft({ ...empty, paymentPlan: 'installment' });
    setFormOpen(true);
  };

  const handleOpenEditRound = (_plan: InstallmentPlanDto, round: InstallmentRoundDto) => {
    const occRecord = toExpenseOccurrenceRecord(round.occurrenceRecord);
    const [yStr, mStr] = round.yearMonth.split('.');
    const roundPeriod: PeriodMonthValue = { year: Number(yStr) || currentPeriod.year, month: Number(mStr) || currentPeriod.month };
    setEditingRound(round);
    setFormDraft(toExpenseFormDraft(occRecord, roundPeriod));
    setFormOpen(true);
  };

  const handleSaveExpense = async (savedDraft: ExpenseFormDraft) => {
    const methods = buildPaymentMethodOptions(expenseMeta.cards, expenseMeta.accounts, memberNamesById);
    const isEdit = savedDraft.mode === 'edit' && Boolean(savedDraft.id);
    const prevRecord = isEdit && editingRound ? toExpenseOccurrenceRecord(editingRound.occurrenceRecord) : undefined;
    const prevDraft = prevRecord ? toExpenseFormDraft(prevRecord, formDraft?.viewedMonth ?? currentPeriod) : undefined;
    const balanceDeltas = computeRecoveryBalanceDeltas(prevDraft?.recoveries ?? [], savedDraft.recoveries);

    const balanceReflections: Array<{ accountId: string; delta: number; accountVersion: string }> = [];
    if (isEdit && balanceDeltas.length > 0) {
      const items: BalanceReflectionItem[] = balanceDeltas.map((delta) => {
        const account = expenseMeta.accounts.find((a) => a.id === delta.accountId);
        const state = assetStates.data[delta.accountId];
        const canReflect =
          Boolean(account && state && account.valuationMode === 'manual') && (expenseMeta.role === 'owner' || expenseMeta.role === 'admin' || account?.ownerMemberId === expenseMeta.myMemberId);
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
    const ok = await dialog.confirm({
      title: isInstallmentDelete ? `${label} 할부 전체를 삭제할까요?` : `${label} 내역을 삭제할까요?`,
      description: isInstallmentDelete
        ? '1회차와 함께 등록된 남은 할부 회차도 모두 삭제되며 목록과 생활비·카드 실적 합계에서 제외돼요.'
        : '삭제한 지출 내역은 목록과 이 달 생활비·카드 실적 합계에서 제외돼요.',
      cancelText: '취소',
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!ok) return;

    await deleteExpenseMutation.mutateAsync({ ledgerId: activeLedgerId, occurrenceId: targetDraft.id, version: targetDraft.version });
  };

  const handleApplyFixedExpenses = async (rules: readonly LedgerSettingsResponseDto['recurringRules'][number][]) => {
    const budgetMonth = formatMonthKey(currentPeriod);
    const maxDay = new Date(currentPeriod.year, currentPeriod.month, 0).getDate();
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

  const overlays = (
    <>
      {formDraft ? (
        <ExpenseFormOverlayWithAssistant
          open={formOpen}
          onOpenChange={(open) => {
            setFormOpen(open);
            if (!open) setEditingRound(null);
          }}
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
    <InstallmentsView
      data={installmentsQuery.data}
      initialTab={initialTab}
      currentPeriod={currentPeriod}
      ledgers={shellLedgers}
      activeLedgerId={activeLedgerId}
      onLedgerChange={selectLedger}
      onAddExpense={handleOpenCreate}
      onEditRound={handleOpenEditRound}
      onConfirmEarlyPayoff={async (payload) => {
        await earlyPayoffMutation.mutateAsync({ ledgerId: activeLedgerId, ...payload });
      }}
      onDeletePlan={async (installmentId) => {
        await deletePlanMutation.mutateAsync({ ledgerId: activeLedgerId, installmentId });
      }}
      isEarlyPayoffPending={earlyPayoffMutation.isPending}
      isDeletePending={deletePlanMutation.isPending}
      overlays={overlays}
    />
  );
};
