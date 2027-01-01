import { ASSET_KIND_VALUES, CARD_DISCOUNT_PERFORMANCE_RULES, CARD_TYPE_VALUES, distributeSplitAdjustmentByWeights, getKstDateParts, type AssetKind } from '@repo/domain';
import type { PeriodMonthValue } from '@repo/ui-composition';

import {
  formatIsoDate,
  toPaymentStatusLabel,
  type ExpenseFormDraft,
  type ExpenseTaxInfo,
  type PaymentStatus,
  type ResolvedPaymentMethod
} from './types';

import { formatWon } from '@/shared/lib';
import type { ExpenseAccountOptionDto, ExpenseCardOptionDto } from '@/shared/types';

export const isFutureTransactionDate = (date: Date): boolean => {
  const todayStr = getKstDateParts().iso;
  return formatIsoDate(date) > todayStr;
};

const CARD_TYPE_ORDER = new Map<string, number>(CARD_TYPE_VALUES.map((type, index) => [type, index]));
const ASSET_KIND_ORDER = new Map<string, number>(ASSET_KIND_VALUES.map((kind: AssetKind, index) => [kind, index]));

export const buildPaymentMethodOptions = (
  cards: readonly ExpenseCardOptionDto[],
  accounts: readonly ExpenseAccountOptionDto[],
  _memberNamesById?: ReadonlyMap<string, string>
): ResolvedPaymentMethod[] => {
  const orderedCards = [...cards].sort((a, b) => {
    const typeDiff = (CARD_TYPE_ORDER.get(a.cardType) ?? CARD_TYPE_ORDER.size) - (CARD_TYPE_ORDER.get(b.cardType) ?? CARD_TYPE_ORDER.size);
    if (typeDiff !== 0) return typeDiff;
    return Number(a.status === 'inactive') - Number(b.status === 'inactive');
  });

  const cardMethods: ResolvedPaymentMethod[] = orderedCards.map((card) => {
    const lastFour = card.lastFour ? `(${card.lastFour})` : '';
    return {
      key: `card:${card.id}`,
      kind: 'card',
      cardType: card.cardType,
      cardId: card.id,
      assetId: null,
      ownerMemberId: card.ownerMemberId,
      paymentAssetId: card.paymentAssetId,
      defaultFundingAssetId: card.fundingAssetId,
      label: `${card.displayName}${lastFour}`,
      issuer: card.issuer,
      plateColor: card.plateColor ?? null,
      plateOrientation: card.plateOrientation ?? 'vertical',
      installmentRule: card.installmentRule,
      performanceRuleConfirmed: card.performanceRuleConfirmed,
      hasPerformanceCondition: card.hasPerformanceCondition,
      exclusionText: card.exclusionText
    };
  });

  const orderedAccounts = accounts
    .filter((account) => !account.isPrivate)
    .sort((a, b) => {
    const kindDiff = (ASSET_KIND_ORDER.get(a.kind) ?? ASSET_KIND_ORDER.size) - (ASSET_KIND_ORDER.get(b.kind) ?? ASSET_KIND_ORDER.size);
    if (kindDiff !== 0) return kindDiff;
    return Number(a.status === 'inactive') - Number(b.status === 'inactive');
  });

  const accountMethods: ResolvedPaymentMethod[] = orderedAccounts.map((account) => {
    const isCash = account.subtype === 'cash';
    return {
      key: `asset:${account.id}`,
      kind: isCash ? 'cash' : 'account',
      assetKind: account.kind,
      cardId: null,
      assetId: account.id,
      ownerMemberId: account.ownerMemberId,
      paymentAssetId: account.id,
      defaultFundingAssetId: account.id,
      label: account.name
    };
  });

  return [...cardMethods, ...accountMethods];
};

export const resolvePaymentMethodFromDraft = (draft: ExpenseFormDraft, methods: readonly ResolvedPaymentMethod[]): ResolvedPaymentMethod => {
  const matched = methods.find((m) => m.key === draft.paymentMethodKey);
  if (matched) return matched;
  return (
    methods[0] ?? {
      key: draft.paymentMethodKey,
      kind: 'account',
      cardId: null,
      assetId: null,
      ownerMemberId: draft.userMemberId,
      paymentAssetId: '',
      defaultFundingAssetId: '',
      label: '결제 수단'
    }
  );
};

export const getDefaultPaymentStatusForMethod = (method: ResolvedPaymentMethod, date: Date | null = null): PaymentStatus => {
  if (method.kind === 'account' || method.kind === 'cash') {
    return date && !isFutureTransactionDate(date) ? '납부 완료' : '납부 준비';
  }
  if (method.kind === 'card' && method.paymentAssetId && method.defaultFundingAssetId && method.paymentAssetId === method.defaultFundingAssetId) {
    return '납부 대기';
  }
  return '납부 준비';
};

export const getDefaultFundingAssetForMethod = (method: ResolvedPaymentMethod, accounts: readonly ExpenseAccountOptionDto[]): string => {
  if (method.defaultFundingAssetId && accounts.some((a) => a.id === method.defaultFundingAssetId)) {
    return method.defaultFundingAssetId;
  }
  const ownerBank = accounts.find((a) => a.ownerMemberId === method.ownerMemberId && a.subtype === 'bank_account' && a.status === 'active');
  return ownerBank?.id ?? accounts.find((a) => a.status === 'active')?.id ?? '';
};

export const isCreditCardMethod = (method: ResolvedPaymentMethod): boolean => method.kind === 'card' && method.cardType !== 'debit';

const addMonthsToPeriod = (ym: PeriodMonthValue, delta: number): PeriodMonthValue => {
  const zeroBased = ym.year * 12 + (ym.month - 1) + delta;
  return { year: Math.floor(zeroBased / 12), month: (((zeroBased % 12) + 12) % 12) + 1 };
};

const formatYearMonthDot = (ym: PeriodMonthValue): string => `${ym.year}.${String(ym.month).padStart(2, '0')}`;

export const distributeInstallmentRemainingPrincipal = (totalBalance: number, count: number): number[] => {
  if (count <= 0) return [];
  const safeTotal = Math.max(0, Math.trunc(totalBalance));
  const base = Math.floor(safeTotal / count);
  const remainder = safeTotal % count;
  return Array.from({ length: count }, (_, index) => (index === 0 ? base + remainder : base));
};

export const computeRecommendedInstallmentPrincipal = (actualPaid: number, months: number, round: number): number => {
  const safeMonths = Math.max(2, Math.min(120, Math.trunc(months)));
  const safeRound = Math.max(1, Math.min(safeMonths, Math.trunc(round)));
  const base = Math.floor(Math.max(0, actualPaid) / safeMonths);
  const remainder = Math.max(0, actualPaid) % safeMonths;
  return safeRound === 1 ? base + remainder : base;
};

const computeInstallmentBalanceMetrics = (draft: ExpenseFormDraft, actualPaid: number, months: number, round: number) => {
  if (draft.installmentFixedPrincipalSum !== undefined) {
    const fixedPrincipal = Math.max(0, Math.trunc(draft.installmentFixedPrincipalSum));
    const availablePrincipalBalance = Math.max(0, actualPaid - fixedPrincipal);
    const remainingEditableCount = Math.max(1, draft.installmentRemainingEditableCount ?? months - round + 1);
    const shares = distributeInstallmentRemainingPrincipal(availablePrincipalBalance, remainingEditableCount);
    return {
      excludedPriorPrincipal: fixedPrincipal,
      availablePrincipalBalance,
      remainingEditableCount,
      recommendedPrincipal: shares[0] ?? 0
    };
  }

  let impliedPrior = 0;
  for (let i = 1; i < round; i += 1) {
    impliedPrior += computeRecommendedInstallmentPrincipal(actualPaid, months, i);
  }
  const availablePrincipalBalance = Math.max(0, actualPaid - impliedPrior);
  const remainingEditableCount = Math.max(1, months - round + 1);
  return {
    excludedPriorPrincipal: impliedPrior,
    availablePrincipalBalance,
    remainingEditableCount,
    recommendedPrincipal: computeRecommendedInstallmentPrincipal(actualPaid, months, round)
  };
};

export const computeAutoBudgetMonth = (draft: ExpenseFormDraft) => {
  const viewed = draft.viewedMonth;
  const dateMonth = draft.transactionDate ? { year: draft.transactionDate.getFullYear(), month: draft.transactionDate.getMonth() + 1 } : viewed;
  if (draft.paymentPlan === 'installment') {
    const months = Math.max(2, Math.min(120, Math.trunc(draft.installmentMonths ?? 3)));
    const round = Math.max(1, Math.min(months, Math.trunc(draft.installmentRound ?? 1)));
    const keepMonth = draft.initialBudgetMonth && draft.initialTransactionDate === formatIsoDate(draft.transactionDate) && draft.initialInstallmentRound === round;
    const current = keepMonth ? { year: Number(draft.initialBudgetMonth!.slice(0, 4)), month: Number(draft.initialBudgetMonth!.slice(5, 7)) } : addMonthsToPeriod(dateMonth, round - 1);
    const firstRemainText =
      round < months ? ` · 잔여 ${round + 1}~${months}회차 ${formatYearMonthDot(addMonthsToPeriod(current, 1))}~${formatYearMonthDot(addMonthsToPeriod(current, months - round))}` : ' · 마지막 회차';
    return {
      period: current,
      monthText: formatYearMonthDot(current),
      detailText: `${round}/${months}회차 반영월${firstRemainText}`
    };
  }

  return {
    period: dateMonth,
    monthText: formatYearMonthDot(dateMonth),
    detailText: draft.isFixedExpenseGenerated ? '예정일 기준 자동 산정' : '거래일 기준 자동 산정'
  };
};

// 선불금·포인트 사용액은 카드 승인(지출) 금액과 완전히 별도로 취급한다.
export const getExpenseApprovedAmount = (draft: ExpenseFormDraft) => {
  if (draft.paymentPlan === 'installment') {
    return Math.max(0, Math.trunc(draft.paymentAmount ?? 0));
  }
  const hasAnySplitAmount = draft.splits.some((row) => row.amount != null);
  if (hasAnySplitAmount) {
    return draft.splits.reduce((sum, row) => sum + Math.max(0, Math.trunc(row.amount ?? 0)), 0);
  }
  return Math.max(0, Math.trunc(draft.paymentAmount ?? 0));
};

export const getExpenseInstallmentPrincipal = (draft: ExpenseFormDraft) => {
  const hasAnySplitAmount = draft.splits.some((row) => row.amount != null);
  if (hasAnySplitAmount) {
    return draft.splits.reduce((sum, row) => sum + Math.max(0, Math.trunc(row.amount ?? 0)), 0);
  }
  return Math.max(0, Math.trunc(draft.installmentPrincipal ?? 0));
};

export const syncExpenseSplitsDraft = (draft: ExpenseFormDraft, methods: readonly ResolvedPaymentMethod[]): ExpenseFormDraft => {
  const method = resolvePaymentMethodFromDraft(draft, methods);
  const isCard = method.kind === 'card';
  const isInstallment = draft.paymentPlan === 'installment';
  const isInterest = isCard && isInstallment && draft.installmentType === 'interest';
  const hasAnySplitAmount = draft.splits.some((row) => row.amount != null);
  const splitSum = draft.splits.reduce((sum, row) => sum + Math.max(0, Math.trunc(row.amount ?? 0)), 0);
  const weights = draft.splits.map((row) => Math.max(0, Math.trunc(row.amount ?? 0)));

  const totalDiscount = isCard ? Math.max(0, Math.trunc(draft.cardDiscount ?? 0)) : 0;
  const totalFee = isInterest ? Math.max(0, Math.trunc(draft.installmentFee ?? 0)) : 0;
  // 기존 배분이 현재 총액과 맞으면 메모 등 다른 항목을 저장할 때도 그대로 유지한다.
  const savedDiscounts = draft.splits.map((row) => row.discount ?? 0);
  const savedFees = draft.splits.map((row) => row.installmentFee ?? 0);
  const preserveDiscounts =
    draft.mode === 'edit' && savedDiscounts.reduce((sum, value) => sum + value, 0) === totalDiscount && savedDiscounts.every((value, index) => value >= 0 && value <= (weights[index] ?? 0));
  const preserveFees = draft.mode === 'edit' && savedFees.reduce((sum, value) => sum + value, 0) === totalFee && savedFees.every((value) => value >= 0);
  const discounts = preserveDiscounts ? savedDiscounts : distributeSplitAdjustmentByWeights(totalDiscount, weights, true);
  const fees = preserveFees ? savedFees : distributeSplitAdjustmentByWeights(totalFee, weights, false);

  return {
    ...draft,
    ...(isInstallment ? { installmentPrincipal: hasAnySplitAmount ? splitSum : null } : { paymentAmount: hasAnySplitAmount ? splitSum : null }),
    splits: draft.splits.map((row, index) => ({
      ...row,
      discount: discounts[index] ?? 0,
      installmentFee: fees[index] ?? 0
    }))
  };
};

export const computeExpensePreview = (draft: ExpenseFormDraft, method: ResolvedPaymentMethod, memberNamesById: ReadonlyMap<string, string>) => {
  const isCardMethod = method.kind === 'card';
  const approved = getExpenseApprovedAmount(draft);
  const discount = isCardMethod ? Math.max(0, Math.trunc(draft.cardDiscount ?? 0)) : 0;
  const points = isCardMethod ? Math.max(0, Math.trunc(draft.cardPoints ?? 0)) : 0;
  const actualPaid = Math.max(0, approved - discount);

  const months = Math.max(2, Math.min(120, Math.trunc(draft.installmentMonths ?? 3)));
  const round = Math.max(1, Math.min(months, Math.trunc(draft.installmentRound ?? 1)));
  const { excludedPriorPrincipal, availablePrincipalBalance, remainingEditableCount, recommendedPrincipal } = computeInstallmentBalanceMetrics(draft, approved, months, round);

  const principal = draft.paymentPlan === 'installment' ? getExpenseInstallmentPrincipal(draft) : 0;
  const fee = draft.installmentType === 'interest-free' ? 0 : Math.max(0, Math.trunc(draft.installmentFee ?? 0));
  const installmentRoundTotal = Math.max(0, principal - discount) + fee;

  const remainingAfterCurrentCount = Math.max(0, remainingEditableCount - 1);
  const remainingAfterCurrentBalance = Math.max(0, availablePrincipalBalance - principal);

  const recoveryTarget = draft.recoveries.reduce((sum, rec) => sum + Math.max(0, Math.trunc(rec.targetAmount ?? 0)), 0);
  const recoveryUncollected = draft.recoveries.reduce((sum, rec) => sum + Math.max(0, Math.trunc(rec.targetAmount ?? 0) - Math.trunc(rec.receivedAmount ?? 0)), 0);
  const recoveryTargetNames = draft.recoveries
    .filter((rec) => (rec.targetAmount ?? 0) > 0)
    .map((rec) => (rec.counterpartyMemberId ? (memberNamesById.get(rec.counterpartyMemberId) ?? '구성원') : rec.counterpartyName.trim()))
    .filter(Boolean);

  const baseRoundAmount = draft.paymentPlan === 'installment' ? installmentRoundTotal : actualPaid;
  const livingBudgetExpense = baseRoundAmount - recoveryTarget;
  const paymentReserve = baseRoundAmount;

  let cardPerformanceAmount: number | null = 0;
  let cardPerformanceNote = '';
  if (isCardMethod) {
    if (method.hasPerformanceCondition === false) {
      cardPerformanceAmount = 0;
      cardPerformanceNote = '실적 조건 없음';
    } else if (draft.needsPerformanceChoice) {
      cardPerformanceAmount = null;
      cardPerformanceNote = '실적 포함 여부 확인 필요';
    } else if (!draft.includeInCardPerformance || (discount > 0 && draft.discountPerformanceRule === CARD_DISCOUNT_PERFORMANCE_RULES.EXCLUDED)) {
      cardPerformanceAmount = 0;
      cardPerformanceNote = '제외 선택';
    } else if (draft.paymentPlan === 'installment') {
      if (!method.performanceRuleConfirmed) {
        cardPerformanceAmount = null;
        cardPerformanceNote = '카드 조건 확인 필요';
      } else if (method.installmentRule === 'monthly_payment') {
        if (discount > 0 && draft.discountPerformanceRule === CARD_DISCOUNT_PERFORMANCE_RULES.APPROVED_AMOUNT) {
          const base = Math.floor(approved / months);
          const remainder = approved % months;
          const grossPrincipal = base + (round <= remainder ? 1 : 0);
          cardPerformanceAmount = grossPrincipal + Math.max(0, installmentRoundTotal - principal);
        } else {
          cardPerformanceAmount = installmentRoundTotal;
        }
        cardPerformanceNote = `${round}/${months}회차 인정`;
      } else if (method.installmentRule !== 'first_month_total' && method.installmentRule !== null) {
        cardPerformanceAmount = null;
        cardPerformanceNote = '할부 실적 인정 방식 확인 필요';
      } else if (round > 1) {
        cardPerformanceAmount = 0;
        cardPerformanceNote = '1회차 승인월 반영 완료';
      } else {
        cardPerformanceAmount = discount > 0 && draft.discountPerformanceRule === CARD_DISCOUNT_PERFORMANCE_RULES.APPROVED_AMOUNT ? approved : actualPaid;
        cardPerformanceNote = '첫 달 전액 인정';
      }
    } else if (discount > 0) {
      if (draft.discountPerformanceRule === CARD_DISCOUNT_PERFORMANCE_RULES.APPROVED_AMOUNT) {
        cardPerformanceAmount = approved;
        cardPerformanceNote = '승인액 전체 반영';
      } else if (draft.discountPerformanceRule === CARD_DISCOUNT_PERFORMANCE_RULES.ACTUAL_PAID) {
        cardPerformanceAmount = actualPaid;
        cardPerformanceNote = '할인 후 결제액 반영';
      } else {
        cardPerformanceAmount = null;
        cardPerformanceNote = '할인 거래 기준 선택 필요';
      }
    } else if (!method.performanceRuleConfirmed) {
      cardPerformanceAmount = null;
      cardPerformanceNote = '카드 조건 확인 필요';
    } else {
      cardPerformanceAmount = actualPaid;
    }
  }

  return {
    approved,
    discount,
    points,
    actualPaid,
    months,
    round,
    recommendedPrincipal,
    excludedPriorPrincipal,
    availablePrincipalBalance,
    remainingAfterCurrentCount,
    remainingAfterCurrentBalance,
    principal,
    fee,
    installmentRoundTotal,
    recoveryTarget,
    recoveryUncollected,
    recoveryTargetNames,
    livingBudgetExpense,
    paymentReserve,
    isCardMethod,
    cardPerformanceAmount,
    cardPerformanceNote,
    autoBudgetMonth: computeAutoBudgetMonth(draft)
  };
};

export const syncSingleSplitDraft = (draft: ExpenseFormDraft, methods: readonly ResolvedPaymentMethod[], _memberNamesById: ReadonlyMap<string, string>): ExpenseFormDraft => {
  const method = resolvePaymentMethodFromDraft(draft, methods);
  const isCard = method.kind === 'card';
  const isInstallment = draft.paymentPlan === 'installment';
  const isInterest = isCard && isInstallment && draft.installmentType === 'interest';

  if (draft.splits.length === 1) {
    const current = draft.splits[0];
    if (!current) return draft;
    const rawAmount = isInstallment ? draft.installmentPrincipal : draft.paymentAmount;
    const targetAmount = rawAmount != null && rawAmount >= 0 ? Math.trunc(rawAmount) : null;
    const targetDiscount = isCard ? Math.min(Math.max(0, targetAmount ?? 0), Math.max(0, Math.trunc(draft.cardDiscount ?? 0))) : 0;
    const targetFee = isInterest ? Math.max(0, Math.trunc(draft.installmentFee ?? 0)) : 0;
    return {
      ...draft,
      splits: [{ ...current, amount: targetAmount, discount: targetDiscount, installmentFee: targetFee }]
    };
  }

  return syncExpenseSplitsDraft(draft, methods);
};

export const withAutoInstallmentPrincipal = (
  prevDraft: ExpenseFormDraft,
  nextDraft: ExpenseFormDraft,
  methods: readonly ResolvedPaymentMethod[],
  memberNamesById: ReadonlyMap<string, string>
): ExpenseFormDraft => {
  if (nextDraft.paymentPlan !== 'installment') {
    return syncSingleSplitDraft(nextDraft, methods, memberNamesById);
  }
  // 회차 구조가 바뀌면 저장 당시의 고정 원금과 남은 회차 수를 재사용하지 않는다.
  if (prevDraft.paymentPlan !== nextDraft.paymentPlan || prevDraft.installmentMonths !== nextDraft.installmentMonths || prevDraft.installmentRound !== nextDraft.installmentRound) {
    nextDraft = { ...nextDraft, installmentFixedPrincipalSum: undefined, installmentRemainingEditableCount: undefined };
  }
  const prevMethod = resolvePaymentMethodFromDraft(prevDraft, methods);
  const nextMethod = resolvePaymentMethodFromDraft(nextDraft, methods);
  const prevPreview = computeExpensePreview(prevDraft, prevMethod, memberNamesById);
  const nextPreview = computeExpensePreview(nextDraft, nextMethod, memberNamesById);

  const prevPrincipal = getExpenseInstallmentPrincipal(prevDraft);
  const nextPrincipal = getExpenseInstallmentPrincipal(nextDraft);
  const shouldAutoFill =
    prevDraft.paymentPlan !== 'installment' ||
    nextPrincipal === 0 ||
    prevPrincipal === 0 ||
    prevPrincipal === prevPreview.recommendedPrincipal;

  const resolvedPrincipal = shouldAutoFill ? (nextPreview.recommendedPrincipal > 0 ? nextPreview.recommendedPrincipal : null) : (nextPrincipal > 0 ? nextPrincipal : null);
  if (!shouldAutoFill) {
    return syncExpenseSplitsDraft({ ...nextDraft, installmentPrincipal: resolvedPrincipal }, methods);
  }

  if (nextDraft.splits.length > 1 && resolvedPrincipal !== null) {
    const shares = distributeInstallmentRemainingPrincipal(resolvedPrincipal, nextDraft.splits.length);
    return syncExpenseSplitsDraft(
      {
        ...nextDraft,
        installmentPrincipal: resolvedPrincipal,
        splits: nextDraft.splits.map((row, index) => ({ ...row, amount: shares[index] ?? 0 }))
      },
      methods
    );
  }

  return syncSingleSplitDraft(
    {
      ...nextDraft,
      installmentPrincipal: resolvedPrincipal
    },
    methods,
    memberNamesById
  );
};

export type ExpenseValidationFieldErrors = {
  merchant: boolean;
  transactionDate: boolean;
  paymentMethod: boolean;
  paymentAmount: boolean;
  prepaidAmount: boolean;
  cardDiscount: boolean;
  discountPerformanceRule: boolean;
  prepaidReceiptAmount: boolean;
  cardPoints: boolean;
  installmentMonths: boolean;
  installmentRound: boolean;
  installmentPrincipal: boolean;
  installmentFee: boolean;
  splitCategories: Record<string, boolean>;
  splitAmounts: Record<string, boolean>;
  splitAdjustments: Record<string, boolean>;
  recoveryPersons: Record<string, boolean>;
  recoveryTargets: Record<string, boolean>;
  recoveryReceived: Record<string, boolean>;
  recoveryDepositAccounts: Record<string, boolean>;
  businessId: boolean;
  inputVatAmount: boolean;
};

export const validateExpenseTaxInfo = (taxInfo: ExpenseTaxInfo | undefined, checkTaxInfo: boolean): { errors: string[]; businessId: boolean; inputVatAmount: boolean } => {
  const errors: string[] = [];
  let businessId = false;
  let inputVatAmount = false;
  const isBusinessTaxSelected = taxInfo?.taxScope === 'business' || (Boolean(taxInfo?.isBusinessExpense) && taxInfo?.taxScope !== 'freelancer');

  if (checkTaxInfo && isBusinessTaxSelected && !taxInfo?.businessId) {
    errors.push('사업 경비에 연결할 사업자를 선택해 주세요.');
    businessId = true;
  }
  if (checkTaxInfo && isBusinessTaxSelected && (taxInfo?.inputVatAmount ?? 0) < 0) {
    errors.push('매입 부가세는 0원 이상으로 입력해 주세요.');
    inputVatAmount = true;
  }
  return { errors, businessId, inputVatAmount };
};

export const validateExpenseDraftDetailed = (
  draft: ExpenseFormDraft,
  methods: readonly ResolvedPaymentMethod[],
  memberNamesById: ReadonlyMap<string, string>,
  options?: { checkTaxInfo?: boolean; createdMonthKeys?: ReadonlySet<string> }
): { errors: string[]; fieldErrors: ExpenseValidationFieldErrors } => {
  const checkTaxInfo = options?.checkTaxInfo ?? true;
  const errors: string[] = [];
  const fieldErrors: ExpenseValidationFieldErrors = {
    merchant: false,
    transactionDate: false,
    paymentMethod: false,
    paymentAmount: false,
    prepaidAmount: false,
    cardDiscount: false,
    discountPerformanceRule: false,
    prepaidReceiptAmount: false,
    cardPoints: false,
    installmentMonths: false,
    installmentRound: false,
    installmentPrincipal: false,
    installmentFee: false,
    splitCategories: {},
    splitAmounts: {},
    splitAdjustments: {},
    recoveryPersons: {},
    recoveryTargets: {},
    recoveryReceived: {},
    recoveryDepositAccounts: {},
    businessId: false,
    inputVatAmount: false
  };

  const method = resolvePaymentMethodFromDraft(draft, methods);
  const metrics = computeExpensePreview(draft, method, memberNamesById);

  if (!draft.paymentMethodKey || (!method.cardId && !method.assetId)) {
    errors.push('결제 수단을 선택해 주세요.');
    fieldErrors.paymentMethod = true;
  }
  if (!draft.merchant.trim()) {
    errors.push('사용처를 입력해 주세요.');
    fieldErrors.merchant = true;
  }
  if (!draft.transactionDate) {
    errors.push('거래일을 선택해 주세요.');
    fieldErrors.transactionDate = true;
  } else {
    if (draft.paymentStatus === '납부 완료' && isFutureTransactionDate(draft.transactionDate)) {
      errors.push('미래 거래일은 납부 완료로 등록할 수 없어요.');
    }
    if (draft.paymentPlan === 'lump-sum' && options?.createdMonthKeys && options.createdMonthKeys.size > 0 && !options.createdMonthKeys.has(metrics.autoBudgetMonth.monthText.replace('.', '-'))) {
      errors.push(`아직 가계부가 생성되지 않은 월(${metrics.autoBudgetMonth.monthText})에는 지출을 등록할 수 없어요.`);
      fieldErrors.transactionDate = true;
    }
  }
  const effectiveFundingAssetId = draft.fundingAssetId || (method.kind === 'card' ? method.defaultFundingAssetId : method.paymentAssetId);
  const requiresTransfer = Boolean(effectiveFundingAssetId && method.paymentAssetId && effectiveFundingAssetId !== method.paymentAssetId);
  const blocksDirectStatus = metrics.actualPaid === 0 && requiresTransfer && (draft.mode === 'create' || (draft.initialPaymentStatus ?? draft.paymentStatus) === '납부 준비');
  if (blocksDirectStatus && (draft.paymentStatus === '납부 대기' || draft.paymentStatus === '납부 완료')) {
    errors.push('출금계좌와 결제계좌가 다른 0원 지출은 납부 준비 상태로 저장해 주세요.');
  }
  const isInstallment = draft.paymentPlan === 'installment';
  const hasAnySplitAmount = draft.splits.some((row) => row.amount != null);
  const splitSum = draft.splits.reduce((sum, row) => sum + Math.max(0, Math.trunc(row.amount ?? 0)), 0);

  if (isInstallment) {
    if (draft.paymentAmount == null || draft.paymentAmount < 0) {
      errors.push('할부 총액을 0원 이상으로 입력해 주세요.');
      fieldErrors.paymentAmount = true;
    }
  } else if (!hasAnySplitAmount && (draft.paymentAmount == null || draft.paymentAmount < 0)) {
    errors.push('결제 금액을 0원 이상으로 입력해 주세요.');
    fieldErrors.paymentAmount = true;
    for (const row of draft.splits) fieldErrors.splitAmounts[row.id] = true;
  }

  if (draft.prepaidAmount != null && draft.prepaidAmount < 0) {
    errors.push('선불금·포인트 사용액은 0원 이상으로 입력해 주세요.');
    fieldErrors.prepaidAmount = true;
  }
  if (metrics.approved > 0 && metrics.isCardMethod && metrics.discount > metrics.approved) {
    errors.push(`할인 금액(${formatWon(metrics.discount)})이 결제 금액(${formatWon(metrics.approved)})보다 클 수 없어요.`);
    fieldErrors.cardDiscount = true;
  } else if (draft.paymentPlan === 'installment' && metrics.isCardMethod && metrics.principal > 0 && metrics.discount > metrics.principal) {
    errors.push(`할인 금액(${formatWon(metrics.discount)})이 이번 회차 납부원금(${formatWon(metrics.principal)})보다 클 수 없어요.`);
    fieldErrors.cardDiscount = true;
  }
  if (metrics.isCardMethod && method.hasPerformanceCondition !== false && draft.needsPerformanceChoice) {
    errors.push('카드 실적 포함 여부를 선택해 주세요.');
    fieldErrors.discountPerformanceRule = true;
  } else if (metrics.isCardMethod && method.hasPerformanceCondition !== false && metrics.discount > 0 && draft.includeInCardPerformance && !draft.discountPerformanceRule) {
    errors.push('할인 거래의 카드 실적 반영 방식을 선택해 주세요.');
    fieldErrors.discountPerformanceRule = true;
  }
  const issued = draft.prepaidReceiptAmount ?? 0;
  if (draft.prepaidReceiptType && draft.prepaidReceiptType !== '미발급' && !issued) {
    errors.push('선불금 현금영수증 발급 금액을 입력해 주세요.');
    fieldErrors.prepaidReceiptAmount = true;
  } else if (issued < 0 || issued > (draft.prepaidAmount ?? 0) || (draft.prepaidReceiptType === '미발급' && issued)) {
    errors.push('현금영수증 발급 금액은 선불금·포인트 사용액 이내로 입력해 주세요.');
    fieldErrors.prepaidReceiptAmount = true;
  }

  if (metrics.isCardMethod && (draft.cardPoints ?? 0) < 0) {
    errors.push('포인트 적립은 0 이상 정수로 입력해 주세요.');
    fieldErrors.cardPoints = true;
  }

  if (draft.paymentPlan === 'installment') {
    if (!isCreditCardMethod(method)) {
      errors.push('신용카드만 할부를 선택할 수 있어요.');
    }
    const rawMonths = draft.installmentMonths ?? 0;
    if (!Number.isInteger(rawMonths) || rawMonths < 2 || rawMonths > 120) {
      errors.push('할부 개월은 2~120개월 사이의 정수로 입력해 주세요.');
      fieldErrors.installmentMonths = true;
    }
    const rawRound = draft.installmentRound ?? 0;
    if (!Number.isInteger(rawRound) || rawRound < 1 || rawRound > metrics.months) {
      errors.push(`이번 회차는 1~${metrics.months}회차 범위여야 해요.`);
      fieldErrors.installmentRound = true;
    }
    const installmentPrincipal = metrics.principal;
    if (installmentPrincipal <= 0) {
      errors.push('이번 회차 납부원금을 0원보다 크게 입력해 주세요.');
      fieldErrors.installmentPrincipal = true;
      for (const row of draft.splits) fieldErrors.splitAmounts[row.id] = true;
    }
    if (installmentPrincipal > metrics.availablePrincipalBalance) {
      errors.push(`이번 회차 납부원금은 남은 원금 잔액(${formatWon(metrics.availablePrincipalBalance)})을 초과할 수 없어요.`);
      fieldErrors.installmentPrincipal = true;
      for (const row of draft.splits) fieldErrors.splitAmounts[row.id] = true;
    } else if (metrics.remainingAfterCurrentCount === 0 && installmentPrincipal !== metrics.availablePrincipalBalance) {
      errors.push(`남은 할부 회차가 없어 이번 회차 납부원금은 남은 원금 잔액(${formatWon(metrics.availablePrincipalBalance)})과 일치해야 해요.`);
      fieldErrors.installmentPrincipal = true;
      for (const row of draft.splits) fieldErrors.splitAmounts[row.id] = true;
    }
    if (metrics.installmentRoundTotal <= 0) {
      errors.push('이번 회차 총 납부액이 0원보다 커야 해요.');
      fieldErrors.installmentPrincipal = true;
      for (const row of draft.splits) fieldErrors.splitAmounts[row.id] = true;
      if (draft.installmentType === 'interest') fieldErrors.installmentFee = true;
    }
  }

  const isInterestInstallment = metrics.isCardMethod && isInstallment && draft.installmentType === 'interest';
  const expectedAmount = isInstallment ? metrics.principal : metrics.approved;

  for (const row of draft.splits) {
    if (!row.categoryId) fieldErrors.splitCategories[row.id] = true;
    const allowZeroRow = (!isInstallment && draft.splits.length === 1 && row.amount === 0) || (isInterestInstallment && (draft.installmentFee ?? 0) > 0 && draft.splits.length === 1 && row.amount === 0);
    if (row.amount == null || row.amount < 0 || (row.amount === 0 && !allowZeroRow)) {
      if (draft.splits.length > 1 || (row.amount != null && row.amount < 0)) {
        fieldErrors.splitAmounts[row.id] = true;
      }
    }
  }
  if (Object.keys(fieldErrors.splitCategories).length > 0) errors.push(draft.splits.length === 1 ? '지출 분류를 선택해 주세요.' : '모든 분할 항목의 분류를 선택해 주세요.');
  if (draft.splits.length > 1 && Object.keys(fieldErrors.splitAmounts).length > 0 && !fieldErrors.installmentPrincipal) {
    errors.push('모든 분할 항목의 금액은 0원보다 커야 해요.');
  }

  if (isInstallment && expectedAmount >= 0 && hasAnySplitAmount && splitSum !== expectedAmount) {
    errors.push(
      `분류별 원금 합계(${formatWon(splitSum)})가 이번 회차 납부원금(${formatWon(expectedAmount)})과 일치해야 해요.`
    );
    for (const row of draft.splits) fieldErrors.splitAmounts[row.id] = true;
  }

  if (isInterestInstallment && (draft.installmentFee ?? 0) < 0) {
    errors.push('이자·수수료는 0원 이상이어야 해요.');
    fieldErrors.installmentFee = true;
  }

  for (const rec of draft.recoveries) {
    if (!rec.counterpartyMemberId && rec.counterpartyName.trim().length === 0) fieldErrors.recoveryPersons[rec.id] = true;
    if ((rec.targetAmount ?? 0) <= 0) fieldErrors.recoveryTargets[rec.id] = true;
    if ((rec.receivedAmount ?? 0) > (rec.targetAmount ?? 0)) fieldErrors.recoveryReceived[rec.id] = true;
    if ((rec.receivedAmount ?? 0) > 0 && !rec.depositAccountId) fieldErrors.recoveryDepositAccounts[rec.id] = true;
  }
  if (Object.keys(fieldErrors.recoveryPersons).length > 0) errors.push('회수 상대 이름을 입력해 주세요.');
  if (Object.keys(fieldErrors.recoveryTargets).length > 0) errors.push('총 받을 금액은 0원보다 커야 해요.');
  if (Object.keys(fieldErrors.recoveryReceived).length > 0) errors.push('받은 금액이 총 받을 금액보다 클 수 없어요.');
  if (Object.keys(fieldErrors.recoveryDepositAccounts).length > 0) errors.push('받은 금액을 반영할 입금 계좌를 선택해 주세요.');
  if (metrics.recoveryTarget > (isInstallment ? metrics.installmentRoundTotal : metrics.actualPaid)) {
    errors.push(isInstallment ? '총 받을 금액이 이번 회차 납부액을 초과할 수 없어요.' : '총 받을 금액 합계가 전체 실결제 금액을 초과할 수 없어요.');
    for (const rec of draft.recoveries) {
      if ((rec.targetAmount ?? 0) > 0) fieldErrors.recoveryTargets[rec.id] = true;
    }
  }

  const taxValidation = validateExpenseTaxInfo(draft.taxInfo, checkTaxInfo);
  if (taxValidation.errors.length > 0) {
    errors.push(...taxValidation.errors);
    fieldErrors.businessId = taxValidation.businessId;
    fieldErrors.inputVatAmount = taxValidation.inputVatAmount;
  }

  return { errors, fieldErrors };
};

export { computeExpenseBodyBalanceDeltas, computeRecoveryBalanceDeltas, type ExpenseBodyBalancePlan } from './balance-deltas';
export { applyExpenseAssistantPatch, createEmptyExpenseDraft, toExpenseFormDraft, toExpenseMutationPayload, toPrepaidDraft, toPrepaidPayload } from './draft-transforms';
export { toPaymentStatusLabel };
