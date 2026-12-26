'use client';

import { getKstYearMonth } from '@repo/domain';
import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Button, Card, CardContent } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { InstallmentsView } from './InstallmentsView';

import { useAssetStates } from '@/entities/asset';
import { LEDGER_ICON_OPTIONS, ledgerSettingsQueryOptions, useLedgerMemberProfiles, useLedgerSelection, type LedgerIconKey, type LedgerSummary, type PaymentMethodVisual } from '@/entities/ledger';
import { useRequiredLedgerProfile } from '@/features/auth-session';
import { formatIsoDate, invalidateExpenseRelatedQueries, monthlyExpensesQueryOptions, useExpenseEditorController } from '@/features/ledger-expense';
import { monthlyFundsQueryOptions } from '@/features/ledger-funds';
import {
  buildPrepayReflectionPlan,
  deleteInstallmentRequest,
  installmentsQueryOptions,
  prepayInstallmentRequest,
  toExpenseOccurrenceRecord,
  type InstallmentTabKey,
  type PrepayBalanceReflection,
  type PrepayInstallmentSubmitPayload,
  type PrepayReflectionPlan
} from '@/features/ledger-installments';
import type { InstallmentPlanDto, InstallmentRoundDto } from '@/shared/types';
import { BalanceReflectionDialog } from '@/shared/ui';
import { AppShell, AppShellSpinner, ExpenseFormOverlayWithAssistant } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';

/** 할부 현황 화면의 데이터 조회, 회차 수정/삭제, 선결제(계좌 잔액 반영 포함), 할부 삭제 흐름을 조율한다. */
export const InstallmentsScreen = ({ initialTab }: { initialTab?: InstallmentTabKey }) => {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { selectedLedgerId, selectLedger } = useLedgerSelection();
  const currentPeriod = useMemo(() => getKstYearMonth(), []);
  const [editingRound, setEditingRound] = useState<InstallmentRoundDto | null>(null);
  const [pendingPrepayReflection, setPendingPrepayReflection] = useState<{
    payload: PrepayInstallmentSubmitPayload;
    plan: PrepayReflectionPlan;
  } | null>(null);

  const profile = useRequiredLedgerProfile();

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
  const paymentMethodVisuals = useMemo(() => {
    const map = new Map<string, PaymentMethodVisual>();
    for (const card of ledgerSettingsQuery.data?.cards ?? []) {
      map.set(card.name, {
        kind: 'card',
        issuer: card.issuer,
        plateColor: card.plateColor ?? null,
        plateOrientation: card.plateOrientation ?? 'vertical'
      });
    }
    return map;
  }, [ledgerSettingsQuery.data?.cards]);

  const invalidateAllRelated = (ledgerId: string) => invalidateExpenseRelatedQueries(queryClient, ledgerId);

  const fixedExpenseRules = useMemo(() => (ledgerSettingsQuery.data?.recurringRules ?? []).filter((rule) => rule.kind === 'expense'), [ledgerSettingsQuery.data?.recurringRules]);
  const appliedFixedExpenseRuleIds = useMemo(() => (expensesQuery.data?.expenses ?? []).flatMap((item) => (item.sourceRuleId ? [item.sourceRuleId] : [])), [expensesQuery.data?.expenses]);

  const editor = useExpenseEditorController({
    activeLedgerId,
    periodMonth: currentPeriod,
    expenseMeta: expensesQuery.data,
    memberNamesById,
    assetStates: assetStates.data,
    fixedExpenseRules,
    appliedFixedExpenseRuleIds,
    defaultPaymentPlanOnCreate: 'installment',
    conflictAlertTitle: '할부 내역이 변경되었어요',
    findPrevRecord: () => (editingRound ? toExpenseOccurrenceRecord(editingRound.occurrenceRecord) : undefined),
    loadAdjustments: async (targetPeriod) => {
      const fundsData = await queryClient.fetchQuery(monthlyFundsQueryOptions(activeLedgerId, targetPeriod.year, targetPeriod.month));
      return fundsData.adjustments;
    },
    onResetEditingContext: () => setEditingRound(null),
    onSaveSuccess: async ({ isEdit, payload, occurrenceId }) => {
      if (payload.paymentPlan === 'lump_sum') {
        const [year, month] = payload.budgetMonth.split('-').map(Number);
        const savedMonth = await queryClient.fetchQuery({ ...monthlyExpensesQueryOptions(activeLedgerId, year!, month!), staleTime: 0 }).catch(() => null);
        const saved = savedMonth?.expenses.find((row) => row.id === occurrenceId);
        if (!saved || saved.installmentNo !== null) {
          await dialog.alert({ title: '일시불 저장 결과를 확인하지 못했어요', description: '다시 저장하기 전에 지출 내역에서 금액과 납부방식을 확인해 주세요.' });
          return;
        }
        await dialog.alert({
          title: isEdit ? '일시불 전환 안내' : '일시불 지출 저장 안내',
          description: isEdit ? '일시불로 변경해 할부 목록에서 제외했어요. 확인을 누르면 지출 내역으로 이동해요.' : '일시불 지출로 저장한 내역은 지출 내역 화면에서 확인할 수 있어요.'
        });
        router.push(`/expenses?month=${payload.budgetMonth}`);
      } else {
        toast({ title: isEdit ? '할부 회차를 수정했어요' : '할부 지출을 추가했어요' });
      }
    },
    FormOverlayComponent: ExpenseFormOverlayWithAssistant
  });

  const prepayMutation = useMutation({
    mutationFn: ({
      ledgerId,
      installmentId,
      rounds,
      method,
      payoffFee,
      payoffAmount,
      budgetMonth,
      payoffDate,
      status,
      balanceReflections
    }: PrepayInstallmentSubmitPayload & {
      ledgerId: string;
      balanceReflections?: PrepayBalanceReflection[];
    }) =>
      prepayInstallmentRequest(ledgerId, installmentId, {
        rounds,
        method,
        payoffFee: String(payoffFee),
        payoffAmount: String(payoffAmount),
        budgetMonth,
        payoffDate: formatIsoDate(payoffDate),
        status,
        ...(balanceReflections?.length ? { balanceReflections } : {})
      }),
    onSuccess: async (result, variables) => {
      toast({ title: result.isFullySettled ? '할부를 전액 선결제 처리했어요' : '할부 원금을 일부 선결제했어요' });
      await invalidateAllRelated(variables.ledgerId);
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '선결제하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  const deletePlanMutation = useMutation({
    mutationFn: ({ ledgerId, installmentId }: { ledgerId: string; installmentId: string }) => deleteInstallmentRequest(ledgerId, installmentId),
    onSuccess: async (_result, variables) => {
      toast({ title: '할부 내역을 삭제했어요' });
      await invalidateAllRelated(variables.ledgerId);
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
      <AppShell activeNav="expenses" title="할부 현황" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={selectLedger} disableConfirmationAutoOpen>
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

  const handleOpenEditRound = (_plan: InstallmentPlanDto, round: InstallmentRoundDto) => {
    const occRecord = toExpenseOccurrenceRecord(round.occurrenceRecord);
    const [yStr, mStr] = round.yearMonth.split('.');
    const roundPeriod: PeriodMonthValue = { year: Number(yStr) || currentPeriod.year, month: Number(mStr) || currentPeriod.month };
    setEditingRound(round);
    editor.openEdit(occRecord, roundPeriod);
  };

  const handleConfirmPrepay = async (payload: PrepayInstallmentSubmitPayload) => {
    const targetPlan = installmentsQuery.data.plans.find((plan) => plan.id === payload.installmentId);
    const selectedIdSet = new Set(payload.rounds.map((round) => round.id));
    const selectedRounds = targetPlan ? targetPlan.rounds.filter((round) => selectedIdSet.has(round.id)) : [];
    const reflectionPlan = targetPlan
      ? buildPrepayReflectionPlan({
          plan: targetPlan,
          selectedRounds,
          payoffAmount: payload.payoffAmount,
          status: payload.status,
          accounts: expensesQuery.data.accounts,
          assetStates: assetStates.data
        })
      : null;

    if (reflectionPlan) {
      setPendingPrepayReflection({ payload, plan: reflectionPlan });
      return;
    }

    await prepayMutation.mutateAsync({ ledgerId: activeLedgerId, ...payload });
  };

  return (
    <InstallmentsView
      data={installmentsQuery.data}
      paymentMethodVisuals={paymentMethodVisuals}
      initialTab={initialTab}
      currentPeriod={currentPeriod}
      ledgers={shellLedgers}
      activeLedgerId={activeLedgerId}
      onLedgerChange={selectLedger}
      onAddExpense={editor.openCreate}
      onEditRound={handleOpenEditRound}
      onConfirmPrepay={handleConfirmPrepay}
      onDeletePlan={async (installmentId) => {
        await deletePlanMutation.mutateAsync({ ledgerId: activeLedgerId, installmentId });
      }}
      isPrepayPending={prepayMutation.isPending}
      isDeletePending={deletePlanMutation.isPending}
      overlays={
        <>
          {editor.overlays}
          {pendingPrepayReflection ? (
            <BalanceReflectionDialog
              items={pendingPrepayReflection.plan.items}
              description={pendingPrepayReflection.plan.description}
              confirmLabel={pendingPrepayReflection.plan.confirmLabel}
              saving={prepayMutation.isPending}
              onClose={() => setPendingPrepayReflection(null)}
              onConfirm={(selectedIds, _selectedAdjustmentIds, selectedAccountOverrides) => {
                const balanceReflections = pendingPrepayReflection.plan.resolveSelection(selectedIds, selectedAccountOverrides);
                const { payload } = pendingPrepayReflection;
                void prepayMutation.mutateAsync({ ledgerId: activeLedgerId, ...payload, balanceReflections }).finally(() => setPendingPrepayReflection(null));
              }}
            />
          ) : null}
        </>
      }
    />
  );
};
