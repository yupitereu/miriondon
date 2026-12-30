'use client';

import { toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Button, Card, CardContent, ToastAction } from '@repo/ui-core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { IncomeView } from './IncomeView';

import { useAssetStates } from '@/entities/asset';
import { useLedgerSelection, LEDGER_ICON_OPTIONS, ledgerSettingsQueryOptions, useLedgerMemberProfiles, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import { useRequiredLedgerProfile } from '@/features/auth-session';
import { IncomeEditor, applyIncomeAssistantPatch, monthlyIncomesQueryKey, monthlyIncomesQueryOptions, toIncomeEditorDraft, type IncomeEditorProps } from '@/features/ledger-income';
import { LedgerMonthPicker, useLedgerMonthPeriod } from '@/features/settlement-budget';
import { formatWon, useAssistantReview } from '@/shared/lib';
import type { IncomesMonthlyResponseDto } from '@/shared/types';
import { AppShell, AppShellSpinner, useOpenAssistant } from '@/widgets/app-shell';
import { useIncomeEditorController } from '@/widgets/income-editor';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';

const IncomeEditorWithAssistant = (props: IncomeEditorProps) => {
  const openAssistant = useOpenAssistant();
  return <IncomeEditor {...props} onOpenAssistant={openAssistant ?? undefined} />;
};

export const IncomeScreen = ({ initialPeriod }: { initialPeriod?: PeriodMonthValue }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger: setSelectedLedgerId } = useLedgerSelection();
  const profile = useRequiredLedgerProfile();
  const [highlightedIncomeId, setHighlightedIncomeId] = useState<string | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    },
    []
  );

  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = selectedLedgerId ?? profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '';
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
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

  const incomesQuery = useQuery({
    ...monthlyIncomesQueryOptions(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });
  const ledgerSettingsQuery = useQuery(ledgerSettingsQueryOptions(activeLedgerId));
  const assetStates = useAssetStates(activeLedgerId);

  const editor = useIncomeEditorController({
    activeLedgerId,
    periodMonth,
    setPeriodMonth,
    data: incomesQuery.data,
    assetStates: assetStates.data,
    fixedIncomeRules: ledgerSettingsQuery.data?.recurringRules.filter((rule) => rule.kind === 'income'),
    createdMonthKeys,
    Editor: IncomeEditorWithAssistant,
    onSaveSuccess: ({ incomeId, isEdit, label, netAmount, budgetMonth }) => {
      setHighlightedIncomeId(incomeId);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => setHighlightedIncomeId((current) => (current === incomeId ? null : current)), 6000);
      const [yearStr, monthStr] = budgetMonth.split('-');
      const targetYear = Number(yearStr) || periodMonth.year;
      const targetMonth = Number(monthStr) || periodMonth.month;
      toast({
        title: isEdit ? '수입을 수정했어요' : '수입을 추가했어요',
        description: `${label} · ${formatWon(netAmount)}`,
        duration: 6000,
        action: (
          <ToastAction
            altText="방금 저장한 수입 보기"
            onClick={() => {
              const cached = queryClient.getQueryData<IncomesMonthlyResponseDto>(monthlyIncomesQueryKey(activeLedgerId, targetYear, targetMonth));
              const target = cached?.incomes.find((item) => item.id === incomeId);
              if (target) editor.openEdit(target);
            }}
          >
            보기
          </ToastAction>
        )
      });
    }
  });
  useAssistantReview(
    incomesQuery.data && assetStates.data && memberProfiles.data ? activeLedgerId : undefined,
    ['incomeEdit', 'incomeDelete'],
    ({ kind, targetId, field, value, mode, paymentDate, lookup, onCompleted }) => {
      const incomes = incomesQuery.data?.incomes ?? [];
      const record = (targetId ? incomes.find((row) => row.id === targetId) : undefined) ?? (lookup ? incomes.find((row) => row.paymentDate === lookup.date && row.title === lookup.title) : undefined);
      if (!record) return void toast({ title: '요청한 수입 내역을 찾지 못했어요.' });

      editor.openEdit(record, {
        deleteOnOpen: kind === 'incomeDelete',
        onCompleted,
        proposed:
          kind === 'incomeEdit' && (field !== null || value !== null || paymentDate !== undefined)
            ? applyIncomeAssistantPatch(toIncomeEditorDraft(record), { field, value, mode, paymentDate })
            : undefined
      });
    },
    { periodMonth, setPeriodMonth }
  );

  const periodControl = <LedgerMonthPicker value={periodMonth} onChange={(next) => void handlePeriodChange(next)} getCellStatus={getMonthCellStatus} disabled={isPeriodPickerDisabled} />;

  if (
    profile.isPending ||
    (Boolean(activeLedgerId) && (incomesQuery.isPending || assetStates.isPending || memberProfiles.isPending || ledgerSettingsQuery.isPending || ledgerMonthKeysQuery.isPending))
  ) {
    return (
      <AppShell activeNav="income" title="수입 내역" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId} periodControl={periodControl} disableConfirmationAutoOpen>
        <AppShellSpinner />
      </AppShell>
    );
  }

  if (profile.isError || (Boolean(activeLedgerId) && (incomesQuery.isError || assetStates.isError || memberProfiles.isError || ledgerSettingsQuery.isError || ledgerMonthKeysQuery.isError))) {
    return (
      <AppShell activeNav="income" title="수입 내역" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId} periodControl={periodControl}>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">
              {assetStates.isError
                ? '계좌 정보를 불러오지 못했어요.'
                : ledgerSettingsQuery.isError
                  ? '고정 수입 설정을 불러오지 못했어요.'
                  : ledgerMonthKeysQuery.isError
                    ? '장부 월 목록을 불러오지 못했어요.'
                    : '수입 내역을 불러오지 못했어요.'}
            </p>
            <Button
              variant="outline"
              onClick={() => {
                if (profile.isError) void profile.refetch();
                else {
                  if (incomesQuery.isError) void incomesQuery.refetch();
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

  if (!activeLedgerId || !incomesQuery.data || !assetStates.data || !memberProfiles.data || !ledgerSettingsQuery.data || !ledgerMonthKeysQuery.data) {
    return (
      <AppShell activeNav="income" title="수입 내역" ledgers={[]} ledgerId="">
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">가계부를 먼저 만들어 주세요.</CardContent>
        </Card>
      </AppShell>
    );
  }

  const data = incomesQuery.data;
  const activeCategories = ledgerSettingsQuery.data.categories?.filter((category) => category.status === 'active');
  const activeCategoryCount = activeCategories?.length;
  const defaultBudgetTotal = activeCategories?.reduce((total, category) => total + (Number(category.defaultBudget) || 0), 0);
  const activeFixedIncomeRules = (ledgerSettingsQuery.data.recurringRules ?? []).filter((rule) => rule.kind === 'income' && rule.status === 'active');
  const fixedIncomeTotal = activeFixedIncomeRules.reduce((total, rule) => {
    if (rule.items.length > 0) {
      return (
        total +
        rule.items.reduce((sum, item) => {
          const amount = Number(item.amount) || 0;
          return sum + (item.itemType === 'payment' ? amount : item.itemType === 'deduction' ? -amount : 0);
        }, 0)
      );
    }
    return total + (Number(rule.amount) || 0);
  }, 0);

  return (
    <IncomeView
      data={data}
      memberProfiles={memberProfiles.data.profiles}
      periodMonth={periodMonth}
      onChangePeriodMonth={(next) => void handlePeriodChange(next)}
      getMonthCellStatus={getMonthCellStatus}
      ledgers={shellLedgers}
      activeLedgerId={activeLedgerId}
      onLedgerChange={setSelectedLedgerId}
      onAddIncome={editor.openCreate}
      onEditIncome={editor.openEdit}
      activeCategoryCount={activeCategoryCount}
      defaultBudgetTotal={defaultBudgetTotal}
      fixedIncomeCount={activeFixedIncomeRules.length}
      fixedIncomeTotal={fixedIncomeTotal}
      highlightedIncomeId={highlightedIncomeId}
      onOpenFixedSettings={() => router.push('/income/fixed')}
      overlays={editor.overlays}
    />
  );
};
