'use client';

import { getKstDateParts, EXPENSE_PAYMENT_STATUS_LABELS, type ExpensePaymentStatusCode, type ExpensePaymentStatusLabel } from '@repo/domain';
import {
  EmptyState,
  FilterChipGroup,
  FilterMultiSelect,
  FilterResetButton,
  FilterSingleSelect,
  PaymentStatusChip,
  type PaymentStatusChipTone,
  SearchFilterToolbar,
  SummaryHeroCard,
  TransactionListHeader,
  dialog,
  mergeFilterOptions,
  type PeriodCellStatus,
  type PeriodMonthValue
} from '@repo/ui-composition';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Tabs,
  TabsList,
  TabsTrigger,
  cn
} from '@repo/ui-core';
import { ChevronDown, ChevronRight, HelpCircle, Plus, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import { PaymentMethodIcon, type LedgerSummary, type PaymentMethodVisual } from '@/entities/ledger';
import { toPaymentStatusCode } from '@/features/ledger-expense';
import {
  AdjustmentCreateDialog,
  AdjustmentEditDialog,
  FUND_STATUS_ORDER,
  buildFundsReflectionDialogConfig,
  computeFundAccountGroups,
  getFundAccountGroupKey,
  requiresGroupTransfer,
  type FundAdjustmentReflection,
  type FundBalanceReflection,
  type FundAccountGroupSummary,
  type FundPeriodScope
} from '@/features/ledger-funds';
import { LedgerMonthPicker } from '@/features/settlement-budget';
import { useAssistantReview, formatSignedWon, formatWon, useStoredJson } from '@/shared/lib';
import type { FundAccountMetaDto, FundTransactionItemDto, FundsMonthlyResponseDto } from '@/shared/types';
import { BalanceReflectionDialog } from '@/shared/ui';
import { AppShell } from '@/widgets/app-shell';

const DEFAULT_FUNDS_SUMMARY_OPEN: Record<ExpensePaymentStatusLabel, boolean> = {
  '납부 준비': true,
  '납부 대기': false,
  '납부 완료': false
};

const parseFundsSummaryOpen = (parsed: unknown): Record<ExpensePaymentStatusLabel, boolean> | null => {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  return {
    '납부 준비': typeof record['납부 준비'] === 'boolean' ? record['납부 준비'] : DEFAULT_FUNDS_SUMMARY_OPEN['납부 준비'],
    '납부 대기': typeof record['납부 대기'] === 'boolean' ? record['납부 대기'] : DEFAULT_FUNDS_SUMMARY_OPEN['납부 대기'],
    '납부 완료': typeof record['납부 완료'] === 'boolean' ? record['납부 완료'] : DEFAULT_FUNDS_SUMMARY_OPEN['납부 완료']
  };
};

const getAdjustmentTextClass = (adjustment: number) => (adjustment !== 0 ? 'font-semibold text-foreground' : 'text-muted-foreground');

const isFutureIsoDate = (isoDate: string): boolean => {
  const todayIso = getKstDateParts().iso;
  return isoDate > todayIso;
};

const ColumnHelpPopover = ({ label, description }: { label: string; description: string }) => (
  <Popover>
    <PopoverTrigger asChild>
      <button
        type="button"
        aria-label={`${label} 안내`}
        className="inline-flex cursor-pointer items-center gap-1 rounded-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        <span>{label}</span>
        <HelpCircle aria-hidden="true" className="size-3.5 shrink-0" />
      </button>
    </PopoverTrigger>
    <PopoverContent align="end" collisionPadding={8} className="w-[min(18rem,calc(100vw-2rem))] p-3 text-left text-xs leading-relaxed font-normal text-foreground break-keep">
      {description}
    </PopoverContent>
  </Popover>
);

const ADJUSTMENT_HELP_TEXT = '이미 계좌에 남아 있는 돈이나 취소·환급분만큼 준비할 금액을 덜거나 더할 때 입력해요.';
const PREPARE_NEEDED_HELP_TEXT = '확정된 지출을 결제하기 위해 결제 계좌로 옮기거나 현금으로 마련해 둘 금액이에요.';

const PERIOD_SCOPE_OPTIONS: ReadonlyArray<{ id: FundPeriodScope; label: string }> = [
  { id: 'all-unpaid', label: '전체' },
  { id: 'current-only', label: '이번 달만' },
  { id: 'past-only', label: '이전 달만' }
];

const EMPTY_STATE_COPY: Record<ExpensePaymentStatusLabel, { title: string; description: string }> = {
  '납부 준비': {
    title: '준비할 거래가 없어요',
    description: '모든 거래가 납부 대기·완료 상태이거나 조건에 맞는 거래가 없어요.'
  },
  '납부 대기': {
    title: '납부 대기 중인 거래가 없어요',
    description: '납부 대기로 변경한 거래가 없거나 조건에 맞는 거래가 없어요.'
  },
  '납부 완료': {
    title: '납부 완료된 거래가 없어요',
    description: '납부·송금·지급이 끝난 거래가 없거나 조건에 맞는 거래가 없어요.'
  }
};

export type FundsViewProps = {
  data: FundsMonthlyResponseDto;
  paymentMethodVisuals?: ReadonlyMap<string, PaymentMethodVisual>;
  periodMonth: PeriodMonthValue;
  onChangePeriodMonth: (next: PeriodMonthValue) => void;
  getMonthCellStatus?: (target: { year: number; month?: number }) => PeriodCellStatus | undefined;
  defaultPeriodScope: FundPeriodScope;
  ledgers: LedgerSummary[];
  activeLedgerId: string;
  onLedgerChange: (ledgerId: string) => void;
  backHref: string;
  onSaveAdjustment: (assetId: string, sourceAssetId: string | null, amount: number, memo: string) => Promise<void> | void;
  onTransitionStatus: (
    targetStatus: ExpensePaymentStatusCode,
    items: Array<{ occurrenceId: string; version: string }>,
    balanceReflections: FundBalanceReflection[],
    adjustmentReflections?: FundAdjustmentReflection[]
  ) => Promise<void> | void;
  isAdjustmentPending?: boolean;
  isTransitionPending?: boolean;
  overlays?: ReactNode;
};

/** 납부 관리 화면의 상태 탭, 계좌별 현황, 검색/필터 및 일괄 상태 전이 다이얼로그를 렌더링한다. */
export const FundsView = ({
  data,
  paymentMethodVisuals,
  periodMonth,
  onChangePeriodMonth,
  getMonthCellStatus,
  defaultPeriodScope,
  ledgers,
  activeLedgerId,
  onLedgerChange,
  backHref,
  onSaveAdjustment,
  onTransitionStatus,
  isAdjustmentPending = false,
  isTransitionPending = false,
  overlays
}: FundsViewProps) => {
  const viewedDotYmString = `${periodMonth.year}.${String(periodMonth.month).padStart(2, '0')}`;
  const [trackedMonthKey, setTrackedMonthKey] = useState(viewedDotYmString);
  const [periodScope, setPeriodScope] = useState<FundPeriodScope>(defaultPeriodScope);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAccountNames, setSelectedAccountNames] = useState<Set<string>>(() => new Set());
  const [selectedMethods, setSelectedMethods] = useState<Set<string>>(() => new Set());
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const [activeStatus, setActiveStatus] = useState<ExpensePaymentStatusLabel>('납부 준비');
  const [summaryOpenByTab, setSummaryOpenByTab] = useStoredJson<Record<ExpensePaymentStatusLabel, boolean>>(
    activeLedgerId ? `miriondon:funds:summary-open:${activeLedgerId}` : '',
    DEFAULT_FUNDS_SUMMARY_OPEN,
    parseFundsSummaryOpen
  );
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());

  // 확인 도중 새로 조회된 거래가 일괄 처리에 포함되지 않도록 요청한 회차를 고정한다.
  const [reviewTarget, setReviewTarget] = useState<string | null>(null);
  const [adjustDialogState, setAdjustDialogState] = useState<{ proposed?: number; open: boolean; accountId: string; sourceAssetId: string | null }>({
    open: false,
    accountId: '',
    sourceAssetId: null
  });
  const [createAdjustOpen, setCreateAdjustOpen] = useState(false);
  const [prepareConfirmOpen, setPrepareConfirmOpen] = useState(false);
  const [completeConfirmOpen, setCompleteConfirmOpen] = useState(false);
  const [releaseDialogOpen, setReleaseDialogOpen] = useState(false);
  const [releaseTargetStatus, setReleaseTargetStatus] = useState<'납부 준비' | '납부 대기'>('납부 준비');

  if (trackedMonthKey !== viewedDotYmString) {
    setTrackedMonthKey(viewedDotYmString);
    setPeriodScope(defaultPeriodScope);
    setExcludedIds(new Set());
  }

  const accountById = useMemo(() => new Map(data.accounts.map((acc) => [acc.id, acc])), [data.accounts]);
  const sourceAccountById = useMemo(() => new Map(data.sourceAccounts.map((account) => [account.id, account])), [data.sourceAccounts]);
  const getFundingAccountName = (assetId: string | null | undefined) => (assetId ? (sourceAccountById.get(assetId)?.name ?? '계좌 정보 없음') : '미지정');
  const getAccountFlowLabel = (group: { account: FundAccountMetaDto; sourceAssetId: string | null }) => `${getFundingAccountName(group.sourceAssetId)} → ${group.account.name}`;

  const accountOptions = useMemo(
    () =>
      mergeFilterOptions(
        data.accounts.map((acc) => acc.name),
        []
      ),
    [data.accounts]
  );
  const methodOptions = useMemo(
    () =>
      mergeFilterOptions(
        data.paymentMethodOptions,
        data.items.map((item) => item.paymentMethod)
      ),
    [data.paymentMethodOptions, data.items]
  );

  const detailFilterCount = selectedAccountNames.size + selectedMethods.size + (activeStatus !== '납부 완료' && periodScope !== defaultPeriodScope ? 1 : 0);
  const hasActiveFilters = searchQuery.trim().length > 0 || detailFilterCount > 0;

  const handleResetDetailFilters = () => {
    setPeriodScope(defaultPeriodScope);
    setSelectedAccountNames(new Set());
    setSelectedMethods(new Set());
    setExcludedIds(new Set());
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    handleResetDetailFilters();
  };

  const scopedTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.items.filter((item) => {
      const accountName = accountById.get(item.paymentAssetId)?.name ?? '';
      if (selectedAccountNames.size > 0 && !selectedAccountNames.has(accountName)) {
        return false;
      }
      if (selectedMethods.size > 0 && !selectedMethods.has(item.paymentMethod)) {
        return false;
      }
      if (q && ![item.merchant, item.memo].some((field) => field.toLowerCase().includes(q))) {
        return false;
      }
      if (item.status === 'paid') {
        return item.yearMonth === viewedDotYmString;
      }
      if (periodScope === 'current-only') {
        return item.yearMonth === viewedDotYmString;
      }
      if (periodScope === 'past-only') {
        return item.yearMonth < viewedDotYmString;
      }
      return item.yearMonth <= viewedDotYmString;
    });
  }, [data.items, accountById, selectedAccountNames, selectedMethods, searchQuery, viewedDotYmString, periodScope]);

  const summaryByStatus = useMemo(() => {
    const next: Record<ExpensePaymentStatusLabel, { count: number; total: number }> = {
      '납부 준비': { count: 0, total: 0 },
      '납부 대기': { count: 0, total: 0 },
      '납부 완료': { count: 0, total: 0 }
    };
    for (const item of scopedTransactions) {
      const label = EXPENSE_PAYMENT_STATUS_LABELS[item.status];
      next[label].count += 1;
      next[label].total += Number(item.amount) || 0;
    }
    return next;
  }, [scopedTransactions]);

  const allPrepareNeededTotal = useMemo(() => {
    const prepareItems = scopedTransactions.filter((item) => item.status === 'needs_preparation');
    return computeFundAccountGroups(prepareItems, accountById, data.accounts, data.adjustments, sourceAccountById)
      .filter(requiresGroupTransfer)
      .reduce((sum, g) => sum + g.needed, 0);
  }, [scopedTransactions, accountById, data.accounts, data.adjustments, sourceAccountById]);

  const activeStatusCode = toPaymentStatusCode(activeStatus);
  const visibleItems = useMemo(() => scopedTransactions.filter((item) => item.status === activeStatusCode), [scopedTransactions, activeStatusCode]);
  const pinnedId = prepareConfirmOpen || completeConfirmOpen || releaseDialogOpen ? reviewTarget : null;
  const selectedItems = useMemo(() => visibleItems.filter((item) => (pinnedId ? item.id === pinnedId : !excludedIds.has(item.id))), [visibleItems, excludedIds, pinnedId]);

  const selectedGroups = useMemo(
    () => computeFundAccountGroups(selectedItems, accountById, data.accounts, activeStatus === '납부 준비' ? data.adjustments : [], sourceAccountById),
    [selectedItems, accountById, data.accounts, data.adjustments, activeStatus, sourceAccountById]
  );
  const summaryGroups = useMemo(() => {
    if (activeStatus === '납부 준비') {
      return selectedGroups.filter(requiresGroupTransfer);
    }
    const mergedByAccount = new Map<string, FundAccountGroupSummary>();
    for (const group of selectedGroups) {
      const existing = mergedByAccount.get(group.account.id);
      if (existing) {
        existing.count += group.count;
        existing.total += group.total;
        existing.needed += group.needed;
      } else {
        mergedByAccount.set(group.account.id, { ...group });
      }
    }
    return Array.from(mergedByAccount.values());
  }, [activeStatus, selectedGroups]);
  const dialogGroups = useMemo(() => selectedGroups.filter((group) => group.count > 0), [selectedGroups]);
  const summaryRawTotal = useMemo(() => summaryGroups.reduce((sum, g) => sum + g.total, 0), [summaryGroups]);
  const summaryNeededTotal = useMemo(() => summaryGroups.reduce((sum, g) => sum + g.needed, 0), [summaryGroups]);

  const renderMethodOption = (option: string): ReactNode => {
    const visual = paymentMethodVisuals?.get(option);
    return (
      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
        {visual ? <PaymentMethodIcon kind={visual.kind} assetKind={visual.assetKind} issuer={visual.issuer} label={option} plateColor={visual.plateColor} plateOrientation={visual.plateOrientation} /> : null}
        <span className="truncate">{option}</span>
      </span>
    );
  };

  const filterGroups = [
    { key: 'account', label: '결제 계좌', options: accountOptions, selected: selectedAccountNames, onChange: setSelectedAccountNames, renderOption: renderMethodOption },
    { key: 'method', label: '결제 수단', options: methodOptions, selected: selectedMethods, onChange: setSelectedMethods, renderOption: renderMethodOption }
  ] as const;

  const handleToggleItem = (id: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleSelectAllVisible = (checked: boolean) => {
    if (checked) {
      setExcludedIds(new Set());
      return;
    }
    setExcludedIds(new Set(visibleItems.map((item) => item.id)));
  };

  const handleStatusTabChange = (nextStatus: ExpensePaymentStatusLabel) => {
    setActiveStatus(nextStatus);
    setExcludedIds(new Set());
  };

  const toTransitionPayloadItems = () => selectedItems.map((item) => ({ occurrenceId: item.id, version: item.version }));

  const handleConfirmPrepare = async (balanceReflections: FundBalanceReflection[], adjustmentReflections: FundAdjustmentReflection[]) => {
    if (selectedItems.length === 0) return;
    try {
      await onTransitionStatus('pending', toTransitionPayloadItems(), balanceReflections, adjustmentReflections);
      setExcludedIds(new Set());
      setPrepareConfirmOpen(false);
    } catch {
      setPrepareConfirmOpen(false);
    }
  };

  const handleConfirmComplete = async (balanceReflections: FundBalanceReflection[]) => {
    if (selectedItems.length === 0) return;
    try {
      await onTransitionStatus('paid', toTransitionPayloadItems(), balanceReflections);
      setExcludedIds(new Set());
      setCompleteConfirmOpen(false);
    } catch {
      setCompleteConfirmOpen(false);
    }
  };

  const handleConfirmReleaseToPrepare = async (balanceReflections: FundBalanceReflection[], adjustmentReflections: FundAdjustmentReflection[]) => {
    if (selectedItems.length === 0) return;
    try {
      await onTransitionStatus(toPaymentStatusCode(releaseTargetStatus), toTransitionPayloadItems(), balanceReflections, adjustmentReflections);
      setExcludedIds(new Set());
      setReleaseDialogOpen(false);
    } catch {
      setReleaseDialogOpen(false);
    }
  };

  const handleSaveAdjustment = async (assetId: string, sourceAssetId: string | null, nextAmount: number, memo: string) => {
    await onSaveAdjustment(assetId, sourceAssetId, nextAmount, memo);
  };

  const handleDirectStatusTransition = (targetStatus: ExpensePaymentStatusLabel) => {
    setReviewTarget(null);
    if (selectedItems.length === 0 || targetStatus === activeStatus) {
      return;
    }

    if (activeStatus === '납부 준비' && targetStatus === '납부 대기') {
      setPrepareConfirmOpen(true);
      return;
    }

    if (targetStatus === '납부 완료') {
      if (selectedItems.some((item) => isFutureIsoDate(item.transactionDate))) {
        void dialog.alert({
          title: '납부 완료로 변경할 수 없어요',
          description: '미래 거래일이 포함된 내역은 납부 완료로 변경할 수 없어요.'
        });
        return;
      }
      setCompleteConfirmOpen(true);
      return;
    }

    if (targetStatus === '납부 준비' || (activeStatus === '납부 완료' && targetStatus === '납부 대기')) {
      setReleaseTargetStatus(targetStatus);
      setReleaseDialogOpen(true);
    }
  };

  const handleGroupStatusTransition = (targetStatus: '납부 대기' | '납부 완료') => {
    if (adjustingTransactions.length === 0) return;
    if (targetStatus === '납부 완료' && adjustingTransactions.some((item) => isFutureIsoDate(item.transactionDate))) {
      void dialog.alert({
        title: '납부 완료로 변경할 수 없어요',
        description: '미래 거래일이 포함된 내역은 납부 완료로 변경할 수 없어요.'
      });
      return;
    }
    const targetIds = new Set(adjustingTransactions.map((item) => item.id));
    setReviewTarget(null);
    setExcludedIds(new Set(visibleItems.filter((item) => !targetIds.has(item.id)).map((item) => item.id)));
    setAdjustDialogState((prev) => ({ ...prev, open: false }));
    if (targetStatus === '납부 대기') setPrepareConfirmOpen(true);
    else setCompleteConfirmOpen(true);
  };

  const openAccountDetails = (group: FundAccountGroupSummary) => setAdjustDialogState({ open: true, accountId: group.account.id, sourceAssetId: group.sourceAssetId });
  useAssistantReview(
    activeLedgerId,
    ['fundStatus', 'fundAdjustment'],
    ({ kind, targetId, value, after }) => {
      if (kind === 'fundAdjustment') {
        // 기존 탭·검색 필터와 무관하게 서버가 검사한 납부 준비 내역에서만 계좌 쌍을 찾는다.
        const groups = computeFundAccountGroups(
          data.items.filter((row) => row.status === 'needs_preparation'),
          accountById,
          data.accounts,
          data.adjustments,
          sourceAccountById
        ).filter((row) => row.account.id === targetId && requiresGroupTransfer(row));
        if (groups.length === 1 && groups[0]) {
          handleResetFilters();
          setActiveStatus('납부 준비');
          setPeriodScope('all-unpaid');
          setAdjustDialogState({ open: true, accountId: groups[0].account.id, sourceAssetId: groups[0].sourceAssetId, proposed: after ? Number(after) : undefined });
        } else void dialog.alert({ title: '보정할 계좌를 확인해 주세요', description: '현재 납부 준비 내역에 해당 계좌가 없어요.' });
        return;
      }
      const target = data.items.find((row) => row.id === targetId);
      if (!target) return;
      // 상태 변경 대화상자에는 요청한 회차만 전달한다. 탭의 다른 거래가 기본 선택되면 안 된다.
      handleResetFilters();
      setReviewTarget(target.id);
      setPeriodScope('current-only');
      setActiveStatus(EXPENSE_PAYMENT_STATUS_LABELS[target.status]);
      setExcludedIds(new Set(data.items.filter((row) => row.id !== targetId).map((row) => row.id)));
      if (value === 'paid') setCompleteConfirmOpen(true);
      else if (value === 'pending' && target.status === 'needs_preparation') setPrepareConfirmOpen(true);
      else if (value === 'pending' || value === 'needs_preparation') {
        setReleaseTargetStatus(value === 'pending' ? '납부 대기' : '납부 준비');
        setReleaseDialogOpen(true);
      }
    },
    { periodMonth, setPeriodMonth: onChangePeriodMonth }
  );

  const renderActionButtons = (disabled: boolean) => {
    if (activeStatus === '납부 준비') {
      return (
        <>
          <Button type="button" variant="outline" size="md" disabled={disabled} className="px-2 text-xs md:px-3 md:text-sm" onClick={() => handleDirectStatusTransition('납부 완료')}>
            납부 완료로 변경
          </Button>
          <Button type="button" variant="primary" size="md" disabled={disabled} className="px-2 text-xs md:px-3 md:text-sm" onClick={() => handleDirectStatusTransition('납부 대기')}>
            납부 대기로 변경
          </Button>
        </>
      );
    }
    if (activeStatus === '납부 대기') {
      return (
        <>
          <Button type="button" variant="outline" size="md" disabled={disabled} className="px-2 text-xs md:px-3 md:text-sm" onClick={() => handleDirectStatusTransition('납부 준비')}>
            납부 준비로 변경
          </Button>
          <Button type="button" variant="primary" size="md" disabled={disabled} className="px-2 text-xs md:px-3 md:text-sm" onClick={() => handleDirectStatusTransition('납부 완료')}>
            납부 완료로 변경
          </Button>
        </>
      );
    }
    return (
      <>
        <Button type="button" variant="outline" size="md" disabled={disabled} className="px-2 text-xs md:px-3 md:text-sm" onClick={() => handleDirectStatusTransition('납부 준비')}>
          납부 준비로 변경
        </Button>
        <Button type="button" variant="secondary" size="md" disabled={disabled} className="px-2 text-xs md:px-3 md:text-sm" onClick={() => handleDirectStatusTransition('납부 대기')}>
          납부 대기로 변경
        </Button>
      </>
    );
  };

  const activeReflectionConfig = useMemo(() => {
    if (prepareConfirmOpen) {
      return {
        mode: 'prepare' as const,
        config: buildFundsReflectionDialogConfig({
          mode: 'prepare',
          fromStatus: '납부 준비',
          groups: dialogGroups,
          sourceAccounts: data.sourceAccounts
        })
      };
    }
    if (completeConfirmOpen) {
      return {
        mode: 'complete' as const,
        config: buildFundsReflectionDialogConfig({
          mode: 'complete',
          fromStatus: activeStatus,
          groups: dialogGroups,
          sourceAccounts: data.sourceAccounts
        })
      };
    }
    if (releaseDialogOpen) {
      return {
        mode: 'release' as const,
        config: buildFundsReflectionDialogConfig({
          mode: 'release',
          fromStatus: activeStatus === '납부 완료' ? '납부 완료' : '납부 대기',
          groups: dialogGroups,
          sourceAccounts: data.sourceAccounts,
          adjustments: data.adjustments
        })
      };
    }
    return null;
  }, [prepareConfirmOpen, completeConfirmOpen, releaseDialogOpen, dialogGroups, data.sourceAccounts, data.adjustments, activeStatus]);

  const accountSummaryTitle = '계좌별 현황';
  const accountSummaryTotal = activeStatus === '납부 준비' ? summaryNeededTotal : summaryRawTotal;
  const isSummaryOpen = summaryOpenByTab[activeStatus];
  const adjustingAccount = adjustDialogState.accountId ? (accountById.get(adjustDialogState.accountId) ?? null) : null;
  const adjustingGroup = selectedGroups.find((group) => group.account.id === adjustDialogState.accountId && group.sourceAssetId === adjustDialogState.sourceAssetId);
  const adjustingTransactions: FundTransactionItemDto[] = selectedItems.filter(
    (item) => item.paymentAssetId === adjustDialogState.accountId && (item.fundingAssetId ?? null) === adjustDialogState.sourceAssetId
  );
  const adjustingMemo = data.adjustments.find((adjustment) => adjustment.assetId === adjustDialogState.accountId && (adjustment.sourceAssetId ?? null) === adjustDialogState.sourceAssetId)?.memo ?? '';

  return (
    <AppShell
      activeNav="expenses"
      title="납부 관리"
      back={{ label: '지출 내역', ariaLabel: '지출 내역으로 돌아가기', href: backHref }}
      ledgers={ledgers}
      ledgerId={activeLedgerId}
      onLedgerChange={onLedgerChange}
      periodControl={<LedgerMonthPicker value={periodMonth} onChange={onChangePeriodMonth} getCellStatus={getMonthCellStatus} />}
      overlays={overlays}
    >
      {/* Top Hero Summary */}
      <SummaryHeroCard
        variant="hero-expense"
        aria-label="납부 관리 현황 요약"
        title="납부 준비 금액"
        helpLabel="납부 준비 금액 및 납부 상태 안내"
        helpText={
          <div className="space-y-3">
            <p className="font-bold text-foreground">납부 관리 상태 안내</p>
            <p className="text-muted-foreground">
              생활비 통장과 결제 계좌를 나눠 쓸 때 옮겨둘 금액을 관리해요. 통장을 하나로 쓴다면 &apos;납부 대기&apos; 없이 예정일이 지난 뒤 &apos;확인할 거래&apos;에서 바로 완료 처리할 수 있어요.
            </p>
            <dl className="space-y-2 rounded-lg bg-muted/50 p-3 text-[11px] leading-relaxed">
              <div className="flex items-start gap-2">
                <PaymentStatusChip tone="action" label="납부 준비" decorative className="mt-0.5 size-4" />
                <div>
                  <dt className="font-bold text-foreground">납부 준비</dt>
                  <dd className="text-muted-foreground">납부할 돈을 아직 결제 계좌에 준비하지 않은 상태예요.</dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <PaymentStatusChip tone="waiting" label="납부 대기" decorative className="mt-0.5 size-4" />
                <div>
                  <dt className="font-bold text-foreground">납부 대기</dt>
                  <dd className="text-muted-foreground">결제 계좌나 현금에 금액을 채워 두고 실제 출금·납부를 기다리는 상태예요.</dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <PaymentStatusChip tone="done" label="납부 완료" decorative className="mt-0.5 size-4" />
                <div>
                  <dt className="font-bold text-foreground">납부 완료</dt>
                  <dd className="text-muted-foreground">카드대금 납부·상대방 송금·현금 지급이 모두 끝난 상태예요.</dd>
                </div>
              </div>
            </dl>
          </div>
        }
        badge={<span className="rounded-full bg-hero-foreground/15 px-2 py-0.5 text-[11px] font-semibold text-hero-foreground tabular-nums">{summaryByStatus['납부 준비'].count}건</span>}
        action={
          hasActiveFilters ? (
            <span className="rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-3 py-0.5 text-[11px] font-semibold text-hero-foreground">검색 결과</span>
          ) : null
        }
        value={formatWon(allPrepareNeededTotal)}
        subContent={<p className="text-xs text-hero-foreground/85 break-keep">생활비 통장에서 결제 계좌로 옮겨둘 금액이에요.</p>}
        items={(['납부 대기', '납부 완료'] as const).map((status) => ({
          label: `${status} (${summaryByStatus[status].count}건)`,
          value: formatWon(summaryByStatus[status].total)
        }))}
      />

      {/* 3-Status Tabs */}
      <Tabs variant="segment" value={activeStatus} onValueChange={(value) => handleStatusTabChange(value as typeof activeStatus)}>
        <TabsList aria-label="납부 상태 탭" indicatorClassName="rounded-lg shadow-sm" className="grid min-h-0 grid-cols-[1.3fr_1fr_1fr] gap-0 rounded-xl bg-muted p-1 sm:grid-cols-3">
          {FUND_STATUS_ORDER.map((status) => {
            const active = activeStatus === status;
            const tone: PaymentStatusChipTone = status === '납부 준비' ? 'action' : status === '납부 대기' ? 'waiting' : 'done';

            return (
              <TabsTrigger
                key={status}
                value={status}
                onClick={() => handleStatusTabChange(status)}
                className="flex min-h-control-md items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] font-bold text-muted-foreground hover:text-foreground data-[state=active]:text-primary data-[state=active]:shadow-sm min-[360px]:text-xs md:text-sm"
              >
                <PaymentStatusChip tone={tone} label={status} decorative className="size-4 shrink-0 max-[359px]:hidden" />
                <span className="whitespace-nowrap">{status}</span>
                <span
                  className={cn(
                    'inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-extrabold tabular-nums',
                    active ? 'bg-primary text-primary-foreground' : 'bg-background/80 text-muted-foreground'
                  )}
                >
                  {summaryByStatus[status].count}
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      {/* Active Tab Account Summary / Statistics */}
      {activeStatus === '납부 준비' || visibleItems.length > 0 ? (
        <Card padding="none" className="gap-0 overflow-hidden" aria-label={accountSummaryTitle}>
          <div className="flex min-h-11 items-center justify-between gap-2 transition-colors hover:bg-muted/35">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 py-list-y pl-4 md:pl-4">
              <button
                type="button"
                aria-expanded={isSummaryOpen}
                onClick={() => setSummaryOpenByTab((prev) => ({ ...prev, [activeStatus]: !prev[activeStatus] }))}
                className="flex min-w-0 cursor-pointer items-center text-left text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
              >
                <span className="break-keep">{accountSummaryTitle}</span>
              </button>
              {activeStatus === '납부 준비' ? (
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label="조정 금액 및 준비 필요 금액 안내"
                      className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 md:hidden"
                    >
                      <HelpCircle aria-hidden="true" className="size-3.5" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" collisionPadding={8} className="w-[min(18rem,calc(100vw-2rem))] p-3 text-left text-xs leading-relaxed font-normal text-foreground break-keep">
                    <dl className="space-y-2 text-[11px] leading-relaxed">
                      <div>
                        <dt className="font-bold text-foreground">조정 금액</dt>
                        <dd className="text-muted-foreground">{ADJUSTMENT_HELP_TEXT}</dd>
                      </div>
                      <div>
                        <dt className="font-bold text-foreground">준비 필요 금액</dt>
                        <dd className="text-muted-foreground">{PREPARE_NEEDED_HELP_TEXT}</dd>
                      </div>
                    </dl>
                  </PopoverContent>
                </Popover>
              ) : null}
              {selectedItems.length > 0 && selectedItems.length < visibleItems.length ? (
                <Badge variant="wine" className="tabular-nums">
                  선택 {selectedItems.length}건 기준
                </Badge>
              ) : null}
            </div>

            <button
              type="button"
              aria-expanded={isSummaryOpen}
              aria-label={`${accountSummaryTitle} ${isSummaryOpen ? '접기' : '펼치기'}`}
              onClick={() => setSummaryOpenByTab((prev) => ({ ...prev, [activeStatus]: !prev[activeStatus] }))}
              className="flex min-h-11 flex-1 cursor-pointer items-center justify-end gap-1.5 py-list-y pr-4 pl-2 text-xs font-extrabold text-primary tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 md:pr-4 md:text-sm"
            >
              <span>{formatWon(accountSummaryTotal)}</span>
              <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-muted-foreground transition-transform', isSummaryOpen && 'rotate-180')} />
            </button>
          </div>

          <div
            aria-hidden={!isSummaryOpen}
            className={cn(
              'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
              isSummaryOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
            )}
          >
            <div className="min-h-0 overflow-hidden" inert={!isSummaryOpen || undefined}>
              <div className="border-t border-border">
              {summaryGroups.length === 0 ? (
                <p className="px-4 py-5 text-center text-xs text-muted-foreground">{selectedItems.length === 0 ? '선택된 내역 없음' : '계좌 이동이 필요한 내역 없음'}</p>
              ) : activeStatus === '납부 준비' ? (
                <>
                  {/* Mobile Compact List (< 768px) */}
                  <ul className="divide-y divide-border md:hidden">
                    {summaryGroups.map((group) => (
                      <li key={getFundAccountGroupKey(group)}>
                        <button
                          type="button"
                          aria-label={`${getAccountFlowLabel(group)} 상세 거래내역 및 조정 금액 수정`}
                          onClick={() => openAccountDetails(group)}
                          className="flex w-full cursor-pointer flex-col gap-1.5 px-list-x py-list-y text-left text-xs tabular-nums transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5 font-bold leading-relaxed text-foreground break-words">
                              <span>{getAccountFlowLabel(group)}</span>
                              {group.count === 0 && group.adjustment !== 0 ? (
                                <Badge size="sm" variant="warning" className="shrink-0">
                                  조정 잔액
                                </Badge>
                              ) : null}
                            </span>
                            <span className="flex shrink-0 items-center gap-1 text-sm font-extrabold text-primary">
                              {formatWon(group.needed)}
                              <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                            </span>
                          </span>
                          <span className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                            <span>거래 합계 {formatWon(group.total)}</span>
                            <span className={cn(getAdjustmentTextClass(group.adjustment), 'text-right')}>조정 금액 {formatSignedWon(group.adjustment)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>

                  {/* Tablet/PC Table (>= 768px) */}
                  <table className="hidden w-full border-collapse text-xs md:table lg:text-sm">
                    <thead className="bg-muted/30 text-xs text-muted-foreground">
                      <tr className="border-b border-border">
                        <th scope="col" className="px-4 py-list-y text-left font-medium">
                          결제 계좌 · 현금
                        </th>
                        <th scope="col" className="px-3 py-list-y text-right font-medium whitespace-nowrap">
                          거래 합계
                        </th>
                        <th scope="col" className="px-3 py-list-y text-right font-medium whitespace-nowrap">
                          <ColumnHelpPopover label="조정 금액" description={ADJUSTMENT_HELP_TEXT} />
                        </th>
                        <th scope="col" className="px-4 py-list-y text-right font-medium whitespace-nowrap">
                          <ColumnHelpPopover label="준비 필요 금액" description={PREPARE_NEEDED_HELP_TEXT} />
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border tabular-nums">
                      {summaryGroups.map((group) => (
                        <tr
                          key={getFundAccountGroupKey(group)}
                          tabIndex={0}
                          aria-label={`${getAccountFlowLabel(group)} 상세 거래내역 및 조정 금액 수정`}
                          onClick={() => openAccountDetails(group)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              openAccountDetails(group);
                            }
                          }}
                          className="cursor-pointer transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          <td className="px-4 py-list-y font-bold leading-relaxed text-foreground">
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              <span>{getAccountFlowLabel(group)}</span>
                              {group.count === 0 && group.adjustment !== 0 ? (
                                <Badge size="sm" variant="warning" className="shrink-0">
                                  조정 잔액
                                </Badge>
                              ) : null}
                            </span>
                          </td>
                          <td className="px-3 py-list-y text-right font-semibold text-foreground whitespace-nowrap">{formatWon(group.total)}</td>
                          <td className={cn('px-3 py-list-y text-right whitespace-nowrap', getAdjustmentTextClass(group.adjustment))}>{formatSignedWon(group.adjustment)}</td>
                          <td className="px-4 py-list-y text-right text-sm font-extrabold text-primary whitespace-nowrap">{formatWon(group.needed)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : (
                <>
                  {/* Mobile Compact List (< 768px) */}
                  <ul className="divide-y divide-border md:hidden">
                    {summaryGroups.map((group) => (
                      <li key={getFundAccountGroupKey(group)} className="flex items-center justify-between gap-2 px-list-x py-list-y text-xs tabular-nums">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="font-bold leading-relaxed text-foreground break-words">{group.account.name}</span>
                          <span className="shrink-0 text-[11px] text-muted-foreground">{group.count}건</span>
                        </div>
                        <span className="shrink-0 font-extrabold text-foreground">{formatWon(group.total)}</span>
                      </li>
                    ))}
                  </ul>

                  {/* Tablet/PC Table (>= 768px) */}
                  <table className="hidden w-full border-collapse text-xs md:table lg:text-sm">
                    <thead className="bg-muted/30 text-xs text-muted-foreground">
                      <tr className="border-b border-border">
                        <th scope="col" className="px-4 py-list-y text-left font-medium">
                          결제 계좌 · 현금
                        </th>
                        <th scope="col" className="w-24 px-3 py-list-y text-center font-medium whitespace-nowrap">
                          건수
                        </th>
                        <th scope="col" className="px-4 py-list-y text-right font-medium whitespace-nowrap">
                          {activeStatus === '납부 대기' ? '납부 대기 금액' : '납부 완료 금액'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border tabular-nums">
                      {summaryGroups.map((group) => (
                        <tr key={getFundAccountGroupKey(group)}>
                          <td className="px-4 py-list-y font-bold leading-relaxed text-foreground">{group.account.name}</td>
                          <td className="px-3 py-list-y text-center text-muted-foreground whitespace-nowrap">{group.count}건</td>
                          <td className="px-4 py-list-y text-right font-extrabold text-foreground whitespace-nowrap">{formatWon(group.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
              {activeStatus === '납부 준비' && data.sourceAccounts.some((acc) => !acc.isCash) && data.accounts.length > 1 ? (
                <div className="flex justify-end border-t border-border/70 bg-muted/20 px-4 py-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setCreateAdjustOpen(true)} className="gap-1 bg-card">
                    <Plus aria-hidden="true" className="size-3.5" />
                    <span>조정 추가</span>
                  </Button>
                </div>
              ) : null}
            </div>
            </div>
          </div>
        </Card>
      ) : null}

      <SearchFilterToolbar
        ariaLabel="납부 내역 검색 및 필터"
        search={
          <SearchInput
            size="md"
            value={searchQuery}
            onValueChange={(next) => {
              setSearchQuery(next);
              setExcludedIds(new Set());
            }}
            placeholder="내역 검색"
            aria-label="내역 검색"
            wrapperClassName="min-w-0 flex-1"
          />
        }
        mobileAction={
          <button
            type="button"
            aria-label={detailFilterCount > 0 ? `상세 검색 ${detailFilterCount}개 선택됨` : '상세 검색'}
            onClick={() => setMobileFilterOpen(true)}
            className={cn(
              'inline-flex min-h-control-md shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs transition-colors md:hidden',
              detailFilterCount > 0 ? 'border-primary bg-primary-tint font-bold text-primary' : 'border-border bg-card font-semibold text-foreground hover:bg-muted/40'
            )}
          >
            <SlidersHorizontal className="size-4 shrink-0" />
            <span className="hidden min-[360px]:inline">상세 검색</span>
            {detailFilterCount > 0 ? (
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-extrabold text-primary-foreground tabular-nums">{detailFilterCount}</span>
            ) : null}
          </button>
        }
        filters={
          <>
            {activeStatus !== '납부 완료' ? (
              <FilterSingleSelect
                label="기간"
                options={PERIOD_SCOPE_OPTIONS}
                value={periodScope}
                defaultValue={defaultPeriodScope}
                allValue="all-unpaid"
                onChange={(next) => {
                  setPeriodScope(next);
                  setExcludedIds(new Set());
                }}
              />
            ) : null}

            {filterGroups.map((group) => (
              <FilterMultiSelect
                key={group.key}
                label={group.label}
                options={group.options}
                selected={group.selected}
                renderOption={group.renderOption}
                onChange={(next) => {
                  group.onChange(next);
                  setExcludedIds(new Set());
                }}
              />
            ))}

            {hasActiveFilters ? <FilterResetButton onClick={handleResetFilters} /> : null}
          </>
        }
      />

      {/* Transactions Selection Card */}
      <Card padding="none" className="gap-0 overflow-hidden">
        <TransactionListHeader
          title="거래 내역"
          count={visibleItems.length}
          mobileLeading={
            visibleItems.length > 0 ? (
              <Checkbox
                id="fund-mobile-select-all"
                aria-label="전체 선택"
                checked={visibleItems.length > 0 && selectedItems.length === visibleItems.length}
                onCheckedChange={(checked) => handleToggleSelectAllVisible(checked === true)}
              />
            ) : undefined
          }
        />

        {visibleItems.length === 0 ? (
          <EmptyState
            title={EMPTY_STATE_COPY[activeStatus].title}
            description={EMPTY_STATE_COPY[activeStatus].description}
            actions={
              hasActiveFilters ? (
                <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                  필터 초기화
                </Button>
              ) : undefined
            }
            className="p-6 md:py-10"
          />
        ) : (
          <>
            {/* Mobile Date-Grouped Rows (< 768px) */}
            <div className="md:hidden">
              {Array.from(
                visibleItems.reduce((groups, item) => {
                  const list = groups.get(item.dateLabel) ?? [];
                  list.push(item);
                  groups.set(item.dateLabel, list);
                  return groups;
                }, new Map<string, typeof visibleItems>())
              ).map(([dateLabel, dateItems]) => (
                <section key={dateLabel} aria-label={`${dateLabel} 납부 내역`} className="border-t border-border-strong/60 first:border-t-0">
                  <div className="border-b border-border/60 bg-muted/70 px-list-x py-1.5 text-xs font-bold text-foreground/75 tabular-nums">{dateLabel}</div>
                  <div className="divide-y divide-border">
                    {dateItems.map((item) => {
                      const accountName = accountById.get(item.paymentAssetId)?.name ?? '결제 계좌';
                      const fundingAccountName = getFundingAccountName(item.fundingAssetId);
                      const checked = !excludedIds.has(item.id);
                      const amount = Number(item.amount) || 0;

                      return (
                        <div key={item.id} className="flex items-center transition-colors hover:bg-muted/35">
                          <div className="shrink-0 pl-list-x -mr-1">
                            <Checkbox checked={checked} aria-label={`${item.merchant} 선택`} onCheckedChange={() => handleToggleItem(item.id)} />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleItem(item.id)}
                            className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 px-list-x py-list-y text-left focus-visible:outline-2 focus-visible:outline-primary"
                          >
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <span className="truncate text-sm font-bold text-foreground">{item.merchant}</span>
                              {item.memo ? <span className="truncate text-xs leading-snug text-muted-foreground">{item.memo}</span> : null}
                              <div className="mt-0.5 flex min-w-0 flex-col gap-0.5 text-[11px] font-medium leading-tight text-muted-foreground">
                                <span className="truncate">결제 수단 · {item.paymentMethod}</span>
                                <span className="truncate">송금 계좌 · {fundingAccountName}</span>
                                <span className="truncate">결제 계좌 · {accountName}</span>
                              </div>
                            </div>
                            <span className="shrink-0 text-sm font-extrabold text-foreground tabular-nums">{formatWon(amount)}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>

            {/* Tablet/PC Table (>= 768px) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead className="bg-muted/30">
                  <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                    <th className="w-10 py-0 pl-1 pr-0 text-left">
                      <Checkbox
                        aria-label="전체 선택"
                        checked={visibleItems.length > 0 && selectedItems.length === visibleItems.length}
                        disabled={visibleItems.length === 0}
                        onCheckedChange={(checked) => handleToggleSelectAllVisible(checked === true)}
                      />
                    </th>
                    <th className="w-14 px-2 py-3 text-center font-medium whitespace-nowrap">거래일</th>
                    <th className="px-3 py-3 text-left font-medium">내역</th>
                    <th className="w-32 px-2 py-3 text-left font-medium whitespace-nowrap xl:w-40 xl:px-3">결제 수단</th>
                    <th className="w-36 px-2 py-3 text-left font-medium whitespace-nowrap xl:hidden">송금 · 결제 계좌</th>
                    <th className="hidden w-36 px-3 py-3 text-left font-medium whitespace-nowrap xl:table-cell">송금 계좌</th>
                    <th className="hidden w-36 px-3 py-3 text-left font-medium whitespace-nowrap xl:table-cell">결제 계좌</th>
                    <th className="w-24 py-3 pl-2 pr-4 text-right font-medium whitespace-nowrap">금액</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibleItems.map((item) => {
                    const paymentAccount = accountById.get(item.paymentAssetId);
                    const accountName = paymentAccount?.name ?? '결제 계좌';
                    const paymentAccountKind = paymentAccount?.isCash ? 'cash' : 'account';
                    const paymentAccountAssetKind = sourceAccountById.get(item.paymentAssetId)?.kind;
                    const fundingAccountName = getFundingAccountName(item.fundingAssetId);
                    const fundingSourceAccount = item.fundingAssetId ? sourceAccountById.get(item.fundingAssetId) : undefined;
                    const fundingAccountKind = fundingSourceAccount?.subtype === 'cash' ? 'cash' : 'account';
                    const fundingAccountAssetKind = fundingSourceAccount?.kind;
                    const checked = !excludedIds.has(item.id);
                    const amount = Number(item.amount) || 0;

                    return (
                      <tr key={item.id} onClick={() => handleToggleItem(item.id)} className="cursor-pointer transition-colors hover:bg-muted/35">
                        <td className="py-1 pl-1 pr-0" onClick={(e) => e.stopPropagation()}>
                          <Checkbox checked={checked} aria-label={`${item.merchant} 선택`} onCheckedChange={() => handleToggleItem(item.id)} />
                        </td>
                        <td className="px-2 py-4 text-center text-xs font-semibold text-foreground/70 tabular-nums whitespace-nowrap">{item.dateLabel}</td>
                        <td className="min-w-0 px-3 py-4">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate font-bold text-foreground">{item.merchant}</span>
                            {item.memo ? <span className="truncate text-xs text-muted-foreground">{item.memo}</span> : null}
                          </div>
                        </td>
                        <td className="px-2 py-4 text-xs text-muted-foreground whitespace-nowrap xl:px-3">
                          <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
                            {(() => {
                              const visual = paymentMethodVisuals?.get(item.paymentMethod);
                              return visual ? <PaymentMethodIcon kind={visual.kind} assetKind={visual.assetKind} issuer={visual.issuer} label={item.paymentMethod} plateColor={visual.plateColor} plateOrientation={visual.plateOrientation} /> : null;
                            })()}
                            <span className="truncate">{item.paymentMethod}</span>
                          </span>
                        </td>
                        <td className="px-2 py-4 text-xs whitespace-nowrap xl:hidden">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            {fundingAccountName === accountName ? (
                              <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 font-semibold text-foreground">
                                <PaymentMethodIcon kind={paymentAccountKind} assetKind={paymentAccountAssetKind} />
                                <span className="truncate">{accountName}</span>
                              </span>
                            ) : (
                              <>
                                <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 text-muted-foreground">
                                  {fundingAccountName !== '미지정' && fundingAccountName !== '계좌 정보 없음' ? <PaymentMethodIcon kind={fundingAccountKind} assetKind={fundingAccountAssetKind} /> : null}
                                  <span className="truncate">{fundingAccountName}</span>
                                </span>
                                <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 font-semibold text-foreground">
                                  <span aria-hidden="true" className="text-muted-foreground">
                                    →
                                  </span>
                                  <PaymentMethodIcon kind={paymentAccountKind} assetKind={paymentAccountAssetKind} />
                                  <span className="truncate">{accountName}</span>
                                </span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="hidden px-3 py-4 text-xs text-muted-foreground whitespace-nowrap xl:table-cell">
                          <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
                            {fundingAccountName !== '미지정' && fundingAccountName !== '계좌 정보 없음' ? <PaymentMethodIcon kind={fundingAccountKind} assetKind={fundingAccountAssetKind} /> : null}
                            <span className="truncate">{fundingAccountName}</span>
                          </span>
                        </td>
                        <td className="hidden px-3 py-4 text-xs font-semibold text-foreground whitespace-nowrap xl:table-cell">
                          <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
                            <PaymentMethodIcon kind={paymentAccountKind} assetKind={paymentAccountAssetKind} />
                            <span className="truncate">{accountName}</span>
                          </span>
                        </td>
                        <td className="py-4 pl-2 pr-4 text-right font-extrabold text-foreground tabular-nums whitespace-nowrap">{formatWon(amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Bottom Selection Action Bar */}
        {visibleItems.length > 0 ? (
          <div className="flex flex-col gap-section-gap border-t border-border bg-muted/40 p-4 md:flex-row md:items-center md:justify-end">
            <div className="grid grid-cols-2 gap-2 md:flex md:shrink-0 md:items-center">{renderActionButtons(selectedItems.length === 0 || isTransitionPending)}</div>
          </div>
        ) : null}
      </Card>

      {/* Dialogs */}
      <AdjustmentEditDialog
        key={`adj-${adjustDialogState.accountId}-${adjustDialogState.sourceAssetId ?? 'none'}-${adjustDialogState.open}`}
        open={adjustDialogState.open}
        onOpenChange={(open) => setAdjustDialogState((prev) => ({ ...prev, open }))}
        account={adjustingAccount}
        sourceAssetId={adjustDialogState.sourceAssetId}
        sourceAccountName={getFundingAccountName(adjustDialogState.sourceAssetId)}
        initialAdjustment={adjustDialogState.proposed ?? adjustingGroup?.adjustment ?? 0}
        adjustmentMemo={adjustingMemo}
        groupTotal={adjustingGroup?.total ?? 0}
        transactions={adjustingTransactions}
        isPending={isAdjustmentPending}
        onSave={(assetId, sourceAssetId, nextAdj, memo) => void handleSaveAdjustment(assetId, sourceAssetId, nextAdj, memo)}
        onStatusTransition={handleGroupStatusTransition}
      />

      {createAdjustOpen ? (
        <AdjustmentCreateDialog
          open={createAdjustOpen}
          onOpenChange={setCreateAdjustOpen}
          sourceAccounts={data.sourceAccounts}
          paymentAccounts={data.accounts}
          adjustments={data.adjustments}
          isPending={isAdjustmentPending}
          onSave={(assetId, sourceAssetId, nextAdj, memo) => {
            void handleSaveAdjustment(assetId, sourceAssetId, nextAdj, memo).then(() => setCreateAdjustOpen(false));
          }}
        />
      ) : null}

      {activeReflectionConfig ? (
        <BalanceReflectionDialog
          key={`${activeReflectionConfig.mode}-${activeStatus}-${releaseTargetStatus}-${selectedItems.length}`}
          description={activeReflectionConfig.config.description}
          confirmLabel={activeReflectionConfig.config.confirmLabel}
          saving={isTransitionPending}
          showCombinedSummary
          items={activeReflectionConfig.config.items}
          onClose={() => {
            setPrepareConfirmOpen(false);
            setCompleteConfirmOpen(false);
            setReleaseDialogOpen(false);
          }}
          onConfirm={(selectedIds, selectedAdjustmentIds, selectedAccountOverrides) => {
            const { balanceReflections, adjustmentReflections } = activeReflectionConfig.config.resolveResult(selectedIds, selectedAdjustmentIds, selectedAccountOverrides);
            if (activeReflectionConfig.mode === 'prepare') {
              void handleConfirmPrepare(balanceReflections, adjustmentReflections);
            } else if (activeReflectionConfig.mode === 'complete') {
              void handleConfirmComplete(balanceReflections);
            } else {
              void handleConfirmReleaseToPrepare(balanceReflections, adjustmentReflections);
            }
          }}
        />
      ) : null}

      {/* Mobile Detail Search Sheet */}
      <Sheet open={mobileFilterOpen} onOpenChange={setMobileFilterOpen}>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>상세 검색</SheetTitle>
            <SheetDescription>기간·결제 계좌·결제 수단을 선택해 좁혀 볼 수 있어요.</SheetDescription>
          </SheetHeader>
          <SheetBody className="max-h-[60dvh] gap-4 overflow-y-auto pb-1">
            {activeStatus !== '납부 완료' ? (
              <FilterChipGroup
                mode="single"
                label="기간"
                options={PERIOD_SCOPE_OPTIONS}
                value={periodScope}
                onChange={(next) => {
                  setPeriodScope(next);
                  setExcludedIds(new Set());
                }}
              />
            ) : null}

            {filterGroups.map((group) => (
              <FilterChipGroup
                key={group.key}
                label={group.label}
                options={group.options}
                selected={group.selected}
                renderOption={group.renderOption}
                onChange={(next) => {
                  group.onChange(next);
                  setExcludedIds(new Set());
                }}
              />
            ))}
          </SheetBody>
          <SheetFooter className="grid grid-cols-3 gap-2">
            <Button type="button" variant="outline" size="md" disabled={detailFilterCount === 0} onClick={handleResetDetailFilters}>
              초기화
            </Button>
            <Button type="button" variant="primary" size="md" className="col-span-2 tabular-nums" onClick={() => setMobileFilterOpen(false)}>
              {visibleItems.length}건 보기
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </AppShell>
  );
};
