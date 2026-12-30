'use client';

import { CATEGORY_NATURE_LABELS, EXPENSE_PAYMENT_STATUS_LABELS, EXPENSE_PAYMENT_STATUS_OPTIONS, getKstDateParts, type ExpensePaymentStatusLabel } from '@repo/domain';
import {
  EmptyState,
  FilterChipGroup,
  FilterMultiSelect,
  FilterResetButton,
  PaymentStatusChip,
  type PaymentStatusChipTone,
  SearchFilterToolbar,
  SummaryHeroCard,
  TransactionListHeader,
  mergeFilterOptions,
  type PeriodCellStatus,
  type PeriodMonthValue
} from '@repo/ui-composition';
import { Badge, Button, Card, SearchInput, Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, Tooltip, TooltipContent, TooltipTrigger, cn } from '@repo/ui-core';
import { CalendarRange, ChevronDown, ChevronRight, HandCoins, Lock, Plus, Repeat, SlidersHorizontal, WalletCards } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { MemberAvatar, PaymentMethodIcon, shouldShowLedgerMember, type LedgerSummary, type PaymentMethodVisual } from '@/entities/ledger';
import { CategoryIconChip, getCategoryColorValue } from '@/features/ledger-budget';
import { LedgerMonthPicker } from '@/features/settlement-budget';
import { formatWon } from '@/shared/lib';
import type { ExpenseOccurrenceRecordDto, ExpensesMonthlyResponseDto, LedgerMemberProfileDto } from '@/shared/types';
import { AppShell } from '@/widgets/app-shell';

const formatCompactWon = (amount: number) => {
  const abs = Math.abs(amount);
  if (abs >= 100_000_000) return `${(abs / 100_000_000).toFixed(abs % 100_000_000 === 0 ? 0 : 1)}억`;
  if (abs >= 10_000) return `${(abs / 10_000).toFixed(abs % 10_000 === 0 ? 0 : 1)}만`;
  return formatWon(abs);
};

type ExpenseKind = 'regular' | 'fixed' | 'installment';

const EXPENSE_KIND_LABELS: Record<ExpenseKind, string> = {
  regular: '일반',
  installment: '할부',
  fixed: '고정'
};

const KIND_FILTER_OPTIONS = ['일반', '할부', '고정'] as const;

const STATUS_CHIP_TONE: Record<ExpensePaymentStatusLabel, PaymentStatusChipTone> = {
  '납부 준비': 'action',
  '납부 대기': 'waiting',
  '납부 완료': 'done'
};

const renderExpenseStatus = (statusLabel: ExpensePaymentStatusLabel) => <PaymentStatusChip tone={STATUS_CHIP_TONE[statusLabel]} label={statusLabel} />;

type ExpenseRowViewModel = {
  record: ExpenseOccurrenceRecordDto;
  kind: ExpenseKind;
  dateLabel: string;
  categories: string[];
  savingLivingAmount: number;
  installmentLabel?: string;
  paymentMethodKey: string;
  paymentMethodLabel: string;
  userMemberId: string;
  userName: string;
  statusLabel: ExpensePaymentStatusLabel;
  actualPaidAmount: number;
  livingAmount: number;
  uncollectedAmount: number;
  recoveryTargetTotal: number;
  approvedForMonth: number;
  monthlyDiscount: number;
  beforeDiscountAmount: number;
};

const renderExpenseAmount = ({ record, livingAmount, recoveryTargetTotal, monthlyDiscount }: ExpenseRowViewModel, muted = false) => {
  const cardPoints = Number(record.cardPoints ?? 0);
  const benefitParts: string[] = [];
  if (monthlyDiscount > 0) benefitParts.push(`할인 ${formatWon(monthlyDiscount)}`);
  if (Number.isFinite(cardPoints) && cardPoints > 0) benefitParts.push(`적립 ${cardPoints.toLocaleString('ko-KR')}P`);

  return (
    <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
      <span className={cn('text-sm font-extrabold', muted ? 'text-expense/70' : 'text-expense')}>{formatWon(livingAmount)}</span>
      {benefitParts.length > 0 || recoveryTargetTotal > 0 ? (
        <div className="flex flex-col items-end text-[11px] font-medium leading-tight text-muted-foreground">
          {benefitParts.length > 0 ? <span className="whitespace-nowrap">{benefitParts.join(' · ')}</span> : null}
          {recoveryTargetTotal > 0 ? <span className="whitespace-nowrap">회수 {formatWon(recoveryTargetTotal)}</span> : null}
        </div>
      ) : null}
    </div>
  );
};

const formatDateLabel = (date: string) => (date.length >= 10 ? `${date.slice(5, 7)}.${date.slice(8, 10)}` : '—');

const renderInstallmentBadge = (installmentLabel?: string) =>
  installmentLabel ? (
    <Badge variant="wine" className="shrink-0 tabular-nums" aria-label={installmentLabel === '선결제' ? '할부 선결제' : `할부 ${installmentLabel}회차`}>
      {installmentLabel}
    </Badge>
  ) : null;

export type ExpensesViewProps = {
  data: ExpensesMonthlyResponseDto;
  memberProfiles: readonly LedgerMemberProfileDto[];
  periodMonth: PeriodMonthValue;
  onChangePeriodMonth: (next: PeriodMonthValue) => void;
  getMonthCellStatus?: (target: { year: number; month?: number }) => PeriodCellStatus | undefined;
  ledgers: readonly LedgerSummary[];
  activeLedgerId: string;
  onLedgerChange: (ledgerId: string) => void;
  onAddExpense: () => void;
  onEditExpense: (record: ExpenseOccurrenceRecordDto) => void;
  fixedExpenseCount?: number;
  fixedExpenseTotal?: number;
  highlightedExpenseId?: string | null;
  overlays?: ReactNode;
};

/** 월별 지출 요약, 3종 관리 이동 카드, 다중 필터 및 지출 목록을 렌더링한다. */
const UpcomingAccordion = ({ open, children }: { open: boolean; children: ReactNode }) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const prevOpenRef = useRef(open);
  const [initialStyle] = useState(() => ({ height: open ? 'auto' : '0px' }));

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    if (prevOpenRef.current === open) return;
    prevOpenRef.current = open;

    if (open) {
      outer.style.height = '0px';
      void outer.offsetHeight;
      const targetHeight = `${inner.scrollHeight}px`;
      const raf = requestAnimationFrame(() => {
        outer.style.height = targetHeight;
      });
      return () => cancelAnimationFrame(raf);
    }

    outer.style.height = `${inner.scrollHeight}px`;
    void outer.offsetHeight;
    const raf = requestAnimationFrame(() => {
      outer.style.height = '0px';
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  return (
    <div
      ref={outerRef}
      aria-hidden={!open}
      style={initialStyle}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === 'height' && open && outerRef.current) {
          outerRef.current.style.height = 'auto';
        }
      }}
      className={cn('overflow-hidden transition-[height,opacity] duration-200 ease-out motion-reduce:transition-none', open ? 'opacity-100' : 'opacity-0')}
    >
      <div ref={innerRef} inert={!open || undefined}>
        {children}
      </div>
    </div>
  );
};

export const ExpensesView = ({
  data,
  memberProfiles,
  periodMonth,
  onChangePeriodMonth,
  getMonthCellStatus,
  ledgers,
  activeLedgerId,
  onLedgerChange,
  onAddExpense,
  onEditExpense,
  fixedExpenseCount,
  fixedExpenseTotal = 0,
  highlightedExpenseId,
  overlays
}: ExpensesViewProps) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKinds, setSelectedKinds] = useState<Set<string>>(() => new Set());
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(() => new Set());
  const [selectedMethods, setSelectedMethods] = useState<Set<string>>(() => new Set());
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(() => new Set());
  const [selectedStatuses, setSelectedStatuses] = useState<Set<string>>(() => new Set());
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [upcomingExpanded, setUpcomingExpanded] = useState(false);

  const categoryById = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const categoryByName = useMemo(() => new Map(data.categories.map((c) => [c.name, c])), [data.categories]);
  const cardById = useMemo(() => new Map(data.cards.map((c) => [c.id, c])), [data.cards]);
  const accountById = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts]);
  const memberById = useMemo(() => new Map(memberProfiles.map((m) => [m.id, m])), [memberProfiles]);

  const rows = useMemo<ExpenseRowViewModel[]>(() => {
    const viewedMonthPrefix = `${periodMonth.year}-${String(periodMonth.month).padStart(2, '0')}`;
    const seenApprovalExpenseIds = new Set<string>();
    return data.expenses.map((record) => {
      const isInstallment = record.installmentNo !== null;
      const isInstallmentPayoff = typeof record.installmentTotalCount === 'number' && record.installmentTotalCount >= 2 && record.installmentNo === null;
      const kind: ExpenseKind = isInstallment || isInstallmentPayoff ? 'installment' : record.sourceKind === 'recurring' ? 'fixed' : 'regular';
      const installmentLabel = isInstallmentPayoff ? '선결제' : isInstallment && record.installmentTotalCount ? `${record.installmentNo}/${record.installmentTotalCount}` : undefined;
      const categoryItems = record.splits.map((s) => categoryById.get(s.categoryId)).filter((c): c is NonNullable<typeof c> => Boolean(c));
      const categoryNames = Array.from(new Set(categoryItems.map((c) => c.name)));
      const card = record.cardId ? cardById.get(record.cardId) : undefined;
      const asset = record.assetId ? accountById.get(record.assetId) : undefined;
      const isPrivateAsset = !card && Boolean(record.assetId) && !asset;
      const paymentMethodKey = card ? `card:${card.id}` : asset ? `account:${asset.id}` : isPrivateAsset ? 'private-asset' : 'unknown';
      const paymentMethodLabel = card ? card.displayName : asset ? asset.name : isPrivateAsset ? '비공개 자산' : '결제 수단';
      const userName = memberById.get(record.userMemberId)?.name ?? '구성원';
      const statusLabel = EXPENSE_PAYMENT_STATUS_LABELS[record.status];

      const approved = Number(record.approvedAmount) || 0;
      const totalDiscount = Number(record.cardDiscount) || 0;
      const months = Math.max(2, record.installmentTotalCount ?? 3);
      const round = record.installmentNo ?? 1;
      const splitDiscount = record.splits.reduce((sum, split) => sum + (Number(split.discountAmount) || 0), 0);
      const monthlyDiscount = record.splits.length > 0 ? splitDiscount : isInstallment ? Math.floor(totalDiscount / months) + (round === 1 ? totalDiscount % months : 0) : totalDiscount;
      const payable = Number(record.payableAmount) || 0;
      const recoveryTargetTotal = record.recoveries.reduce((sum, rec) => sum + (Number(rec.targetAmount) || 0), 0);
      const uncollectedAmount = record.recoveries.reduce((sum, rec) => sum + Math.max(0, (Number(rec.targetAmount) || 0) - (Number(rec.receivedAmount) || 0)), 0);
      const livingAmount = payable - recoveryTargetTotal;
      const rawSavingSplitTotal = record.splits.reduce((sum, split) => {
        if (!categoryById.get(split.categoryId)?.isSavings) return sum;
        const splitNet = (Number(split.grossAmount) || 0) - (Number(split.discountAmount) || 0) + (Number(split.feeAmount) || 0);
        return sum + splitNet;
      }, 0);
      const savingLivingAmount =
        livingAmount <= 0 || rawSavingSplitTotal <= 0
          ? 0
          : recoveryTargetTotal > 0 && payable > 0
            ? Math.min(livingAmount, Math.round((rawSavingSplitTotal * livingAmount) / payable))
            : Math.min(livingAmount, rawSavingSplitTotal);
      const isApprovalMonth = record.transactionDate.startsWith(viewedMonthPrefix);
      const countApprovedOnce =
        !isInstallment && !isInstallmentPayoff
          ? true
          : isApprovalMonth && !seenApprovalExpenseIds.has(record.expenseId)
            ? (seenApprovalExpenseIds.add(record.expenseId), true)
            : false;

      return {
        record,
        kind,
        dateLabel: formatDateLabel(record.transactionDate),
        categories: categoryNames.length > 0 ? categoryNames : ['기타'],
        savingLivingAmount,
        installmentLabel,
        paymentMethodKey,
        paymentMethodLabel,
        userMemberId: record.userMemberId,
        userName,
        statusLabel,
        actualPaidAmount: payable,
        livingAmount,
        uncollectedAmount,
        recoveryTargetTotal,
        approvedForMonth: countApprovedOnce ? approved : 0,
        monthlyDiscount,
        beforeDiscountAmount: payable + monthlyDiscount
      };
    });
  }, [data.expenses, periodMonth.year, periodMonth.month, categoryById, cardById, accountById, memberById]);

  const prepareCount = rows.filter((item) => item.record.status === 'needs_preparation').length;
  const totalUncollected = rows.reduce((sum, item) => sum + item.uncollectedAmount, 0);

  const categoryOptions = useMemo(
    () =>
      mergeFilterOptions(
        data.categories.filter((c) => c.status === 'active').map((c) => c.name),
        rows.flatMap((item) => item.categories)
      ),
    [data.categories, rows]
  );

  const methodMetaByKey = useMemo(() => {
    const map = new Map<string, { label: string; ownerMemberId?: string; visual?: PaymentMethodVisual }>();
    for (const card of data.cards) {
      map.set(`card:${card.id}`, {
        label: card.displayName,
        ownerMemberId: card.ownerMemberId,
        visual: {
          kind: 'card',
          issuer: card.issuer,
          plateColor: card.plateColor ?? null,
          plateOrientation: card.plateOrientation ?? 'vertical'
        }
      });
    }
    for (const account of data.accounts) {
      map.set(`account:${account.id}`, {
        label: account.name,
        ownerMemberId: account.ownerMemberId,
        visual: { kind: account.subtype === 'cash' ? 'cash' : 'account', assetKind: account.kind }
      });
    }
    return map;
  }, [data.cards, data.accounts]);

  const methodOptions = useMemo(() => {
    const base = [
      ...data.cards.filter((c) => c.status === 'active').map((c) => `card:${c.id}`),
      ...data.accounts.filter((a) => a.status === 'active').map((a) => `account:${a.id}`)
    ];
    return mergeFilterOptions(
      base,
      rows.map((item) => item.paymentMethodKey)
    );
  }, [data.cards, data.accounts, rows]);

  const duplicateMethodLabels = useMemo(() => {
    const counts = new Map<string, number>();
    for (const key of methodOptions) {
      const label = methodMetaByKey.get(key)?.label ?? (key === 'private-asset' ? '비공개 자산' : key === 'unknown' ? '결제 수단' : key);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const dups = new Set<string>();
    for (const [label, count] of counts) {
      if (count > 1) dups.add(label);
    }
    return dups;
  }, [methodOptions, methodMetaByKey]);

  const userOptions = useMemo(
    () =>
      mergeFilterOptions(
        data.members.map((m) => memberById.get(m.id)?.name ?? '').filter(Boolean),
        rows.map((item) => item.userName)
      ),
    [data.members, memberById, rows]
  );

  const selectedFilterCount = selectedKinds.size + selectedCategories.size + selectedMethods.size + selectedUsers.size + selectedStatuses.size;
  const hasActiveFilters = searchQuery.trim().length > 0 || selectedFilterCount > 0;

  const renderCategoryChip = (categoryName: string, size: 'xs' | 'sm' = 'xs'): ReactNode => {
    const meta = categoryByName.get(categoryName);
    const colorValue = meta ? getCategoryColorValue(meta.color) : undefined;
    return (
      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
        <CategoryIconChip name={categoryName} iconKey={meta?.iconKey} color={colorValue} size={size} />
        <span className="truncate">{categoryName}</span>
      </span>
    );
  };

  const renderCategoryOption = (option: string): ReactNode => renderCategoryChip(option, 'xs');

  const renderCategoryIconStack = (categories: readonly string[]): ReactNode => {
    const visible = categories.slice(0, 3);
    const extraCount = categories.length - visible.length;
    const label = categories.join(', ');
    return (
      <Tooltip delayDuration={120}>
        <TooltipTrigger asChild onClick={(event) => event.stopPropagation()}>
          <span role="img" aria-label={label} className="inline-flex shrink-0 items-center">
            <span className="flex items-center -space-x-1.5">
              {visible.map((categoryName) => {
                const meta = categoryByName.get(categoryName);
                const colorValue = meta ? getCategoryColorValue(meta.color) : undefined;
                return <CategoryIconChip key={categoryName} name={categoryName} iconKey={meta?.iconKey} color={colorValue} className="ring-2 ring-card" />;
              })}
              {extraCount > 0 ? (
                <span
                  aria-hidden="true"
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-bold text-muted-foreground ring-2 ring-card tabular-nums"
                >
                  +{extraCount}
                </span>
              ) : null}
            </span>
            <span className="sr-only">{label}</span>
          </span>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    );
  };

  const renderUserOption = (option: string): ReactNode => {
    const member = memberProfiles.find((m) => m.name === option);
    return member ? <MemberAvatar ledgerId={activeLedgerId} memberId={member.id} size="xs" variant="compact" /> : <span>{option}</span>;
  };

  const renderMethodOption = (option: string): ReactNode => {
    if (option === 'private-asset') {
      return (
        <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-muted-foreground">
          <Lock aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="truncate">비공개 자산</span>
        </span>
      );
    }
    const meta = methodMetaByKey.get(option);
    const label = meta?.label ?? (option === 'unknown' ? '결제 수단' : option);
    const showOwner = duplicateMethodLabels.has(label) && Boolean(meta?.ownerMemberId);
    return (
      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
        {meta?.visual ? <PaymentMethodIcon kind={meta.visual.kind} assetKind={meta.visual.assetKind} issuer={meta.visual.issuer} label={label} plateColor={meta.visual.plateColor} plateOrientation={meta.visual.plateOrientation} /> : null}
        <span className="truncate">{label}</span>
        {showOwner && meta?.ownerMemberId ? <MemberAvatar ledgerId={activeLedgerId} memberId={meta.ownerMemberId} size="xs" variant="avatar" /> : null}
      </span>
    );
  };

  const renderStatusOption = (option: string): ReactNode => {
    const tone = STATUS_CHIP_TONE[option as ExpensePaymentStatusLabel];
    return (
      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
        {tone ? <PaymentStatusChip tone={tone} label={option} decorative /> : null}
        <span className="truncate">{option}</span>
      </span>
    );
  };

  const activeMemberIds = useMemo(() => (memberProfiles.length > 0 ? memberProfiles : data.members).map((member) => member.id), [data.members, memberProfiles]);
  const showMemberColumn = memberProfiles.length > 1 || data.members.length > 1 || rows.some((item) => shouldShowLedgerMember(activeMemberIds, item.userMemberId));

  const filterGroups = [
    { key: 'kind', label: '구분', options: KIND_FILTER_OPTIONS, selected: selectedKinds, onChange: setSelectedKinds },
    { key: 'category', label: '지출 분류', options: categoryOptions, selected: selectedCategories, onChange: setSelectedCategories, renderOption: renderCategoryOption },
    { key: 'method', label: '결제 수단', options: methodOptions, selected: selectedMethods, onChange: setSelectedMethods, renderOption: renderMethodOption },
    ...(showMemberColumn ? [{ key: 'user' as const, label: '실사용자', options: userOptions, selected: selectedUsers, onChange: setSelectedUsers, renderOption: renderUserOption }] : []),
    { key: 'status', label: '납부 상태', options: EXPENSE_PAYMENT_STATUS_OPTIONS, selected: selectedStatuses, onChange: setSelectedStatuses, renderOption: renderStatusOption }
  ];

  const handleResetDetailFilters = () => {
    setSelectedKinds(new Set());
    setSelectedCategories(new Set());
    setSelectedMethods(new Set());
    setSelectedUsers(new Set());
    setSelectedStatuses(new Set());
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    handleResetDetailFilters();
  };

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows
      .filter((item) => {
        if (selectedKinds.size > 0 && !selectedKinds.has(EXPENSE_KIND_LABELS[item.kind])) return false;
        if (selectedCategories.size > 0 && !item.categories.some((cat) => selectedCategories.has(cat))) return false;
        if (selectedMethods.size > 0 && !selectedMethods.has(item.paymentMethodKey)) return false;
        if (selectedUsers.size > 0 && !selectedUsers.has(item.userName)) return false;
        if (selectedStatuses.size > 0 && !selectedStatuses.has(item.statusLabel)) return false;
        if (!q) return true;
        return [item.record.merchant, item.record.memo ?? ''].some((field) => field.toLowerCase().includes(q));
      })
      .sort((a, b) => b.record.transactionDate.localeCompare(a.record.transactionDate));
  }, [rows, selectedKinds, selectedCategories, selectedMethods, selectedUsers, selectedStatuses, searchQuery]);

  const todayKst = getKstDateParts();
  const todayKey = `${todayKst.year}-${String(todayKst.month).padStart(2, '0')}-${String(todayKst.day).padStart(2, '0')}`;
  const upcomingExpenses = useMemo(
    () => filteredExpenses.filter((item) => item.record.transactionDate > todayKey).sort((a, b) => a.record.transactionDate.localeCompare(b.record.transactionDate)),
    [filteredExpenses, todayKey]
  );
  const completedExpenses = useMemo(() => filteredExpenses.filter((item) => item.record.transactionDate <= todayKey), [filteredExpenses, todayKey]);
  const upcomingExpenseTotal = upcomingExpenses.reduce((sum, item) => sum + item.livingAmount, 0);
  const isUpcomingOpen = upcomingExpanded || hasActiveFilters || completedExpenses.length === 0;

  const livingExpenseTotal = filteredExpenses.reduce((sum, item) => sum + item.livingAmount, 0);
  const savingLivingTotal = filteredExpenses.reduce((sum, item) => sum + item.savingLivingAmount, 0);
  const consumptionLivingTotal = livingExpenseTotal - savingLivingTotal;
  const paidExpenseTotal = filteredExpenses.reduce((sum, item) => sum + item.actualPaidAmount, 0);
  const expenseDetails = filteredExpenses.reduce(
    (totals, item) => ({
      approved: totals.approved + item.approvedForMonth,
      beforeDiscount: totals.beforeDiscount + item.beforeDiscountAmount,
      discount: totals.discount + item.monthlyDiscount,
      recovery: totals.recovery + item.recoveryTargetTotal
    }),
    { approved: 0, beforeDiscount: 0, discount: 0, recovery: 0 }
  );

  const subNavCards = [
    {
      href: '/funds',
      label: '납부 관리',
      mobileValue: `준비 필요 ${prepareCount}건`,
      desktopValue: `준비 필요 ${prepareCount}건`,
      icon: WalletCards,
      cardClass: 'border-primary/20 bg-linear-to-b from-primary-tint/35 to-card hover:border-primary/45 hover:from-primary-tint/55',
      iconClass: 'bg-primary-tint text-primary ring-1 ring-inset ring-primary/15',
      valueClass: 'text-primary',
      chevronClass: 'group-hover:text-primary'
    },
    {
      href: '/installments',
      label: '할부 현황',
      mobileValue: `진행중 ${data.activeInstallmentCount}건`,
      desktopValue: `진행중 ${data.activeInstallmentCount}건`,
      icon: CalendarRange,
      cardClass: 'border-border/80 bg-linear-to-b from-muted/35 to-card hover:border-border-strong hover:from-muted/55',
      iconClass: 'bg-muted text-foreground ring-1 ring-inset ring-border/70',
      valueClass: 'text-muted-foreground',
      chevronClass: 'group-hover:text-foreground'
    },
    {
      href: '/expenses/fixed',
      label: '고정 지출',
      mobileValue: fixedExpenseCount == null ? '반복 설정' : fixedExpenseCount === 0 ? '0건' : `${fixedExpenseCount}건(${formatCompactWon(fixedExpenseTotal)})`,
      desktopValue: fixedExpenseCount == null ? '반복 지출 설정' : fixedExpenseCount === 0 ? '등록 없음' : `${fixedExpenseCount}건(${formatWon(fixedExpenseTotal)})`,
      icon: Repeat,
      cardClass: 'border-warning/25 bg-linear-to-b from-warning-tint/35 to-card hover:border-warning/50 hover:from-warning-tint/55',
      iconClass: 'bg-warning-tint text-warning ring-1 ring-inset ring-warning/20',
      valueClass: 'text-warning',
      chevronClass: 'group-hover:text-warning'
    }
  ] as const;

  return (
    <AppShell
      activeNav="expenses"
      title="지출 내역"
      ledgers={ledgers}
      ledgerId={activeLedgerId}
      onLedgerChange={onLedgerChange}
      periodControl={<LedgerMonthPicker value={periodMonth} onChange={onChangePeriodMonth} getCellStatus={getMonthCellStatus} />}
      overlays={overlays}
    >
      <SummaryHeroCard
        variant="hero-expense"
        aria-label={hasActiveFilters ? '검색 결과 지출 요약' : '월별 지출 요약'}
        title="생활비 지출 합계"
        action={
          hasActiveFilters ? <span className="rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-3 py-0.5 text-[11px] font-semibold text-hero-foreground">검색 결과</span> : null
        }
        helpLabel="생활비 지출 안내"
        helpText="지출 금액은 실결제액에서 회수 대상액을 뺀 값이에요. 아직 받지 못한 금액도 회수 대상액에 포함돼요."
        value={filteredExpenses.length ? formatWon(livingExpenseTotal) : '—'}
        subContent={
          filteredExpenses.length && savingLivingTotal > 0 ? (
            <p className="text-xs text-hero-foreground/85 tabular-nums">
              {CATEGORY_NATURE_LABELS.consumption} {formatWon(consumptionLivingTotal)} · {CATEGORY_NATURE_LABELS.saving_investment} {formatWon(savingLivingTotal)}
            </p>
          ) : null
        }
        mobileSummary={[
          { label: '실결제 합계', value: filteredExpenses.length ? formatWon(paidExpenseTotal) : '—' },
          { label: '총 받을 금액', value: filteredExpenses.length ? formatWon(expenseDetails.recovery) : '—' }
        ]}
        groups={[
          {
            key: 'payment-approved',
            items: [
              {
                label: '결제 금액',
                value: filteredExpenses.length ? formatWon(expenseDetails.beforeDiscount) : '—',
                helpLabel: '결제 금액 안내',
                helpText: '일시불과 이번 달 할부금을 할인 전 기준으로 합산해요. 할부 이자·수수료도 포함돼요.'
              },
              {
                label: '승인 금액',
                value: filteredExpenses.length ? formatWon(expenseDetails.approved) : '—',
                helpLabel: '할부 금액 안내',
                helpText: filteredExpenses.some((item) => item.kind === 'installment') ? '할부는 승인된 달에만 전체 금액을 합산해요.' : undefined
              }
            ]
          },
          {
            key: 'discount-recovery',
            items: [
              { label: '할인 금액', value: filteredExpenses.length ? formatWon(expenseDetails.discount) : '—' },
              { label: '총 받을 금액', value: filteredExpenses.length ? formatWon(expenseDetails.recovery) : '—', hideOnMobileDetails: true }
            ]
          },
          {
            key: 'actual-paid',
            hideOnMobileDetails: true,
            items: [{ label: '실결제 합계', value: filteredExpenses.length ? formatWon(paidExpenseTotal) : '—' }]
          }
        ]}
      />

      {/* 상단 지출 관리 이동 카드: 모바일 핵심 3종 + 1/N 얇은 1줄, PC 4열 1줄 */}
      <section aria-label="지출 세부 관리 이동" className="flex flex-col gap-2 md:gap-3 lg:grid lg:grid-cols-4">
        <div className="grid grid-cols-3 gap-2 md:gap-3 lg:contents">
          {subNavCards.map((item) => {
            const NavIcon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'group flex min-w-0 flex-col justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary md:flex-row md:items-center md:gap-2.5 md:p-3.5',
                  item.cardClass
                )}
              >
                <div className="flex w-full items-center justify-between gap-1 md:hidden">
                  <span className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-lg', item.iconClass)}>
                    <NavIcon className="size-3.5" />
                  </span>
                  <ChevronRight className={cn('size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5', item.chevronClass)} />
                </div>

                <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:gap-3">
                  <span className={cn('hidden size-9 shrink-0 items-center justify-center rounded-lg md:inline-flex', item.iconClass)}>
                    <NavIcon className="size-4" />
                  </span>
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <span className="truncate text-xs font-bold text-foreground md:text-sm">{item.label}</span>
                    <span className={cn('text-[11px] font-semibold leading-snug break-keep tabular-nums md:hidden', item.valueClass)}>{item.mobileValue}</span>
                    <span className={cn('hidden truncate text-xs font-semibold tabular-nums md:inline', item.valueClass)}>{item.desktopValue}</span>
                  </div>
                </div>

                <ChevronRight className={cn('hidden size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 md:block', item.chevronClass)} />
              </Link>
            );
          })}
        </div>

        <Link
          href="/receivables"
          className="group flex min-w-0 items-center justify-between gap-2.5 rounded-xl border border-positive/20 bg-linear-to-b from-positive-tint/35 to-card px-3 py-2 text-left transition-colors hover:border-positive/45 hover:from-positive-tint/55 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary lg:p-3.5"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:gap-3">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-positive-tint text-positive ring-1 ring-inset ring-positive/15 lg:size-9">
              <HandCoins className="size-3.5 lg:size-4" />
            </span>
            <div className="flex min-w-0 flex-1 items-center justify-between gap-2 lg:flex-col lg:items-start lg:gap-0.5">
              <span className="truncate text-xs font-bold text-foreground md:text-sm">1/N 정산</span>
              <span className="shrink-0 text-[11px] font-semibold text-positive tabular-nums md:text-xs">미회수 {formatWon(totalUncollected)}</span>
            </div>
          </div>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-positive" />
        </Link>
      </section>

      <SearchFilterToolbar
        ariaLabel="검색 및 상세 검색"
        search={<SearchInput size="md" value={searchQuery} onValueChange={setSearchQuery} placeholder="내역 검색" aria-label="내역 검색" wrapperClassName="min-w-0 flex-1" />}
        mobileAction={
          <button
            type="button"
            aria-label={selectedFilterCount > 0 ? `상세 검색 ${selectedFilterCount}개 선택됨` : '상세 검색'}
            onClick={() => setMobileFilterOpen(true)}
            className={cn(
              'inline-flex min-h-control-md shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-xs transition-colors md:hidden',
              selectedFilterCount > 0 ? 'border-primary bg-primary-tint font-bold text-primary' : 'border-border bg-card font-semibold text-foreground hover:bg-muted/40'
            )}
          >
            <SlidersHorizontal className="size-4 shrink-0" />
            <span className="hidden min-[360px]:inline">상세 검색</span>
            {selectedFilterCount > 0 ? (
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-extrabold text-primary-foreground tabular-nums">
                {selectedFilterCount}
              </span>
            ) : null}
          </button>
        }
        filters={
          <>
            {filterGroups.map((group) => (
              <FilterMultiSelect
                key={group.key}
                label={group.label}
                options={group.options}
                selected={group.selected}
                onChange={group.onChange}
                renderOption={'renderOption' in group ? group.renderOption : undefined}
              />
            ))}
            {hasActiveFilters ? <FilterResetButton onClick={handleResetFilters} /> : null}
          </>
        }
      />

      <Card padding="none" className="gap-0 overflow-hidden" aria-label="지출 목록">
        <TransactionListHeader
          title="지출 목록"
          count={filteredExpenses.length}
          trailing={
            <Button variant="expense" size="sm" onClick={onAddExpense}>
              <Plus className="size-4" /> 추가
            </Button>
          }
        />

        {filteredExpenses.length === 0 ? (
          <EmptyState
            description={rows.length === 0 ? '이번 달 지출 내역이 없어요. 지출을 추가하거나 꿀이에게 카드 내역을 첨부해 보세요.' : '조건에 맞는 지출 내역이 없어요.'}
            actions={
              rows.length === 0 ? undefined : (
                <Button variant="outline" size="md" onClick={handleResetFilters}>
                  필터 초기화
                </Button>
              )
            }
            className="p-6 md:py-10"
          />
        ) : (
          <>
            {/* Mobile Date-Grouped Rows (< 768px) */}
            <div className="md:hidden">
              {upcomingExpenses.length > 0 ? (
                <section aria-label="남은 예정 지출" className={cn(completedExpenses.length > 0 && 'border-b-2 border-border-strong/45')}>
                  <button
                    type="button"
                    aria-expanded={isUpcomingOpen}
                    onClick={() => setUpcomingExpanded((prev) => !prev)}
                    className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 border-b border-border/70 bg-muted/35 px-list-x py-2.5 text-left transition-colors hover:bg-muted/55 focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Badge variant="neutral" size="sm">
                        예정
                      </Badge>
                      <span className="truncate text-xs font-bold text-foreground/80">남은 예정 지출</span>
                      <span className="text-xs font-semibold text-muted-foreground tabular-nums">{upcomingExpenses.length}건</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-extrabold text-expense/75 tabular-nums">{formatWon(upcomingExpenseTotal)}</span>
                      <ChevronDown aria-hidden="true" className={cn('size-4 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none', isUpcomingOpen && 'rotate-180')} />
                    </div>
                  </button>

                  <UpcomingAccordion open={isUpcomingOpen}>
                      {Array.from(
                        upcomingExpenses.reduce((groups, item) => {
                          const list = groups.get(item.dateLabel) ?? [];
                          list.push(item);
                          groups.set(item.dateLabel, list);
                          return groups;
                        }, new Map<string, ExpenseRowViewModel[]>())
                      ).map(([dateLabel, dateItems]) => (
                        <section key={`upcoming-${dateLabel}`} aria-label={`${dateLabel} 예정 지출 내역`} className="border-t border-border/70 first:border-t-0">
                          <div className="border-b border-border/50 bg-muted/45 px-list-x py-1.5 text-xs font-semibold text-muted-foreground tabular-nums">{dateLabel} 예정</div>
                          <div className="divide-y divide-border/70">
                            {dateItems.map((item) => (
                              <button
                                key={item.record.id}
                                type="button"
                                onClick={() => onEditExpense(item.record)}
                                data-highlighted={item.record.id === highlightedExpenseId || undefined}
                                className={cn(
                                  'flex min-h-21 w-full cursor-pointer items-center gap-3 px-list-x py-list-y text-left transition-colors duration-500 hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-primary',
                                  item.record.id === highlightedExpenseId ? 'bg-primary-tint/70 ring-1 ring-inset ring-primary/25' : 'bg-muted/20'
                                )}
                              >
                                <span className="opacity-75">{renderCategoryIconStack(item.categories)}</span>
                                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <span className="truncate text-sm font-semibold text-foreground/70">{item.record.merchant}</span>
                                    <Badge variant="neutral" size="sm" className="shrink-0">
                                      예정
                                    </Badge>
                                    {renderInstallmentBadge(item.installmentLabel)}
                                  </div>
                                  {item.record.memo ? <span className="truncate text-xs leading-snug text-muted-foreground/85">{item.record.memo}</span> : null}
                                  <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] font-medium leading-tight text-muted-foreground/85">
                                    {shouldShowLedgerMember(activeMemberIds, item.userMemberId) ? (
                                      <MemberAvatar ledgerId={activeLedgerId} memberId={item.userMemberId} size="xs" variant="avatar" />
                                    ) : item.paymentMethodKey === 'private-asset' ? (
                                      <Lock aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                                    ) : (() => {
                                      const visual = methodMetaByKey.get(item.paymentMethodKey)?.visual;
                                      return visual ? <PaymentMethodIcon kind={visual.kind} assetKind={visual.assetKind} issuer={visual.issuer} label={item.paymentMethodLabel} plateColor={visual.plateColor} plateOrientation={visual.plateOrientation} /> : null;
                                    })()}
                                    <span className="truncate">{item.paymentMethodLabel}</span>
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                  {renderExpenseAmount(item, true)}
                                  {renderExpenseStatus(item.statusLabel)}
                                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/50" />
                                </div>
                              </button>
                            ))}
                          </div>
                        </section>
                      ))}
                  </UpcomingAccordion>
                </section>
              ) : null}

              {Array.from(
                completedExpenses.reduce((groups, item) => {
                  const list = groups.get(item.dateLabel) ?? [];
                  list.push(item);
                  groups.set(item.dateLabel, list);
                  return groups;
                }, new Map<string, ExpenseRowViewModel[]>())
              ).map(([dateLabel, dateItems]) => (
                <section key={dateLabel} aria-label={`${dateLabel} 지출 내역`} className="border-t border-border-strong/60 first:border-t-0">
                  <div className="border-b border-border/60 bg-muted/70 px-list-x py-1.5 text-xs font-bold text-foreground/75 tabular-nums">{dateLabel}</div>
                  <div className="divide-y divide-border">
                    {dateItems.map((item) => (
                      <button
                        key={item.record.id}
                        type="button"
                        onClick={() => onEditExpense(item.record)}
                        data-highlighted={item.record.id === highlightedExpenseId || undefined}
                        className={cn(
                          'flex min-h-21 w-full cursor-pointer items-center gap-3 px-list-x py-list-y text-left transition-colors duration-500 hover:bg-muted/35 focus-visible:outline-2 focus-visible:outline-primary',
                          item.record.id === highlightedExpenseId && 'bg-primary-tint/70 ring-1 ring-inset ring-primary/25'
                        )}
                      >
                        {renderCategoryIconStack(item.categories)}
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-foreground">{item.record.merchant}</span>
                            {renderInstallmentBadge(item.installmentLabel)}
                          </div>
                          {item.record.memo ? <span className="truncate text-xs leading-snug text-muted-foreground">{item.record.memo}</span> : null}
                          <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] font-medium leading-tight text-muted-foreground">
                            {shouldShowLedgerMember(activeMemberIds, item.userMemberId) ? (
                              <MemberAvatar ledgerId={activeLedgerId} memberId={item.userMemberId} size="xs" variant="avatar" />
                            ) : (() => {
                              const visual = methodMetaByKey.get(item.paymentMethodKey)?.visual;
                              return visual ? <PaymentMethodIcon kind={visual.kind} assetKind={visual.assetKind} issuer={visual.issuer} label={item.paymentMethodLabel} plateColor={visual.plateColor} plateOrientation={visual.plateOrientation} /> : null;
                            })()}
                            <span className="truncate">{item.paymentMethodLabel}</span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {renderExpenseAmount(item)}
                          {renderExpenseStatus(item.statusLabel)}
                          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/60" />
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>

            {/* Tablet / PC Table (>= 768px) — 예정 지출과 결제 내역을 같은 thead 아래에 정렬 */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead className="bg-muted/30">
                  <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                    <th scope="col" className="w-14 px-2 py-3 text-center font-medium whitespace-nowrap lg:w-16">
                      날짜
                    </th>
                    <th scope="col" className="w-14 px-2 py-3 text-center font-medium whitespace-nowrap xl:w-28">
                      분류
                    </th>
                    <th scope="col" className="px-3 py-3 text-left font-medium">
                      내역
                    </th>
                    <th scope="col" className="w-32 px-3 py-3 text-left font-medium whitespace-nowrap lg:w-36 xl:w-44">
                      지출 수단
                    </th>
                    {showMemberColumn ? (
                      <th scope="col" className="w-14 px-2 py-3 text-center font-medium whitespace-nowrap xl:w-24">
                        실사용자
                      </th>
                    ) : null}
                    <th scope="col" className="w-32 px-3 py-3 text-right font-medium whitespace-nowrap lg:w-36">
                      지출 금액
                    </th>
                    <th scope="col" className="w-12 py-3 pl-2 pr-4 text-center font-medium whitespace-nowrap lg:w-16">
                      상태
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {upcomingExpenses.length > 0 ? (
                    <tr className="bg-muted/35 hover:bg-muted/55">
                      <td colSpan={showMemberColumn ? 7 : 6} className="p-0">
                        <button
                          type="button"
                          aria-expanded={isUpcomingOpen}
                          onClick={() => setUpcomingExpanded((prev) => !prev)}
                          className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 px-4 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <Badge variant="neutral" size="sm">
                              예정
                            </Badge>
                            <span className="text-xs font-bold text-foreground/80">남은 예정 지출</span>
                            <span className="text-xs font-semibold text-muted-foreground tabular-nums">{upcomingExpenses.length}건</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="text-sm font-extrabold text-expense/75 tabular-nums">{formatWon(upcomingExpenseTotal)}</span>
                            <ChevronDown
                              aria-hidden="true"
                              className={cn('size-4 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none', isUpcomingOpen && 'rotate-180')}
                            />
                          </div>
                        </button>
                      </td>
                    </tr>
                  ) : null}

                  {isUpcomingOpen
                    ? upcomingExpenses.map((item) => (
                        <tr
                          key={item.record.id}
                          onClick={() => onEditExpense(item.record)}
                          data-highlighted={item.record.id === highlightedExpenseId || undefined}
                          className={cn(
                            'cursor-pointer transition-colors duration-500 hover:bg-muted/40 animate-in fade-in-0 slide-in-from-top-1 duration-200 motion-reduce:animate-none',
                            item.record.id === highlightedExpenseId ? 'bg-primary-tint/70 ring-1 ring-inset ring-primary/25' : 'bg-muted/20'
                          )}
                        >
                          <td className="px-2 py-3.5 text-center text-xs font-semibold text-muted-foreground tabular-nums whitespace-nowrap">{item.dateLabel}</td>
                          <td className="px-2 py-3.5 text-center align-middle text-xs font-medium text-foreground/75">
                            <div className="flex justify-center opacity-80 xl:hidden">{renderCategoryIconStack(item.categories)}</div>
                            <div className="hidden flex-col items-start gap-1 pl-1 opacity-80 xl:flex">
                              {item.categories.map((category) => (
                                <span key={category} className="inline-flex max-w-full min-w-0">
                                  {renderCategoryChip(category, 'xs')}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="min-w-0 px-3 py-3.5">
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate font-semibold text-foreground/70">{item.record.merchant}</span>
                                <Badge variant="neutral" size="sm" className="shrink-0">
                                  예정
                                </Badge>
                                {renderInstallmentBadge(item.installmentLabel)}
                              </div>
                              {item.record.memo ? <span className="truncate text-xs text-muted-foreground/85">{item.record.memo}</span> : null}
                            </div>
                          </td>
                          <td className="min-w-0 px-3 py-3.5">
                            <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground/70">
                              {item.paymentMethodKey === 'private-asset' ? (
                                <Lock aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                              ) : (() => {
                                const visual = methodMetaByKey.get(item.paymentMethodKey)?.visual;
                                return visual ? <PaymentMethodIcon kind={visual.kind} assetKind={visual.assetKind} issuer={visual.issuer} label={item.paymentMethodLabel} plateColor={visual.plateColor} plateOrientation={visual.plateOrientation} /> : null;
                              })()}
                              <span className="truncate">{item.paymentMethodLabel}</span>
                            </p>
                          </td>
                          {showMemberColumn ? (
                            <td className="px-2 py-3.5 text-center whitespace-nowrap opacity-85">
                              <span className="inline-flex justify-center xl:hidden">
                                <MemberAvatar ledgerId={activeLedgerId} memberId={item.userMemberId} size="xs" variant="avatar" />
                              </span>
                              <span className="hidden justify-center xl:inline-flex">
                                <MemberAvatar ledgerId={activeLedgerId} memberId={item.userMemberId} size="xs" variant="compact" />
                              </span>
                            </td>
                          ) : null}
                          <td className="px-3 py-3.5 text-right tabular-nums whitespace-nowrap">{renderExpenseAmount(item, true)}</td>
                          <td className="py-3.5 pl-2 pr-4 text-center whitespace-nowrap">{renderExpenseStatus(item.statusLabel)}</td>
                        </tr>
                      ))
                    : null}

                  {completedExpenses.map((item, index) => (
                    <tr
                      key={item.record.id}
                      onClick={() => onEditExpense(item.record)}
                      data-highlighted={item.record.id === highlightedExpenseId || undefined}
                      className={cn(
                        'cursor-pointer transition-colors duration-500 hover:bg-muted/40',
                        index === 0 && upcomingExpenses.length > 0 && 'border-t-2 border-border-strong/50',
                        item.record.id === highlightedExpenseId && 'bg-primary-tint/70 ring-1 ring-inset ring-primary/25'
                      )}
                    >
                      <td className="px-2 py-4 text-center text-xs font-semibold text-foreground/70 tabular-nums whitespace-nowrap">{item.dateLabel}</td>
                      <td className="px-2 py-4 text-center align-middle text-xs font-medium text-foreground">
                        <div className="flex justify-center xl:hidden">{renderCategoryIconStack(item.categories)}</div>
                        <div className="hidden flex-col items-start gap-1 pl-1 xl:flex">
                          {item.categories.map((category) => (
                            <span key={category} className="inline-flex max-w-full min-w-0">
                              {renderCategoryChip(category, 'xs')}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="min-w-0 px-3 py-4">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-bold text-foreground">{item.record.merchant}</span>
                            {renderInstallmentBadge(item.installmentLabel)}
                          </div>
                          {item.record.memo ? <span className="truncate text-xs text-muted-foreground">{item.record.memo}</span> : null}
                        </div>
                      </td>
                      <td className="min-w-0 px-3 py-4">
                        <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
                          {(() => {
                            const visual = methodMetaByKey.get(item.paymentMethodKey)?.visual;
                            return visual ? <PaymentMethodIcon kind={visual.kind} assetKind={visual.assetKind} issuer={visual.issuer} label={item.paymentMethodLabel} plateColor={visual.plateColor} plateOrientation={visual.plateOrientation} /> : null;
                          })()}
                          <span className="truncate">{item.paymentMethodLabel}</span>
                        </p>
                      </td>
                      {showMemberColumn ? (
                        <td className="px-2 py-4 text-center whitespace-nowrap">
                          <span className="inline-flex justify-center xl:hidden">
                            <MemberAvatar ledgerId={activeLedgerId} memberId={item.userMemberId} size="xs" variant="avatar" />
                          </span>
                          <span className="hidden justify-center xl:inline-flex">
                            <MemberAvatar ledgerId={activeLedgerId} memberId={item.userMemberId} size="xs" variant="compact" />
                          </span>
                        </td>
                      ) : null}
                      <td className="px-3 py-4 text-right tabular-nums whitespace-nowrap">{renderExpenseAmount(item)}</td>
                      <td className="py-4 pl-2 pr-4 text-center whitespace-nowrap">{renderExpenseStatus(item.statusLabel)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* Mobile Detail Search Sheet */}
      <Sheet open={mobileFilterOpen} onOpenChange={setMobileFilterOpen}>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>상세 검색</SheetTitle>
            <SheetDescription>{showMemberColumn ? '분류·결제 수단·실사용자·납부 상태를 선택해 좁혀 볼 수 있어요.' : '분류·결제 수단·납부 상태를 선택해 좁혀 볼 수 있어요.'}</SheetDescription>
          </SheetHeader>
          <SheetBody className="max-h-[60dvh] gap-4 overflow-y-auto pb-1">
            {filterGroups.map((group) => (
              <FilterChipGroup
                key={group.key}
                label={group.label}
                options={group.options}
                selected={group.selected}
                onChange={group.onChange}
                renderOption={'renderOption' in group ? group.renderOption : undefined}
              />
            ))}
          </SheetBody>
          <SheetFooter className="grid grid-cols-3 gap-2">
            <Button type="button" variant="outline" size="md" disabled={selectedFilterCount === 0} onClick={handleResetDetailFilters}>
              초기화
            </Button>
            <Button type="button" variant="primary" size="md" className="col-span-2 tabular-nums" onClick={() => setMobileFilterOpen(false)}>
              {filteredExpenses.length}건 보기
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </AppShell>
  );
};
