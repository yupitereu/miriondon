'use client';

import { CARD_DISCOUNT_PERFORMANCE_RULE_OPTIONS, CARD_DISCOUNT_PERFORMANCE_RULES, type CardDiscountPerformanceRule } from '@repo/domain';
import { DatePicker, PaymentStatusChip } from '@repo/ui-composition';
import {
  Badge,
  Button,
  Checkbox,
  Input,
  NoticeBox,
  NumberInput,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  cn
} from '@repo/ui-core';
import { CircleHelp, Lock, Plus, X } from 'lucide-react';
import { useState } from 'react';

import {
  computeExpensePreview,
  distributeInstallmentRemainingPrincipal,
  getDefaultFundingAssetForMethod,
  getDefaultPaymentStatusForMethod,
  isCreditCardMethod,
  isFutureTransactionDate,
  resolvePaymentMethodFromDraft,
  syncSingleSplitDraft,
  validateExpenseDraftDetailed,
  withAutoInstallmentPrincipal
} from '../model/calculations';
import { isCompletedEditLocked, type ExpenseFormDraft, type InstallmentType, type PaymentPlan, type PaymentStatus, type ResolvedPaymentMethod } from '../model/types';

import { ExpenseTaxSection, resolveExpenseTaxEligibility } from './ExpenseTaxSection';

import { FundingAccountSelect, MemberAvatar, MemberSelect, PaymentMethodIcon, PaymentMethodSelect } from '@/entities/ledger';
import { CategoryIconChip, getCategoryColorValue } from '@/features/ledger-budget';
import { formatWon } from '@/shared/lib';
import type { ExpenseAccountOptionDto, ExpenseCategoryOptionDto, ExpenseMemberOptionDto } from '@/shared/types';

const CUSTOM_RECOVERY_PERSON = '__custom__';

type ExpenseFormFieldsProps = {
  ledgerId: string;
  draft: ExpenseFormDraft;
  onChange: (next: ExpenseFormDraft) => void;
  methods: readonly ResolvedPaymentMethod[];
  categories: readonly ExpenseCategoryOptionDto[];
  members: readonly ExpenseMemberOptionDto[];
  accounts: readonly ExpenseAccountOptionDto[];
  memberNamesById: ReadonlyMap<string, string>;
  taxRecordingEnabled: boolean;
  idPrefix?: string;
  showFieldErrors?: boolean;
};

/** 단건 지출 입력·수정의 모든 필드와 실시간 반영 미리보기를 렌더링한다. */
export const ExpenseFormFields = ({
  ledgerId,
  draft,
  onChange,
  methods,
  categories,
  members,
  accounts,
  memberNamesById,
  taxRecordingEnabled,
  idPrefix = 'expense-form',
  showFieldErrors = false
}: ExpenseFormFieldsProps) => {
  const methodMeta = resolvePaymentMethodFromDraft(draft, methods);
  const recommendedIds = !draft.paymentMethodKey && draft.recommendedCardIds?.length ? new Set(draft.recommendedCardIds) : null;
  const isRecommended = (method: ResolvedPaymentMethod) => Boolean(method.cardId && recommendedIds?.has(method.cardId));
  const paymentOptions = recommendedIds ? [...methods].sort((a, b) => Number(isRecommended(b)) - Number(isRecommended(a))) : methods;
  const metrics = computeExpensePreview(draft, methodMeta, memberNamesById);
  const ownerMember = members.find((m) => m.id === methodMeta.ownerMemberId);
  const { showBusinessTax } = resolveExpenseTaxEligibility(ownerMember, methodMeta.kind, draft.taxInfo);
  const invalidFields = showFieldErrors ? validateExpenseDraftDetailed(draft, methods, memberNamesById, { checkTaxInfo: taxRecordingEnabled && showBusinessTax }).fieldErrors : null;

  const doneLocked = isCompletedEditLocked(draft);
  const laterRoundLocked = !doneLocked && draft.mode === 'edit' && draft.paymentPlan === 'installment' && (draft.initialInstallmentRound ?? draft.installmentRound ?? 1) >= 2;
  const siblingRoundsLocked = !doneLocked && draft.mode === 'edit' && draft.paymentPlan === 'installment' && Boolean(draft.hasLockedSiblingRounds);
  const baseFieldsLocked = doneLocked || laterRoundLocked || siblingRoundsLocked;

  const [discountExpanded, setDiscountExpanded] = useState(false);
  const [prepaidExpanded, setPrepaidExpanded] = useState(false);
  const prepaidVisible = prepaidExpanded || Boolean(draft.prepaidAmount);
  const [pointsExpanded, setPointsExpanded] = useState(false);
  const installmentAllowed = isCreditCardMethod(methodMeta);
  const effectiveFundingAssetId = draft.fundingAssetId || getDefaultFundingAssetForMethod(methodMeta, accounts);
  const requiresTransfer = Boolean(effectiveFundingAssetId && methodMeta.paymentAssetId && effectiveFundingAssetId !== methodMeta.paymentAssetId);
  const blocksDirectStatus = metrics.actualPaid === 0 && requiresTransfer && (draft.mode === 'create' || (draft.initialPaymentStatus ?? draft.paymentStatus) === '납부 준비');
  const discountAllowed = methodMeta.kind === 'card';
  const performanceControlsAllowed = discountAllowed && methodMeta.hasPerformanceCondition !== false;
  const hasDiscountValue = (draft.cardDiscount ?? 0) > 0 || draft.splits.some((row) => (row.discount ?? 0) > 0);
  const hasDiscountError = Boolean(invalidFields && (invalidFields.cardDiscount || (draft.paymentPlan !== 'installment' && Object.keys(invalidFields.splitAdjustments).length > 0)));
  const discountVisible = discountAllowed && (hasDiscountValue || hasDiscountError || discountExpanded);
  const hasPointsValue = (draft.cardPoints ?? 0) > 0;
  const hasPointsError = Boolean(invalidFields?.cardPoints);
  const pointsVisible = discountAllowed && (hasPointsValue || hasPointsError || pointsExpanded);

  const splitAdjMode: 'discount' | 'installment-fee' | 'none' = !discountAllowed
    ? 'none'
    : draft.paymentPlan !== 'installment'
      ? discountVisible
        ? 'discount'
        : 'none'
      : draft.installmentType === 'interest'
        ? 'installment-fee'
        : 'none';
  const hasSplitAdjColumn = splitAdjMode !== 'none';
  const splitAdjTotal = splitAdjMode === 'discount' ? metrics.discount : splitAdjMode === 'installment-fee' ? metrics.fee : 0;

  const activeCategories = categories.filter((c) => c.status === 'active' || draft.splits.some((s) => s.categoryId === c.id));
  const depositAccounts = accounts.filter((a) => a.status === 'active' || draft.recoveries.some((r) => r.depositAccountId === a.id));
  const groupedDepositAccounts = (() => {
    const groups = new Map<string, ExpenseAccountOptionDto[]>();
    for (const account of depositAccounts) {
      const key = account.ownerMemberId || '';
      const bucket = groups.get(key) ?? [];
      bucket.push(account);
      groups.set(key, bucket);
    }
    const memberOrder = new Map(members.map((member, index) => [member.id, index]));
    return Array.from(groups.entries()).sort(([a], [b]) => (memberOrder.get(a) ?? Number.MAX_SAFE_INTEGER) - (memberOrder.get(b) ?? Number.MAX_SAFE_INTEGER));
  })();
  const shouldGroupDepositAccounts = groupedDepositAccounts.length > 1;

  const handleAddSplit = () => {
    const expectedTotal = draft.paymentPlan === 'installment' ? metrics.principal : metrics.approved;
    const allocated = draft.splits.reduce((sum, row) => sum + Math.max(0, row.amount ?? 0), 0);
    const remaining = Math.max(0, expectedTotal - allocated);
    const usedIds = new Set(draft.splits.map((row) => row.categoryId));
    const nextCategoryId = activeCategories.find((c) => !usedIds.has(c.id))?.id ?? activeCategories[0]?.id ?? '';

    onChange({
      ...draft,
      splits: [
        ...draft.splits,
        {
          id: `split-${crypto.randomUUID()}`,
          categoryId: nextCategoryId,
          amount: remaining > 0 ? remaining : null,
          discount: 0,
          installmentFee: 0
        }
      ]
    });
  };

  const handleDistributeAdjustment = () => {
    const totalSplitAmount = draft.splits.reduce((sum, row) => sum + Math.max(0, row.amount ?? 0), 0);
    if (!hasSplitAdjColumn || totalSplitAmount <= 0 || splitAdjTotal <= 0) return;

    const fieldKey = splitAdjMode === 'discount' ? 'discount' : 'installmentFee';
    let distributedSoFar = 0;
    const nextSplits = draft.splits.map((row, index) => {
      if (index === draft.splits.length - 1) {
        return { ...row, [fieldKey]: Math.max(0, splitAdjTotal - distributedSoFar) };
      }
      const share = Math.round((Math.max(0, row.amount ?? 0) / totalSplitAmount) * splitAdjTotal);
      distributedSoFar += share;
      return { ...row, [fieldKey]: share };
    });

    onChange({ ...draft, splits: nextSplits });
  };

  const handleDistributeSplitAmount = () => {
    if (draft.splits.length <= 1 || splitExpected <= 0) return;
    const shares = distributeInstallmentRemainingPrincipal(splitExpected, draft.splits.length);
    onChange({
      ...draft,
      splits: draft.splits.map((row, index) => ({ ...row, amount: shares[index] ?? 0 }))
    });
  };

  const handlePrepaidChange = (value: number | null) => {
    const next = { ...draft, prepaidAmount: value, ...(!value ? { prepaidReceiptType: null, prepaidReceiptAmount: null } : {}) };
    onChange(withAutoInstallmentPrincipal(draft, next, methods, memberNamesById));
  };

  const handlePaymentMethodChange = (nextMethodKey: string) => {
    const nextMeta = methods.find((m) => m.key === nextMethodKey) ?? methodMeta;
    const shouldForceLumpSum = !isCreditCardMethod(nextMeta) && draft.paymentPlan === 'installment';
    const shouldResetDiscount = nextMeta.kind !== 'card';
    if (shouldResetDiscount) {
      setDiscountExpanded(false);
      setPointsExpanded(false);
    }
    const nextFundingAssetId = nextMethodKey === draft.paymentMethodKey ? draft.fundingAssetId || getDefaultFundingAssetForMethod(nextMeta, accounts) : getDefaultFundingAssetForMethod(nextMeta, accounts);
    const nextRequiresTransfer = Boolean(nextFundingAssetId && nextMeta.paymentAssetId && nextFundingAssetId !== nextMeta.paymentAssetId);
    const nextStatus =
      metrics.actualPaid === 0 && nextRequiresTransfer && (draft.mode === 'create' || (draft.initialPaymentStatus ?? draft.paymentStatus) === '납부 준비')
        ? '납부 준비'
        : draft.transactionDate && isFutureTransactionDate(draft.transactionDate) && draft.paymentStatus === '납부 완료'
          ? getDefaultPaymentStatusForMethod(nextMeta, draft.transactionDate)
          : draft.mode === 'create' && !draft.paymentStatusManuallySet
            ? getDefaultPaymentStatusForMethod(nextMeta, draft.transactionDate)
            : draft.paymentStatus;
    const nextSplits =
      shouldResetDiscount || shouldForceLumpSum
        ? draft.splits.map((row) => ({
            ...row,
            discount: shouldResetDiscount ? 0 : row.discount,
            installmentFee: shouldResetDiscount || shouldForceLumpSum ? 0 : row.installmentFee
          }))
        : draft.splits;
    const ownerChanged = nextMeta.ownerMemberId !== methodMeta.ownerMemberId;
    const clearedCashReceiptTaxInfo =
      nextMeta.kind === 'card' && draft.taxInfo?.cashReceiptType
        ? !draft.taxInfo.yearEndTaxType && !draft.taxInfo.isBusinessExpense
          ? undefined
          : { ...draft.taxInfo, cashReceiptType: undefined }
        : draft.taxInfo;
    const nextDraft: ExpenseFormDraft = {
      ...draft,
      paymentMethodKey: nextMethodKey,
      ...(draft.sourceKind === 'payment_assist' && nextMethodKey !== draft.paymentMethodKey
        ? { needsPerformanceChoice: nextMeta.kind === 'card' && nextMeta.hasPerformanceCondition !== false, includeInCardPerformance: false }
        : {}),
      userMemberId: draft.sourceKind === 'payment_assist' ? draft.userMemberId : nextMeta.ownerMemberId || draft.userMemberId,
      paymentPlan: shouldForceLumpSum ? 'lump-sum' : draft.paymentPlan,
      cardDiscount: shouldResetDiscount ? 0 : draft.cardDiscount,
      discountPerformanceRule: shouldResetDiscount || nextMethodKey !== draft.paymentMethodKey ? null : draft.discountPerformanceRule,
      cardPoints: shouldResetDiscount ? 0 : draft.cardPoints,
      splits: nextSplits,
      paymentStatus: nextStatus,
      fundingAssetId: nextFundingAssetId,
      taxInfo: ownerChanged ? undefined : clearedCashReceiptTaxInfo
    };
    onChange(syncSingleSplitDraft(nextDraft, methods, memberNamesById));
  };

  const handleSelectPlan = (plan: PaymentPlan) => {
    if (plan === draft.paymentPlan || (plan === 'installment' && !installmentAllowed)) return;
    if (plan === 'installment') {
      const months = Math.max(2, Math.min(36, draft.installmentMonths ?? 3));
      onChange(
        withAutoInstallmentPrincipal(
          draft,
          {
            ...draft,
            paymentPlan: 'installment',
            installmentMonths: months,
            installmentRound: draft.installmentRound ?? 1,
            splits: draft.splits.map((row) => ({
              ...row,
              discount: 0,
              installmentFee: draft.installmentType === 'interest' ? (row.installmentFee ?? 0) : 0
            }))
          },
          methods,
          memberNamesById
        )
      );
      return;
    }

    onChange(
      syncSingleSplitDraft(
        {
          ...draft,
          paymentPlan: 'lump-sum',
          splits: draft.splits.map((row) => ({ ...row, installmentFee: 0 }))
        },
        methods,
        memberNamesById
      )
    );
  };

  const handleAddRecovery = () => {
    const defaultMember = members[draft.recoveries.length % Math.max(1, members.length)];
    const defaultDepositId = depositAccounts.find((a) => a.subtype === 'bank_account')?.id ?? depositAccounts[0]?.id ?? '';
    onChange({
      ...draft,
      recoveries: [
        ...draft.recoveries,
        {
          id: `rec-${crypto.randomUUID()}`,
          counterpartyMemberId: defaultMember?.id ?? null,
          counterpartyName: '',
          isCustomPerson: !defaultMember,
          targetAmount: metrics.actualPaid > 0 ? Math.round(metrics.actualPaid / 2) : null,
          receivedAmount: 0,
          depositAccountId: defaultDepositId
        }
      ]
    });
  };

  const splitSum = draft.splits.reduce((sum, row) => sum + Math.max(0, row.amount ?? 0), 0);
  const splitExpected = draft.paymentPlan === 'installment' ? metrics.principal : metrics.approved;
  const splitDiff = splitExpected - splitSum;
  const splitTargetLabel = draft.paymentPlan === 'installment' ? '이번 회차 납부원금' : draft.prepaidAmount ? '선불금 차감 후 금액' : '결제 금액';
  const splitAdjLabel = splitAdjMode === 'discount' ? '할인 금액' : '이자·수수료';
  const splitAdjSum = hasSplitAdjColumn ? draft.splits.reduce((sum, row) => sum + Math.max(0, Math.trunc((splitAdjMode === 'discount' ? row.discount : row.installmentFee) ?? 0)), 0) : 0;
  const splitAdjDiff = splitAdjTotal - splitAdjSum;
  const cardPerformanceControls = performanceControlsAllowed ? (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div className="flex items-center gap-1">
        <Checkbox
          id={`${idPrefix}-card-perf`}
          checked={draft.needsPerformanceChoice ? 'indeterminate' : draft.includeInCardPerformance}
          aria-invalid={draft.needsPerformanceChoice || undefined}
          className="data-[state=indeterminate]:border-destructive data-[state=indeterminate]:bg-destructive data-[state=indeterminate]:text-destructive-foreground"
          disabled={baseFieldsLocked}
          onCheckedChange={(checked) => {
            const includeInCardPerformance = checked === true;
            onChange({
              ...draft,
              includeInCardPerformance,
              needsPerformanceChoice: false,
              discountPerformanceRule:
                metrics.discount > 0 && includeInCardPerformance && draft.discountPerformanceRule === CARD_DISCOUNT_PERFORMANCE_RULES.EXCLUDED ? null : draft.discountPerformanceRule
            });
          }}
          wrapperClassName="min-h-8"
          label={<span className={cn('text-xs font-semibold', draft.needsPerformanceChoice ? 'text-destructive' : 'text-foreground')}>카드 실적 반영</span>}
        />
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="카드 실적 제외 조건 안내"
              className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <CircleHelp aria-hidden="true" className="size-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="z-[60] w-72 max-w-[calc(100vw-2rem)] p-3 text-xs">
            <p className="mb-1.5 font-bold text-foreground">카드 실적 제외 조건</p>
            {methodMeta.exclusionText?.trim() ? (
              <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">{methodMeta.exclusionText.trim()}</p>
            ) : (
              <p className="text-[11px] leading-relaxed text-muted-foreground">등록된 제외 조건 정보가 없어요. 카드사 안내를 확인해 주세요.</p>
            )}
          </PopoverContent>
        </Popover>
      </div>
      {metrics.discount > 0 && draft.includeInCardPerformance ? (
        <div className="w-[170px] max-w-full">
          <label htmlFor={`${idPrefix}-discount-performance-rule`} className="sr-only">
            할인 거래 실적 반영 기준
          </label>
          <Select
            value={draft.discountPerformanceRule === CARD_DISCOUNT_PERFORMANCE_RULES.EXCLUDED ? '' : (draft.discountPerformanceRule ?? '')}
            onValueChange={(value) => onChange({ ...draft, discountPerformanceRule: value as CardDiscountPerformanceRule })}
          >
            <SelectTrigger id={`${idPrefix}-discount-performance-rule`} aria-label="할인 거래 실적 반영 기준" invalid={Boolean(invalidFields?.discountPerformanceRule)} disabled={baseFieldsLocked}>
              <SelectValue placeholder="실적 반영 기준" />
            </SelectTrigger>
            <SelectContent>
              {CARD_DISCOUNT_PERFORMANCE_RULE_OPTIONS.filter((option) => option.value !== CARD_DISCOUNT_PERFORMANCE_RULES.EXCLUDED).map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>
  ) : null;

  return (
    <div className="flex flex-col gap-3.5">
      {doneLocked ? (
        <NoticeBox variant="warning" className="text-xs">
          {discountAllowed
            ? "납부 완료된 거래는 결제 수단·결제 금액·할인을 바로 고칠 수 없어요. 수정이 필요하면 아래 납부 상태를 '납부 대기' 또는 '납부 준비'로 먼저 변경해 저장하세요."
            : "납부 완료된 거래는 결제 수단·결제 금액을 바로 고칠 수 없어요. 수정이 필요하면 아래 납부 상태를 '납부 대기' 또는 '납부 준비'로 먼저 변경해 저장하세요."}
        </NoticeBox>
      ) : null}

      {/* Section 1: 지출 정보 */}
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 md:p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">지출 정보</h3>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${idPrefix}-merchant`} className="text-xs font-semibold text-foreground">
              사용처
            </label>
            <Input
              id={`${idPrefix}-merchant`}
              value={draft.merchant}
              invalid={Boolean(invalidFields?.merchant)}
              onChange={(event) => onChange({ ...draft, merchant: event.target.value })}
              placeholder="예: 강남역 점심 회식"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${idPrefix}-memo`} className="text-xs font-semibold text-foreground">
              상세내역 <span className="text-[11px] font-normal text-muted-foreground">(선택)</span>
            </label>
            <Input id={`${idPrefix}-memo`} value={draft.memo} onChange={(event) => onChange({ ...draft, memo: event.target.value })} placeholder="예: 팀 점심 회식 · 2인 정산" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-foreground">거래일</span>
            <DatePicker
              value={draft.transactionDate}
              invalid={Boolean(invalidFields?.transactionDate)}
              onChange={(date) => {
                const nextStatus =
                  date && isFutureTransactionDate(date) && draft.paymentStatus === '납부 완료'
                    ? getDefaultPaymentStatusForMethod(methodMeta, date)
                    : date && methodMeta.kind !== 'card' && !draft.paymentStatusManuallySet
                      ? getDefaultPaymentStatusForMethod(methodMeta, date)
                      : draft.paymentStatus;
                onChange({
                  ...draft,
                  transactionDate: date,
                  paymentStatus: nextStatus,
                  fundingAssetId: draft.fundingAssetId || getDefaultFundingAssetForMethod(methodMeta, accounts)
                });
              }}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-foreground">결제 수단</span>
            <PaymentMethodSelect
              ledgerId={ledgerId}
              value={draft.paymentMethodKey}
              disabled={baseFieldsLocked}
              invalid={Boolean(invalidFields?.paymentMethod)}
              memberNamesById={memberNamesById}
              preferredOwnerMemberId={draft.userMemberId}
              onValueChange={handlePaymentMethodChange}
              options={paymentOptions.map((method) => ({
                value: method.key,
                label: method.label,
                ownerMemberId: method.ownerMemberId,
                kind: method.kind,
                recommended: isRecommended(method),
                issuer: method.issuer,
                plateColor: method.plateColor,
                plateOrientation: method.plateOrientation
              }))}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <div className="flex min-h-5 items-center">
              <span className="text-xs font-semibold text-foreground">실사용자</span>
            </div>
            <MemberSelect
              ledgerId={ledgerId}
              label="실사용자"
              options={members.map((m) => ({ id: m.id }))}
              value={draft.userMemberId}
              onChange={(userMemberId) => onChange({ ...draft, userMemberId })}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1">
              <span className="text-xs font-semibold text-foreground">납부 상태</span>
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="납부 상태 안내"
                    className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <CircleHelp className="size-3.5" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="z-[60] w-72 max-w-[calc(100vw-2rem)] p-3 text-xs">
                  <p className="mb-2 font-bold text-foreground">납부 상태 안내</p>
                  <ul className="space-y-2 text-[11px] leading-relaxed text-muted-foreground break-keep">
                    <li className="flex items-start gap-2">
                      <PaymentStatusChip tone="action" label="납부 준비" decorative className="mt-0.5 size-4" />
                      <span>
                        <strong className="text-foreground">납부 준비</strong>: 납부할 돈을 아직 결제 계좌에 준비하지 않은 상태예요.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <PaymentStatusChip tone="waiting" label="납부 대기" decorative className="mt-0.5 size-4" />
                      <span>
                        <strong className="text-foreground">납부 대기</strong>: 결제 계좌나 현금에 금액을 채워 두고 실제 출금·납부를 기다리는 상태예요.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <PaymentStatusChip tone="done" label="납부 완료" decorative className="mt-0.5 size-4" />
                      <span>
                        <strong className="text-foreground">납부 완료</strong>: 카드대금 납부·상대방 송금·현금 지급이 모두 끝난 상태예요. 미래 거래일은 선택할 수 없어요.
                      </span>
                    </li>
                  </ul>
                </PopoverContent>
              </Popover>
            </div>
            <div className="flex flex-col gap-1.5">
              <Select
                value={draft.paymentStatus}
                onValueChange={(value) => {
                  const nextStatus = value as PaymentStatus;
                  onChange({
                    ...draft,
                    paymentStatus: nextStatus,
                    paymentStatusManuallySet: true,
                    fundingAssetId: draft.fundingAssetId || getDefaultFundingAssetForMethod(methodMeta, accounts)
                  });
                }}
              >
                <SelectTrigger aria-label="납부 상태">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="납부 준비">
                    <span className="inline-flex items-center gap-2">
                      <PaymentStatusChip tone="action" label="납부 준비" decorative />
                      <span>납부 준비</span>
                    </span>
                  </SelectItem>
                  <SelectItem value="납부 대기" disabled={blocksDirectStatus}>
                    <span className="inline-flex items-center gap-2">
                      <PaymentStatusChip tone="waiting" label="납부 대기" decorative />
                      <span>납부 대기</span>
                    </span>
                  </SelectItem>
                  <SelectItem value="납부 완료" disabled={blocksDirectStatus || Boolean(draft.transactionDate && isFutureTransactionDate(draft.transactionDate))}>
                    <span className="inline-flex items-center gap-2">
                      <PaymentStatusChip tone="done" label="납부 완료" decorative />
                      <span>납부 완료</span>
                    </span>
                  </SelectItem>
                </SelectContent>
              </Select>
              {blocksDirectStatus ? (
                <p className="text-[11px] leading-snug text-muted-foreground break-keep">출금계좌와 결제계좌가 다른 0원 지출은 납부 대기·납부 완료로 변경할 수 없어요.</p>
              ) : null}
            </div>
          </div>
          {draft.paymentStatus === '납부 준비' && draft.paymentMethodKey && methodMeta.kind === 'account' && methodMeta.paymentAssetId ? (
            <FundingAccountSelect
              accounts={accounts.filter((account) => account.subtype === 'bank_account' && (account.status === 'active' || account.id === draft.fundingAssetId))}
              paymentAssetId={methodMeta.paymentAssetId}
              fundingAssetId={draft.fundingAssetId}
              onChange={(id) => onChange({ ...draft, fundingAssetId: id ?? methodMeta.paymentAssetId })}
            />
          ) : null}
        </div>
      </section>

      {/* Section 2: 결제 금액 */}
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 md:p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">결제 금액</h3>
          {installmentAllowed ? (
            <div role="group" aria-label="납부방식" className="inline-grid grid-cols-2 rounded-lg bg-muted p-0.5">
              <button
                type="button"
                aria-pressed={draft.paymentPlan === 'lump-sum'}
                disabled={baseFieldsLocked}
                onClick={() => handleSelectPlan('lump-sum')}
                className={cn(
                  'min-h-7 cursor-pointer rounded-md px-3 text-xs font-bold transition-colors disabled:opacity-60',
                  draft.paymentPlan === 'lump-sum' ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                일시불
              </button>
              <button
                type="button"
                aria-pressed={draft.paymentPlan === 'installment'}
                disabled={baseFieldsLocked}
                onClick={() => handleSelectPlan('installment')}
                className={cn(
                  'min-h-7 cursor-pointer rounded-md px-3 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                  draft.paymentPlan === 'installment' ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                할부
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={`${idPrefix}-approved`} className="text-xs font-semibold text-foreground">
                결제 금액
              </label>
              {!baseFieldsLocked && (!prepaidVisible || (discountAllowed && (!discountVisible || !pointsVisible))) ? (
                <div className="flex shrink-0 items-center gap-1">
                  {!prepaidVisible ? (
                    <button
                      type="button"
                      onClick={() => setPrepaidExpanded(true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint"
                    >
                      <Plus className="size-3" />
                      <span>선불금</span>
                    </button>
                  ) : null}
                  {discountAllowed && !discountVisible ? (
                    <button
                      type="button"
                      onClick={() => setDiscountExpanded(true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint"
                    >
                      <Plus className="size-3" />
                      <span>할인</span>
                    </button>
                  ) : null}
                  {discountAllowed && !pointsVisible ? (
                    <button
                      type="button"
                      onClick={() => setPointsExpanded(true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint"
                    >
                      <Plus className="size-3" />
                      <span>적립</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
            <NumberInput
              id={`${idPrefix}-approved`}
              value={draft.paymentAmount}
              invalid={Boolean(invalidFields?.paymentAmount)}
              disabled={baseFieldsLocked}
              onValueChange={(value) => onChange(withAutoInstallmentPrincipal(draft, { ...draft, paymentAmount: value }, methods, memberNamesById))}
              suffix="원"
              placeholder="0"
              className="border-primary/50"
            />
          </div>

          {prepaidVisible ? (
            <div className="flex flex-col gap-2 rounded-lg bg-muted/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <label htmlFor={`${idPrefix}-prepaid`} className="text-xs font-semibold">
                    선불금·포인트 사용
                  </label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        aria-label="선불금·포인트 사용 안내"
                        className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                      >
                        <CircleHelp className="size-3.5" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="z-[60] w-80 max-w-[calc(100vw-2rem)] space-y-2 p-3 text-xs leading-relaxed text-muted-foreground break-keep">
                      <p className="font-bold text-foreground">선불금·포인트 사용이란?</p>
                      <p>미리 충전한 잔액이나 적립해 둔 포인트로 결제한 금액이에요. 카드 승인 전에 사용한 금액만 원 단위로 입력해 주세요.</p>
                      <div className="space-y-1 rounded-lg bg-muted p-2 tabular-nums">
                        <p className="font-semibold text-foreground">이마트에서 SSG MONEY를 썼다면</p>
                        <p className="flex justify-between">
                          <span>결제 금액</span>
                          <span>40,680원</span>
                        </p>
                        <p className="flex justify-between">
                          <span>선불금·포인트 사용</span>
                          <span>−3,460원</span>
                        </p>
                        <p className="flex justify-between border-t border-border pt-1 font-semibold text-foreground">
                          <span>카드 승인금액</span>
                          <span>37,220원</span>
                        </p>
                      </div>
                      <p>충전할 때 기록한 지출이 중복되지 않도록 남은 37,220원만 지출과 분류 합계에 반영해요.</p>
                      <p>
                        메가커피에서 7,000원 승인 후 포인트로 1,400원이 차감됐다면 <strong className="text-foreground">할인 금액</strong>에 입력해 주세요. 새로 받은 포인트는{' '}
                        <strong className="text-foreground">포인트 적립</strong>에 기록해요.
                      </p>
                    </PopoverContent>
                  </Popover>
                </div>
                {!baseFieldsLocked && (
                  <button
                    type="button"
                    onClick={() => {
                      setPrepaidExpanded(false);
                      handlePrepaidChange(null);
                    }}
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-accent"
                  >
                    <X className="size-3" />
                    닫기
                  </button>
                )}
              </div>
              <NumberInput
                id={`${idPrefix}-prepaid`}
                value={draft.prepaidAmount ?? null}
                disabled={baseFieldsLocked}
                invalid={Boolean(invalidFields?.prepaidAmount)}
                onValueChange={handlePrepaidChange}
                suffix="원"
                placeholder="0"
              />
              {draft.prepaidAmount && draft.paymentAmount ? (
                <div className="flex items-center justify-between gap-2 border-t border-border pt-2 pr-[11px]">
                  <span className="text-xs font-semibold text-foreground">선불금 차감 후</span>
                  <output
                    aria-label="선불금 차감 후 금액"
                    htmlFor={`${idPrefix}-approved ${idPrefix}-prepaid`}
                    className="inline-flex items-center gap-2 text-sm font-semibold text-foreground tabular-nums"
                  >
                    {metrics.approved.toLocaleString('ko-KR')}
                    <span className="text-[13px] font-normal text-muted-foreground">원</span>
                  </output>
                </div>
              ) : null}
            </div>
          ) : null}

          {discountVisible || pointsVisible ? (
            <div className={cn('grid items-end gap-2 md:gap-3', discountVisible && pointsVisible ? 'grid-cols-2' : 'grid-cols-1')}>
              {discountVisible ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <label htmlFor={`${idPrefix}-discount`} className="text-xs font-semibold text-foreground">
                        할인 금액
                      </label>
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            aria-label="할인 금액 안내"
                            className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                          >
                            <CircleHelp className="size-3.5" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent align="start" className="z-[60] w-80 max-w-[calc(100vw-2rem)] space-y-2 p-3 text-xs leading-relaxed text-muted-foreground break-keep">
                          <p className="font-bold text-foreground">할인 금액은 어떻게 입력하나요?</p>
                          <p>카드 승인 후 청구할인이나 포인트 사용으로 줄어든 금액을 원 단위로 입력해 주세요.</p>
                          <div className="space-y-1 rounded-lg bg-muted p-2 tabular-nums">
                            <p className="font-semibold text-foreground">메가커피 결제 예시</p>
                            <p className="flex justify-between">
                              <span>카드 승인금액</span>
                              <span>7,000원</span>
                            </p>
                            <p className="flex justify-between">
                              <span>포인트 사용으로 차감</span>
                              <span>−1,400원</span>
                            </p>
                            <p className="flex justify-between border-t border-border pt-1 font-semibold text-foreground">
                              <span>실결제 금액</span>
                              <span>5,600원</span>
                            </p>
                          </div>
                          <p>
                            이 경우 <strong className="text-foreground">할인 금액에 1,400원</strong>을 입력해요.
                          </p>
                          <p>
                            승인 전에 쓴 포인트는 <strong className="text-foreground">선불금·포인트 사용</strong>에, 새로 받은 포인트는 <strong className="text-foreground">포인트 적립</strong>에
                            기록해요.
                          </p>
                        </PopoverContent>
                      </Popover>
                    </div>
                    {!baseFieldsLocked ? (
                      <button
                        type="button"
                        onClick={() => {
                          setDiscountExpanded(false);
                          onChange(
                            syncSingleSplitDraft(
                              {
                                ...draft,
                                cardDiscount: 0,
                                discountPerformanceRule: null,
                                splits: draft.splits.map((row) => ({ ...row, discount: 0 }))
                              },
                              methods,
                              memberNamesById
                            )
                          );
                        }}
                        className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      >
                        <X className="size-3" />
                        <span>닫기</span>
                      </button>
                    ) : null}
                  </div>
                  <NumberInput
                    id={`${idPrefix}-discount`}
                    value={draft.cardDiscount}
                    invalid={Boolean(invalidFields?.cardDiscount)}
                    disabled={baseFieldsLocked}
                    onValueChange={(value) =>
                      onChange(
                        withAutoInstallmentPrincipal(
                          draft,
                          { ...draft, cardDiscount: value, discountPerformanceRule: value && value > 0 ? draft.discountPerformanceRule : null },
                          methods,
                          memberNamesById
                        )
                      )
                    }
                    suffix="원"
                    placeholder="0"
                  />
                </div>
              ) : null}

              {pointsVisible ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor={`${idPrefix}-points`} className="text-xs font-semibold text-foreground">
                      포인트 적립
                    </label>
                    {!baseFieldsLocked ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPointsExpanded(false);
                          onChange({ ...draft, cardPoints: 0 });
                        }}
                        className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      >
                        <X className="size-3" />
                        <span>닫기</span>
                      </button>
                    ) : null}
                  </div>
                  <NumberInput
                    id={`${idPrefix}-points`}
                    value={draft.cardPoints}
                    invalid={Boolean(invalidFields?.cardPoints)}
                    disabled={baseFieldsLocked}
                    onValueChange={(value) => onChange({ ...draft, cardPoints: value })}
                    suffix="P"
                    placeholder="0"
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {installmentAllowed && draft.paymentPlan === 'installment' ? (
          <div className="flex flex-col gap-3">
            {siblingRoundsLocked || laterRoundLocked ? (
              <NoticeBox variant="info" className="text-xs">
                {siblingRoundsLocked
                  ? '납부 대기·납부 완료된 다른 회차가 있어 결제 수단·결제 금액·할인·납부방식·할부 유형·개월 수·회차는 잠겨 있어요. 남은 회차의 납부원금·수수료는 수정할 수 있어요.'
                  : '2회차 이후 회차는 원거래 기준(결제 수단·결제 금액·할인·납부방식·할부 유형·개월 수·회차)을 변경할 수 없어요. 납부원금·수수료는 수정할 수 있어요.'}
              </NoticeBox>
            ) : null}

            <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
              <div className="col-span-2 flex flex-col gap-1 md:col-span-1">
                <span className="text-xs font-semibold text-foreground">할부 유형</span>
                <Select
                  value={draft.installmentType}
                  disabled={baseFieldsLocked}
                  onValueChange={(value) => {
                    const nextType = value as InstallmentType;
                    onChange(
                      withAutoInstallmentPrincipal(
                        draft,
                        {
                          ...draft,
                          installmentType: nextType,
                          installmentFee: nextType === 'interest-free' ? 0 : draft.installmentFee,
                          splits: nextType === 'interest-free' ? draft.splits.map((row) => ({ ...row, installmentFee: 0 })) : draft.splits
                        },
                        methods,
                        memberNamesById
                      )
                    );
                  }}
                >
                  <SelectTrigger aria-label="할부 유형">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="interest-free">무이자</SelectItem>
                    <SelectItem value="interest">유이자 · 부분 무이자</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor={`${idPrefix}-inst-months`} className="text-xs font-semibold text-foreground">
                  할부 개월
                </label>
                <NumberInput
                  id={`${idPrefix}-inst-months`}
                  value={draft.installmentMonths}
                  invalid={Boolean(invalidFields?.installmentMonths)}
                  disabled={baseFieldsLocked}
                  onValueChange={(value) => onChange(withAutoInstallmentPrincipal(draft, { ...draft, installmentMonths: value }, methods, memberNamesById))}
                  suffix="개월"
                  placeholder="3"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor={`${idPrefix}-inst-round`} className="text-xs font-semibold text-foreground">
                  이번 회차
                </label>
                <NumberInput
                  id={`${idPrefix}-inst-round`}
                  value={draft.installmentRound}
                  invalid={Boolean(invalidFields?.installmentRound)}
                  disabled={baseFieldsLocked}
                  onValueChange={(value) => onChange(withAutoInstallmentPrincipal(draft, { ...draft, installmentRound: value }, methods, memberNamesById))}
                  suffix="회차"
                  placeholder="1"
                />
              </div>
            </div>

            <div className={cn('grid grid-cols-1 gap-2.5', draft.installmentType === 'interest' && 'md:grid-cols-2')}>
              <div className="flex flex-col gap-1">
                <label htmlFor={`${idPrefix}-inst-principal`} className="text-xs font-semibold text-foreground">
                  이번 회차 납부원금
                </label>
                <NumberInput
                  id={`${idPrefix}-inst-principal`}
                  value={draft.installmentPrincipal}
                  invalid={Boolean(invalidFields?.installmentPrincipal)}
                  disabled={doneLocked}
                  onValueChange={(value) => onChange(syncSingleSplitDraft({ ...draft, installmentPrincipal: value }, methods, memberNamesById))}
                  suffix="원"
                  placeholder="0"
                />
              </div>

              {draft.installmentType === 'interest' ? (
                <div className="flex flex-col gap-1">
                  <label htmlFor={`${idPrefix}-inst-fee`} className="text-xs font-semibold text-foreground">
                    이자·수수료
                  </label>
                  <NumberInput
                    id={`${idPrefix}-inst-fee`}
                    value={draft.installmentFee}
                    invalid={Boolean(invalidFields?.installmentFee)}
                    disabled={doneLocked}
                    onValueChange={(value) => onChange(syncSingleSplitDraft({ ...draft, installmentFee: value }, methods, memberNamesById))}
                    suffix="원"
                    placeholder="0"
                  />
                </div>
              ) : null}
            </div>

            {metrics.principal > metrics.availablePrincipalBalance ? (
              <p className="text-[11px] font-semibold text-destructive break-keep tabular-nums">이번 회차 납부원금이 남은 원금 잔액({formatWon(metrics.availablePrincipalBalance)})을 초과했어요.</p>
            ) : null}

            {cardPerformanceControls}
          </div>
        ) : null}

        {discountVisible && (!draft.prepaidAmount || metrics.discount > 0) && draft.paymentPlan !== 'installment' ? (
          <div className="flex items-center justify-between rounded-lg border border-expense/20 bg-expense-tint px-3.5 py-2.5">
            <span className="text-xs font-semibold text-foreground">실결제 금액</span>
            <span className="text-base font-extrabold text-expense tabular-nums">{formatWon(metrics.actualPaid)}</span>
          </div>
        ) : null}

        {draft.paymentPlan !== 'installment' ? cardPerformanceControls : null}

        {/* 분류별 금액 */}
        {(() => {
          const hasMultiSplits = draft.splits.length > 1;
          const splitGridColsClass = hasSplitAdjColumn
            ? hasMultiSplits
              ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_22px] md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_28px]'
              : 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]'
            : hasMultiSplits
              ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_22px] md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_28px]'
              : 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)]';

          return (
            <div className="mt-0.5 flex flex-col gap-2 border-t border-border pt-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="shrink-0 text-xs font-semibold text-foreground">분류별 금액</span>
                <div className="flex items-center gap-1">
                  {hasMultiSplits ? (
                    <Button type="button" variant="secondary" size="sm" disabled={doneLocked || splitExpected <= 0} onClick={handleDistributeSplitAmount} className="px-2 text-xs">
                      금액 균등 분할
                    </Button>
                  ) : null}
                  {hasSplitAdjColumn && hasMultiSplits ? (
                    <Button type="button" variant="secondary" size="sm" disabled={doneLocked || splitAdjTotal <= 0} onClick={handleDistributeAdjustment} className="px-2 text-xs">
                      {splitAdjMode === 'discount' ? '할인 자동 배분' : '이자 자동 배분'}
                    </Button>
                  ) : null}
                  <Button type="button" variant="outline" size="sm" disabled={doneLocked} onClick={handleAddSplit} className="gap-1 px-2 text-xs">
                    <Plus className="size-3.5" />
                    <span>분류 추가</span>
                  </Button>
                </div>
              </div>

              <div className={cn('grid gap-1 px-0.5 text-[11px] font-medium text-muted-foreground md:gap-1.5', splitGridColsClass)}>
                <span>분류</span>
                {splitAdjMode === 'discount' ? (
                  <>
                    <span className="md:hidden">금액</span>
                    <span className="hidden md:inline">금액 (할인 전)</span>
                    <span className="md:hidden">할인</span>
                    <span className="hidden md:inline">할인 금액</span>
                  </>
                ) : splitAdjMode === 'installment-fee' ? (
                  <>
                    <span>원금</span>
                    <span className="md:hidden">이자</span>
                    <span className="hidden md:inline">이자·수수료</span>
                  </>
                ) : (
                  <span>{draft.paymentPlan === 'installment' ? '원금' : '금액'}</span>
                )}
                {hasMultiSplits ? <span className="sr-only">삭제</span> : null}
              </div>

              <div className="flex flex-col gap-2">
                {draft.splits.map((split, index) => (
                  <div key={split.id} className={cn('grid items-center gap-1 md:gap-1.5', splitGridColsClass)}>
                    <Select
                      value={split.categoryId || undefined}
                      onValueChange={(val) =>
                        onChange({
                          ...draft,
                          splits: draft.splits.map((row) => (row.id === split.id ? { ...row, categoryId: val } : row))
                        })
                      }
                    >
                      <SelectTrigger
                        size="md"
                        wrapperClassName="min-w-0"
                        invalid={Boolean(invalidFields?.splitCategories[split.id])}
                        aria-label={`분류 ${index + 1}`}
                        className="px-1.5 text-xs md:px-3 md:text-sm"
                      >
                        <SelectValue placeholder="분류 선택" />
                      </SelectTrigger>
                      <SelectContent>
                        {activeCategories.map((category) => (
                          <SelectItem key={category.id} value={category.id}>
                            <span className="inline-flex min-w-0 items-center gap-1.5">
                              <CategoryIconChip name={category.name} iconKey={category.iconKey} color={getCategoryColorValue(category.color)} size="xs" />
                              <span className="truncate">{category.name}</span>
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <NumberInput
                      size="md"
                      aria-label={`분류 금액 ${index + 1}`}
                      value={split.amount}
                      invalid={Boolean(invalidFields?.splitAmounts[split.id])}
                      disabled={doneLocked}
                      onValueChange={(value) =>
                        onChange({
                          ...draft,
                          splits: draft.splits.map((row) => (row.id === split.id ? { ...row, amount: value } : row))
                        })
                      }
                      suffix="원"
                      placeholder="0"
                      className="w-[calc(100%/0.75)] scale-75 text-base md:w-full md:scale-100 md:text-sm"
                    />

                    {hasSplitAdjColumn ? (
                      <NumberInput
                        size="md"
                        aria-label={splitAdjMode === 'discount' ? `분류 할인 ${index + 1}` : `분류 이자 ${index + 1}`}
                        value={splitAdjMode === 'discount' ? split.discount : split.installmentFee}
                        invalid={Boolean(invalidFields?.splitAdjustments[split.id])}
                        disabled={doneLocked}
                        onValueChange={(value) =>
                          onChange({
                            ...draft,
                            splits: draft.splits.map((row) => (row.id === split.id ? { ...row, [splitAdjMode === 'discount' ? 'discount' : 'installmentFee']: value } : row))
                          })
                        }
                        suffix="원"
                        placeholder="0"
                        className="w-[calc(100%/0.75)] scale-75 text-base md:w-full md:scale-100 md:text-sm"
                      />
                    ) : null}

                    {hasMultiSplits ? (
                      <Button
                        type="button"
                        size="icon-xxs"
                        variant="ghost"
                        aria-label="분류 행 삭제"
                        disabled={doneLocked}
                        onClick={() => {
                          const remaining = draft.splits.filter((row) => row.id !== split.id);
                          onChange(syncSingleSplitDraft({ ...draft, splits: remaining }, methods, memberNamesById));
                        }}
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                      >
                        <X aria-hidden="true" className="size-3" />
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>

              {(hasMultiSplits && splitExpected > 0 && splitDiff !== 0) || (hasSplitAdjColumn && splitAdjDiff !== 0) ? (
                <div className="flex flex-col gap-0.5 pt-0.5 text-[11px] font-medium text-destructive tabular-nums">
                  {hasMultiSplits && splitExpected > 0 && splitDiff !== 0 ? <span>{`${splitTargetLabel}보다 ${formatWon(Math.abs(splitDiff))} ${splitDiff > 0 ? '적어요' : '많아요'}.`}</span> : null}
                  {hasSplitAdjColumn && splitAdjDiff !== 0 ? <span>{`${splitAdjLabel}보다 ${formatWon(Math.abs(splitAdjDiff))} ${splitAdjDiff > 0 ? '적어요' : '많아요'}.`}</span> : null}
                </div>
              ) : null}
            </div>
          );
        })()}
      </section>

      {/* Section 3: 1/N 정산 */}
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 md:p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <h3 className="text-sm font-bold text-foreground">1/N 정산</h3>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="1/N 정산 안내"
                  className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <CircleHelp className="size-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="z-[60] w-72 max-w-[calc(100vw-2rem)] p-3 text-xs">
                <p className="mb-1.5 font-bold text-foreground">1/N 정산 안내</p>
                <div className="space-y-1 text-[11px] leading-relaxed text-muted-foreground break-keep">
                  <p>더치페이·대신 결제·경비 청구 등 돌려받을 금액을 기록해요.</p>
                  <p>정산 대상 금액만큼 내 생활비 지출에 반영되지 않아요.</p>
                </div>
                <p>할부는 이번 회차 납부액 안에서 회차별로 정산할 수 있어요.</p>
              </PopoverContent>
            </Popover>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleAddRecovery} className="gap-1">
            <Plus className="size-3.5" />
            <span>회수 상대 추가</span>
          </Button>
        </div>

        {draft.recoveries.length > 0 ? (() => {
          const recoveryBaseAmount = draft.paymentPlan === 'installment' ? metrics.installmentRoundTotal : metrics.actualPaid;
          const count = draft.recoveries.length;
          const totalRecoveryTarget = draft.recoveries.reduce((sum, item) => sum + (item.targetAmount ?? 0), 0);
          const totalRecoveryReceived = draft.recoveries.reduce((sum, item) => sum + (item.receivedAmount ?? 0), 0);
          const remainingRecovery = Math.max(0, totalRecoveryTarget - totalRecoveryReceived);
          const recoveryPct = totalRecoveryTarget > 0 ? Math.min(100, Math.round((totalRecoveryReceived / totalRecoveryTarget) * 100)) : 0;
          const isAllReceived = totalRecoveryTarget > 0 && totalRecoveryReceived >= totalRecoveryTarget;

          const applySplit = (includeSelf: boolean) => {
            if (recoveryBaseAmount <= 0) return;
            const divisor = includeSelf ? count + 1 : count;
            const baseShare = Math.floor(recoveryBaseAmount / divisor);
            const remainder = includeSelf ? 0 : recoveryBaseAmount - baseShare * count;
            onChange({
              ...draft,
              recoveries: draft.recoveries.map((item, idx) => ({
                ...item,
                targetAmount: baseShare + (idx === 0 ? remainder : 0)
              }))
            });
          };

          const applyAllReceived = () => {
            onChange({
              ...draft,
              recoveries: draft.recoveries.map((item) => ({
                ...item,
                receivedAmount: item.targetAmount ?? 0
              }))
            });
          };

          return (
          <div className="flex flex-col gap-2.5">
            {recoveryBaseAmount > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button type="button" variant="outline" size="sm" onClick={() => applySplit(true)}>
                  {count === 1 ? '1/2 분할' : `나 포함 1/${count + 1}`}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => applySplit(false)}>
                  {count === 1 ? '전액' : `상대만 1/${count}`}
                </Button>
                {count >= 2 && totalRecoveryTarget > 0 && !isAllReceived ? (
                  <Button type="button" variant="secondary" size="sm" className="ml-auto" onClick={applyAllReceived}>
                    전액 받음
                  </Button>
                ) : null}
              </div>
            ) : null}

            {totalRecoveryTarget > 0 ? (
              <div className="flex flex-col gap-1.5 rounded-lg bg-muted/45 px-3 py-2 text-xs tabular-nums">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    받은 금액 {formatWon(totalRecoveryReceived)} <span className="font-normal text-muted-foreground">/ {formatWon(totalRecoveryTarget)}</span>
                  </span>
                  <span className={isAllReceived ? 'font-bold text-positive' : 'font-semibold text-muted-foreground'}>
                    {isAllReceived ? '정산 완료 (100%)' : `남은 금액 ${formatWon(remainingRecovery)} (${recoveryPct}%)`}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label="1/N 정산 회수 진행률"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={recoveryPct}
                  className="h-2 w-full overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${isAllReceived ? 'bg-positive' : 'bg-primary'}`}
                    style={{ width: `${recoveryPct}%` }}
                  />
                </div>
              </div>
            ) : null}

            {draft.recoveries.map((rec, index) => {
              const isCustomPerson = Boolean(rec.isCustomPerson) || !rec.counterpartyMemberId;

              return (
                <div key={rec.id} className="flex flex-col gap-3 rounded-lg border border-border p-3">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <Select
                          value={isCustomPerson ? CUSTOM_RECOVERY_PERSON : (rec.counterpartyMemberId ?? CUSTOM_RECOVERY_PERSON)}
                          onValueChange={(value) => {
                            const nextIsCustom = value === CUSTOM_RECOVERY_PERSON;
                            onChange({
                              ...draft,
                              recoveries: draft.recoveries.map((item) =>
                                item.id === rec.id
                                  ? {
                                      ...item,
                                      isCustomPerson: nextIsCustom,
                                      counterpartyMemberId: nextIsCustom ? null : value,
                                      counterpartyName: nextIsCustom ? (isCustomPerson ? item.counterpartyName : '') : ''
                                    }
                                  : item
                              )
                            });
                          }}
                        >
                          <SelectTrigger aria-label={`회수 상대 ${index + 1}`} invalid={Boolean(!isCustomPerson && invalidFields?.recoveryPersons[rec.id])}>
                            <SelectValue placeholder="회수 상대 선택" />
                          </SelectTrigger>
                          <SelectContent>
                            {members.map((member) => (
                              <SelectItem key={member.id} value={member.id}>
                                <MemberAvatar ledgerId={ledgerId} memberId={member.id} size="xs" variant="form" />
                              </SelectItem>
                            ))}
                            <SelectSeparator />
                            <SelectItem value={CUSTOM_RECOVERY_PERSON}>직접 입력</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <button
                        type="button"
                        aria-label="회수 상대 삭제"
                        onClick={() =>
                          onChange({
                            ...draft,
                            recoveries: draft.recoveries.filter((item) => item.id !== rec.id)
                          })
                        }
                        className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      >
                        <X className="size-4" />
                      </button>
                    </div>

                    {isCustomPerson ? (
                      <Input
                        aria-label={`회수 상대 ${index + 1} 이름 직접 입력`}
                        value={rec.counterpartyName}
                        invalid={Boolean(invalidFields?.recoveryPersons[rec.id])}
                        onChange={(event) =>
                          onChange({
                            ...draft,
                            recoveries: draft.recoveries.map((item) =>
                              item.id === rec.id ? { ...item, isCustomPerson: true, counterpartyMemberId: null, counterpartyName: event.target.value } : item
                            )
                          })
                        }
                        placeholder="이름을 직접 입력해 주세요 (예: 이과장)"
                      />
                    ) : null}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex min-h-5 items-center">
                        <label htmlFor={`${idPrefix}-rec-target-${rec.id}`} className="text-xs font-semibold text-foreground">
                          총 받을 금액
                        </label>
                      </div>
                      <NumberInput
                        id={`${idPrefix}-rec-target-${rec.id}`}
                        value={rec.targetAmount}
                        invalid={Boolean(invalidFields?.recoveryTargets[rec.id])}
                        onValueChange={(value) =>
                          onChange({
                            ...draft,
                            recoveries: draft.recoveries.map((item) => (item.id === rec.id ? { ...item, targetAmount: value } : item))
                          })
                        }
                        wrapperClassName="min-w-0"
                        suffix="원"
                        placeholder="0"
                      />
                    </div>

                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex min-h-5 items-center justify-between gap-1">
                        <label htmlFor={`${idPrefix}-rec-received-${rec.id}`} className="truncate text-xs font-semibold text-foreground">
                          받은 금액
                        </label>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-5 min-h-0 shrink-0 rounded px-1.5 text-[10px] leading-none"
                          onClick={() =>
                            onChange({
                              ...draft,
                              recoveries: draft.recoveries.map((item) => (item.id === rec.id ? { ...item, receivedAmount: item.targetAmount ?? 0 } : item))
                            })
                          }
                        >
                          전액 받음
                        </Button>
                      </div>
                      <NumberInput
                        id={`${idPrefix}-rec-received-${rec.id}`}
                        value={rec.receivedAmount}
                        invalid={Boolean(invalidFields?.recoveryReceived[rec.id])}
                        onValueChange={(value) =>
                          onChange({
                            ...draft,
                            recoveries: draft.recoveries.map((item) => (item.id === rec.id ? { ...item, receivedAmount: value } : item))
                          })
                        }
                        wrapperClassName="min-w-0"
                        suffix="원"
                        placeholder="0"
                      />
                    </div>
                  </div>

                  {(() => {
                    const isDepositUnavailable = Boolean(rec.depositAccountId && !depositAccounts.some((account) => account.id === rec.depositAccountId));
                    return (
                      <div className="flex flex-col gap-1">
                        <span className="text-xs font-semibold text-foreground">입금 계좌</span>
                        <Select
                          value={rec.depositAccountId || undefined}
                          onValueChange={(value) =>
                            onChange({
                              ...draft,
                              recoveries: draft.recoveries.map((item) => (item.id === rec.id ? { ...item, depositAccountId: value } : item))
                            })
                          }
                        >
                          <SelectTrigger aria-label={`입금 계좌 ${index + 1}`} invalid={Boolean(invalidFields?.recoveryDepositAccounts[rec.id])}>
                            <SelectValue placeholder="입금 계좌 선택" />
                          </SelectTrigger>
                          <SelectContent>
                            {isDepositUnavailable ? (
                              <SelectItem value={rec.depositAccountId}>
                                <span className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground">
                                  <Lock aria-hidden="true" className="size-3.5 shrink-0" />
                                  <span className="truncate">비공개 자산</span>
                                </span>
                              </SelectItem>
                            ) : null}
                            {shouldGroupDepositAccounts
                              ? groupedDepositAccounts.map(([ownerKey, groupAccounts], groupIndex) => {
                                  const ownerName = ownerKey ? (memberNamesById.get(ownerKey) ?? '구성원') : '기타';
                                  return (
                                    <SelectGroup key={ownerKey || 'other'} className={groupIndex > 0 ? 'mt-1 border-t border-border/60 pt-1' : undefined}>
                                      <SelectLabel className="flex items-center gap-1.5 py-1.5 text-[11px] font-bold text-muted-foreground">
                                        {ownerKey ? <MemberAvatar ledgerId={ledgerId} memberId={ownerKey} size="xs" variant="avatar" /> : null}
                                        <span>{ownerName}</span>
                                      </SelectLabel>
                                      {groupAccounts.map((account) => (
                                        <SelectItem key={account.id} value={account.id}>
                                          <span className="inline-flex min-w-0 items-center gap-1.5">
                                            <PaymentMethodIcon kind={account.subtype === 'cash' ? 'cash' : 'account'} />
                                            <span className="truncate">{account.name}</span>
                                          </span>
                                        </SelectItem>
                                      ))}
                                    </SelectGroup>
                                  );
                                })
                              : depositAccounts.map((account) => (
                                  <SelectItem key={account.id} value={account.id}>
                                    <span className="inline-flex min-w-0 items-center gap-1.5">
                                      <PaymentMethodIcon kind={account.subtype === 'cash' ? 'cash' : 'account'} />
                                      <span className="truncate">{account.name}</span>
                                    </span>
                                  </SelectItem>
                                ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
          );
        })() : null}
      </section>

      {/* Section 4: 세무 정보 */}
      <ExpenseTaxSection
        key={methodMeta.ownerMemberId}
        taxRecordingEnabled={taxRecordingEnabled}
        ownerMember={ownerMember}
        methodKind={methodMeta.kind}
        prepaid={draft}
        onPrepaidReceiptChange={(patch) => onChange({ ...draft, ...patch })}
        prepaidReceiptInvalid={Boolean(invalidFields?.prepaidReceiptAmount)}
        taxInfo={draft.taxInfo}
        onTaxInfoChange={(nextTaxInfo) => onChange({ ...draft, taxInfo: nextTaxInfo })}
        idPrefix={idPrefix}
        businessIdInvalid={Boolean(invalidFields?.businessId)}
        inputVatInvalid={Boolean(invalidFields?.inputVatAmount)}
      />

      {/* Section 5: 반영 미리보기 */}
      <section className="flex flex-col gap-2 rounded-xl border border-border bg-muted/50 p-3.5 md:p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">반영 미리보기</h3>
          <Badge variant="neutral">{metrics.autoBudgetMonth.monthText} 반영</Badge>
        </div>
        {draft.paymentPlan === 'installment' ? (
          <p className="text-xs text-muted-foreground break-keep">거래일이 속한 달이 1회차예요. 거래일을 바꾸면 납부 완료분을 포함한 모든 회차의 반영월이 함께 바뀌어요.</p>
        ) : null}
        <div className="flex flex-col gap-1.5 text-xs tabular-nums">
          <div className="flex items-start justify-between gap-2">
            <span className="shrink-0 text-muted-foreground">실결제 금액</span>
            <span className="text-right font-bold text-foreground break-keep">
              {draft.paymentPlan === 'installment'
                ? `${formatWon(metrics.installmentRoundTotal)} (총 할부 원승인 ${formatWon(metrics.actualPaid)} · ${metrics.round}/${metrics.months}회차)`
                : discountAllowed && metrics.discount > 0
                  ? `${formatWon(metrics.actualPaid)} (원승인 ${formatWon(metrics.approved)} · 할인 ${formatWon(metrics.discount)})`
                  : formatWon(metrics.actualPaid)}
            </span>
          </div>
          {draft.paymentPlan === 'installment' && metrics.excludedPriorPrincipal > 0 ? (
            <div className="flex items-start justify-between gap-2">
              <span className="shrink-0 text-muted-foreground">이전·고정 회차 제외</span>
              <span className="text-right font-medium text-muted-foreground break-keep">{formatWon(metrics.excludedPriorPrincipal)}</span>
            </div>
          ) : null}
          {draft.paymentPlan === 'installment' && metrics.remainingAfterCurrentCount > 0 && metrics.principal > 0 && metrics.principal <= metrics.availablePrincipalBalance ? (
            <div className="flex items-start justify-between gap-2">
              <span className="shrink-0 text-muted-foreground">잔여 원금</span>
              <span className="text-right font-bold text-foreground break-keep">
                {formatWon(metrics.remainingAfterCurrentBalance)} (남은 {metrics.remainingAfterCurrentCount}회차)
              </span>
            </div>
          ) : null}
          {metrics.recoveryTarget > 0 ? (
            <div className="flex items-start justify-between gap-2">
              <span className="shrink-0 text-muted-foreground">1/N 정산</span>
              <span className="text-right font-bold text-foreground break-keep">
                {metrics.recoveryTargetNames.length > 0 ? `${formatWon(metrics.recoveryTarget)} (${metrics.recoveryTargetNames.join(', ')})` : formatWon(metrics.recoveryTarget)}
              </span>
            </div>
          ) : null}
          <div className="flex items-start justify-between gap-2">
            <span className="shrink-0 text-muted-foreground">생활비 지출 반영 금액</span>
            <span className={cn('text-right font-bold break-keep', metrics.livingBudgetExpense < 0 ? 'text-destructive' : 'text-foreground')}>{formatWon(metrics.livingBudgetExpense)}</span>
          </div>
          {metrics.isCardMethod ? (
            <div className="flex items-start justify-between gap-2">
              <span className="shrink-0 text-muted-foreground">카드 실적 인정 금액</span>
              <span className="text-right font-bold text-foreground break-keep">
                {metrics.cardPerformanceAmount === null
                  ? metrics.cardPerformanceNote
                  : metrics.cardPerformanceNote
                    ? `${formatWon(metrics.cardPerformanceAmount)} (${metrics.cardPerformanceNote})`
                    : formatWon(metrics.cardPerformanceAmount)}
              </span>
            </div>
          ) : null}
          {metrics.isCardMethod && metrics.points > 0 ? (
            <div className="flex items-start justify-between gap-2">
              <span className="shrink-0 text-muted-foreground">포인트 적립</span>
              <span className="text-right font-bold text-primary break-keep">+{metrics.points.toLocaleString('ko-KR')}P</span>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
};
