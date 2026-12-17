'use client';

import { CATEGORY_NATURE_LABELS } from '@repo/domain';
import { EmptyState, FilterChipGroup, FilterMultiSelect, PeriodPicker, SummaryHeroCard, dialog, mergeFilterOptions, type PeriodMonthValue } from '@repo/ui-composition';
import { Badge, Button, Card, SearchInput, Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, cn } from '@repo/ui-core';
import { CalendarRange, ChevronRight, HandCoins, Plus, Repeat, Settings, SlidersHorizontal, WalletCards } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { INITIAL_INSTALLMENT_PLANS } from '@/previews/installments/installments-model';
import { recoveryReflectionItems, useBalanceReflection } from '@/shared/BalanceReflectionDialog';
import { DesignAppShell } from '@/shared/DesignAppShell';
import { FilterResetButton } from '@/shared/FilterResetButton';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { SearchFilterToolbar } from '@/shared/SearchFilterToolbar';
import { TransactionListHeader, TransactionMobileRow } from '@/shared/TransactionListLayout';
import { getInitialAssetBalancesMap } from '@/shared/design-assets-store';
import { formatWon } from '@/shared/design-format';
import { canCreateDesignMonth, getDesignCreatedMonthsThrough, getDesignMonthCellStatus, isDesignMonthCreated } from '@/shared/design-month-selector';
import { ExpenseFormOverlay, computeExpensePreview, createEmptyExpensePreset, type ExpenseDraft, type PaymentStatus } from '@/shared/expense-form/ExpenseFormView';
import { ACTUAL_USERS, CATEGORIES, PAYMENT_METHOD_ITEMS, computeRecoveryBalanceDeltas, formatPaymentMethodName } from '@/shared/expense-form/expense-form-model';

type ExpenseKind = 'regular' | 'fixed' | 'installment';

type ExpenseRecord = {
  id: string;
  kind: ExpenseKind;
  dateLabel: string;
  categories: string[];
  merchant: string;
  installmentLabel?: string;
  memo: string;
  paymentMethod: string;
  actualUser: string;
  status: PaymentStatus;
  amount: number;
  actualAmount: number;
  livingAmount: number;
  uncollectedAmount: number;
  draft: ExpenseDraft;
};

const EXPENSE_KIND_LABELS: Record<ExpenseKind, string> = {
  regular: '일반',
  installment: '할부',
  fixed: '고정'
};

const KIND_FILTER_OPTIONS = ['일반', '할부', '고정'] as const;

const renderExpenseKindBadges = (item: ExpenseRecord) => (
  <>
    {item.installmentLabel ? (
      <Badge variant="neutral" className="shrink-0 tabular-nums">
        {item.installmentLabel}
      </Badge>
    ) : null}
    {item.kind === 'fixed' ? (
      <Badge variant="neutral" className="shrink-0 gap-1">
        <Repeat aria-hidden="true" className="size-3" />
        고정
      </Badge>
    ) : null}
  </>
);

const getExpenseKind = (draft: ExpenseDraft): ExpenseKind => {
  if (draft.paymentPlan === 'installment') {
    return 'installment';
  }
  if (draft.isFixedExpenseGenerated) {
    return 'fixed';
  }
  return 'regular';
};

const normalizeActualUser = (value: string): string => value.replace(/\s+\(나\)$/, '(나)');

const getSavingLivingAmount = (item: ExpenseRecord): number => {
  const rawSavingSplitTotal = item.draft.splits.reduce((sum, split) => {
    if (split.category !== '저축') return sum;
    return sum + Math.max(0, split.amount ?? 0) - Math.max(0, split.discount ?? 0) + Math.max(0, split.installmentFee ?? 0);
  }, 0);
  const recoveryTargetTotal = item.draft.recoveries.reduce((sum, recovery) => sum + Math.max(0, recovery.targetAmount ?? 0), 0);

  if (item.livingAmount <= 0 || rawSavingSplitTotal <= 0) return 0;
  if (recoveryTargetTotal > 0 && item.actualAmount > 0) return Math.min(item.livingAmount, Math.round((rawSavingSplitTotal * item.livingAmount) / item.actualAmount));
  return Math.min(item.livingAmount, rawSavingSplitTotal);
};

const INITIAL_EXPENSES: ExpenseRecord[] = [
  {
    id: 'exp-1',
    kind: 'regular',
    dateLabel: '11.04',
    categories: ['식비'],
    merchant: '점심 회식 정산',
    memo: '팀 회식 · 2인 정산',
    paymentMethod: '신한카드 Deep Dream',
    actualUser: '영수',
    status: '납부 준비 필요',
    amount: 48000,
    actualAmount: 96000,
    livingAmount: 48000,
    uncollectedAmount: 48000,
    draft: {
      id: 'exp-1',
      mode: 'edit',
      approvedAmount: 96000,
      cardDiscount: 0,
      discountPerformanceRule: null,
      splits: [{ id: 's1', category: '식비', amount: 96000, discount: 0 }],
      merchant: '점심 회식 정산',
      memo: '팀 회식 · 2인 정산',
      paymentMethod: '신한카드 Deep Dream (영수)',
      transactionDate: new Date(2026, 10, 4),
      paymentPlan: 'lump-sum',
      installmentType: 'interest-free',
      installmentMonths: 3,
      installmentRound: 1,
      installmentPrincipal: null,
      installmentFee: 0,
      actualUser: '영수',
      paymentStatus: '납부 준비 필요',
      includeInCardPerformance: true,
      recoveries: [
        {
          id: 'r1',
          person: '광수 (미참여)',
          targetAmount: 48000,
          receivedAmount: 0,
          depositAccount: '신한 쏠편한 입출금'
        }
      ]
    }
  },
  {
    id: 'exp-2',
    kind: 'regular',
    dateLabel: '11.03',
    categories: ['식비', '생활'],
    merchant: '이마트',
    memo: '장보기 · 주말 식료품',
    paymentMethod: '국민카드 탄탄대로',
    actualUser: '영수',
    status: '납부 대기',
    amount: 124000,
    actualAmount: 124000,
    livingAmount: 124000,
    uncollectedAmount: 0,
    draft: {
      id: 'exp-2',
      mode: 'edit',
      approvedAmount: 124000,
      cardDiscount: 0,
      discountPerformanceRule: null,
      splits: [
        { id: 's1', category: '식비', amount: 86000, discount: 0 },
        { id: 's2', category: '생활', amount: 38000, discount: 0 }
      ],
      merchant: '이마트',
      memo: '장보기 · 주말 식료품',
      paymentMethod: '국민카드 탄탄대로 (영수)',
      transactionDate: new Date(2026, 10, 3),
      paymentPlan: 'lump-sum',
      installmentType: 'interest-free',
      installmentMonths: 3,
      installmentRound: 1,
      installmentPrincipal: null,
      installmentFee: 0,
      actualUser: '영수',
      paymentStatus: '납부 대기',
      includeInCardPerformance: true,
      recoveries: []
    }
  },
  {
    id: 'exp-3',
    kind: 'installment',
    dateLabel: '11.02',
    categories: ['쇼핑'],
    merchant: '가을 외투',
    installmentLabel: '1/3회차',
    memo: '의류 구매',
    paymentMethod: '현대카드 ZERO',
    actualUser: '영숙',
    status: '납부 준비 필요',
    amount: 100000,
    actualAmount: 100000,
    livingAmount: 100000,
    uncollectedAmount: 0,
    draft: {
      id: 'exp-3',
      mode: 'edit',
      approvedAmount: 300000,
      cardDiscount: 0,
      discountPerformanceRule: null,
      splits: [{ id: 's1', category: '쇼핑', amount: 100000, discount: 0 }],
      merchant: '가을 외투',
      memo: '의류 구매',
      paymentMethod: '현대카드 ZERO (영숙)',
      transactionDate: new Date(2026, 10, 2),
      paymentPlan: 'installment',
      installmentType: 'interest-free',
      installmentMonths: 3,
      installmentRound: 1,
      installmentPrincipal: 100000,
      installmentFee: 0,
      actualUser: '영숙',
      paymentStatus: '납부 준비 필요',
      includeInCardPerformance: true,
      recoveries: []
    }
  },
  {
    id: 'exp-4',
    kind: 'fixed',
    dateLabel: '11.01',
    categories: ['통신'],
    merchant: '넷플릭스',
    memo: '월간 정기구독 · 고정',
    paymentMethod: '신한카드 Deep Dream',
    actualUser: '영수',
    status: '납부 완료',
    amount: 17000,
    actualAmount: 17000,
    livingAmount: 17000,
    uncollectedAmount: 0,
    draft: {
      id: 'exp-4',
      mode: 'edit',
      approvedAmount: 17000,
      cardDiscount: 0,
      discountPerformanceRule: null,
      splits: [{ id: 's1', category: '통신', amount: 17000, discount: 0 }],
      merchant: '넷플릭스',
      memo: '월간 정기구독 · 고정',
      paymentMethod: '신한카드 Deep Dream (영수)',
      transactionDate: new Date(2026, 10, 1),
      paymentPlan: 'lump-sum',
      installmentType: 'interest-free',
      installmentMonths: 3,
      installmentRound: 1,
      installmentPrincipal: null,
      installmentFee: 0,
      actualUser: '영수',
      initialPaymentStatus: '납부 완료',
      isFixedExpenseGenerated: true,
      paymentStatus: '납부 완료',
      includeInCardPerformance: true,
      recoveries: []
    }
  }
];

const STATUS_BADGE_PROPS: Record<PaymentStatus, { variant: 'wine' | 'neutral' | 'positive'; className?: string }> = {
  '납부 준비 필요': { variant: 'wine', className: 'bg-primary text-primary-foreground' },
  '납부 대기': { variant: 'positive' },
  '납부 완료': { variant: 'neutral' }
};

const STATUS_FILTER_OPTIONS: readonly PaymentStatus[] = ['납부 준비 필요', '납부 대기', '납부 완료'] as const;

const draftToRecord = (draft: ExpenseDraft, fallbackId?: string): ExpenseRecord => {
  const preview = computeExpensePreview(draft);
  const date = draft.transactionDate ?? new Date(2026, 10, 17);
  const dateLabel = `${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
  const categories = Array.from(new Set(draft.splits.map((s) => s.category).filter(Boolean)));
  const paymentMethod = formatPaymentMethodName(draft.paymentMethod);
  const id = draft.id ?? fallbackId ?? `exp-${Date.now()}`;

  const kind = getExpenseKind(draft);
  const installmentLabel = kind === 'installment' ? `${preview.round}/${preview.months}회차` : undefined;
  const actualAmount = preview.paymentReserve;
  const livingAmount = preview.livingBudgetExpense;

  return {
    id,
    kind,
    dateLabel,
    categories: categories.length > 0 ? categories : ['기타'],
    merchant: draft.merchant.trim() || '새 지출 내역',
    installmentLabel,
    memo: draft.memo.trim(),
    paymentMethod,
    actualUser: normalizeActualUser(draft.actualUser),
    status: draft.paymentStatus,
    amount: kind === 'installment' ? preview.installmentRoundTotal : livingAmount > 0 ? livingAmount : preview.actualPaid,
    actualAmount,
    livingAmount,
    uncollectedAmount: preview.recoveryUncollected,
    draft: { ...draft, id, mode: 'edit', initialPaymentStatus: draft.paymentStatus, paymentStatusManuallySet: false }
  };
};

export const ExpensesPreview = ({ initialPeriod = { year: 2026, month: 11 } }: { initialPeriod?: PeriodMonthValue }) => {
  const router = useRouter();
  const [periodMonth, setPeriodMonth] = useState<PeriodMonthValue>(initialPeriod);
  const [createdMonthKeys, setCreatedMonthKeys] = useState(() => getDesignCreatedMonthsThrough({ year: 2026, month: 11 }));
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKinds, setSelectedKinds] = useState<Set<string>>(() => new Set());
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(() => new Set());
  const [selectedMethods, setSelectedMethods] = useState<Set<string>>(() => new Set());
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(() => new Set());
  const [selectedStatuses, setSelectedStatuses] = useState<Set<string>>(() => new Set());
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(INITIAL_EXPENSES);
  const [balances, setBalances] = useState<Record<string, number>>(getInitialAssetBalancesMap);
  const balanceReflection = useBalanceReflection();
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formDraft, setFormDraft] = useState<ExpenseDraft>(createEmptyExpensePreset);

  useEffect(() => {
    const handlePopState = () => {
      const value = new URLSearchParams(window.location.search).get('month');
      const match = value ? /^(202[56])-(0[1-9]|1[0-2])$/.exec(value) : null;
      setPeriodMonth(match ? { year: Number(match[1]), month: Number(match[2]) } : { year: 2026, month: 11 });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigatePreview = (path: string, hash = '') => {
    const query = new URLSearchParams(window.location.search).toString();
    router.push(`${query ? `${path}?${query}` : path}${hash}`);
  };

  const handleOpenFixedExpenses = () => navigatePreview('/preview/settings/fixed', '#fixed-expense');
  const handleGoFunds = () => navigatePreview('/preview/funds');
  const handleGoInstallments = () => navigatePreview('/preview/installments');
  const handleGoReceivables = () => navigatePreview('/preview/receivables');

  const handlePeriodChange = async (next: PeriodMonthValue) => {
    if (isDesignMonthCreated(next, createdMonthKeys)) {
      setPeriodMonth(next);
      const params = new URLSearchParams(window.location.search);
      params.set('month', `${next.year}-${String(next.month).padStart(2, '0')}`);
      params.delete('year');
      router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
      return;
    }
    if (!canCreateDesignMonth(next, createdMonthKeys)) return;
    const ok = await dialog.confirm({
      title: `${next.year}년 ${next.month}월 가계부를 만들까요?`,
      description: '현재 고정 지출과 예산 설정을 그대로 복사해 시작해요.',
      confirmText: '만들기'
    });
    if (!ok) return;
    setCreatedMonthKeys((current) => new Set(current).add(`${next.year}-${String(next.month).padStart(2, '0')}`));
    setPeriodMonth(next);
    const params = new URLSearchParams(window.location.search);
    params.set('month', `${next.year}-${String(next.month).padStart(2, '0')}`);
    params.delete('year');
    router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  };

  const handleOpenCreate = () => {
    setFormDraft(createEmptyExpensePreset(periodMonth));
    setFormOpen(true);
  };

  const handleOpenEdit = (record: ExpenseRecord) => {
    setFormDraft({
      ...structuredClone(record.draft),
      initialPaymentStatus: record.status,
      paymentStatusManuallySet: false,
      viewedMonth: periodMonth
    });
    setFormOpen(true);
  };

  const handleSaveExpense = async (savedDraft: ExpenseDraft) => {
    const nextRecord = draftToRecord(savedDraft);
    const isEdit = savedDraft.mode === 'edit' && Boolean(savedDraft.id);
    const prevRecord = isEdit ? expenses.find((item) => item.id === savedDraft.id) : undefined;
    const balanceDeltas = computeRecoveryBalanceDeltas(prevRecord?.draft.recoveries ?? [], savedDraft.recoveries);

    if (isEdit && balanceDeltas.length > 0) {
      const selected = await balanceReflection.request(recoveryReflectionItems(balanceDeltas, balances));
      if (selected === null) return;
      setBalances((prev) => {
        const next = { ...prev };
        for (const delta of balanceDeltas) {
          if (selected.includes(`recovery:${delta.accountId}`)) next[delta.accountId] = (next[delta.accountId] ?? 0) + delta.amount;
        }
        return next;
      });
    }

    setExpenses((prev) => {
      if (isEdit && savedDraft.id) {
        return prev.map((item) => (item.id === savedDraft.id ? nextRecord : item));
      }
      return [nextRecord, ...prev];
    });
    setFormOpen(false);
  };

  const handleDeleteExpense = async (targetDraft: ExpenseDraft) => {
    if (!targetDraft.id) {
      return;
    }

    const currentInitialStatus = targetDraft.initialPaymentStatus ?? targetDraft.paymentStatus;
    if (currentInitialStatus !== '납부 준비 필요') {
      await dialog.alert({
        title: '지출 삭제 불가',
        description: `${currentInitialStatus} 상태의 거래는 삭제할 수 없어요. 납부 상태를 납부 준비 필요로 먼저 변경해 저장한 뒤 삭제해 주세요.`
      });
      return;
    }

    const isInstallmentDelete = targetDraft.paymentPlan === 'installment';
    if (isInstallmentDelete) {
      if ((targetDraft.initialInstallmentRound ?? targetDraft.installmentRound ?? 1) > (targetDraft.installmentStartNo ?? 1)) {
        await dialog.alert({
          title: '지출 삭제 불가',
          description: '첫 등록 회차 이후 할부 거래는 삭제할 수 없어요.'
        });
        return;
      }
      if (targetDraft.hasLockedSiblingRounds) {
        await dialog.alert({
          title: '지출 삭제 불가',
          description: '납부 대기·납부 완료 상태의 다른 회차가 있어 삭제할 수 없어요.'
        });
        return;
      }
    }

    if (targetDraft.recoveries.some((rec) => (rec.receivedAmount ?? 0) > 0)) {
      await dialog.alert({
        title: '지출 삭제 불가',
        description: '이미 회수한 금액이 기록된 지출은 삭제할 수 없어요. 회수한 금액을 0원으로 먼저 정정해 주세요.'
      });
      return;
    }

    const label = targetDraft.merchant.trim() || '이 지출';
    const notice = targetDraft.isFixedExpenseGenerated ? '이 달의 고정 지출 1건만 삭제되며 가계부 설정의 고정 지출 설정은 유지돼요.' : undefined;

    const ok = await dialog.confirm({
      title: isInstallmentDelete ? `${label} 할부 전체를 삭제할까요?` : `${label} 내역을 삭제할까요?`,
      description: isInstallmentDelete
        ? '1회차와 함께 등록된 남은 할부 회차도 모두 삭제되며 목록과 생활비·카드 실적 합계에서 제외돼요.'
        : '삭제한 지출 내역은 목록과 이 달 생활비·카드 실적 합계에서 제외돼요.',
      notice,
      cancelText: '취소',
      confirmText: '삭제',
      variant: 'destructive'
    });

    if (!ok) {
      return;
    }

    setExpenses((prev) => prev.filter((item) => item.id !== targetDraft.id));
    setFormOpen(false);
  };

  const prepareCount = expenses.filter((item) => item.status === '납부 준비 필요').length;
  const installmentCount =
    INITIAL_INSTALLMENT_PLANS.filter((plan) => plan.status === 'active').length +
    expenses.filter((item) => item.draft.paymentPlan === 'installment' && !INITIAL_EXPENSES.some((seed) => seed.id === item.id)).length;
  const totalUncollected = expenses.reduce((sum, item) => sum + item.uncollectedAmount, 0);

  const categoryOptions = useMemo(
    () =>
      mergeFilterOptions(
        CATEGORIES,
        expenses.flatMap((item) => item.categories)
      ),
    [expenses]
  );
  const methodOptions = useMemo(
    () =>
      mergeFilterOptions(
        PAYMENT_METHOD_ITEMS.map((item) => formatPaymentMethodName(item.label)),
        expenses.map((item) => item.paymentMethod)
      ),
    [expenses]
  );
  const userOptions = useMemo(
    () =>
      mergeFilterOptions(
        ACTUAL_USERS.map(normalizeActualUser),
        expenses.map((item) => item.actualUser)
      ),
    [expenses]
  );

  const selectedFilterCount = selectedKinds.size + selectedCategories.size + selectedMethods.size + selectedUsers.size + selectedStatuses.size;
  const hasActiveFilters = searchQuery.trim().length > 0 || selectedFilterCount > 0;

  const renderUserOption = (option: string): ReactNode => <MemberAvatar name={option} size="xs" />;

  const filterGroups = [
    { key: 'kind', label: '구분', options: KIND_FILTER_OPTIONS, selected: selectedKinds, onChange: setSelectedKinds },
    { key: 'category', label: '지출 분류', options: categoryOptions, selected: selectedCategories, onChange: setSelectedCategories },
    { key: 'method', label: '결제 수단', options: methodOptions, selected: selectedMethods, onChange: setSelectedMethods },
    { key: 'user', label: '실사용자', options: userOptions, selected: selectedUsers, onChange: setSelectedUsers, renderOption: renderUserOption },
    { key: 'status', label: '납부 상태', options: STATUS_FILTER_OPTIONS, selected: selectedStatuses, onChange: setSelectedStatuses }
  ] as const;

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

  const filteredExpenses = expenses
    .filter((item) => {
      if (selectedKinds.size > 0 && !selectedKinds.has(EXPENSE_KIND_LABELS[item.kind])) {
        return false;
      }
      if (selectedCategories.size > 0 && !item.categories.some((cat) => selectedCategories.has(cat))) {
        return false;
      }
      if (selectedMethods.size > 0 && !selectedMethods.has(item.paymentMethod)) {
        return false;
      }
      if (selectedUsers.size > 0 && !selectedUsers.has(item.actualUser)) {
        return false;
      }
      if (selectedStatuses.size > 0 && !selectedStatuses.has(item.status)) {
        return false;
      }

      const q = searchQuery.trim().toLowerCase();
      if (!q) {
        return true;
      }
      return [item.merchant, item.memo].some((field) => field.toLowerCase().includes(q));
    })
    .sort((a, b) => (b.draft.transactionDate?.getTime() ?? 0) - (a.draft.transactionDate?.getTime() ?? 0));
  const livingExpenseTotal = filteredExpenses.reduce((sum, item) => sum + item.livingAmount, 0);
  const savingLivingTotal = filteredExpenses.reduce((sum, item) => sum + getSavingLivingAmount(item), 0);
  const consumptionLivingTotal = Math.max(0, livingExpenseTotal - savingLivingTotal);
  const paidExpenseTotal = filteredExpenses.reduce((sum, item) => sum + item.actualAmount, 0);
  const expenseDetails = filteredExpenses.reduce(
    (totals, item) => {
      const metrics = computeExpensePreview(item.draft);
      const monthlyDiscount = item.kind === 'installment' ? Math.floor(metrics.discount / metrics.months) + (metrics.round === 1 ? metrics.discount % metrics.months : 0) : metrics.discount;
      const approvalDate = item.draft.transactionDate;
      const isApprovalMonth = approvalDate?.getFullYear() === periodMonth.year && approvalDate.getMonth() + 1 === periodMonth.month;
      return {
        approved: totals.approved + (item.kind !== 'installment' || isApprovalMonth ? metrics.approved : 0),
        beforeDiscount: totals.beforeDiscount + item.actualAmount + monthlyDiscount,
        discount: totals.discount + monthlyDiscount,
        recovery: totals.recovery + metrics.recoveryTarget
      };
    },
    { approved: 0, beforeDiscount: 0, discount: 0, recovery: 0 }
  );

  return (
    <DesignAppShell
      activeNav="expenses"
      title="지출 내역"
      periodControl={
        <PeriodPicker
          mode="month"
          valueWeight="semibold"
          value={periodMonth}
          onChange={(val) => void handlePeriodChange(val)}
          getCellStatus={(target) => getDesignMonthCellStatus(target, createdMonthKeys)}
        />
      }
      mobilePeriodInTitle
    >
      <SummaryHeroCard
        variant="hero-expense"
        aria-label={hasActiveFilters ? '검색 결과 지출 요약' : '월별 지출 요약'}
        title="생활비 지출 합계"
        action={
          hasActiveFilters ? <span className="rounded-full border border-hero-foreground/25 bg-hero-foreground/15 px-2.5 py-0.5 text-[11px] font-semibold text-hero-foreground">검색 결과</span> : null
        }
        helpLabel="생활비 지출 안내"
        helpText="실결제 금액에서 회수 대상 금액을 뺀 값이에요."
        value={filteredExpenses.length ? formatWon(livingExpenseTotal) : '—'}
        subContent={
          filteredExpenses.length && savingLivingTotal > 0 ? (
            <p className="text-xs text-hero-foreground/85 tabular-nums">
              {CATEGORY_NATURE_LABELS.consumption} {formatWon(consumptionLivingTotal)} · {CATEGORY_NATURE_LABELS.saving_investment} {formatWon(savingLivingTotal)}
            </p>
          ) : null
        }
        mobileSummary={[
          { label: '실결제 금액', value: filteredExpenses.length ? formatWon(paidExpenseTotal) : '—' },
          { label: '회수 대상 금액', value: filteredExpenses.length ? formatWon(expenseDetails.recovery) : '—' }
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
              { label: '회수 대상 금액', value: filteredExpenses.length ? formatWon(expenseDetails.recovery) : '—', hideOnMobileDetails: true }
            ]
          },
          {
            key: 'actual-paid',
            hideOnMobileDetails: true,
            items: [{ label: '실결제 금액', value: filteredExpenses.length ? formatWon(paidExpenseTotal) : '—' }]
          }
        ]}
      />
      {/* Top 3 Management Navigation Action Cards */}
      <section aria-label="지출 세부 관리 이동" className="grid grid-cols-3 gap-2 md:gap-3">
        {[
          {
            label: '납부 관리',
            mobileValue: `준비 필요 ${prepareCount}건`,
            desktopValue: `준비 필요 ${prepareCount}건`,
            icon: WalletCards,
            iconClass: 'bg-primary-tint text-primary',
            valueClass: 'text-primary',
            onClick: handleGoFunds
          },
          {
            label: '할부 현황',
            mobileValue: `진행중 ${installmentCount}건`,
            desktopValue: `진행중 ${installmentCount}건`,
            icon: CalendarRange,
            iconClass: 'bg-muted text-foreground',
            valueClass: 'text-muted-foreground',
            onClick: handleGoInstallments
          },
          {
            label: '1/N 정산',
            mobileValue: formatWon(totalUncollected),
            desktopValue: `미회수 ${formatWon(totalUncollected)}`,
            icon: HandCoins,
            iconClass: 'bg-positive-tint text-positive',
            valueClass: 'text-positive',
            onClick: handleGoReceivables
          }
        ].map((item) => {
          const NavIcon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="group flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-border-strong bg-card p-2.5 text-left shadow-xs transition-all hover:border-primary/50 hover:bg-accent/35 active:scale-[0.99] md:flex-row md:items-center md:gap-2 md:p-3 lg:gap-3 lg:p-4"
            >
              <div className="flex w-full items-center justify-between gap-1 md:hidden">
                <span className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-lg', item.iconClass)}>
                  <NavIcon className="size-3.5" />
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </div>

              <div className="flex min-w-0 flex-1 items-center gap-2 lg:gap-3">
                <span className={cn('hidden size-8 shrink-0 items-center justify-center rounded-xl md:inline-flex lg:size-10', item.iconClass)}>
                  <NavIcon className="size-4 lg:size-5" />
                </span>
                <div className="min-w-0 flex flex-col gap-0.5">
                  <span className="truncate text-xs font-bold text-foreground md:text-sm">{item.label}</span>
                  <span className={cn('text-[11px] font-semibold leading-snug break-keep tabular-nums md:hidden', item.valueClass)}>{item.mobileValue}</span>
                  <span className={cn('hidden truncate text-xs font-semibold tabular-nums md:inline', item.valueClass)}>{item.desktopValue}</span>
                </div>
              </div>

              <span className="hidden size-6 shrink-0 items-center justify-center rounded-full bg-muted/80 text-muted-foreground transition-colors group-hover:bg-primary-tint group-hover:text-primary md:inline-flex lg:size-7">
                <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5 lg:size-4" />
              </span>
            </button>
          );
        })}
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
              'inline-flex min-h-control-md shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors md:hidden',
              selectedFilterCount > 0 ? 'border-primary bg-primary-tint font-bold text-primary' : 'border-border-strong bg-card font-semibold text-foreground hover:bg-accent/40'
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

      {/* Unified Expense List */}
      <Card padding="none" className="gap-0 overflow-hidden" aria-label="지출 목록">
        <TransactionListHeader
          title="지출 목록"
          count={filteredExpenses.length}
          trailing={
            <>
              <Button variant="outline" size="sm" aria-label="고정 지출 설정" className="relative px-2.5 after:absolute after:-inset-y-1.5 after:inset-x-0" onClick={handleOpenFixedExpenses}>
                <Settings />
                <span className="md:hidden">고정</span>
                <span className="hidden md:inline">고정 지출</span>
              </Button>
              <Button variant="expense" size="sm" onClick={handleOpenCreate}>
                <Plus className="size-4" /> 추가
              </Button>
            </>
          }
        />

        {filteredExpenses.length === 0 ? (
          <EmptyState
            description={expenses.length === 0 ? '이번 달 지출 내역이 없어요. 지출을 추가하거나 꿀이에게 카드 내역을 첨부해 보세요.' : '조건에 맞는 지출 내역이 없어요.'}
            actions={
              expenses.length === 0 ? undefined : (
                <Button variant="outline" size="md" onClick={handleResetFilters}>
                  필터 초기화
                </Button>
              )
            }
            className="p-6 md:py-10"
          />
        ) : (
          <>
            {/* Mobile Rows (< 768px) */}
            <div className="divide-y divide-border md:hidden">
              {filteredExpenses.map((item) => (
                <TransactionMobileRow
                  key={item.id}
                  onClick={() => handleOpenEdit(item)}
                  date={<span className="text-xs font-medium text-muted-foreground tabular-nums">{item.dateLabel}</span>}
                  category={<span className="truncate text-xs font-medium text-muted-foreground">{item.categories.join(', ')}</span>}
                  content={
                    <div className="min-w-0 flex flex-col gap-0.5">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-foreground">{item.merchant}</span>
                        {renderExpenseKindBadges(item)}
                      </div>
                      {item.memo ? <span className="truncate text-xs text-muted-foreground">{item.memo}</span> : null}
                    </div>
                  }
                  amount={
                    <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
                      <span className="text-sm font-extrabold text-expense">{formatWon(item.amount)}</span>
                      {item.uncollectedAmount > 0 ? <span className="text-[11px] font-semibold text-warning">미회수 {formatWon(item.uncollectedAmount)}</span> : null}
                    </div>
                  }
                  metadata={
                    <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <MemberAvatar name={item.actualUser} mode="icon-hover" size="xs" />
                      <span className="truncate">{item.paymentMethod}</span>
                    </div>
                  }
                  status={<Badge {...STATUS_BADGE_PROPS[item.status]}>{item.status}</Badge>}
                />
              ))}
            </div>

            {/* Tablet / PC Table (>= 768px) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                    <th className="w-16 px-2 py-3 text-center font-medium whitespace-nowrap">날짜</th>
                    <th className="w-24 px-2 py-3 text-center font-medium whitespace-nowrap">지출 분류</th>
                    <th className="px-3 py-3 text-left font-medium">내역</th>
                    <th className="w-36 px-3 py-3 text-left font-medium whitespace-nowrap lg:w-44">지출 수단 · 구성원</th>
                    <th className="w-24 px-3 py-3 text-center font-medium whitespace-nowrap">납부 상태</th>
                    <th className="w-28 py-3 pl-3 pr-4 text-right font-medium whitespace-nowrap">금액</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredExpenses.map((item) => (
                    <tr key={item.id} onClick={() => handleOpenEdit(item)} className="cursor-pointer transition-colors hover:bg-muted/40">
                      <td className="px-2 py-3.5 text-center text-xs text-muted-foreground tabular-nums whitespace-nowrap">{item.dateLabel}</td>
                      <td className="px-2 py-3.5 text-center align-middle text-xs font-medium text-foreground">
                        <div className="flex flex-col items-center gap-0.5">
                          {item.categories.map((category) => (
                            <span key={category} className="max-w-full truncate">
                              {category}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="min-w-0 px-3 py-3.5">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-bold text-foreground">{item.merchant}</span>
                            {renderExpenseKindBadges(item)}
                          </div>
                          {item.memo ? <span className="truncate text-xs text-muted-foreground">{item.memo}</span> : null}
                        </div>
                      </td>
                      <td className="min-w-0 px-3 py-3.5">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <p className="truncate text-xs font-medium text-foreground">{item.paymentMethod}</p>
                          <div className="flex min-w-0 items-center gap-1.5">
                            <MemberAvatar name={item.actualUser} mode="icon-hover" size="xs" />
                            <span className="truncate text-xs text-muted-foreground">{item.actualUser}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-center whitespace-nowrap">
                        <Badge {...STATUS_BADGE_PROPS[item.status]}>{item.status}</Badge>
                      </td>
                      <td className="py-3.5 pl-3 pr-4 text-right tabular-nums whitespace-nowrap">
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="font-extrabold text-expense">{formatWon(item.amount)}</span>
                          {item.uncollectedAmount > 0 ? <span className="text-[11px] font-semibold text-warning">미회수 {formatWon(item.uncollectedAmount)}</span> : null}
                        </div>
                      </td>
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
            <SheetDescription>분류·결제 수단·실사용자·납부 상태를 선택해 좁혀 볼 수 있어요.</SheetDescription>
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

      <ExpenseFormOverlay
        open={formOpen}
        onOpenChange={setFormOpen}
        draft={formDraft}
        onDraftChange={setFormDraft}
        onSave={(draft) => void handleSaveExpense(draft)}
        onDelete={(draft) => void handleDeleteExpense(draft)}
      />
      {balanceReflection.dialog}
    </DesignAppShell>
  );
};
