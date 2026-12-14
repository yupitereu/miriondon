'use client';

import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Button, Card, CardContent } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { ExpensesView } from './ExpensesView';

import { useAssetStates } from '@/entities/asset';
import {
  LEDGER_ICON_OPTIONS,
  ledgerMonthKeysQueryOptions,
  ledgerSettingsQueryOptions,
  useLedgerMemberProfiles,
  useLedgerMonthKeys,
  useLedgerSelection,
  type LedgerIconKey,
  type LedgerSummary
} from '@/entities/ledger';
import { formatMonthKey, invalidateExpenseRelatedQueries, monthlyExpensesQueryOptions, useExpenseEditorController } from '@/features/ledger-expense';
import { monthlyFundsQueryOptions } from '@/features/ledger-funds';
import { START_MONTH_CHANGED_NOTICE, canSelectLedgerMonth, getMonthCreationDescription, getLedgerMonthCellStatus, resolveAccessibleLedgerPeriod } from '@/features/settlement-budget';
import { apiClient } from '@/shared/api';
import type { ProfileSettingsDto, SettlementMonthSaveDto } from '@/shared/types';
import { AppShell, AppShellSpinner, ExpenseFormOverlayWithAssistant } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';

const getSeoulCurrentPeriod = (): PeriodMonthValue => {
  const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return { year: kstNow.getUTCFullYear(), month: kstNow.getUTCMonth() + 1 };
};

/** 지출 내역 화면의 조회, 월 전환/생성, CRUD 및 잔액 반영 흐름을 조율한다. */
export const ExpensesScreen = ({ initialPeriod }: { initialPeriod?: PeriodMonthValue }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger } = useLedgerSelection();
  const [periodMonth, setPeriodMonth] = useState<PeriodMonthValue>(() => initialPeriod ?? getSeoulCurrentPeriod());

  useEffect(() => {
    const handlePopState = () => {
      const value = new URLSearchParams(window.location.search).get('month');
      const match = value ? /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.exec(value) : null;
      setPeriodMonth(match ? { year: Number(match[1]), month: Number(match[2]) } : getSeoulCurrentPeriod());
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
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
  const fundsQuery = useQuery({
    ...monthlyFundsQueryOptions(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
  const ledgerSettingsQuery = useQuery(ledgerSettingsQueryOptions(activeLedgerId));
  const ledgerMonthKeysQuery = useLedgerMonthKeys(activeLedgerId);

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
  const assetStates = useAssetStates(activeLedgerId);

  const memberNamesById = useMemo(() => new Map((memberProfiles.data?.profiles ?? []).map((member) => [member.id, member.name])), [memberProfiles.data?.profiles]);

  const createMonthMutation = useMutation({
    mutationFn: async ({ ledgerId, period }: { ledgerId: string; period: PeriodMonthValue }) => (await apiClient.post<SettlementMonthSaveDto>(`/ledgers/${ledgerId}/settlement/months`, period)).data,
    onSuccess: async ({ firstMonthChanged }, { ledgerId, period }) => {
      let createdMonthKeys: string[];
      try {
        const refreshedMonths = await queryClient.fetchQuery({ ...ledgerMonthKeysQueryOptions(ledgerId), staleTime: 0 });
        createdMonthKeys = refreshedMonths.createdMonthKeys;
      } catch {
        toast({ title: '장부는 생성했지만 월 목록을 새로고침하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
        return;
      }

      if (!createdMonthKeys.includes(formatMonthKey(period))) {
        toast({ title: '새 장부를 확인하지 못했어요', description: '월 목록을 새로고침한 뒤 다시 시도해 주세요.' });
        return;
      }

      await invalidateExpenseRelatedQueries(queryClient, ledgerId);
      if (activeLedgerId === ledgerId) {
        setPeriodMonth(period);
        pushPeriodQuery(period);
      }
      if (firstMonthChanged) toast(START_MONTH_CHANGED_NOTICE);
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

  const fixedExpenseRules = useMemo(() => (ledgerSettingsQuery.data?.recurringRules ?? []).filter((rule) => rule.kind === 'expense'), [ledgerSettingsQuery.data?.recurringRules]);
  const appliedFixedExpenseRuleIds = useMemo(() => (expensesQuery.data?.expenses ?? []).flatMap((item) => (item.sourceRuleId ? [item.sourceRuleId] : [])), [expensesQuery.data?.expenses]);
  const createdMonthKeySet = useMemo(() => new Set(ledgerMonthKeysQuery.data?.createdMonthKeys ?? []), [ledgerMonthKeysQuery.data?.createdMonthKeys]);

  const editor = useExpenseEditorController({
    activeLedgerId,
    periodMonth,
    expenseMeta: expensesQuery.data,
    memberNamesById,
    assetStates: assetStates.data,
    fixedExpenseRules,
    appliedFixedExpenseRuleIds,
    createdMonthKeys: createdMonthKeySet,
    findPrevRecord: (draft) => expensesQuery.data?.expenses.find((item) => item.id === draft.id),
    loadAdjustments: async (targetPeriod) => {
      const fundsData = fundsQuery.data ?? (await queryClient.fetchQuery(monthlyFundsQueryOptions(activeLedgerId, targetPeriod.year, targetPeriod.month)).catch(() => null));
      return fundsData?.adjustments ?? [];
    },
    FormOverlayComponent: ExpenseFormOverlayWithAssistant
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
      description: await getMonthCreationDescription(activeLedgerId, next),
      confirmText: '만들기'
    });
    if (confirmed) createMonthMutation.mutate({ ledgerId: activeLedgerId, period: next });
  };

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
      overlays={editor.overlays}
    />
  );
};
