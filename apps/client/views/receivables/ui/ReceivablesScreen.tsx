'use client';

import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Button, Card, CardContent } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useMemo, useState } from 'react';

import { ReceivablesView } from './ReceivablesView';

import { assetStatesQueryKey, updateAssetState, useAssetStates } from '@/entities/asset';
import { LEDGER_ICON_OPTIONS, ledgerSettingsQueryOptions, useLedgerMemberProfiles, useLedgerSelection, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import {
  invalidateExpenseRelatedQueries,
  monthlyExpensesQueryOptions,
  useExpenseEditorController
} from '@/features/ledger-expense';
import { monthlyFundsQueryOptions } from '@/features/ledger-funds';
import { bulkReceiveRequest, receivablesQueryOptions, toReceivableOccurrenceRecord, type ReceivableTabKey } from '@/features/ledger-receivables';
import { apiClient } from '@/shared/api';
import type { BulkReceiveReceivablesRequest, ProfileSettingsDto, ReceivableRecordDto } from '@/shared/types';
import { AppShell, AppShellSpinner, ExpenseFormOverlayWithAssistant } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';

const getSeoulCurrentPeriod = (): PeriodMonthValue => {
  const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return { year: kstNow.getUTCFullYear(), month: kstNow.getUTCMonth() + 1 };
};

/** 1/N 정산 화면의 목록 조회, 지출 수정/추가, 일괄 회수 처리 흐름을 조율한다. */
export const ReceivablesScreen = ({ initialTab }: { initialTab?: ReceivableTabKey }) => {
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger } = useLedgerSelection();
  const currentPeriod = useMemo(() => getSeoulCurrentPeriod(), []);
  const [editingRecord, setEditingRecord] = useState<ReceivableRecordDto | null>(null);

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

  const invalidateAllRelated = (ledgerId: string) => invalidateExpenseRelatedQueries(queryClient, ledgerId);

  const bulkReceiveMutation = useMutation({
    mutationFn: ({ ledgerId, payload }: { ledgerId: string; payload: BulkReceiveReceivablesRequest }) => bulkReceiveRequest(ledgerId, payload),
    onSuccess: async (result, variables) => {
      for (const account of result.adjustedAccounts) {
        await updateAssetState(queryClient, variables.ledgerId, account);
      }
      toast({ title: '선택한 정산 내역을 회수 완료 처리했어요' });
      await invalidateAllRelated(variables.ledgerId);
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        void dialog.alert({ title: '정산 또는 계좌 정보가 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 시도해 주세요.' });
        void invalidateAllRelated(variables.ledgerId);
        void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(variables.ledgerId) });
        return;
      }
      const message = axios.isAxiosError(error) ? (error.response?.data as { message?: string } | undefined)?.message : undefined;
      void dialog.alert({ title: '회수 완료 처리하지 못했어요', description: message || '잠시 후 다시 시도해 주세요.' });
    }
  });

  const fixedExpenseRules = useMemo(
    () => (ledgerSettingsQuery.data?.recurringRules ?? []).filter((rule) => rule.kind === 'expense'),
    [ledgerSettingsQuery.data?.recurringRules]
  );
  const appliedFixedExpenseRuleIds = useMemo(
    () => (expensesQuery.data?.expenses ?? []).flatMap((item) => (item.sourceRuleId ? [item.sourceRuleId] : [])),
    [expensesQuery.data?.expenses]
  );

  const editor = useExpenseEditorController({
    activeLedgerId,
    periodMonth: currentPeriod,
    expenseMeta: expensesQuery.data,
    memberNamesById,
    assetStates: assetStates.data,
    fixedExpenseRules,
    appliedFixedExpenseRuleIds,
    conflictAlertTitle: '정산 내역이 변경되었어요',
    findPrevRecord: () => (editingRecord ? toReceivableOccurrenceRecord(editingRecord.occurrenceRecord) : undefined),
    loadAdjustments: async (targetPeriod) => {
      const fundsData = await queryClient.ensureQueryData(monthlyFundsQueryOptions(activeLedgerId, targetPeriod.year, targetPeriod.month));
      return fundsData.adjustments;
    },
    onResetEditingContext: () => setEditingRecord(null),
    onSaveSuccess: ({ isEdit }) => {
      toast({ title: isEdit ? '정산 내역을 수정했어요' : '지출을 추가했어요' });
    },
    FormOverlayComponent: ExpenseFormOverlayWithAssistant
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

  const handleOpenEditRecord = (record: ReceivableRecordDto) => {
    const occRecord = toReceivableOccurrenceRecord(record.occurrenceRecord);
    const [yStr, mStr] = record.yearMonth.split('.');
    const viewedPeriod: PeriodMonthValue = { year: Number(yStr) || currentPeriod.year, month: Number(mStr) || currentPeriod.month };
    setEditingRecord(record);
    editor.openEdit(occRecord, viewedPeriod);
  };

  return (
    <ReceivablesView
      data={receivablesQuery.data}
      memberProfiles={memberProfiles.data.profiles}
      initialTab={initialTab}
      currentPeriod={currentPeriod}
      ledgers={shellLedgers}
      activeLedgerId={activeLedgerId}
      onLedgerChange={selectLedger}
      onAddExpense={editor.openCreate}
      onEditRecord={handleOpenEditRecord}
      onConfirmBulkReceive={async (payload) => {
        await bulkReceiveMutation.mutateAsync({ ledgerId: activeLedgerId, payload });
      }}
      isBulkReceivePending={bulkReceiveMutation.isPending}
      overlays={editor.overlays}
    />
  );
};
