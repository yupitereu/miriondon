'use client';

import { EXPENSE_PAYMENT_STATUS_LABELS, type ExpensePaymentStatusLabel, type InstallmentKindCode } from '@repo/domain';
import {
  DatePicker,
  EmptyState,
  FilterChipGroup,
  FilterMultiSelect,
  FilterResetButton,
  PaymentStatusChip,
  SearchFilterToolbar,
  SummaryHeroCard,
  TransactionListHeader,
  dialog,
  mergeFilterOptions,
  type PaymentStatusChipTone,
  type PeriodMonthValue
} from '@repo/ui-composition';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  cn
} from '@repo/ui-core';
import { CalendarRange, ChevronDown, ChevronRight, HelpCircle, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import { PaymentMethodIcon, type LedgerSummary, type PaymentMethodVisual } from '@/entities/ledger';
import {
  PrepayInstallmentDialog,
  computeInstallmentPlanSummary,
  formatDateRangeLabel,
  getInstallmentCompletedDate,
  getRecentMonthsDateRange,
  isDateWithinRange,
  isSameDateRange,
  shiftDateByMonths,
  toLocalDayStart,
  type DateRangeValue,
  type InstallmentTabKey,
  type PrepayInstallmentSubmitPayload
} from '@/features/ledger-installments';
import { useAssistantReview, formatSignedWon, formatWon } from '@/shared/lib';
import type { InstallmentPlanDto, InstallmentRoundDto, InstallmentsResponseDto } from '@/shared/types';
import { AppShell } from '@/widgets/app-shell';

const INSTALLMENT_KIND_LABELS: Record<InstallmentKindCode, string> = {
  interest_free: '무이자',
  interest_bearing: '유이자'
};

const TAB_ITEMS: ReadonlyArray<{ key: InstallmentTabKey; label: string }> = [
  { key: 'active', label: '진행 중' },
  { key: 'completed', label: '완료 · 선결제' }
];

const STATUS_CHIP_TONE: Record<ExpensePaymentStatusLabel, PaymentStatusChipTone> = {
  '납부 준비': 'action',
  '납부 대기': 'waiting',
  '납부 완료': 'done'
};

export type InstallmentsViewProps = {
  data: InstallmentsResponseDto;
  paymentMethodVisuals?: ReadonlyMap<string, PaymentMethodVisual>;
  initialTab?: InstallmentTabKey;
  currentPeriod: PeriodMonthValue;
  ledgers: LedgerSummary[];
  activeLedgerId: string;
  onLedgerChange: (ledgerId: string) => void;
  onAddExpense: () => void;
  onEditRound: (plan: InstallmentPlanDto, round: InstallmentRoundDto) => void;
  onConfirmPrepay: (payload: PrepayInstallmentSubmitPayload) => Promise<void> | void;
  onDeletePlan: (installmentId: string) => Promise<void> | void;
  isPrepayPending?: boolean;
  isDeletePending?: boolean;
  overlays?: ReactNode;
};

/** 할부 현황 화면의 요약, 월별 청구 예정, 진행/완료 탭 및 선결제·삭제 기능을 렌더링한다. */
export const InstallmentsView = ({
  data,
  paymentMethodVisuals,
  initialTab,
  currentPeriod,
  ledgers,
  activeLedgerId,
  onLedgerChange,
  onAddExpense,
  onEditRound,
  onConfirmPrepay,
  onDeletePlan,
  isPrepayPending = false,
  isDeletePending = false,
  overlays
}: InstallmentsViewProps) => {
  const defaultCompletedRange = useMemo(() => getRecentMonthsDateRange(currentPeriod, 3), [currentPeriod]);
  const [activeTab, setActiveTab] = useState<InstallmentTabKey>(() => (initialTab === 'completed' ? 'completed' : 'active'));

  const [searchQuery, setSearchQuery] = useState('');
  const [completedDateRange, setCompletedDateRange] = useState<DateRangeValue>(() => defaultCompletedRange);
  const [selectedCards, setSelectedCards] = useState<Set<string>>(() => new Set());
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const isCompletedTab = activeTab === 'completed';
  const startDate = completedDateRange.start;
  const endDate = completedDateRange.end;
  const startDateMin = useMemo(() => (endDate ? shiftDateByMonths(endDate, -6) : undefined), [endDate]);
  const endDateMax = useMemo(() => (startDate ? shiftDateByMonths(startDate, 6) : undefined), [startDate]);

  const [timelineSelection, setTimelineSelection] = useState<{ yms: Set<string>; userToggled: boolean }>({ yms: new Set(), userToggled: false });
  const [showAllTimelineMonths, setShowAllTimelineMonths] = useState(false);
  const [expandedPlanIds, setExpandedPlanIds] = useState<Set<string>>(() => new Set());

  const [prepayState, setPrepayState] = useState<{ open: boolean; planId: string; nonce: number; proposedPrincipal?: number }>({
    open: false,
    planId: '',
    nonce: 0
  });

  const currentYmString = `${currentPeriod.year}.${String(currentPeriod.month).padStart(2, '0')}`;

  const renderMethodOption = (option: string) => {
    const visual = paymentMethodVisuals?.get(option);
    return (
      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
        {visual ? <PaymentMethodIcon kind={visual.kind} issuer={visual.issuer} label={option} plateColor={visual.plateColor} plateOrientation={visual.plateOrientation} /> : null}
        <span className="truncate">{option}</span>
      </span>
    );
  };

  const cardOptions = useMemo(
    () =>
      mergeFilterOptions(
        data.cardOptions,
        data.plans.map((plan) => plan.paymentMethod)
      ),
    [data.cardOptions, data.plans]
  );

  const hasCompletedDateRangeValue = startDate !== null || endDate !== null;
  const hasCustomCompletedDateRange = !isSameDateRange(completedDateRange, defaultCompletedRange);
  const detailFilterCount = (isCompletedTab && hasCustomCompletedDateRange ? 1 : 0) + selectedCards.size;
  const hasActiveFilters = searchQuery.trim().length > 0 || detailFilterCount > 0;

  const handleStartDateChange = (next: Date | null) => {
    if (!next) return;
    setCompletedDateRange((prev) => {
      const normalized = toLocalDayStart(next);
      const maxAllowedEnd = shiftDateByMonths(normalized, 6);
      let nextEnd = prev.end;
      if (nextEnd) {
        const endStart = toLocalDayStart(nextEnd);
        if (endStart.getTime() < normalized.getTime()) {
          nextEnd = normalized;
        } else if (endStart.getTime() > maxAllowedEnd.getTime()) {
          nextEnd = maxAllowedEnd;
        }
      }
      return { start: normalized, end: nextEnd };
    });
  };

  const handleEndDateChange = (next: Date | null) => {
    if (!next) return;
    setCompletedDateRange((prev) => {
      const normalized = toLocalDayStart(next);
      const minAllowedStart = shiftDateByMonths(normalized, -6);
      let nextStart = prev.start;
      if (nextStart) {
        const startDay = toLocalDayStart(nextStart);
        if (startDay.getTime() > normalized.getTime()) {
          nextStart = normalized;
        } else if (startDay.getTime() < minAllowedStart.getTime()) {
          nextStart = minAllowedStart;
        }
      }
      return { start: nextStart, end: normalized };
    });
  };

  const handleResetDetailFilters = () => {
    if (isCompletedTab) {
      setCompletedDateRange(defaultCompletedRange);
    }
    setSelectedCards(new Set());
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    handleResetDetailFilters();
  };

  const activePlans = useMemo(() => data.plans.filter((plan) => plan.status === 'active'), [data.plans]);
  const completedPlans = useMemo(() => data.plans.filter((plan) => plan.status === 'completed'), [data.plans]);

  const countByTab: Record<InstallmentTabKey, number> = {
    active: activePlans.length,
    completed: completedPlans.filter((plan) => isDateWithinRange(getInstallmentCompletedDate(plan), completedDateRange)).length
  };

  const allActiveRounds = useMemo(() => activePlans.flatMap((plan) => plan.rounds), [activePlans]);
  const allActiveRemainingRounds = useMemo(() => allActiveRounds.filter((round) => round.status !== 'paid'), [allActiveRounds]);

  const totalRemainingAmount = useMemo(() => allActiveRemainingRounds.reduce((sum, round) => sum + (Number(round.amount) || 0), 0), [allActiveRemainingRounds]);
  const totalActiveInstallmentAmount = useMemo(() => allActiveRounds.reduce((sum, round) => sum + (Number(round.amount) || 0), 0), [allActiveRounds]);
  const totalRemainingMonthCount = useMemo(() => new Set(allActiveRemainingRounds.map((round) => round.yearMonth)).size, [allActiveRemainingRounds]);

  const visiblePlans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sourcePlans = isCompletedTab ? completedPlans : activePlans;
    return sourcePlans.filter((plan) => {
      if (isCompletedTab && !isDateWithinRange(getInstallmentCompletedDate(plan), completedDateRange)) {
        return false;
      }
      if (selectedCards.size > 0 && !selectedCards.has(plan.paymentMethod)) {
        return false;
      }
      if (q && ![plan.merchant, plan.memo, plan.categoryName, plan.paymentMethod].some((field) => field.toLowerCase().includes(q))) {
        return false;
      }
      return true;
    });
  }, [isCompletedTab, activePlans, completedPlans, completedDateRange, selectedCards, searchQuery]);

  const timelineRows = useMemo(() => {
    const grouped = new Map<string, Array<{ round: InstallmentRoundDto; plan: InstallmentPlanDto }>>();

    for (const plan of activePlans) {
      if (selectedCards.size > 0 && !selectedCards.has(plan.paymentMethod)) {
        continue;
      }
      for (const round of plan.rounds) {
        if (round.status === 'paid') continue;
        const list = grouped.get(round.yearMonth) ?? [];
        list.push({ round, plan });
        grouped.set(round.yearMonth, list);
      }
    }

    return Array.from(grouped.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ym, entries]) => ({
        yearMonth: ym,
        entries: entries.sort((a, b) => a.round.dueDate.localeCompare(b.round.dueDate)),
        total: entries.reduce((sum, entry) => sum + (Number(entry.round.amount) || 0), 0)
      }));
  }, [activePlans, selectedCards]);

  const displayedTimelineRows = useMemo(() => (showAllTimelineMonths ? timelineRows : timelineRows.slice(0, 4)), [timelineRows, showAllTimelineMonths]);
  const hiddenTimelineCount = Math.max(0, timelineRows.length - 4);
  const openTimelineYms = useMemo(() => {
    if (timelineRows.length === 0) return new Set<string>();
    if (timelineSelection.userToggled) {
      const valid = new Set(timelineRows.map((row) => row.yearMonth));
      return new Set([...timelineSelection.yms].filter((ym) => valid.has(ym)));
    }
    const defaultYm = (timelineRows.find((row) => row.yearMonth === currentYmString) ?? timelineRows[0])?.yearMonth;
    return defaultYm ? new Set([defaultYm]) : new Set<string>();
  }, [timelineRows, timelineSelection, currentYmString]);

  const toggleTimelineMonth = (ym: string) => {
    const next = new Set(openTimelineYms);
    if (next.has(ym)) {
      next.delete(ym);
    } else {
      next.add(ym);
    }
    setTimelineSelection({ yms: next, userToggled: true });
  };

  const allDisplayedTimelineOpen = displayedTimelineRows.length > 0 && displayedTimelineRows.every((row) => openTimelineYms.has(row.yearMonth));

  const handleToggleAllTimeline = () => {
    if (allDisplayedTimelineOpen) {
      setTimelineSelection({ yms: new Set(), userToggled: true });
      return;
    }
    setTimelineSelection({ yms: new Set(displayedTimelineRows.map((row) => row.yearMonth)), userToggled: true });
  };

  const togglePlanExpanded = (planId: string) => {
    setExpandedPlanIds((prev) => {
      const next = new Set(prev);
      if (next.has(planId)) {
        next.delete(planId);
      } else {
        next.add(planId);
      }
      return next;
    });
  };

  const handleOpenPrepay = async (plan: InstallmentPlanDto, proposedPrincipal?: number) => {
    const summary = computeInstallmentPlanSummary(plan);
    if (summary.remainingRegularRounds.length === 0) {
      await dialog.alert({ title: '선결제 대상 없음', description: '남은 미납부 회차가 없어요.' });
      return;
    }
    if (summary.prepayableRounds.length !== summary.remainingRegularRounds.length) {
      await dialog.alert({
        title: '선결제 불가',
        description: '남은 회차에 지출금 회수 내역이 연결되어 있어요. 해당 회차의 회수 설정을 먼저 정리해 주세요.'
      });
      return;
    }
    setPrepayState((prev) => ({ open: true, planId: plan.id, proposedPrincipal, nonce: prev.nonce + 1 }));
  };

  const handleConfirmPrepaySubmit = async (payload: PrepayInstallmentSubmitPayload) => {
    try {
      await onConfirmPrepay(payload);
      setPrepayState((prev) => ({ ...prev, open: false }));
    } catch {
      setPrepayState((prev) => ({ ...prev, open: false }));
    }
  };

  const handleDeletePlanClick = async (plan: InstallmentPlanDto) => {
    const summary = computeInstallmentPlanSummary(plan);
    const hasLockedRounds = summary.rounds.some((round) => round.status !== 'needs_preparation');

    if (hasLockedRounds) {
      await dialog.alert({
        title: '할부 삭제 불가',
        description: '납부 대기·납부 완료 상태의 회차가 포함된 할부는 삭제할 수 없어요. 납부 관리에서 상태를 먼저 정리해 주세요.'
      });
      return;
    }

    if (summary.hasRecoveryOnUnpaid) {
      await dialog.alert({
        title: '할부 삭제 불가',
        description: '회차에 지출금 회수 내역이 연결되어 있어요. 회수 설정을 먼저 해제해 주세요.'
      });
      return;
    }

    const totalSum = summary.rounds.reduce((sum, round) => sum + (Number(round.amount) || 0), 0);
    const confirmed = await dialog.confirm({
      title: `${plan.merchant} 할부를 삭제할까요?`,
      description: `등록된 ${summary.rounds.length}개 할부 회차(${formatWon(totalSum)})를 모두 삭제해요.`,
      notice: '삭제한 할부 거래와 미래 회차는 복구할 수 없어요.',
      cancelText: '취소',
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!confirmed) return;

    await onDeletePlan(plan.id);
  };

  useAssistantReview(activeLedgerId, ['installmentPrepay', 'installmentDelete'], ({ kind, targetId, value }) => {
    const plan = data.plans.find((row) => row.id === targetId);
    if (plan) void (kind === 'installmentDelete' ? handleDeletePlanClick(plan) : handleOpenPrepay(plan, value && /^\d{1,15}$/.test(value) ? Number(value) : undefined));
  });

  const activePrepayPlan = data.plans.find((plan) => plan.id === prepayState.planId) ?? null;
  const activePrepaySummary = activePrepayPlan ? computeInstallmentPlanSummary(activePrepayPlan) : null;

  const renderPlanCard = (plan: InstallmentPlanDto) => {
    const summary = computeInstallmentPlanSummary(plan);
    const isExpanded = expandedPlanIds.has(plan.id);
    const hasLockedRounds = summary.rounds.some((round) => round.status !== 'needs_preparation');
    const payoffDisabledReason =
      summary.remainingRegularRounds.length === 0
        ? '남은 미납부 회차가 없어요.'
        : summary.prepayableRounds.length !== summary.remainingRegularRounds.length
          ? '남은 회차에 지출금 회수 내역이 연결되어 있어요. 회수 설정을 먼저 해제해 주세요.'
          : null;
    const deleteDisabledReason =
      summary.rounds.length === 0
        ? '삭제할 할부 회차가 없어요.'
        : hasLockedRounds
          ? '납부 대기·납부 완료 상태의 회차가 포함된 할부는 삭제할 수 없어요. 모든 회차를 납부 준비 상태로 변경한 뒤 삭제할 수 있어요.'
          : summary.hasRecoveryOnUnpaid
            ? '회차에 지출금 회수 내역이 연결된 할부는 삭제할 수 없어요. 회수 설정을 먼저 해제해 주세요.'
            : null;
    const disabledFooterHint =
      payoffDisabledReason && deleteDisabledReason
        ? '회수 연결과 납부 상태를 확인해 주세요.'
        : deleteDisabledReason
          ? '진행된 회차가 있어 할부 삭제가 잠겨 있어요.'
          : payoffDisabledReason
            ? '회수 연결 회차가 있어 선결제가 잠겨 있어요.'
            : null;

    const interestLabel = INSTALLMENT_KIND_LABELS[plan.installmentKind];
    const nextUnpaidRound = summary.remainingRounds[0] ?? null;
    const completedCount = Math.max(0, plan.totalMonths - summary.remainingRegularRounds.length);
    const progressPercent = plan.totalMonths > 0 ? Math.round((completedCount / plan.totalMonths) * 100) : 0;
    const completedBadgeLabel = plan.isEarlyPaid ? '선결제 완료' : '완납 완료';

    return (
      <div key={plan.id}>
        {/* Accordion Header (Unified Summary Row) */}
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => togglePlanExpanded(plan.id)}
          className={cn(
            'flex w-full cursor-pointer flex-col gap-2 px-list-x py-list-y text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 md:px-4',
            isExpanded ? 'border-l-2 border-l-primary bg-primary-tint/45' : 'border-l-2 border-l-transparent bg-card hover:bg-muted/35'
          )}
        >
          <span className="flex w-full items-start justify-between gap-3">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-bold leading-snug tracking-tight text-foreground break-keep">{plan.merchant}</span>
                {plan.status === 'completed' ? (
                  <Badge variant="positive" size="sm" className="shrink-0">
                    {completedBadgeLabel}
                  </Badge>
                ) : null}
              </span>
              {plan.memo ? <span className="truncate text-xs leading-snug text-muted-foreground">{plan.memo}</span> : null}
              <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] font-medium leading-tight text-muted-foreground tabular-nums">
                {(() => {
                  const visual = paymentMethodVisuals?.get(plan.paymentMethod);
                  return visual ? <PaymentMethodIcon kind={visual.kind} issuer={visual.issuer} label={plan.paymentMethod} plateColor={visual.plateColor} plateOrientation={visual.plateOrientation} /> : null;
                })()}
                <span className="truncate">
                  {plan.paymentMethod} · {plan.totalMonths}개월 {interestLabel}
                </span>
              </span>
            </span>

            <span className="flex shrink-0 items-center gap-1.5 pt-0.5">
              <span className={cn('text-sm font-extrabold leading-tight tabular-nums', summary.remainingAmount > 0 ? 'text-primary' : 'text-foreground')}>
                <span className="sr-only">{summary.remainingAmount > 0 ? '남은 납부액 ' : '납부 완료 '}</span>
                {summary.remainingAmount > 0 ? formatWon(summary.remainingAmount) : formatWon(summary.paidAmount)}
              </span>
              <ChevronDown aria-hidden="true" className={cn('size-4 text-muted-foreground transition-transform duration-200', isExpanded && 'rotate-180')} />
            </span>
          </span>

          {/* Compact Progress Strip */}
          <span className="flex w-full flex-col gap-1">
            <span className="block h-1 w-full overflow-hidden rounded-full bg-muted">
              <span
                className={cn('block h-full rounded-full transition-all', plan.status === 'completed' ? 'bg-positive' : 'bg-primary')}
                style={{ width: `${plan.status === 'completed' ? 100 : progressPercent}%` }}
              />
            </span>
            <span className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
              <span>
                {plan.settledNote ? (
                  <span className="font-semibold text-foreground">{plan.settledNote}</span>
                ) : (
                  <>
                    <span className="font-semibold text-foreground">
                      {completedCount}/{plan.totalMonths}
                    </span>{' '}
                    완료
                  </>
                )}
              </span>
              {nextUnpaidRound ? (
                <span>
                  다음 <span className="font-semibold text-foreground">{nextUnpaidRound.yearMonth}</span> · {formatWon(Number(nextUnpaidRound.amount) || 0)}
                </span>
              ) : null}
            </span>
          </span>
        </button>

        {/* Expanded Rounds & Actions */}
        <div
          aria-hidden={!isExpanded}
          className={cn(
            'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
            isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          )}
        >
          <div className="min-h-0 overflow-hidden" inert={!isExpanded || undefined}>
            <div className="border-t border-border bg-card">
            {summary.rounds.length === 0 ? (
              <p className="px-6 py-3 text-xs text-muted-foreground md:px-7">{plan.settledNote || '남은 예정 회차가 없어요.'}</p>
            ) : (
              <>
                {/* Rounds Mobile List (< 768px) */}
                <div className="divide-y divide-border md:hidden">
                  {summary.rounds.map((round) => {
                    const amount = Number(round.amount) || 0;
                    const basePrincipal = Number(round.basePrincipal) || 0;
                    const feeDiff = amount - basePrincipal;
                    const statusLabel = EXPENSE_PAYMENT_STATUS_LABELS[round.status];

                    return (
                      <button
                        key={round.id}
                        type="button"
                        onClick={() => onEditRound(plan, round)}
                        className="block w-full cursor-pointer px-6 py-2 text-left transition-colors hover:bg-muted/35"
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="shrink-0 text-xs font-medium text-foreground tabular-nums">{round.roundLabel ?? `${round.roundNumber}/${round.totalMonths}회차`}</span>
                            <span className="text-[11px] text-muted-foreground tabular-nums">{round.yearMonth}</span>
                          </span>

                          <PaymentStatusChip tone={STATUS_CHIP_TONE[statusLabel]} label={statusLabel} className="size-5 [&_svg]:size-3" />
                        </span>

                        <span className="mt-0.5 flex items-baseline justify-between gap-2 tabular-nums">
                          <span className="min-w-0 text-[11px] text-muted-foreground">
                            <span>원금 {formatWon(basePrincipal)}</span>
                            {feeDiff > 0 ? <span className="ml-1.5 text-warning">· 수수료 {formatSignedWon(feeDiff)}</span> : feeDiff < 0 ? <span className="ml-1.5 text-primary">· 할인 {formatWon(Math.abs(feeDiff))}</span> : null}
                          </span>
                          <span className="shrink-0 text-xs font-semibold text-foreground">{formatWon(amount)}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Rounds Tablet/PC Table (>= 768px) */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full table-fixed border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/25 text-xs font-medium text-muted-foreground">
                        <th className="w-28 py-2 pl-7 pr-3 text-center font-medium">회차</th>
                        <th className="px-2 py-2 text-center font-medium">반영월</th>
                        <th className="w-28 px-2 py-2 text-right font-medium">원금 기준</th>
                        <th className="w-40 px-3 py-2 text-right font-medium">실제 청구액</th>
                        <th className="w-24 py-2 pl-2 pr-7 text-center font-medium">상태</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {summary.rounds.map((round) => {
                        const amount = Number(round.amount) || 0;
                        const basePrincipal = Number(round.basePrincipal) || 0;
                        const feeDiff = amount - basePrincipal;
                        const statusLabel = EXPENSE_PAYMENT_STATUS_LABELS[round.status];

                        return (
                          <tr key={round.id} onClick={() => onEditRound(plan, round)} className="cursor-pointer transition-colors hover:bg-muted/35">
                            <td className="py-2 pl-7 pr-3 text-center text-xs font-medium text-foreground tabular-nums">{round.roundLabel ?? `${round.roundNumber}/${round.totalMonths}회차`}</td>
                            <td className="px-2 py-2 text-center text-xs text-muted-foreground tabular-nums whitespace-nowrap">{round.yearMonth}</td>
                            <td className="px-2 py-2 text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">{formatWon(basePrincipal)}</td>
                            <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                              <span className="text-xs font-semibold text-foreground">{formatWon(amount)}</span>
                              {feeDiff > 0 ? <span className="block text-[11px] font-medium text-warning">수수료 {formatSignedWon(feeDiff)}</span> : feeDiff < 0 ? <span className="block text-[11px] font-medium text-primary">할인 {formatWon(Math.abs(feeDiff))}</span> : null}
                            </td>
                            <td className="py-2 pl-2 pr-7 text-center">
                              <PaymentStatusChip tone={STATUS_CHIP_TONE[statusLabel]} label={statusLabel} className="size-5 [&_svg]:size-3" />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* Active Plan Action Footer */}
            {plan.status === 'active' ? (
              <div
                className={cn('flex flex-col gap-2 border-t border-border bg-muted/25 px-list-x py-list-y sm:flex-row sm:items-center md:px-4', disabledFooterHint ? 'sm:justify-between' : 'sm:justify-end')}
              >
                {disabledFooterHint ? <p className="text-[11px] text-muted-foreground break-keep">{disabledFooterHint}</p> : null}
                <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
                  {(
                    [
                      {
                        label: '선결제',
                        variant: 'secondary' as const,
                        disabledReason: payoffDisabledReason,
                        disabled: isPrepayPending || isDeletePending,
                        onClick: () => void handleOpenPrepay(plan),
                        className: 'w-full sm:w-auto'
                      },
                      {
                        label: '할부 삭제',
                        variant: 'outline' as const,
                        disabledReason: deleteDisabledReason,
                        disabled: isDeletePending || isPrepayPending,
                        onClick: () => void handleDeletePlanClick(plan),
                        className: 'w-full border-destructive/35 text-destructive hover:bg-destructive-tint hover:text-destructive sm:w-auto'
                      }
                    ] as const
                  ).map((action) =>
                    action.disabledReason ? (
                      <Tooltip key={action.label}>
                        <TooltipTrigger asChild>
                          <span
                            tabIndex={0}
                            aria-label={`${action.label} 불가: ${action.disabledReason}`}
                            className="inline-flex w-full cursor-not-allowed rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 sm:w-auto"
                          >
                            <Button type="button" variant={action.variant} size="sm" disabled className={action.className}>
                              {action.label}
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="top" align="end">
                          {action.disabledReason}
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      <Button key={action.label} type="button" variant={action.variant} size="sm" disabled={action.disabled} className={action.className} onClick={action.onClick}>
                        {action.label}
                      </Button>
                    )
                  )}
                </div>
              </div>
            ) : null}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <AppShell
      activeNav="expenses"
      title="할부 현황"
      back={{ label: '지출 내역', ariaLabel: '지출 내역으로 돌아가기', href: '/expenses' }}
      ledgers={ledgers}
      ledgerId={activeLedgerId}
      onLedgerChange={onLedgerChange}
      overlays={overlays}
    >
      {/* Top Hero Summary Card */}
      <SummaryHeroCard
        variant="hero-expense"
        aria-label="할부 현황 요약"
        title="남은 청구 예정 합계"
        helpLabel="남은 청구 예정 합계 기준 안내"
        helpText="진행 중인 할부의 미납부 회차 합계예요. 납부 완료 처리하면 제외돼요."
        value={
          <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span>{formatWon(totalRemainingAmount)}</span>
            {totalActiveInstallmentAmount > 0 ? <span className="text-sm font-semibold text-hero-foreground/75 lg:text-base">/ 총 {formatWon(totalActiveInstallmentAmount)}</span> : null}
          </span>
        }
        items={[
          { label: '진행 중인 할부', value: `${activePlans.length}건` },
          { label: '남은 회차', value: `${allActiveRemainingRounds.length}회` },
          { label: '남은 기간', value: `${totalRemainingMonthCount}개월` }
        ]}
      />

      {/* Top Conclusion: Monthly Installment Billing Schedule */}
      <Card padding="none" className="gap-0 overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border px-list-x py-list-y md:px-4 md:py-3">
          <div className="flex min-w-0 items-center gap-1.5">
            <CardTitle className="truncate text-sm font-bold text-foreground md:text-base">월별 청구 예정</CardTitle>
            {timelineRows.length > 0 ? (
              <Badge size="sm" variant="count" className="shrink-0">
                총 {timelineRows.length}개월
              </Badge>
            ) : null}
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="월별 청구 예정 기준 안내"
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <HelpCircle className="size-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-[min(18rem,calc(100vw-2rem))] p-3 text-xs leading-relaxed text-muted-foreground break-keep">
                아직 납부가 끝나지 않은 할부 금액을 월별로 모아 보여드려요.
              </PopoverContent>
            </Popover>
            {selectedCards.size > 0 ? <span className="hidden text-[11px] font-medium text-muted-foreground sm:inline">· 선택 카드 기준</span> : null}
          </div>

          {timelineRows.length > 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={handleToggleAllTimeline} className="shrink-0 px-3 text-xs">
              {allDisplayedTimelineOpen ? '전체 접기' : '전체 펼치기'}
            </Button>
          ) : null}
        </CardHeader>

        {timelineRows.length === 0 ? (
          <CardContent className="px-4 py-5 text-center text-xs text-muted-foreground">예정된 미래 할부 회차가 없어요.</CardContent>
        ) : (
          <div>
            <div className="divide-y divide-border">
              {displayedTimelineRows.map((row) => {
                const isOpen = openTimelineYms.has(row.yearMonth);
                const isCurrentMonth = row.yearMonth === currentYmString;

                return (
                  <div key={row.yearMonth}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleTimelineMonth(row.yearMonth)}
                      className={cn(
                        'flex w-full cursor-pointer items-center justify-between gap-3 px-list-x py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 md:px-4',
                        isOpen ? 'border-l-2 border-l-primary bg-primary-tint/55' : 'border-l-2 border-l-transparent bg-muted/40 hover:bg-muted/65'
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="text-sm font-bold text-foreground tabular-nums">{row.yearMonth}</span>
                        <Badge variant="count" className="tabular-nums">
                          {row.entries.length}건
                        </Badge>
                      </span>

                      <span className="flex shrink-0 items-center gap-1.5">
                        <span className={cn('text-sm font-extrabold tabular-nums md:text-base', isOpen || isCurrentMonth ? 'text-primary' : 'text-foreground')}>{formatWon(row.total)}</span>
                        <ChevronDown className={cn('size-4 text-muted-foreground transition-transform duration-200', isOpen && 'rotate-180')} />
                      </span>
                    </button>

                    <div
                      aria-hidden={!isOpen}
                      className={cn(
                        'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
                        isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                      )}
                    >
                      <div className="min-h-0 overflow-hidden" inert={!isOpen || undefined}>
                        <div className="divide-y divide-border border-t border-border bg-card">
                        {row.entries.map(({ round, plan }) => {
                          const statusLabel = EXPENSE_PAYMENT_STATUS_LABELS[round.status];
                          return (
                            <button
                              key={round.id}
                              type="button"
                              onClick={() => onEditRound(plan, round)}
                              className="flex w-full cursor-pointer items-center justify-between gap-section-gap px-6 py-2 text-left transition-colors hover:bg-muted/35 md:px-7"
                            >
                              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span className="flex min-w-0 items-center gap-1.5">
                                  <span className="truncate text-xs font-medium text-foreground">{plan.merchant}</span>
                                  <Badge variant={round.roundLabel ? 'wine' : 'neutral'} size="sm" className="shrink-0 tabular-nums">
                                    {round.roundLabel ?? (
                                      <>
                                        {round.roundNumber}/{round.totalMonths}
                                        <span className="sr-only">회차</span>
                                      </>
                                    )}
                                  </Badge>
                                </span>

                                {plan.memo ? <span className="min-w-0 truncate text-[11px] leading-snug text-muted-foreground">{plan.memo}</span> : null}
                              </span>

                              <span className="flex shrink-0 items-center gap-1.5">
                                <span className="text-xs font-semibold text-foreground tabular-nums">{formatWon(Number(round.amount) || 0)}</span>
                                <PaymentStatusChip tone={STATUS_CHIP_TONE[statusLabel]} label={statusLabel} className="size-5 [&_svg]:size-3" />
                                <ChevronRight aria-hidden="true" className="size-3 text-muted-foreground/60" />
                              </span>
                            </button>
                          );
                        })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {hiddenTimelineCount > 0 ? (
              <div className="border-t border-border bg-muted/15 p-1.5">
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowAllTimelineMonths((prev) => !prev)} className="w-full justify-center text-xs text-muted-foreground">
                  {showAllTimelineMonths ? '최근 4개월만 보기' : `나머지 ${hiddenTimelineCount}개월 더보기`}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </Card>

      {/* Installment List Section: Tabs + Filters + Single Unified Card */}
      <section aria-label="할부 내역 및 필터" className="flex flex-col gap-section-gap pt-1">
        <Tabs variant="segment" value={activeTab} onValueChange={(value) => setActiveTab(value as typeof activeTab)}>
          <TabsList aria-label="할부 상태 탭" indicatorClassName="rounded-lg shadow-sm" className="grid min-h-0 grid-cols-2 gap-0 rounded-xl bg-muted p-1">
            {TAB_ITEMS.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <TabsTrigger
                  key={tab.key}
                  value={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className="flex min-h-control-md items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold text-muted-foreground hover:text-foreground data-[state=active]:text-primary data-[state=active]:shadow-sm md:text-sm"
                >
                  <span className="truncate">{tab.label}</span>
                  <span
                    className={cn(
                      'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold tabular-nums',
                      active ? 'bg-primary text-primary-foreground' : 'bg-background/80 text-muted-foreground'
                    )}
                  >
                    {countByTab[tab.key]}
                  </span>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>

        <SearchFilterToolbar
          ariaLabel="할부 검색 및 필터"
          search={<SearchInput size="md" value={searchQuery} onValueChange={setSearchQuery} placeholder="내역 검색" aria-label="내역 검색" wrapperClassName="min-w-0 flex-1" />}
          mobileAction={
            <button
              type="button"
              aria-label={detailFilterCount > 0 ? `상세 검색 ${detailFilterCount}개 선택됨` : '상세 검색'}
              onClick={() => setMobileFilterOpen(true)}
              className={cn(
                'inline-flex min-h-control-md shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-xs transition-colors md:hidden',
                detailFilterCount > 0 ? 'border-primary bg-primary-tint font-bold text-primary' : 'border-border bg-card font-semibold text-foreground hover:bg-muted/40'
              )}
            >
              <SlidersHorizontal className="size-4 shrink-0" />
              <span className="hidden min-[360px]:inline">상세 검색</span>
              {detailFilterCount > 0 ? (
                <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-extrabold text-primary-foreground tabular-nums">
                  {detailFilterCount}
                </span>
              ) : null}
            </button>
          }
          filters={
            <>
              {isCompletedTab ? (
                <div className="flex shrink-0 items-center gap-1.5">
                  <div className="w-[152px]">
                    <DatePicker
                      value={startDate}
                      onChange={handleStartDateChange}
                      minDate={startDateMin}
                      maxDate={endDate ?? undefined}
                      presets={[]}
                      placeholder="완료 시작일"
                      aria-label="완료 시작일"
                      sheetTitle="완료 시작일 선택"
                      className="h-control-md min-h-control-md py-1.5 text-xs"
                    />
                  </div>
                  <span className="shrink-0 text-xs font-medium text-muted-foreground">~</span>
                  <div className="w-[152px]">
                    <DatePicker
                      value={endDate}
                      onChange={handleEndDateChange}
                      minDate={startDate ?? undefined}
                      maxDate={endDateMax}
                      presets={['today']}
                      placeholder="완료 종료일"
                      aria-label="완료 종료일"
                      sheetTitle="완료 종료일 선택"
                      className="h-control-md min-h-control-md py-1.5 text-xs"
                    />
                  </div>
                </div>
              ) : null}
              <FilterMultiSelect label="결제 수단" options={cardOptions} selected={selectedCards} onChange={setSelectedCards} renderOption={renderMethodOption} />
              {hasActiveFilters ? <FilterResetButton onClick={handleResetFilters} /> : null}
            </>
          }
        />

        {isCompletedTab && hasCompletedDateRangeValue ? (
          <div className="flex items-center justify-between gap-2 md:hidden">
            <button
              type="button"
              onClick={() => setMobileFilterOpen(true)}
              className="inline-flex min-h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[11px] font-semibold text-foreground transition-colors hover:bg-muted/40"
            >
              <CalendarRange className="size-3.5 shrink-0 text-primary" />
              <span className="truncate tabular-nums">완료 기간 · {formatDateRangeLabel(completedDateRange)}</span>
            </button>
          </div>
        ) : null}
      </section>

      {/* Installment Plan Single Unified Card */}
      <Card role="region" padding="none" className="gap-0 overflow-hidden" aria-label={!isCompletedTab ? '진행 중인 할부 목록' : '완료 및 선결제 목록'}>
        <TransactionListHeader
          title="할부 내역"
          count={visiblePlans.length}
          trailing={
            visiblePlans.length > 0 ? (
              <Button type="button" variant="expense" size="sm" onClick={onAddExpense}>
                할부 지출 추가
              </Button>
            ) : undefined
          }
        />

        {visiblePlans.length === 0 ? (
          <CardContent className="p-0">
            <EmptyState
              icon={<CalendarRange className="size-5" />}
              title={!isCompletedTab ? (hasActiveFilters ? '조건에 맞는 진행 중인 할부가 없어요' : '진행 중인 할부 거래가 없어요') : '해당 기간에 완료된 할부 내역이 없어요'}
              description={
                !isCompletedTab
                  ? hasActiveFilters
                    ? '검색어나 결제 수단 필터를 바꾸거나 할부 지출 추가에서 등록할 수 있어요.'
                    : '할부 지출 추가에서 할부를 등록하면 여기에서 일정을 관리할 수 있어요.'
                  : '완료 기간을 넓혀 이전 완료 · 선결제 내역을 확인할 수 있어요.'
              }
              actions={
                <>
                  {hasActiveFilters ? (
                    <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
                      필터 초기화
                    </Button>
                  ) : null}
                  {!isCompletedTab ? (
                    <Button type="button" variant="expense" size="sm" onClick={onAddExpense}>
                      할부 지출 추가
                    </Button>
                  ) : null}
                </>
              }
            />
          </CardContent>
        ) : (
          <div className="divide-y divide-border">{visiblePlans.map(renderPlanCard)}</div>
        )}
      </Card>

      {/* Mobile Detail Filter Sheet */}
      <Sheet open={mobileFilterOpen} onOpenChange={setMobileFilterOpen}>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>상세 검색</SheetTitle>
            <SheetDescription>{isCompletedTab ? '완료 기간과 결제 수단으로 완료된 할부 목록을 좁혀 볼 수 있어요.' : '결제 수단을 선택해 진행 중인 할부 목록을 좁혀 볼 수 있어요.'}</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-5 py-4">
            {isCompletedTab ? (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold text-foreground">완료 기간</span>
                <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                  <DatePicker
                    value={startDate}
                    onChange={handleStartDateChange}
                    minDate={startDateMin}
                    maxDate={endDate ?? undefined}
                    presets={[]}
                    placeholder="완료 시작일"
                    aria-label="완료 시작일"
                    sheetTitle="완료 시작일 선택"
                    className="h-control-md min-h-control-md text-xs"
                  />
                  <DatePicker
                    value={endDate}
                    onChange={handleEndDateChange}
                    minDate={startDate ?? undefined}
                    maxDate={endDateMax}
                    presets={['today']}
                    placeholder="완료 종료일"
                    aria-label="완료 종료일"
                    sheetTitle="완료 종료일 선택"
                    className="h-control-md min-h-control-md text-xs"
                  />
                </div>
              </div>
            ) : null}

            <FilterChipGroup label="결제 수단" mode="multi" options={cardOptions} selected={selectedCards} onChange={setSelectedCards} renderOption={renderMethodOption} />
          </SheetBody>
          <SheetFooter className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" size="lg" onClick={handleResetDetailFilters}>
              초기화
            </Button>
            <Button type="button" variant="primary" size="lg" onClick={() => setMobileFilterOpen(false)}>
              적용
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Prepay Installment Dialog */}
      {activePrepayPlan && activePrepaySummary ? (
        <PrepayInstallmentDialog
          key={`${activePrepayPlan.id}-${prepayState.nonce}`}
          open={prepayState.open}
          onOpenChange={(open) => setPrepayState((prev) => ({ ...prev, open }))}
          plan={activePrepayPlan}
          proposedPrincipal={prepayState.proposedPrincipal}
          remainingRegularRounds={activePrepaySummary.remainingRegularRounds}
          defaultPeriod={currentPeriod}
          isPending={isPrepayPending}
          onConfirm={(payload) => void handleConfirmPrepaySubmit(payload)}
        />
      ) : null}
    </AppShell>
  );
};
