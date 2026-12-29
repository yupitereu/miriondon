'use client';

import { CARD_DISCOUNT_PERFORMANCE_RULE_OPTIONS, CARD_DISCOUNT_PERFORMANCE_RULES, type CardDiscountPerformanceRule } from '@repo/domain';
import { DatePicker, PaymentStatusChip } from '@repo/ui-composition';
import {
  Button,
  Checkbox,
  Combobox,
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
  SelectTrigger,
  SelectValue,
  cn
} from '@repo/ui-core';
import { CircleHelp, Lock, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';

import {
  computeExpensePreview,
  getDefaultFundingAssetForMethod,
  getDefaultPaymentStatusForMethod,
  isCreditCardMethod,
  isFutureTransactionDate,
  resolvePaymentMethodFromDraft,
  syncExpenseSplitsDraft,
  syncSingleSplitDraft,
  validateExpenseDraftDetailed,
  withAutoInstallmentPrincipal
} from '../model/calculations';
import { isCompletedEditLocked, type ExpenseFormDraft, type InstallmentType, type PaymentPlan, type PaymentStatus, type ResolvedPaymentMethod } from '../model/types';

import { ExpenseTaxSection, resolveExpenseTaxEligibility } from './ExpenseTaxSection';

import { FundingAccountSelect, MemberAvatar, MemberSelect, PaymentMethodIcon, PaymentMethodSelect, shouldShowLedgerMember } from '@/entities/ledger';
import { CategoryIconChip, getCategoryColorValue } from '@/features/ledger-budget';
import { formatWon } from '@/shared/lib';
import type { ExpenseAccountOptionDto, ExpenseCategoryOptionDto, ExpenseMemberOptionDto } from '@/shared/types';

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

const addRowButtonClassName =
  'inline-flex cursor-pointer items-center gap-0.5 rounded-md border border-border-strong bg-card px-2 py-0.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-accent active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50';

/** 단건 지출을 입력하거나 수정하는 폼을 렌더링한다. */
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
  const hasDiscountValue = (draft.cardDiscount ?? 0) > 0;
  const hasDiscountError = Boolean(invalidFields?.cardDiscount);
  const discountVisible = discountAllowed && (hasDiscountValue || hasDiscountError || discountExpanded);
  const hasPointsValue = (draft.cardPoints ?? 0) > 0;
  const hasPointsError = Boolean(invalidFields?.cardPoints);
  const pointsVisible = discountAllowed && (hasPointsValue || hasPointsError || pointsExpanded);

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
    const usedIds = new Set(draft.splits.map((row) => row.categoryId));
    const nextCategoryId = activeCategories.find((c) => !usedIds.has(c.id))?.id ?? activeCategories[0]?.id ?? '';

    onChange(
      syncExpenseSplitsDraft(
        {
          ...draft,
          splits: [
            ...draft.splits,
            {
              id: `split-${crypto.randomUUID()}`,
              categoryId: nextCategoryId,
              amount: null,
              discount: 0,
              installmentFee: 0
            }
          ]
        },
        methods
      )
    );
  };

  const handlePrepaidChange = (value: number | null) => {
    const shouldSyncReceiptAmount =
      Boolean(draft.prepaidReceiptType && draft.prepaidReceiptType !== '미발급') &&
      (draft.prepaidReceiptAmount === null || draft.prepaidReceiptAmount === draft.prepaidAmount);
    onChange({
      ...draft,
      prepaidAmount: value,
      ...(!value ? { prepaidReceiptType: null, prepaidReceiptAmount: null } : shouldSyncReceiptAmount ? { prepaidReceiptAmount: value } : {})
    });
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
    const defaultMember = members.length > 1 ? members[draft.recoveries.length % members.length] : undefined;
    const existingSharedDepositId = draft.recoveries.find((item) => item.depositAccountId)?.depositAccountId;
    const defaultDepositId = existingSharedDepositId || depositAccounts.find((a) => a.subtype === 'bank_account')?.id || depositAccounts[0]?.id || '';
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
  const isInstallment = installmentAllowed && draft.paymentPlan === 'installment';
  const hasMultiSplits = draft.splits.length > 1;
  const paymentAmountLabel = prepaidVisible || discountVisible ? (methodMeta.kind === 'card' ? '카드 승인 금액' : '결제 금액 (선불금 제외)') : '결제 금액';
  const amountOptionTriggers =
    !baseFieldsLocked && discountAllowed && (!discountVisible || !pointsVisible) ? (
      <div className="flex shrink-0 items-center gap-1">
        {!discountVisible ? (
          <button
            type="button"
            onClick={() => setDiscountExpanded(true)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint"
          >
            <Plus className="size-3" />
            <span>할인</span>
          </button>
        ) : null}
        {!pointsVisible ? (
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
    ) : null;
  const cardPerformanceControls = performanceControlsAllowed ? (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div className="flex items-center gap-1">
        <Checkbox
          id={`${idPrefix}-card-perf`}
          checked={draft.needsPerformanceChoice ? 'indeterminate' : draft.includeInCardPerformance}
          aria-invalid={draft.needsPerformanceChoice || undefined}
          className="data-[state=indeterminate]:border-destructive data-[state=indeterminate]:text-destructive-foreground"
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
          label={<span className={cn('text-xs font-semibold', draft.needsPerformanceChoice ? 'text-destructive' : 'text-foreground')}>카드 이용 실적에 반영</span>}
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
    </div>
  ) : null;

  const showDiscountPerformanceRule = performanceControlsAllowed && draft.includeInCardPerformance;
  const discountPerformanceRuleSelect = showDiscountPerformanceRule ? (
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
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">지출 정보</h3>
          {draft.recoveries.length === 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={handleAddRecovery} className="gap-1">
              <Plus aria-hidden="true" className="size-3.5" />
              <span>1/N 정산</span>
            </Button>
          ) : null}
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

        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex min-h-5 items-center">
              <span className="text-xs font-semibold text-foreground">거래일</span>
            </div>
            <DatePicker
              value={draft.transactionDate}
              invalid={Boolean(invalidFields?.transactionDate)}
              className="min-w-0"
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
        </div>

        {shouldShowLedgerMember(members.map((m) => m.id), draft.userMemberId) ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-foreground">실사용자</span>
            <MemberSelect
              ledgerId={ledgerId}
              label="실사용자"
              options={members.map((m) => ({ id: m.id }))}
              value={draft.userMemberId}
              onChange={(userMemberId) => onChange({ ...draft, userMemberId })}
            />
          </div>
        ) : null}
      </section>

      {/* Section 2: 결제 정보 */}
      <section className="flex flex-col gap-3 border-t border-border pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">결제 정보</h3>
          {!baseFieldsLocked && !prepaidVisible ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setPrepaidExpanded(true)} className="gap-1">
              <Plus aria-hidden="true" className="size-3.5" />
              <span>선불금·포인트</span>
            </Button>
          ) : null}
        </div>

        <div className="flex flex-col gap-2.5">
          {prepaidVisible ? (
            <div className="flex flex-col gap-1.5">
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
                      <p>
                        미리 충전한 잔액이나 적립해 둔 포인트로 함께 결제한 금액이에요. 카드 승인 금액과 별도로 기록돼요. 선불금·포인트로 사용한 금액은 생활비 지출에 반영되지 않아요.
                      </p>
                      <p>선불금은 미리 충전해 둔 간편결제 머니, 선불카드 잔액, 기프트카드 잔액 등이에요.</p>
                      <p>
                        카드 승인 후 청구할인이나 포인트로 차감된 금액은 <strong className="text-foreground">할인 금액</strong>에, 새로 받은 포인트는{' '}
                        <strong className="text-foreground">포인트 적립</strong>에 기록해요.
                      </p>
                    </PopoverContent>
                  </Popover>
                </div>
                {!baseFieldsLocked ? (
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
                ) : null}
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
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">결제 수단</span>
              {installmentAllowed ? (
                <div role="group" aria-label="납부방식" className="inline-grid grid-cols-2 rounded-lg bg-muted p-0.5">
                  <button
                    type="button"
                    aria-pressed={draft.paymentPlan === 'lump-sum'}
                    disabled={baseFieldsLocked}
                    onClick={() => handleSelectPlan('lump-sum')}
                    className={cn(
                      'min-h-6 cursor-pointer rounded-md px-2.5 text-xs font-bold transition-colors disabled:opacity-60',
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
                      'min-h-6 cursor-pointer rounded-md px-2.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                      draft.paymentPlan === 'installment' ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    할부
                  </button>
                </div>
              ) : null}
            </div>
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
                assetKind: method.assetKind,
                recommended: isRecommended(method),
                issuer: method.issuer,
                plateColor: method.plateColor,
                plateOrientation: method.plateOrientation
              }))}
            />
          </div>

          {draft.paymentStatus === '납부 준비' && draft.paymentMethodKey && methodMeta.kind === 'account' && methodMeta.paymentAssetId ? (
            <FundingAccountSelect
              accounts={accounts.filter((account) => account.subtype === 'bank_account' && (account.status === 'active' || account.id === draft.fundingAssetId))}
              paymentAssetId={methodMeta.paymentAssetId}
              fundingAssetId={draft.fundingAssetId}
              onChange={(id) => onChange({ ...draft, fundingAssetId: id ?? methodMeta.paymentAssetId })}
            />
          ) : null}

          {cardPerformanceControls}

          {isInstallment ? (
            <div className="flex flex-col gap-3">
              {siblingRoundsLocked || laterRoundLocked ? (
                <NoticeBox variant="info" className="text-xs">
                  {siblingRoundsLocked
                    ? '납부 대기·납부 완료된 다른 회차가 있어 결제 수단·할부 총액·할인·납부방식·할부 유형·개월 수·회차는 잠겨 있어요. 남은 회차의 납부원금·수수료는 수정할 수 있어요.'
                    : '2회차 이후 회차는 원거래 기준(결제 수단·할부 총액·할인·납부방식·할부 유형·개월 수·회차)을 변경할 수 없어요. 납부원금·수수료는 수정할 수 있어요.'}
                </NoticeBox>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <div className="flex min-h-5 items-center">
                      <span className="text-xs font-semibold text-foreground">할부 유형</span>
                    </div>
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
                      <SelectTrigger aria-label="할부 유형" className="w-full min-w-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="interest-free">무이자</SelectItem>
                        <SelectItem value="interest">유이자</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex min-h-5 items-center">
                      <label htmlFor={`${idPrefix}-inst-round`} className="text-xs font-semibold text-foreground whitespace-nowrap">
                        회차 / 개월
                      </label>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className="min-w-0 flex-1 sm:w-11 sm:flex-none">
                        <NumberInput
                          id={`${idPrefix}-inst-round`}
                          aria-label="이번 회차"
                          value={draft.installmentRound}
                          invalid={Boolean(invalidFields?.installmentRound)}
                          disabled={baseFieldsLocked}
                          onValueChange={(value) => onChange(withAutoInstallmentPrincipal(draft, { ...draft, installmentRound: value }, methods, memberNamesById))}
                          placeholder="1"
                        />
                      </div>

                      <span aria-hidden="true" className="text-sm font-medium text-muted-foreground">
                        /
                      </span>

                      <div className="min-w-0 flex-1 sm:w-11 sm:flex-none">
                        <NumberInput
                          id={`${idPrefix}-inst-months`}
                          aria-label="할부 개월"
                          value={draft.installmentMonths}
                          invalid={Boolean(invalidFields?.installmentMonths)}
                          disabled={baseFieldsLocked}
                          onValueChange={(value) => onChange(withAutoInstallmentPrincipal(draft, { ...draft, installmentMonths: value }, methods, memberNamesById))}
                          placeholder="3"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex min-h-5 items-center">
                    <label htmlFor={`${idPrefix}-approved`} className="text-xs font-semibold text-foreground">
                      할부 총액
                    </label>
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
              </div>
            </div>
          ) : null}

          {/* 분류 + 결제 금액(또는 이번 회차 납부원금) 통합 */}
          <div className={cn('flex flex-col gap-2.5', isInstallment && 'rounded-lg border border-border/80 p-3')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <label htmlFor={isInstallment ? `${idPrefix}-inst-principal` : `${idPrefix}-approved`} className="shrink-0 text-xs font-semibold text-foreground">
                  {isInstallment ? '이번 회차 납부원금' : paymentAmountLabel}
                </label>
                <button
                  type="button"
                  disabled={doneLocked}
                  onClick={handleAddSplit}
                  className={addRowButtonClassName}
                >
                  <Plus className="size-3" />
                  <span>{hasMultiSplits ? '분류 추가' : '분류 나누기'}</span>
                </button>
              </div>
              {amountOptionTriggers}
            </div>

            <div className="flex flex-col gap-2">
              {draft.splits.map((split, index) => (
                <div key={split.id} className="grid grid-cols-2 items-center gap-3">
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
                      className="w-full"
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

                  <div className="flex min-w-0 items-center gap-1.5">
                    <div className="min-w-0 flex-1">
                      <NumberInput
                        id={index === 0 ? (isInstallment ? `${idPrefix}-inst-principal` : `${idPrefix}-approved`) : undefined}
                        size="md"
                        aria-label={`분류 금액 ${index + 1}`}
                        value={split.amount}
                        invalid={Boolean(invalidFields?.splitAmounts[split.id] || (!isInstallment && index === 0 && invalidFields?.paymentAmount))}
                        disabled={isInstallment ? doneLocked : baseFieldsLocked}
                        onValueChange={(value) =>
                          onChange(
                            syncExpenseSplitsDraft(
                              {
                                ...draft,
                                splits: draft.splits.map((row) => (row.id === split.id ? { ...row, amount: value } : row))
                              },
                              methods
                            )
                          )
                        }
                        suffix="원"
                        placeholder="0"
                        className={!hasMultiSplits ? 'border-primary/50' : undefined}
                      />
                    </div>

                    {hasMultiSplits ? (
                      <Button
                        type="button"
                        size="icon-xxs"
                        variant="ghost"
                        aria-label="분류 행 삭제"
                        disabled={doneLocked}
                        onClick={() => {
                          const remaining = draft.splits.filter((row) => row.id !== split.id);
                          onChange(syncExpenseSplitsDraft({ ...draft, splits: remaining }, methods));
                        }}
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                      >
                        <X aria-hidden="true" className="size-3" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            {hasMultiSplits ? (
              <div
                className={cn(
                  'flex items-center justify-between rounded-lg px-3.5 py-2.5',
                  discountVisible && metrics.discount > 0 && !isInstallment ? 'bg-muted/60' : 'border border-expense/20 bg-expense-tint'
                )}
              >
                <span className="text-xs font-semibold text-foreground">{isInstallment ? '이번 회차 납부원금 합계' : `${paymentAmountLabel} 합계`}</span>
                <span
                  className={cn(
                    'font-extrabold tabular-nums',
                    discountVisible && metrics.discount > 0 && !isInstallment ? 'text-sm text-foreground' : 'text-base text-expense'
                  )}
                >
                  {formatWon(splitSum)}
                </span>
              </div>
            ) : null}

            {isInstallment && metrics.principal > metrics.availablePrincipalBalance ? (
              <p className="text-[11px] font-semibold text-destructive break-keep tabular-nums">이번 회차 납부원금이 남은 원금 잔액({formatWon(metrics.availablePrincipalBalance)})을 초과했어요.</p>
            ) : null}

            {(() => {
              const interestFeeVisible = isInstallment && draft.installmentType === 'interest';
              if (!interestFeeVisible && !discountVisible && !pointsVisible) return null;
              return (
                <div className="flex flex-col gap-3 rounded-lg bg-muted/50 p-3">
                  {interestFeeVisible ? (
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <div className="flex min-h-5 items-center">
                        <label htmlFor={`${idPrefix}-inst-fee`} className="text-xs font-semibold text-foreground">
                          이번 회차 이자·수수료
                        </label>
                      </div>
                      <NumberInput
                        id={`${idPrefix}-inst-fee`}
                        value={draft.installmentFee}
                        invalid={Boolean(invalidFields?.installmentFee)}
                        disabled={doneLocked}
                        onValueChange={(value) => onChange(syncExpenseSplitsDraft({ ...draft, installmentFee: value }, methods))}
                        suffix="원"
                        placeholder="0"
                      />
                    </div>
                  ) : null}

                  {discountVisible ? (
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <div className="flex min-h-5 items-center gap-1">
                        <label htmlFor={`${idPrefix}-discount`} className="text-xs font-semibold text-foreground whitespace-nowrap">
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
                            <p>카드 승인 후 청구할인이나 포인트 사용으로 줄어든 금액을 원 단위로 입력해 주세요. 할인 금액을 새로 입력하거나 변경하면 각 분류 금액 비율로 자동 배분돼요.</p>
                          </PopoverContent>
                        </Popover>
                      </div>
                      <div className={cn('grid min-w-0 items-center gap-3', showDiscountPerformanceRule ? 'grid-cols-2' : baseFieldsLocked ? 'grid-cols-1' : 'grid-cols-[minmax(0,1fr)_auto]')}>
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
                        {showDiscountPerformanceRule || !baseFieldsLocked ? (
                          <div className="flex min-w-0 items-center gap-1.5">
                            {discountPerformanceRuleSelect}
                            {!baseFieldsLocked ? (
                              <Button
                                type="button"
                                size="icon-xxs"
                                variant="ghost"
                                aria-label="할인 닫기"
                                onClick={() => {
                                  setDiscountExpanded(false);
                                  onChange(
                                    syncExpenseSplitsDraft(
                                      {
                                        ...draft,
                                        cardDiscount: 0,
                                        discountPerformanceRule: null
                                      },
                                      methods
                                    )
                                  );
                                }}
                                className="shrink-0 text-muted-foreground hover:text-destructive"
                              >
                                <X aria-hidden="true" className="size-3" />
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  {pointsVisible ? (
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <label htmlFor={`${idPrefix}-points`} className="text-xs font-semibold text-foreground whitespace-nowrap">
                        포인트 적립
                      </label>
                      <div className="flex min-w-0 items-center gap-1.5">
                        <div className="min-w-0 flex-1">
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
                        {!baseFieldsLocked ? (
                          <Button
                            type="button"
                            size="icon-xxs"
                            variant="ghost"
                            aria-label="포인트 적립 닫기"
                            onClick={() => {
                              setPointsExpanded(false);
                              onChange({ ...draft, cardPoints: 0 });
                            }}
                            className="shrink-0 text-muted-foreground hover:text-destructive"
                          >
                            <X aria-hidden="true" className="size-3" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })()}
          </div>
        </div>

        {discountVisible && metrics.discount > 0 && !isInstallment ? (
          <div className="flex items-center justify-between rounded-lg border border-expense/20 bg-expense-tint px-3.5 py-2.5">
            <span className="text-xs font-semibold text-foreground">실결제 금액</span>
            <span className="text-base font-extrabold text-expense tabular-nums">{formatWon(metrics.actualPaid)}</span>
          </div>
        ) : null}
      </section>

      {/* Section 3: 1/N 정산 */}
      {draft.recoveries.length > 0 ? (() => {
        const recoveryBaseAmount = draft.paymentPlan === 'installment' ? metrics.installmentRoundTotal : metrics.actualPaid;
        const count = draft.recoveries.length;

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

        const inlineActionClassName = 'inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint';

        return (
        <section className="flex flex-col gap-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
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
                    <p>가계부 구성원이 아니어도 이름을 직접 입력할 수 있어요.</p>
                    <p>정산 대상 금액만큼 내 생활비 지출에 반영되지 않아요.</p>
                  </div>
                  <p>할부는 이번 회차 납부액 안에서 회차별로 정산할 수 있어요.</p>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            {(() => {
              const uniqueDepositIds = new Set(draft.recoveries.map((item) => item.depositAccountId).filter(Boolean));
              const hasMixedDepositAccounts = uniqueDepositIds.size > 1;
              const sharedDepositAccountId = draft.recoveries.find((item) => item.depositAccountId)?.depositAccountId ?? '';
              const hasSharedDepositError = draft.recoveries.some((item) => Boolean(invalidFields?.recoveryDepositAccounts[item.id]));
              const renderDepositSelectItems = (accountId: string) => {
                const isDepositUnavailable = Boolean(accountId && !depositAccounts.some((account) => account.id === accountId));
                return (
                  <SelectContent>
                    {isDepositUnavailable ? (
                      <SelectItem value={accountId}>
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
                                    <PaymentMethodIcon kind={account.subtype === 'cash' ? 'cash' : 'account'} assetKind={account.kind} />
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
                              <PaymentMethodIcon kind={account.subtype === 'cash' ? 'cash' : 'account'} assetKind={account.kind} />
                              <span className="truncate">{account.name}</span>
                            </span>
                          </SelectItem>
                        ))}
                  </SelectContent>
                );
              };

              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-foreground">정산 목록</span>
                      <button type="button" onClick={handleAddRecovery} className={addRowButtonClassName}>
                        <Plus aria-hidden="true" className="size-3" />
                        <span>상대 추가</span>
                      </button>
                    </div>
                    {recoveryBaseAmount > 0 ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" onClick={() => applySplit(true)} className={inlineActionClassName}>
                          나 포함 분할
                        </button>
                        <button type="button" onClick={() => applySplit(false)} className={inlineActionClassName}>
                          상대만 분할
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <div className="divide-y divide-border/80 rounded-lg border border-border/80">
                    {draft.recoveries.map((rec, index) => {
              const memberOptions = members
                .map((member) => ({ id: member.id, name: memberNamesById.get(member.id) ?? '' }))
                .filter((member) => Boolean(member.name));
              const memberByName = new Map(memberOptions.map((member) => [member.name, member]));
              const counterpartyValue = rec.counterpartyMemberId ? (memberNamesById.get(rec.counterpartyMemberId) ?? '') : rec.counterpartyName;
              const suggestionNames = members.length > 1 || rec.counterpartyMemberId ? memberOptions.map((member) => member.name) : [];

              return (
                <div key={rec.id} className="flex flex-col gap-3 p-3">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor={`${idPrefix}-rec-person-${rec.id}`} className="text-xs font-semibold text-foreground">
                        회수 상대
                      </label>
                      <button
                        type="button"
                        aria-label="회수 상대 삭제"
                        onClick={() =>
                          onChange({
                            ...draft,
                            recoveries: draft.recoveries.filter((item) => item.id !== rec.id)
                          })
                        }
                        className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10"
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                        삭제
                      </button>
                    </div>
                    <Combobox
                      id={`${idPrefix}-rec-person-${rec.id}`}
                      options={suggestionNames}
                      value={counterpartyValue}
                      invalid={Boolean(invalidFields?.recoveryPersons[rec.id])}
                      placeholder={suggestionNames.length > 0 ? '구성원 선택 또는 이름 직접 입력' : '돌려받을 상대 이름 입력 (예: 이과장)'}
                      listLabel={`회수 상대 ${index + 1} 목록`}
                      clearLabel="회수 상대 지우기"
                      toggleLabel="구성원 목록 열기"
                      leading={
                        rec.counterpartyMemberId ? (
                          <MemberAvatar ledgerId={ledgerId} memberId={rec.counterpartyMemberId} size="xs" variant="avatar" />
                        ) : undefined
                      }
                      renderOption={(option) => {
                        const matched = memberByName.get(option);
                        return matched ? (
                          <MemberAvatar ledgerId={ledgerId} memberId={matched.id} size="xs" variant="form" />
                        ) : (
                          <span className="truncate">{option}</span>
                        );
                      }}
                      onChange={(nextValue) => {
                        const matched = suggestionNames.includes(nextValue) ? memberByName.get(nextValue) : undefined;
                        onChange({
                          ...draft,
                          recoveries: draft.recoveries.map((item) =>
                            item.id === rec.id
                              ? {
                                  ...item,
                                  isCustomPerson: !matched,
                                  counterpartyMemberId: matched ? matched.id : null,
                                  counterpartyName: matched ? '' : nextValue
                                }
                              : item
                          )
                        });
                      }}
                    />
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

                  {hasMixedDepositAccounts ? (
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
                        {renderDepositSelectItems(rec.depositAccountId)}
                      </Select>
                    </div>
                  ) : null}
                </div>
              );
            })}
                  </div>

                  {!hasMixedDepositAccounts ? (
                    <div className="flex flex-col gap-1.5 pt-0.5">
                      <span className="text-xs font-semibold text-foreground">입금 계좌</span>
                      <Select
                        value={sharedDepositAccountId || undefined}
                        onValueChange={(value) =>
                          onChange({
                            ...draft,
                            recoveries: draft.recoveries.map((item) => ({ ...item, depositAccountId: value }))
                          })
                        }
                      >
                        <SelectTrigger aria-label="입금 계좌" invalid={hasSharedDepositError}>
                          <SelectValue placeholder="입금 계좌 선택" />
                        </SelectTrigger>
                        {renderDepositSelectItems(sharedDepositAccountId)}
                      </Select>
                    </div>
                  ) : null}
                </>
              );
            })()}
          </div>
        </section>
        );
      })() : null}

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
    </div>
  );
};
