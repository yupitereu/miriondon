'use client';

import { getKstYearMonth, type ExpensePaymentStatusCode } from '@repo/domain';
import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Button, Card, CardContent } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useMemo } from 'react';

import { FundsView } from './FundsView';

import { assetStatesQueryKey, updateAssetState, useAssetStates } from '@/entities/asset';
import { LEDGER_ICON_OPTIONS, ledgerSettingsQueryOptions, useLedgerMemberProfiles, useLedgerSelection, type LedgerIconKey, type LedgerSummary, type PaymentMethodVisual } from '@/entities/ledger';
import { useRequiredLedgerProfile } from '@/features/auth-session';
import { formatMonthKey, invalidateExpenseRelatedQueries, monthlyExpensesQueryOptions, useExpenseEditorController } from '@/features/ledger-expense';
import {
  monthlyFundsQueryOptions,
  saveFundAdjustmentRequest,
  transitionFundStatusRequest,
  type FundAdjustmentReflection,
  type FundBalanceReflection,
  type FundPeriodScope
} from '@/features/ledger-funds';
import { LedgerMonthPicker, useLedgerMonthPeriod } from '@/features/settlement-budget';
import { AppShell, AppShellSpinner, ExpenseFormOverlayWithAssistant } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';

/** 납부 관리 화면의 월별 조회, 조정액 저장, 상태 일괄 전이 및 지출 추가 흐름을 조율한다. */
export const FundsScreen = ({ initialPeriod }: { initialPeriod?: PeriodMonthValue }) => {
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger } = useLedgerSelection();
  const currentPeriod = useMemo(() => getKstYearMonth(), []);

  const profile = useRequiredLedgerProfile();

  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = selectedLedgerId && ledgers.some((l) => l.id === selectedLedgerId) ? selectedLedgerId : (profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '');
  const shellLedgers: LedgerSummary[] = ledgers.map((ledger) => ({
    id: ledger.id,
    name: ledger.name,
    iconKey: resolveIconKey(ledger.icon),
    role: '구성원'
  }));

  const { periodMonth, handlePeriodChange, createdMonthKeys, getMonthCellStatus, ledgerMonthKeysQuery, isPeriodPickerDisabled } = useLedgerMonthPeriod({
    ledgerId: activeLedgerId,
    initialPeriod
  });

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
    for (const asset of ledgerSettingsQuery.data?.assets ?? []) {
      map.set(asset.name, { kind: asset.subtype === 'cash' ? 'cash' : 'account', assetKind: asset.kind });
    }
    return map;
  }, [ledgerSettingsQuery.data?.cards, ledgerSettingsQuery.data?.assets]);

  const invalidateAllRelated = (ledgerId: string) => invalidateExpenseRelatedQueries(queryClient, ledgerId);

  const adjustmentMutation = useMutation({
    mutationFn: ({ ledgerId, assetId, sourceAssetId, amount, memo }: { ledgerId: string; assetId: string; sourceAssetId: string | null; amount: number; memo: string }) =>
      saveFundAdjustmentRequest(ledgerId, { assetId, sourceAssetId, amount: String(amount), memo }),
    onSuccess: async (_result, variables) => {
      await invalidateAllRelated(variables.ledgerId);
      toast({ title: '계좌별 조정 금액을 저장했어요' });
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
      balanceReflections,
      adjustmentReflections = []
    }: {
      ledgerId: string;
      targetStatus: ExpensePaymentStatusCode;
      items: Array<{ occurrenceId: string; version: string }>;
      balanceReflections: FundBalanceReflection[];
      adjustmentReflections?: FundAdjustmentReflection[];
    }) =>
      transitionFundStatusRequest(ledgerId, {
        targetStatus,
        items,
        ...(balanceReflections.length > 0 ? { balanceReflections } : {}),
        ...(adjustmentReflections.length > 0 ? { adjustmentReflections } : {})
      }),
    onSuccess: async (result, variables) => {
      for (const account of result.adjustedAccounts) {
        await updateAssetState(queryClient, variables.ledgerId, account);
      }
      const statusLabel = variables.targetStatus === 'pending' ? '납부 대기' : variables.targetStatus === 'paid' ? '납부 완료' : '납부 준비';
      await invalidateAllRelated(variables.ledgerId);
      toast({ title: `${result.updatedIds.length}건을 ${statusLabel}로 변경했어요` });
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        void dialog.alert({ title: '내역 또는 계좌 잔액이 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 시도해 주세요.' });
        void invalidateAllRelated(variables.ledgerId);
        void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(variables.ledgerId) });
        return;
      }
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '납부 상태를 변경하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  const fixedExpenseRules = useMemo(() => (ledgerSettingsQuery.data?.recurringRules ?? []).filter((rule) => rule.kind === 'expense'), [ledgerSettingsQuery.data?.recurringRules]);
  const appliedFixedExpenseRuleIds = useMemo(() => (expensesQuery.data?.expenses ?? []).flatMap((item) => (item.sourceRuleId ? [item.sourceRuleId] : [])), [expensesQuery.data?.expenses]);

  const editor = useExpenseEditorController({
    activeLedgerId,
    periodMonth,
    expenseMeta: expensesQuery.data,
    memberNamesById,
    assetStates: assetStates.data,
    fixedExpenseRules,
    appliedFixedExpenseRuleIds,
    createdMonthKeys,
    findPrevRecord: () => undefined,
    loadAdjustments: async (targetPeriod) => {
      const targetFunds =
        targetPeriod.year === periodMonth.year && targetPeriod.month === periodMonth.month && fundsQuery.data
          ? fundsQuery.data
          : await queryClient.fetchQuery(monthlyFundsQueryOptions(activeLedgerId, targetPeriod.year, targetPeriod.month)).catch(() => null);
      return targetFunds?.adjustments ?? [];
    },
    FormOverlayComponent: ExpenseFormOverlayWithAssistant
  });

  const backHref = `/expenses?month=${formatMonthKey(periodMonth)}`;
  const backAction = { label: '지출 내역', ariaLabel: '지출 내역으로 돌아가기', href: backHref };
  const periodControl = <LedgerMonthPicker value={periodMonth} onChange={(next) => void handlePeriodChange(next)} getCellStatus={getMonthCellStatus} disabled={isPeriodPickerDisabled} />;

  if (
    profile.isPending ||
    (Boolean(activeLedgerId) &&
      (fundsQuery.isPending || expensesQuery.isPending || assetStates.isPending || memberProfiles.isPending || ledgerSettingsQuery.isPending || ledgerMonthKeysQuery.isPending))
  ) {
    return (
      <AppShell
        activeNav="expenses"
        title="납부 관리"
        back={backAction}
        ledgers={shellLedgers}
        ledgerId={activeLedgerId}
        onLedgerChange={selectLedger}
        periodControl={periodControl}
        disableConfirmationAutoOpen
      >
        <AppShellSpinner />
      </AppShell>
    );
  }

  if (
    profile.isError ||
    (Boolean(activeLedgerId) && (fundsQuery.isError || expensesQuery.isError || assetStates.isError || memberProfiles.isError || ledgerSettingsQuery.isError || ledgerMonthKeysQuery.isError))
  ) {
    return (
      <AppShell activeNav="expenses" title="납부 관리" back={backAction} ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={selectLedger} periodControl={periodControl}>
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

  const viewedYmNum = periodMonth.year * 12 + periodMonth.month;
  const currentYmNum = currentPeriod.year * 12 + currentPeriod.month;
  const defaultPeriodScope: FundPeriodScope = viewedYmNum <= currentYmNum ? 'all-unpaid' : 'current-only';

  return (
    <FundsView
      data={fundsData}
      paymentMethodVisuals={paymentMethodVisuals}
      periodMonth={periodMonth}
      onChangePeriodMonth={(next) => void handlePeriodChange(next)}
      getMonthCellStatus={getMonthCellStatus}
      defaultPeriodScope={defaultPeriodScope}
      ledgers={shellLedgers}
      activeLedgerId={activeLedgerId}
      onLedgerChange={selectLedger}
      backHref={backHref}
      onSaveAdjustment={async (assetId, sourceAssetId, amount, memo) => {
        await adjustmentMutation.mutateAsync({ ledgerId: activeLedgerId, assetId, sourceAssetId, amount, memo });
      }}
      onTransitionStatus={async (targetStatus, items, balanceReflections, adjustmentReflections) => {
        await transitionMutation.mutateAsync({ ledgerId: activeLedgerId, targetStatus, items, balanceReflections, adjustmentReflections });
      }}
      isAdjustmentPending={adjustmentMutation.isPending}
      isTransitionPending={transitionMutation.isPending}
      overlays={editor.overlays}
    />
  );
};
