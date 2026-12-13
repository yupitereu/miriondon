'use client';

import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Button, Card, CardContent } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useMemo, useRef, useState } from 'react';

import { ReceivablesView } from './ReceivablesView';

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
import { ledgerInstallmentsQueryKey } from '@/features/ledger-installments';
import { bulkReceiveRequest, ledgerReceivablesQueryKey, receivablesQueryOptions, toReceivableOccurrenceRecord, type ReceivableTabKey } from '@/features/ledger-receivables';
import { apiClient } from '@/shared/api';
import type { BulkReceiveReceivablesRequest, CreateExpenseRequest, LedgerSettingsResponseDto, ProfileSettingsDto, ReceivableRecordDto, UpdateExpenseRequest } from '@/shared/types';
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

/** 1/N 정산 화면의 목록 조회, 지출 수정/추가, 일괄 회수 처리 흐름을 조율한다. */
export const ReceivablesScreen = ({ initialTab }: { initialTab?: ReceivableTabKey }) => {
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger } = useLedgerSelection();
  const currentPeriod = useMemo(() => getSeoulCurrentPeriod(), []);
  const [formOpen, setFormOpen] = useState(false);
  const [formDraft, setFormDraft] = useState<ExpenseFormDraft | null>(null);
  const [editingRecord, setEditingRecord] = useState<ReceivableRecordDto | null>(null);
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

  const receivablesQuery = useQuery({
    ...receivablesQueryOptions(activeLedgerId),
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
      queryClient.invalidateQueries({ queryKey: ledgerReceivablesQueryKey(ledgerId) }),
      queryClient.invalidateQueries({ queryKey: ledgerExpensesQueryKey(ledgerId) }),
      queryClient.invalidateQueries({ queryKey: ledgerFundsQueryKey(ledgerId) }),
      queryClient.invalidateQueries({ queryKey: ledgerInstallmentsQueryKey(ledgerId) }),
      queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] }),
      refreshAssets ? queryClient.invalidateQueries({ queryKey: assetsOverviewQueryKey(ledgerId) }) : undefined
    ]);
  };

  const bulkReceiveMutation = useMutation({
    mutationFn: ({ ledgerId, payload }: { ledgerId: string; payload: BulkReceiveReceivablesRequest }) => bulkReceiveRequest(ledgerId, payload),
    onSuccess: async (result, variables) => {
      for (const account of result.adjustedAccounts) {
        await updateAssetState(queryClient, variables.ledgerId, account);
      }
      toast({ title: '선택한 정산 내역을 회수 완료 처리했어요' });
      await invalidateAllRelated(variables.ledgerId, result.adjustedAccounts.length > 0);
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        void dialog.alert({ title: '정산 또는 계좌 정보가 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 시도해 주세요.' });
        void invalidateAllRelated(variables.ledgerId, true);
        void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(variables.ledgerId) });
        return;
      }
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '회수 완료 처리하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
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
      setEditingRecord(null);
      toast({ title: variables.occurrenceId ? '정산 내역을 수정했어요' : '지출을 추가했어요' });
      await invalidateAllRelated(variables.ledgerId, result.adjustedAccounts.length > 0);
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setFormOpen(false);
        setFormDraft(null);
        setEditingRecord(null);
        void dialog.alert({ title: '정산 내역이 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 수정해 주세요.' });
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
      setEditingRecord(null);
      toast({ title: '지출을 삭제했어요' });
      await invalidateAllRelated(variables.ledgerId, false);
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setFormOpen(false);
        setFormDraft(null);
        setEditingRecord(null);
        void dialog.alert({ title: '정산 내역이 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 시도해 주세요.' });
        void invalidateAllRelated(variables.ledgerId, false);
        return;
      }
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '지출을 삭제하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  if (profile.isPending || (Boolean(activeLedgerId) && (receivablesQuery.isPending || expensesQuery.isPending || assetStates.isPending || memberProfiles.isPending || ledgerSettingsQuery.isPending))) {
    return (
      <AppShell activeNav="expenses" title="1/N 정산" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={selectLedger}>
        <AppShellSpinner />
      </AppShell>
    );
  }

  if (profile.isError || (Boolean(activeLedgerId) && (receivablesQuery.isError || expensesQuery.isError || assetStates.isError || memberProfiles.isError || ledgerSettingsQuery.isError))) {
    return (
      <AppShell activeNav="expenses" title="1/N 정산" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={selectLedger}>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">1/N 정산 내역을 불러오지 못했어요.</p>
            <Button
              variant="outline"
              onClick={() => {
                if (profile.isError) void profile.refetch();
                else {
                  if (receivablesQuery.isError) void receivablesQuery.refetch();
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

  if (!activeLedgerId || !receivablesQuery.data || !expensesQuery.data || !assetStates.data || !memberProfiles.data || !ledgerSettingsQuery.data) {
    return (
      <AppShell activeNav="expenses" title="1/N 정산" ledgers={[]} ledgerId="">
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
    setEditingRecord(null);
    setFormDraft(
      createEmptyExpenseDraft(
        currentPeriod,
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

  const handleOpenEditRecord = (record: ReceivableRecordDto) => {
    const occRecord = toReceivableOccurrenceRecord(record.occurrenceRecord);
    const [yStr, mStr] = record.yearMonth.split('.');
    const viewedPeriod: PeriodMonthValue = { year: Number(yStr) || currentPeriod.year, month: Number(mStr) || currentPeriod.month };
    setEditingRecord(record);
    setFormDraft(toExpenseFormDraft(occRecord, viewedPeriod));
    setFormOpen(true);
  };

  const handleSaveExpense = async (savedDraft: ExpenseFormDraft) => {
    const methods = buildPaymentMethodOptions(expenseMeta.cards, expenseMeta.accounts, memberNamesById);
    const isEdit = savedDraft.mode === 'edit' && Boolean(savedDraft.id);
    const prevRecord = isEdit && editingRecord ? toReceivableOccurrenceRecord(editingRecord.occurrenceRecord) : undefined;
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

    if (targetDraft.recoveries.some((rec) => (rec.receivedAmount ?? 0) > 0)) {
      await dialog.alert({
        title: '지출 삭제 불가',
        description: '이미 회수한 금액이 기록된 지출은 삭제할 수 없어요. 회수한 금액을 0원으로 먼저 정정해 주세요.'
      });
      return;
    }

    const label = targetDraft.merchant.trim() || '이 지출';
    const ok = await dialog.confirm({
      title: `${label} 내역을 삭제할까요?`,
      description: '삭제한 지출 내역은 목록과 이 달 생활비·카드 실적 합계에서 제외돼요.',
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
            if (!open) setEditingRecord(null);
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
    <ReceivablesView
      data={receivablesQuery.data}
      memberProfiles={memberProfiles.data.profiles}
      initialTab={initialTab}
      currentPeriod={currentPeriod}
      ledgers={shellLedgers}
      activeLedgerId={activeLedgerId}
      onLedgerChange={selectLedger}
      onAddExpense={handleOpenCreate}
      onEditRecord={handleOpenEditRecord}
      onConfirmBulkReceive={async (payload) => {
        await bulkReceiveMutation.mutateAsync({ ledgerId: activeLedgerId, payload });
      }}
      isBulkReceivePending={bulkReceiveMutation.isPending}
      overlays={overlays}
    />
  );
};
