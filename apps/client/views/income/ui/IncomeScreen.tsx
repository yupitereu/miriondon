'use client';

import { getKstYearMonth } from '@repo/domain';
import { dialog, toast, type PeriodMonthValue } from '@repo/ui-composition';
import { Button, Card, CardContent } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import { IncomeView } from './IncomeView';

import { assetStatesQueryKey, assetsOverviewQueryKey, updateAssetState, useAssetStates } from '@/entities/asset';
import { useLedgerSelection, LEDGER_ICON_OPTIONS, ledgerSettingsQueryOptions, useLedgerMemberProfiles, useLedgerMonthKeys, type LedgerIconKey, type LedgerSummary } from '@/entities/ledger';
import { useRequiredLedgerProfile } from '@/features/auth-session';
import { resolveIncomeKind } from '@/features/ledger-budget';
import {
  IncomeEditor,
  INCOME_CODE_BY_KIND,
  isPastTransactionDate,
  createEmptyIncomeDraft,
  createIncomeRequest,
  deleteIncomeRequest,
  ledgerIncomesQueryKey,
  monthlyIncomesQueryOptions,
  netIncomeRecord,
  toIncomeEditorDraft,
  updateIncomeRequest,
  type IncomeEditorDraft,
  type IncomeEditorProps,
  type IncomeStatusCode
} from '@/features/ledger-income';
import {
  BudgetEditOverlay,
  canSelectLedgerMonth,
  confirmMonthCreation,
  createLedgerMonth,
  refreshCreatedMonth,
  showMonthCreationError,
  getLedgerMonthCellStatus,
  resolveAccessibleLedgerPeriod,
  START_MONTH_CHANGED_NOTICE,
  type BudgetEditCategoryItem,
  type BudgetEditPeriodTab
} from '@/features/settlement-budget';
import { apiClient } from '@/shared/api';
import { useAssistantReview, formatWon } from '@/shared/lib';
import type { AffectedMonthIncomeSummaryDto, CreateIncomeRequest, IncomeRecordDto, MonthlySettlementResponseDto, SettlementMonthSaveDto } from '@/shared/types';
import { AppShell, AppShellSpinner, useOpenAssistant } from '@/widgets/app-shell';

const resolveIconKey = (value: string): LedgerIconKey => LEDGER_ICON_OPTIONS.find((item) => item.key === value)?.key ?? 'home';

const formatMonth = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;
const parseMonthKey = (key: string): PeriodMonthValue => ({ year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) });

const IncomeEditorWithAssistant = (props: IncomeEditorProps) => {
  const openAssistant = useOpenAssistant();
  return <IncomeEditor {...props} onOpenAssistant={openAssistant ?? undefined} />;
};

type BudgetTargetState = {
  period: PeriodMonthValue;
  monthKey: string;
  categories: BudgetEditCategoryItem[];
  hasMonthIncome: boolean;
  budgetIncome: number;
};

export const IncomeScreen = ({ initialPeriod }: { initialPeriod?: PeriodMonthValue }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { selectedLedgerId, selectLedger: setSelectedLedgerId } = useLedgerSelection();
  const [periodMonth, setPeriodMonth] = useState<PeriodMonthValue>(() => initialPeriod ?? getKstYearMonth());
  const [deleteOnOpen, setDeleteOnOpen] = useState(false);
  const [proposedIncome, setProposedIncome] = useState<IncomeEditorDraft>();
  const [editingDraft, setEditingDraft] = useState<IncomeEditorDraft | null>(null);

  const [budgetTargets, setBudgetTargets] = useState<BudgetTargetState[]>([]);
  const [activeBudgetKey, setActiveBudgetKey] = useState('');
  const [budgetDraftsByMonth, setBudgetDraftsByMonth] = useState<Record<string, Record<string, number | null | undefined>>>({});
  const [budgetError, setBudgetError] = useState('');
  const [budgetConfirming, setBudgetConfirming] = useState(false);

  useEffect(() => {
    const handlePopState = () => {
      const value = new URLSearchParams(window.location.search).get('month');
      const match = value ? /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.exec(value) : null;
      setPeriodMonth(match ? { year: Number(match[1]), month: Number(match[2]) } : getKstYearMonth());
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const pushPeriodQuery = (period: PeriodMonthValue) => {
    const params = new URLSearchParams(window.location.search);
    params.set('month', formatMonth(period));
    params.delete('year');
    router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  };

  const profile = useRequiredLedgerProfile();

  const ledgers = profile.data?.ledgers ?? [];
  const activeLedgerId = selectedLedgerId ?? profile.data?.defaultLedgerId ?? ledgers[0]?.id ?? '';
  const memberProfiles = useLedgerMemberProfiles(activeLedgerId);
  const shellLedgers: LedgerSummary[] = ledgers.map((ledger) => ({
    id: ledger.id,
    name: ledger.name,
    iconKey: resolveIconKey(ledger.icon),
    role: '구성원'
  }));

  const incomesQuery = useQuery({
    ...monthlyIncomesQueryOptions(activeLedgerId, periodMonth.year, periodMonth.month),
    enabled: Boolean(activeLedgerId)
  });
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
    params.set('month', formatMonth(fallback));
    router.replace(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  }, [ledgerMonthKeysQuery.data?.createdMonthKeys, periodMonth, router]);
  const assetStates = useAssetStates(activeLedgerId);

  const createMonthMutation = useMutation({
    mutationFn: createLedgerMonth,
    onSuccess: async ({ firstMonthChanged }, { ledgerId, period }) => {
      await refreshCreatedMonth(queryClient, ledgerId);
      if (activeLedgerId === ledgerId) {
        setPeriodMonth(period);
        pushPeriodQuery(period);
      }
      if (firstMonthChanged) toast(START_MONTH_CHANGED_NOTICE);
    },
    onError: showMonthCreationError
  });

  const promptBudgetAdjustment = async (affectedMonths: AffectedMonthIncomeSummaryDto[], preferredMonthKey: string, role: string) => {
    if (role === 'member' || affectedMonths.length === 0) return;

    try {
      const targets = await Promise.all(
        affectedMonths.map(async ({ month, netTotal }) => {
          const period = parseMonthKey(month);
          const [{ data }, monthlyIncomes] = await Promise.all([
            apiClient.get<MonthlySettlementResponseDto>(`/ledgers/${activeLedgerId}/settlement/monthly`, { params: { year: period.year, month: period.month } }),
            queryClient.fetchQuery(monthlyIncomesQueryOptions(activeLedgerId, period.year, period.month))
          ]);
          return {
            period,
            monthKey: month,
            categories: data.categories.map((category) => ({
              id: category.id,
              name: category.name,
              budget: category.budget,
              carryOver: category.carryOver,
              spent: category.spent
            })),
            hasMonthIncome: monthlyIncomes.incomes.length > 0,
            budgetIncome: netTotal
          } satisfies BudgetTargetState;
        })
      );
      const mismatchedTargets = targets.filter(({ categories, budgetIncome }) => categories.reduce((total, category) => total + category.budget, 0) !== budgetIncome);
      if (mismatchedTargets.length === 0) return;

      const mismatchText = mismatchedTargets.map(({ period, categories, budgetIncome }) => {
        const budgetTotal = categories.reduce((total, category) => total + category.budget, 0);
        const difference = budgetIncome - budgetTotal;
        const message = difference > 0 ? `예산이 수입보다 ${formatWon(difference)} 적어요.` : `예산이 수입보다 ${formatWon(-difference)} 많아요.`;
        return mismatchedTargets.length > 1 ? `${period.year}년 ${period.month}월 ${message}` : message;
      });
      const description = mismatchText.length === 1 ? `${mismatchText[0]} 바뀐 수입에 맞춰 월 예산을 조정할까요?` : `${mismatchText.join('\n')}\n해당 월 예산을 조정할까요?`;
      const confirmed = await dialog.confirm({
        title: '예산을 변경해 주세요',
        description,
        confirmText: '예산 관리',
        cancelText: '나중에'
      });
      if (!confirmed) return;

      const drafts = Object.fromEntries(mismatchedTargets.map((target) => [target.monthKey, Object.fromEntries(target.categories.map((category) => [category.id, category.budget]))]));
      setBudgetDraftsByMonth(drafts);
      setBudgetError('');
      setBudgetTargets(mismatchedTargets);
      setActiveBudgetKey(mismatchedTargets.some((target) => target.monthKey === preferredMonthKey) ? preferredMonthKey : mismatchedTargets[0]!.monthKey);
    } catch {
      void dialog.alert({ title: '예산 정보를 불러오지 못했어요', description: '결산 화면에서 예산을 수정해 주세요.' });
    }
  };

  const invalidateIncomeAndSettlement = async (ledgerId = activeLedgerId, refreshExpectedIncome = false) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ledgerIncomesQueryKey(ledgerId) }),
      queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'funds', 'confirmations'] }),
      queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] }),
      refreshExpectedIncome ? queryClient.invalidateQueries({ queryKey: assetsOverviewQueryKey(ledgerId) }) : undefined
    ]);
  };

  const saveIncomeMutation = useMutation({
    mutationFn: async ({
      ledgerId,
      payload,
      options
    }: {
      ledgerId: string;
      payload: CreateIncomeRequest;
      options: {
        existing: boolean;
        id: string | null;
        version: string | null;
        previousStatus: IncomeStatusCode;
        reflectAccountBalance?: boolean;
        balanceAccountVersion?: string;
        previousBalanceAccountVersion?: string;
      };
    }) => {
      if (options.existing && options.id && options.version) {
        return updateIncomeRequest(ledgerId, options.id, {
          ...payload,
          version: options.version,
          ...(options.reflectAccountBalance
            ? {
                reflectAccountBalance: true,
                balanceAccountVersion: options.balanceAccountVersion,
                ...(options.previousBalanceAccountVersion ? { previousBalanceAccountVersion: options.previousBalanceAccountVersion } : {})
              }
            : {})
        });
      }
      return createIncomeRequest(ledgerId, {
        ...payload,
        ...(options.reflectAccountBalance ? { reflectAccountBalance: true, balanceAccountVersion: options.balanceAccountVersion } : {})
      });
    },
    onSuccess: async (result, variables) => {
      if (result.adjustedAccount) await updateAssetState(queryClient, variables.ledgerId, result.adjustedAccount);
      if (variables.options.previousBalanceAccountVersion) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(variables.ledgerId) }),
          queryClient.invalidateQueries({ queryKey: assetsOverviewQueryKey(variables.ledgerId) })
        ]);
      }
      const affectsExpectedIncome = variables.payload.status === 'pending' || (variables.options.existing && variables.options.previousStatus === 'pending');
      if (variables.ledgerId !== activeLedgerId) {
        await invalidateIncomeAndSettlement(variables.ledgerId, affectsExpectedIncome);
        return;
      }
      const previousRecord = variables.options.existing ? incomesQuery.data?.incomes.find((income) => income.id === variables.options.id) : undefined;
      const nextNetTotal = variables.payload.items.reduce((total, item) => {
        const amount = typeof item.amount === 'string' ? Number(item.amount) : 0;
        return total + (item.itemType === 'payment' ? amount : item.itemType === 'deduction' ? -amount : 0);
      }, 0);
      const takeHomeChanged = !previousRecord || netIncomeRecord(previousRecord) !== nextNetTotal || previousRecord.budgetMonth !== variables.payload.budgetMonth;
      const targetPeriod = parseMonthKey(variables.payload.budgetMonth);
      setEditingDraft(null);
      if (formatMonth(periodMonth) !== variables.payload.budgetMonth) {
        setPeriodMonth(targetPeriod);
      }
      toast({ title: variables.options.existing ? '수입을 수정했어요' : '수입을 추가했어요' });
      await invalidateIncomeAndSettlement(variables.ledgerId, affectsExpectedIncome || Boolean(result.adjustedAccount));

      const role = incomesQuery.data?.role ?? 'member';
      if (takeHomeChanged) promptBudgetAdjustment(result.affectedMonths, variables.payload.budgetMonth, role);
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setEditingDraft(null);
        void dialog.alert({ title: '수입 내역이 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 수정해 주세요.' });
        void invalidateIncomeAndSettlement(variables.ledgerId);
        if (variables.options.reflectAccountBalance) void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(variables.ledgerId) });
        return;
      }
      void dialog.alert({ title: '수입을 저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const deleteIncomeMutation = useMutation({
    mutationFn: ({
      id,
      version,
      reflectAccountBalance,
      balanceAccountVersion
    }: {
      id: string;
      version: string;
      month: string;
      status: IncomeStatusCode;
      previousNetTotal: number;
      reflectAccountBalance?: boolean;
      balanceAccountVersion?: string;
    }) => deleteIncomeRequest(activeLedgerId, id, version, { reflectAccountBalance, balanceAccountVersion }),
    onSuccess: async (result, variables) => {
      if (result.adjustedAccount) await updateAssetState(queryClient, activeLedgerId, result.adjustedAccount);
      setEditingDraft(null);
      toast({ title: '수입을 삭제했어요' });
      await invalidateIncomeAndSettlement(activeLedgerId, variables.status === 'pending' || Boolean(result.adjustedAccount));

      const role = incomesQuery.data?.role ?? 'member';
      if (variables.previousNetTotal !== 0) promptBudgetAdjustment(result.affectedMonths, variables.month, role);
    },
    onError: (error, variables) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setEditingDraft(null);
        void dialog.alert({ title: '수입 내역이 변경되었어요', description: '최신 데이터를 다시 불러왔으니 확인 후 다시 시도해 주세요.' });
        void invalidateIncomeAndSettlement();
        if (variables.reflectAccountBalance) void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(activeLedgerId) });
        return;
      }
      void dialog.alert({ title: '수입을 삭제하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  const saveBudgetsMutation = useMutation({
    mutationFn: async (targets: Array<{ year: number; month: number; budgets: Array<{ categoryId: string; amount: number }> }>) => {
      const results = await Promise.allSettled(targets.map((target) => apiClient.patch<SettlementMonthSaveDto>(`/ledgers/${activeLedgerId}/settlement/monthly/budgets`, target)));
      const firstMonthChanged = results.some((result) => result.status === 'fulfilled' && result.value.data.firstMonthChanged);
      if (firstMonthChanged) toast(START_MONTH_CHANGED_NOTICE);
      if (results.some((result) => result.status === 'fulfilled')) {
        await Promise.all([queryClient.invalidateQueries({ queryKey: ['ledgers', activeLedgerId, 'settlement'] }), queryClient.invalidateQueries({ queryKey: ['ledger-settings', activeLedgerId] })]);
      }
      const failure = results.find((result) => result.status === 'rejected');
      if (failure) throw failure.reason;
      return firstMonthChanged;
    },
    onSuccess: (firstMonthChanged) => {
      setBudgetTargets([]);
      setActiveBudgetKey('');
      if (!firstMonthChanged) toast({ title: '예산을 저장했어요' });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '예산을 저장하지 못했어요', description: '잠시 후 다시 시도해 주세요.' });
    }
  });

  useAssistantReview(
    incomesQuery.data && assetStates.data && memberProfiles.data ? activeLedgerId : undefined,
    ['incomeEdit', 'incomeDelete'],
    ({ kind, targetId, field, value, mode, paymentDate }) => {
      const record = incomesQuery.data?.incomes.find((row) => row.id === targetId);
      if (!record) return void toast({ title: '요청한 수입 내역을 찾지 못했어요.' });
      const original = toIncomeEditorDraft(record);
      setDeleteOnOpen(kind === 'incomeDelete');
      setEditingDraft(original);
      setProposedIncome(
        kind === 'incomeEdit' && value
          ? {
              ...original,
              ...(field === 'title' || field === 'payer' ? { [field]: value } : {}),
              ...(field === 'assetId' ? { accountId: value } : {}),
              // 실제 수령일만 바뀌어도 기존 장부 월과 소득 귀속월은 그대로 유지한다.
              ...(paymentDate ? { date: paymentDate } : {}),
              ...(field === 'status' && (value === 'pending' || value === 'received') ? { status: value } : {}),
              ...(field === 'amount' && mode === 'set' && original.payments.length === 1 && /^\d{1,15}$/.test(value)
                ? { payments: original.payments.map((row) => ({ ...row, amount: Number(value) })) }
                : {})
            }
          : undefined
      );
    },
    { periodMonth, setPeriodMonth }
  );

  if (
    profile.isPending ||
    (Boolean(activeLedgerId) && (incomesQuery.isPending || assetStates.isPending || memberProfiles.isPending || ledgerSettingsQuery.isPending || ledgerMonthKeysQuery.isPending))
  ) {
    return (
      <AppShell activeNav="income" title="수입 내역" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId} disableConfirmationAutoOpen>
        <AppShellSpinner />
      </AppShell>
    );
  }

  if (profile.isError || (Boolean(activeLedgerId) && (incomesQuery.isError || assetStates.isError || memberProfiles.isError || ledgerSettingsQuery.isError || ledgerMonthKeysQuery.isError))) {
    return (
      <AppShell activeNav="income" title="수입 내역" ledgers={shellLedgers} ledgerId={activeLedgerId} onLedgerChange={setSelectedLedgerId}>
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
  const createdMonthKeys = new Set(ledgerMonthKeysQuery.data.createdMonthKeys);
  const getMonthCellStatus = (target: { year: number; month?: number }) => getLedgerMonthCellStatus(target, createdMonthKeys);
  const handlePeriodChange = async (next: PeriodMonthValue) => {
    const nextKey = formatMonth(next);
    if (createdMonthKeys.has(nextKey)) {
      setPeriodMonth(next);
      pushPeriodQuery(next);
      return;
    }
    if (!canSelectLedgerMonth(next, createdMonthKeys) || createMonthMutation.isPending) return;
    const previewToken = await confirmMonthCreation(activeLedgerId, next);
    if (previewToken) createMonthMutation.mutate({ ledgerId: activeLedgerId, period: next, previewToken });
  };

  const handleAddIncome = () => {
    const defaultOwner = data.members.find((m) => m.id === data.myMemberId)?.id ?? data.members[0]?.id ?? '';
    setDeleteOnOpen(false);
    setProposedIncome(undefined);
    setEditingDraft(createEmptyIncomeDraft(formatMonth(periodMonth), defaultOwner, data.taxRecordingEnabled));
  };

  const handleEditIncome = (record: IncomeRecordDto) => {
    setDeleteOnOpen(false);
    setProposedIncome(undefined);
    setEditingDraft(toIncomeEditorDraft(record));
  };

  const handleDeleteIncome = async (draft: IncomeEditorDraft, options?: { confirmed?: boolean; reflectAccountBalance?: boolean; balanceAccountVersion?: string }) => {
    if (!draft.id || !draft.version) return;
    const record = data.incomes.find((item) => item.id === draft.id);
    const label = draft.title.trim() || draft.payer.trim() || '이 수입';
    const notices: string[] = [];
    if (record?.recurring) notices.push('이 달 내역만 삭제되고 고정 수입 설정은 유지돼요.');

    if (!options?.confirmed) {
      const confirmed = await dialog.confirm({
        title: `${label} 내역을 삭제할까요?`,
        description: notices.join('\n'),
        cancelText: '취소',
        confirmText: '삭제',
        variant: 'destructive'
      });
      if (!confirmed) {
        if (deleteOnOpen) setEditingDraft(null);
        return;
      }
    }

    await deleteIncomeMutation.mutateAsync({
      id: draft.id,
      version: draft.version,
      month: draft.month,
      status: draft.existingStatus,
      previousNetTotal: record ? netIncomeRecord(record) : 0,
      ...(options?.reflectAccountBalance ? { reflectAccountBalance: true, balanceAccountVersion: options.balanceAccountVersion } : {})
    });
  };

  const handleApplyFixedIncomes = async (rules: readonly (typeof ledgerSettingsQuery.data.recurringRules)[number][], reflectRuleIds: readonly string[]) => {
    const monthParts = parseMonthKey(formatMonth(periodMonth));
    const budgetMonth = formatMonth(periodMonth);
    const createdRuleIds: string[] = [];
    const balanceVersions = new Map<string, string>();
    for (const rule of rules) {
      const paidMonthDate = new Date(monthParts.year, monthParts.month - 1 - rule.monthOffset, 1);
      const paymentMonth = { year: paidMonthDate.getFullYear(), month: paidMonthDate.getMonth() + 1 };
      const paymentDay = Math.min(rule.day, new Date(paymentMonth.year, paymentMonth.month, 0).getDate());
      const paymentDate = `${paymentMonth.year}-${String(paymentMonth.month).padStart(2, '0')}-${String(paymentDay).padStart(2, '0')}`;
      const previousAttribution = rule.incomeDetails?.attributionMonthRule === 'previous';
      const attributionDate = new Date(paymentMonth.year, paymentMonth.month - (previousAttribution ? 2 : 1), 1);
      const attributionMonth = `${attributionDate.getFullYear()}-${String(attributionDate.getMonth() + 1).padStart(2, '0')}`;
      const status: IncomeStatusCode = isPastTransactionDate(new Date(paymentDate)) ? 'received' : 'pending';
      const assetId = rule.assetId;
      if (!assetId) continue;
      const details = { ...(rule.incomeDetails ?? {}) };
      delete details.attributionMonthRule;
      const reflectAccountBalance = status === 'received' && reflectRuleIds.includes(rule.id);
      if (reflectAccountBalance && !balanceVersions.has(assetId)) balanceVersions.set(assetId, assetStates.data[assetId]?.version ?? '');
      try {
        const result = await createIncomeRequest(activeLedgerId, {
          ownerMemberId: rule.ownerMemberId,
          assetId,
          incomeType: INCOME_CODE_BY_KIND[resolveIncomeKind(rule.incomeType ?? '')],
          title: rule.title || rule.payer || '고정 수입',
          payer: rule.payer,
          paymentDate,
          budgetMonth,
          attributionMonth,
          status,
          sourceRuleId: rule.id,
          ...(reflectAccountBalance ? { reflectAccountBalance: true, balanceAccountVersion: balanceVersions.get(assetId) } : {}),
          ...(Object.keys(details).length > 0 ? { details } : {}),
          items: rule.items.map((item) => ({
            itemType: item.itemType,
            label: item.label,
            amount: item.amount,
            taxClass: item.taxClass === 'taxable' || item.taxClass === 'non_taxable' ? item.taxClass : null,
            templateCode: item.templateCode
          }))
        });
        if (result.adjustedAccount) {
          await updateAssetState(queryClient, activeLedgerId, result.adjustedAccount);
          balanceVersions.set(assetId, result.adjustedAccount.version);
        }
      } catch {
        await invalidateIncomeAndSettlement(activeLedgerId, true);
        if (reflectRuleIds.length > 0) void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(activeLedgerId) });
        void dialog.alert({
          title: '고정 수입을 모두 추가하지 못했어요',
          description: createdRuleIds.length ? `${createdRuleIds.length}개 항목은 저장됐어요. 목록을 새로고침한 뒤 남은 항목을 다시 선택해 주세요.` : '최신 설정을 다시 불러온 뒤 다시 시도해 주세요.'
        });
        setEditingDraft(null);
        return;
      }
      createdRuleIds.push(rule.id);
    }

    setEditingDraft(null);
    toast({ title: `${createdRuleIds.length}개 고정 수입을 추가했어요` });
    await invalidateIncomeAndSettlement(activeLedgerId, true);
  };

  const activeBudgetTarget = budgetTargets.find((target) => target.monthKey === activeBudgetKey) ?? budgetTargets[0] ?? null;
  const activeBudgetMonthKey = activeBudgetTarget?.monthKey ?? '';
  const activeBudgetDraft = activeBudgetMonthKey ? (budgetDraftsByMonth[activeBudgetMonthKey] ?? {}) : {};

  const budgetPeriodTabs: BudgetEditPeriodTab[] = budgetTargets.map((target) => {
    const draft = budgetDraftsByMonth[target.monthKey] ?? {};
    const hasError = target.categories.some((item) => {
      const value = draft[item.id];
      return value == null || !Number.isSafeInteger(value) || (value < 0 && value + item.carryOver - item.spent < 0);
    });
    const draftTotal = hasError ? null : target.categories.reduce((sum, item) => sum + (draft[item.id] ?? 0), 0);
    const isBalanced = !hasError && (!target.hasMonthIncome || draftTotal === target.budgetIncome);
    return {
      key: target.monthKey,
      label: `${target.period.year}.${String(target.period.month).padStart(2, '0')}`,
      isBalanced,
      hasError
    };
  });
  const changedBudgetTargets = budgetTargets.filter((target) => {
    const draft = budgetDraftsByMonth[target.monthKey] ?? {};
    return target.categories.some((item) => draft[item.id] !== item.budget);
  });

  const handleSaveBudget = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!budgetTargets.length) return;

    const mismatchMessages: string[] = [];
    for (const target of budgetTargets) {
      const draft = budgetDraftsByMonth[target.monthKey] ?? {};
      const invalid = target.categories.find((item) => {
        const value = draft[item.id];
        return value == null || !Number.isSafeInteger(value);
      });
      if (invalid) {
        setActiveBudgetKey(target.monthKey);
        setBudgetError(`${invalid.name}: 정수 금액을 입력해 주세요.`);
        return;
      }
    }

    if (changedBudgetTargets.length === 0) return;

    for (const target of changedBudgetTargets) {
      const draft = budgetDraftsByMonth[target.monthKey] ?? {};
      const draftTotal = target.categories.reduce((total, item) => total + (draft[item.id] ?? 0), 0);
      if (target.hasMonthIncome && draftTotal !== target.budgetIncome) {
        const diff = target.budgetIncome - draftTotal;
        const prefix = budgetTargets.length > 1 ? `${target.period.year}년 ${target.period.month}월 ` : '월 ';
        mismatchMessages.push(diff > 0 ? `${prefix}예산이 수입보다 ${formatWon(diff)} 적어요.` : `${prefix}예산이 수입보다 ${formatWon(-diff)} 많아요.`);
      }
    }

    if (mismatchMessages.length > 0) {
      setBudgetConfirming(true);
      let confirmed = false;
      try {
        confirmed = await dialog.confirm({
          title: '이대로 저장할까요?',
          description: mismatchMessages.join('\n'),
          confirmText: '저장',
          cancelText: '취소'
        });
      } finally {
        setBudgetConfirming(false);
      }
      if (!confirmed) return;
    }

    await saveBudgetsMutation.mutateAsync(
      changedBudgetTargets.map((target) => {
        const draft = budgetDraftsByMonth[target.monthKey] ?? {};
        return {
          year: target.period.year,
          month: target.period.month,
          budgets: target.categories.map((item) => ({
            categoryId: item.id,
            amount: draft[item.id] ?? 0
          }))
        };
      })
    );
  };

  const overlays = (
    <>
      {editingDraft ? (
        <IncomeEditorWithAssistant
          key={editingDraft.id ?? 'new-income'}
          ledgerId={activeLedgerId}
          initialDraft={editingDraft}
          confirmDeleteOnOpen={deleteOnOpen}
          reviewDraft={proposedIncome}
          members={data.members}
          depositAccounts={data.depositAccounts}
          assetStates={assetStates.data}
          relatedAssets={data.relatedAssets}
          recurringIncome={Boolean(data.incomes.find((income) => income.id === editingDraft.id)?.recurring)}
          fixedIncomeRules={(ledgerSettingsQuery.data?.recurringRules ?? []).filter((rule) => rule.kind === 'income')}
          appliedFixedIncomeRuleIds={data.incomes.flatMap((income) => (income.sourceRuleId ? [income.sourceRuleId] : []))}
          createdMonthKeys={createdMonthKeys}
          taxRecordingEnabled={data.taxRecordingEnabled}
          saving={saveIncomeMutation.isPending || deleteIncomeMutation.isPending}
          onClose={() => setEditingDraft(null)}
          onSave={async (payload, options) => {
            await saveIncomeMutation.mutateAsync({ ledgerId: activeLedgerId, payload, options });
          }}
          onDelete={handleDeleteIncome}
          onApplyFixedIncomes={handleApplyFixedIncomes}
        />
      ) : null}

      <BudgetEditOverlay
        open={budgetTargets.length > 0}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setBudgetTargets([]);
            setActiveBudgetKey('');
          }
        }}
        year={activeBudgetTarget?.period.year ?? periodMonth.year}
        month={activeBudgetTarget?.period.month ?? periodMonth.month}
        title={budgetTargets.length > 1 ? '예산 관리' : undefined}
        description={budgetTargets.length > 1 ? '반영월이 변경된 두 월의 예산을 함께 조정해요.' : undefined}
        periodTabs={budgetTargets.length > 1 ? budgetPeriodTabs : undefined}
        activePeriodKey={activeBudgetMonthKey}
        onSelectPeriod={(nextKey) => {
          setActiveBudgetKey(nextKey);
          setBudgetError('');
        }}
        categories={activeBudgetTarget?.categories ?? []}
        hasMonthIncome={activeBudgetTarget?.hasMonthIncome ?? false}
        budgetIncome={activeBudgetTarget?.budgetIncome ?? 0}
        draft={activeBudgetDraft}
        onDraftChange={(updater) => {
          if (!activeBudgetMonthKey) return;
          setBudgetDraftsByMonth((current) => ({
            ...current,
            [activeBudgetMonthKey]: updater(current[activeBudgetMonthKey] ?? {})
          }));
        }}
        error={budgetError}
        onClearError={() => setBudgetError('')}
        confirming={budgetConfirming || saveBudgetsMutation.isPending}
        canSubmit={changedBudgetTargets.length > 0}
        onSubmit={(event) => void handleSaveBudget(event)}
        onManageCategories={() => {
          setBudgetTargets([]);
          setActiveBudgetKey('');
          router.push('/settings/budget');
        }}
      />
    </>
  );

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
      onAddIncome={handleAddIncome}
      onEditIncome={handleEditIncome}
      onOpenFixedSettings={() => router.push('/settings/fixed#fixed-income')}
      overlays={overlays}
    />
  );
};
