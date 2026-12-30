'use client';

import { toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Button, Card, CardContent, ToastAction } from '@repo/ui-core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';

import { ExpensesView } from './ExpensesView';

import { useAssetStates } from '@/entities/asset';
import { LEDGER_ICON_OPTIONS, ledgerSettingsQueryOptions, useLedgerMemberProfiles, useLedgerSelection, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import { useRequiredLedgerProfile } from '@/features/auth-session';
import { applyExpenseAssistantPatch, monthlyExpensesQueryKey, monthlyExpensesQueryOptions, toExpenseFormDraft, useExpenseEditorController } from '@/features/ledger-expense';
import { monthlyFundsQueryOptions } from '@/features/ledger-funds';
import { LedgerMonthPicker, useLedgerMonthPeriod } from '@/features/settlement-budget';
import { formatWon, useAssistantReview } from '@/shared/lib';
import type { ExpensesMonthlyResponseDto } from '@/shared/types';
import { AppShell, AppShellSpinner, ExpenseFormOverlayWithAssistant } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';

/** 지출 내역 화면의 조회, 월 전환/생성, CRUD 및 잔액 반영 흐름을 조율한다. */
export const ExpensesScreen = ({ initialPeriod }: { initialPeriod?: PeriodMonthValue }) => {
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger } = useLedgerSelection();
  const [highlightedExpenseId, setHighlightedExpenseId] = useState<string | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    },
    []
  );

  const profile = useRequiredLedgerProfile();

  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = selectedLedgerId && ledgers.some((l) => l.id === selectedLedgerId) ? selectedLedgerId : (profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '');
  const shellLedgers: LedgerSummary[] = ledgers.map((ledger) => ({
    id: ledger.id,
    name: ledger.name,
    iconKey: resolveIconKey(ledger.icon),
    role: '구성원'
  }));

  const { periodMonth, setPeriodMonth, handlePeriodChange, createdMonthKeys, getMonthCellStatus, ledgerMonthKeysQuery, isPeriodPickerDisabled } = useLedgerMonthPeriod({
    ledgerId: activeLedgerId,
    initialPeriod
  });

  const expensesQuery = useQuery({
    ...monthlyExpensesQueryOptions(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });
  const fundsQuery = useQuery({
    ...monthlyFundsQueryOptions(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
  const ledgerSettingsQuery = useQuery(ledgerSettingsQueryOptions(activeLedgerId));
  const assetStates = useAssetStates(activeLedgerId);

  const memberNamesById = useMemo(() => new Map((memberProfiles.data?.profiles ?? []).map((member) => [member.id, member.name])), [memberProfiles.data?.profiles]);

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
    findPrevRecord: (draft) => expensesQuery.data?.expenses.find((item) => item.id === draft.id),
    loadAdjustments: async (targetPeriod) => {
      const fundsData = fundsQuery.data ?? (await queryClient.fetchQuery(monthlyFundsQueryOptions(activeLedgerId, targetPeriod.year, targetPeriod.month)).catch(() => null));
      return fundsData?.adjustments ?? [];
    },
    onSaveSuccess: ({ occurrenceId, isEdit, payload }) => {
      setHighlightedExpenseId(occurrenceId);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => setHighlightedExpenseId((current) => (current === occurrenceId ? null : current)), 6000);
      const amount = Math.max(0, Number(payload.approvedAmount || 0) - Number(payload.cardDiscount || 0));
      const [yearStr, monthStr] = payload.budgetMonth.split('-');
      const targetPeriod = { year: Number(yearStr) || periodMonth.year, month: Number(monthStr) || periodMonth.month };
      toast({
        title: isEdit ? '지출을 수정했어요' : '지출을 추가했어요',
        description: `${payload.merchant || '지출'} · ${formatWon(amount)}`,
        duration: 6000,
        action: (
          <ToastAction
            altText="방금 저장한 지출 보기"
            onClick={() => {
              const cached = queryClient.getQueryData<ExpensesMonthlyResponseDto>(monthlyExpensesQueryKey(activeLedgerId, targetPeriod.year, targetPeriod.month));
              const target = cached?.expenses.find((item) => item.id === occurrenceId);
              if (target) editor.openEdit(target, targetPeriod);
            }}
          >
            보기
          </ToastAction>
        )
      });
    },
    FormOverlayComponent: ExpenseFormOverlayWithAssistant
  });

  useAssistantReview(
    expensesQuery.data && assetStates.data && ledgerSettingsQuery.data && memberProfiles.data ? activeLedgerId : undefined,
    ['expenseEdit', 'expenseDelete'],
    ({ kind, targetId, field, value, mode, lookup }) => {
      const expenses = expensesQuery.data?.expenses ?? [];
      const record =
        (targetId ? expenses.find((row) => row.id === targetId) : undefined) ??
        (lookup
          ? (expenses.find((row) => row.transactionDate === lookup.date && row.merchant === lookup.title && (lookup.amount == null || Number(row.approvedAmount) === lookup.amount)) ??
            expenses.find((row) => row.transactionDate === lookup.date && row.merchant === lookup.title))
          : undefined);
      if (!record) return void toast({ title: '요청한 지출 내역을 찾지 못했어요.' });
      const original = toExpenseFormDraft(record, periodMonth);
      if (kind === 'expenseDelete') return void editor.confirmDelete(original);
      const draft = kind === 'expenseEdit' && (field !== null || value !== null) ? applyExpenseAssistantPatch(original, { field, value, mode }) : undefined;
      editor.openEdit(record, periodMonth, draft);
    },
    { periodMonth, setPeriodMonth }
  );

  const periodControl = <LedgerMonthPicker value={periodMonth} onChange={(next) => void handlePeriodChange(next)} getCellStatus={getMonthCellStatus} disabled={isPeriodPickerDisabled} />;

  if (
    profile.isPending ||
    (Boolean(activeLedgerId) && (expensesQuery.isPending || assetStates.isPending || memberProfiles.isPending || ledgerSettingsQuery.isPending || ledgerMonthKeysQuery.isPending))
  ) {
    return (
      <AppShell activeNav="expenses" title="지출 내역" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={selectLedger} periodControl={periodControl} disableConfirmationAutoOpen>
        <AppShellSpinner />
      </AppShell>
    );
  }

  if (profile.isError || (Boolean(activeLedgerId) && (expensesQuery.isError || assetStates.isError || memberProfiles.isError || ledgerSettingsQuery.isError || ledgerMonthKeysQuery.isError))) {
    return (
      <AppShell activeNav="expenses" title="지출 내역" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={selectLedger} periodControl={periodControl}>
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
  const activeFixedExpenseRules = (ledgerSettingsQuery.data.recurringRules ?? []).filter((rule) => rule.kind === 'expense' && rule.status === 'active');
  const fixedExpenseTotal = activeFixedExpenseRules.reduce((total, rule) => total + Math.max(0, (Number(rule.amount) || 0) - (Number(rule.discountAmount) || 0)), 0);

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
      onAddExpense={editor.openCreate}
      onEditExpense={(record) => editor.openEdit(record, periodMonth)}
      fixedExpenseCount={activeFixedExpenseRules.length}
      fixedExpenseTotal={fixedExpenseTotal}
      highlightedExpenseId={highlightedExpenseId}
      overlays={editor.overlays}
    />
  );
};
