'use client';

import { INCOME_TYPE_LABELS } from '@repo/domain';
import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog,
  toast
} from '@repo/ui-composition';
import { Button, Checkbox, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NoticeBox } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { type ReactNode, useState } from 'react';

import { resolveExpenseTaxMeta, type ExpenseMethodKind } from '../model/expense-tax';
import { sumIncomeLines } from '../model/income-templates';
import {
  createInitialRecurringRuleForm,
  countReceivedMonths,
  formatDisplayMonth,
  formatYearMonth,
  parseYearMonth,
  buildRecurringPayload,
  saveRecurringRuleRequest,
  type RecurringSubmission,
  type RecurringRuleFormState,
  type RecurringRule
} from '../model/recurring-rule';

import { resolveIncomeTaxMeta } from './IncomeTaxSection';
import { RecurringExpenseFields } from './RecurringExpenseFields';
import { RecurringIncomeFields, type RecurringIncomeLineErrors } from './RecurringIncomeFields';

import { assetStatesQueryKey, getAssetBalance, updateAssetState, useAssetStates } from '@/entities/asset';
import { useLedgerMemberProfiles, useLedgerMonthKeys, type MemberTaxProfile } from '@/entities/ledger';
import { apiClient } from '@/shared/api';
import { formatWon, showValidationAlert, useAssistantConfirmation, useStoredJson } from '@/shared/lib';
import type { LedgerSettingsResponseDto, OnboardingTaxProfileResponseDto } from '@/shared/types';
import { AiChatEntryBanner, type AiChatEntrySource, FormSecondaryActions, type RenderSecondaryActions, useDeferredOverlayClose, useUnsavedChanges } from '@/shared/ui';

const EMPTY_MONTH_KEYS: readonly string[] = [];

const getCreateNoticeText = (kind: '수입' | '지출', applyNow: boolean, startMonth: { year: number; month: number }) =>
  applyNow
    ? `적용 시작월(${formatDisplayMonth(formatYearMonth(startMonth))}) 이후 생성된 ${kind} 내역에 바로 추가되고, 신규 생성 월 장부에 자동 반영돼요.`
    : `추가된 고정 ${kind}은 신규 생성 월 장부에 자동 반영돼요.`;

const cardHasPerformanceCondition = (card?: LedgerSettingsResponseDto['cards'][number]) =>
  Boolean(
    card &&
      (card.performanceRules.some((r) => r.periodType !== 'none') ||
        (card.performanceRules.length === 0 && !(card.performanceDescription && /(?:실적|이용\s*금액)\s*조건\s*없음/.test(card.performanceDescription))))
  );

/** 고정 수입·고정 지출 규칙 추가/수정 모달. */
const INCOME_TAX_OPEN_KEY = 'miriondon:tax-section-open';
const parseStoredBoolean = (parsed: unknown): boolean | null => (typeof parsed === 'boolean' ? parsed : null);

const getDefaultDepositPaymentMethod = (assets: LedgerSettingsResponseDto['assets'], ownerMemberId: string) => {
  const match = assets.find((asset) => !asset.inactive && asset.ownerMemberId === ownerMemberId && asset.kind === 'cash_account' && asset.subtype === 'bank_account');
  return match ? `asset:${match.id}` : 'none';
};

export const RecurringRuleDialog = ({
  settings,
  kind,
  rule,
  confirmDeleteOnOpen,
  proposal,
  review,
  onSaved,
  onClose,
  onOpenAssistant: openAssistant
}: {
  settings: LedgerSettingsResponseDto;
  kind: 'income' | 'expense';
  rule?: RecurringRule;
  confirmDeleteOnOpen?: boolean;
  proposal?: { field: string; value: string };
  review?: {
    directSave?: boolean;
    renderSecondaryActions?: RenderSecondaryActions;
    content?: ReactNode;
    form: RecurringRuleFormState;
    applyToExistingMonths?: boolean;
    onApply: (submission: RecurringSubmission) => void;
    note?: string;
  };
  onSaved?: (info: { id: string; isEdit: boolean; label: string }) => void;
  onClose: () => void;
  onOpenAssistant?: ((source?: AiChatEntrySource) => void) | null;
}) => {
  const { id: ledgerId, memberId, taxEnabled } = settings.ledger;
  const queryClient = useQueryClient();
  const memberProfiles = useLedgerMemberProfiles(ledgerId);
  const assetStates = useAssetStates(ledgerId);

  const personalTaxProfile = useQuery({
    queryKey: ['profile', 'tax'],
    enabled: taxEnabled,
    queryFn: async () => (await apiClient.get<OnboardingTaxProfileResponseDto>('/profile/tax')).data
  });

  const ledgerMonthKeysQuery = useLedgerMonthKeys(ledgerId);
  const createdMonthKeys = ledgerMonthKeysQuery.data?.createdMonthKeys ?? EMPTY_MONTH_KEYS;
  const [baseline] = useState(() => {
    if (review) return review.form;
    const initial = createInitialRecurringRuleForm({ kind, memberId, rule });
    const latestMonth = createdMonthKeys.at(-1);
    const defaultCategoryId = !rule && kind === 'expense' ? settings.categories.find((category) => category.status === 'active')?.id : undefined;
    const defaultPaymentMethod = !rule && kind === 'income' ? getDefaultDepositPaymentMethod(settings.assets, initial.ownerMemberId) : undefined;
    return {
      ...initial,
      ...(!rule && latestMonth ? { startMonth: parseYearMonth(latestMonth) } : {}),
      ...(defaultCategoryId ? { categoryId: defaultCategoryId } : {}),
      ...(defaultPaymentMethod ? { paymentMethod: defaultPaymentMethod } : {})
    };
  });
  // 바뀐 값으로 바로 열어도 변경 여부는 저장된 원본과 비교한다.
  const [form, setForm] = useState(() => {
    if (!proposal) return baseline;
    const { field, value } = proposal;
    if (field === 'day' && /^\d{1,2}$/.test(value)) return { ...baseline, day: Number(value) };
    if (field === 'amount' && kind === 'expense' && /^\d{1,15}$/.test(value)) return { ...baseline, amount: Number(value) };
    if (field === 'title' || field === 'payer') return { ...baseline, [field]: value };
    return baseline;
  });
  const initialFormJson = JSON.stringify(baseline);
  const [storedIncomeTaxOpen, setStoredIncomeTaxOpen] = useStoredJson<boolean | null>(INCOME_TAX_OPEN_KEY, null, parseStoredBoolean);
  const [defaultIncomeTaxOpen] = useState(() => Boolean(rule?.incomeDetails && Object.keys(rule.incomeDetails).length > 0));
  const [incomeTaxForced, setIncomeTaxForced] = useState(false);
  const incomeTaxOpen = incomeTaxForced || (storedIncomeTaxOpen ?? defaultIncomeTaxOpen);
  const handleIncomeTaxOpenChange = (nextOpen: boolean) => {
    setIncomeTaxForced(false);
    setStoredIncomeTaxOpen(nextOpen);
  };
  const [discountExpanded, setDiscountExpanded] = useState(() => Number(form.discountAmount ?? 0) > 0);
  const [pointsExpanded, setPointsExpanded] = useState(() => Number(form.cardPoints ?? 0) > 0);
  const [applyToExistingMonths, setApplyToExistingMonths] = useState(review?.applyToExistingMonths ?? false);
  const [pendingBalanceConfirmation, setPendingBalanceConfirmation] = useState(false);
  const [reflectBackfillBalance, setReflectBackfillBalance] = useState(true);

  const [invalid, setInvalid] = useState<string[]>(() => {
    if (!review || rule) return [];
    const fields = [];
    if (!form.day) fields.push('day');
    if (!form.payer.trim()) fields.push('payer');
    if (form.paymentMethod === 'none') fields.push(kind === 'expense' ? 'paymentMethod' : 'account');
    if (kind === 'expense' && form.categoryId === 'none') fields.push('categoryId');
    if (kind === 'expense' && form.amount === null) fields.push('amount');
    if (kind === 'expense' && form.paymentMethod.startsWith('card:') && form.performanceIncluded && (form.discountAmount ?? 0) > 0 && !form.discountPerformanceRule) {
      const card = settings.cards.find((item) => item.id === form.paymentMethod.slice('card:'.length));
      if (cardHasPerformanceCondition(card)) fields.push('discountPerformanceRule');
    }
    return fields;
  });
  // 제안은 저장 버튼에서 사용자가 확인한 경우에만 기존 규칙의 상태에 반영한다.
  const nextStatus = rule && proposal?.field === 'status' && (proposal.value === 'paused' || proposal.value === 'active') && proposal.value !== rule.status ? proposal.value : undefined;
  const statusAction = nextStatus === 'active' ? '재개' : nextStatus === 'paused' ? '일시 중지' : undefined;
  const hasChanges = Boolean(nextStatus) || JSON.stringify(form) !== initialFormJson;
  useUnsavedChanges(hasChanges);

  const latestMonth = createdMonthKeys.at(-1);
  const startMonth = !review && !rule && latestMonth && !createdMonthKeys.includes(formatYearMonth(form.startMonth)) ? parseYearMonth(latestMonth) : form.startMonth;
  const formWithAvailableStartMonth = startMonth === form.startMonth ? form : { ...form, startMonth };

  const owners = (memberProfiles.data?.profiles ?? []).map(({ id, name }) => ({ id, name }));
  const ownerNameMap = new Map((memberProfiles.data?.profiles ?? []).map((profile) => [profile.id, profile.name]));

  // 본인 세무 정보는 가계부 사본보다 최신 개인 온보딩 프로필을 우선 참조한다.
  const resolveOwnerTaxProfile = (ownerId: string): MemberTaxProfile | undefined => {
    if (ownerId === memberId && personalTaxProfile.data?.profile) {
      return personalTaxProfile.data.profile as MemberTaxProfile;
    }
    const member = settings.members.find((item) => item.id === ownerId);
    if (member?.taxProfile) return { businesses: [], ...(member.taxProfile as object) } as MemberTaxProfile;
    const outsider = settings.outsiders.find((item) => item.id === ownerId);
    if (outsider?.taxProfile) return { businesses: [], ...(outsider.taxProfile as object) } as MemberTaxProfile;
    return undefined;
  };

  const ownerTaxProfile = resolveOwnerTaxProfile(form.ownerMemberId);
  const retainedRecordBusinessId = typeof rule?.incomeDetails?.businessId === 'string' ? rule.incomeDetails.businessId : undefined;
  const incomeTaxEnabled = kind === 'income' && taxEnabled && form.incomeType !== INCOME_TYPE_LABELS.other_receipt;
  const taxMeta = resolveIncomeTaxMeta({
    kind: form.incomeType,
    taxEnabled: incomeTaxEnabled,
    ownerTaxProfile,
    details: form.incomeDetails,
    retainedRecordBusinessId
  });

  const selectedAsset = form.paymentMethod.startsWith('asset:') ? settings.assets.find((asset) => asset.id === form.paymentMethod.slice('asset:'.length)) : undefined;
  const selectedCard = form.paymentMethod.startsWith('card:') ? settings.cards.find((card) => card.id === form.paymentMethod.slice('card:'.length)) : undefined;
  const isCardPayment = kind === 'expense' && Boolean(selectedCard);
  const hasCardPerformanceCondition = cardHasPerformanceCondition(selectedCard);
  const discountVisible = discountExpanded || (form.discountAmount ?? 0) > 0;
  const pointsVisible = pointsExpanded || (form.cardPoints ?? 0) > 0;
  const expenseMethodKind: ExpenseMethodKind = selectedCard ? 'card' : selectedAsset ? (selectedAsset.subtype === 'cash' ? 'cash' : 'account') : 'none';
  const expenseMethodOwnerId = selectedCard?.ownerMemberId ?? selectedAsset?.ownerMemberId ?? form.ownerMemberId;
  const expenseOwnerTaxProfile = resolveOwnerTaxProfile(expenseMethodOwnerId);
  const expenseTaxMeta = resolveExpenseTaxMeta({
    taxEnabled: kind === 'expense' && taxEnabled,
    ownerTaxProfile: expenseOwnerTaxProfile,
    methodKind: expenseMethodKind,
    taxInfo: form.expenseDetails
  });

  const activeAccounts = settings.assets.filter((asset) => !asset.inactive && (asset.subtype === 'bank_account' || asset.subtype === 'cash'));
  const incomeDepositAccounts = settings.assets.filter(
    (asset) => (!asset.inactive || asset.id === rule?.assetId) && (asset.subtype === 'bank_account' || asset.subtype === 'foreign_currency_account') && asset.ownerMemberId === form.ownerMemberId
  );
  const incomeRelatedAssets = settings.assets.filter((asset) => !asset.inactive && asset.kind !== 'liability');
  const activeBankAccounts = activeAccounts.filter((asset) => asset.subtype === 'bank_account');
  const activeCashAssets = activeAccounts.filter((asset) => asset.subtype === 'cash');
  const activeCards = settings.cards.filter((card) => card.status === 'active');
  const activeCategories = settings.categories.filter((category) => category.status === 'active');
  const isValidExpensePaymentMethod = (() => {
    if (kind !== 'expense') return true;
    if (form.paymentMethod.startsWith('card:')) {
      const cardId = form.paymentMethod.slice('card:'.length);
      const card = settings.cards.find((item) => item.id === cardId);
      return Boolean(card && (card.status === 'active' || rule?.cardId === card.id));
    }
    if (form.paymentMethod.startsWith('asset:')) {
      const assetId = form.paymentMethod.slice('asset:'.length);
      const asset = settings.assets.find((item) => item.id === assetId);
      return Boolean(asset && ['bank_account', 'cash'].includes(asset.subtype) && (!asset.inactive || rule?.assetId === asset.id));
    }
    return false;
  })();
  const isValidExpenseCategory = (() => {
    if (kind !== 'expense') return true;
    const category = settings.categories.find((item) => item.id === form.categoryId);
    return Boolean(category && (category.status === 'active' || rule?.categoryId === category.id));
  })();

  const clearInvalid = (field: string) => setInvalid((prev) => prev.filter((item) => item !== field));

  const incomePaymentTotal = sumIncomeLines(form.payments);
  const incomeDeductionTotal = sumIncomeLines(form.deductions);
  const incomeNetTotal = incomePaymentTotal - incomeDeductionTotal;
  const startMonthIsValid = createdMonthKeys.includes(formatYearMonth(startMonth));
  const backfillMonthCount = countReceivedMonths(createdMonthKeys, formWithAvailableStartMonth);
  const backfillBalanceDelta = incomeNetTotal * backfillMonthCount;
  const backfillAssetId = form.paymentMethod.startsWith('asset:') ? form.paymentMethod.slice('asset:'.length) : '';
  const backfillAsset = settings.assets.find((asset) => asset.id === backfillAssetId);
  const backfillAssetState = backfillAssetId ? assetStates.data?.[backfillAssetId] : undefined;
  const backfillBalance = getAssetBalance(backfillAssetState);
  const canReflectBackfill = Boolean(
    applyToExistingMonths &&
    kind === 'income' &&
    backfillMonthCount > 0 &&
    backfillBalanceDelta > 0 &&
    Number.isSafeInteger(backfillBalanceDelta) &&
    backfillAsset &&
    !backfillAsset.inactive &&
    backfillAsset.subtype === 'bank_account' &&
    backfillAssetState &&
    backfillBalance !== null &&
    (settings.ledger.role === 'owner' || settings.ledger.role === 'admin' || backfillAsset.ownerMemberId === settings.ledger.memberId)
  );

  const customPaymentNameErrors = new Set(form.payments.filter((row) => !row.templateCode && !row.label.trim()).map((row) => row.id));
  const customPaymentAmountErrors = new Set(
    form.payments
      .filter((row) => (!row.templateCode && (row.amount === null || row.amount === 0 || !Number.isSafeInteger(row.amount))) || (incomePaymentTotal <= 0 && row.amount !== null))
      .map((row) => row.id)
  );
  const customPaymentTaxErrors = new Set(incomeTaxEnabled ? form.payments.filter((row) => !row.templateCode && !row.taxClass).map((row) => row.id) : []);
  const customDeductionNameErrors = new Set(form.deductions.filter((row) => !row.templateCode && !row.label.trim()).map((row) => row.id));
  const customDeductionAmountErrors = new Set(
    form.deductions
      .filter((row) => (!row.templateCode && (row.amount === null || row.amount <= 0 || !Number.isSafeInteger(row.amount))) || (incomeNetTotal < 0 && row.amount !== null))
      .map((row) => row.id)
  );
  const incomeLineErrors: RecurringIncomeLineErrors | undefined =
    invalid.includes('payments') || invalid.includes('deductions')
      ? {
          payments: {
            name: customPaymentNameErrors,
            amount: invalid.includes('payments') && incomePaymentTotal <= 0 ? new Set(form.payments.map((row) => row.id)) : customPaymentAmountErrors,
            taxStatus: customPaymentTaxErrors
          },
          deductions: {
            name: customDeductionNameErrors,
            amount: customDeductionAmountErrors
          }
        }
      : undefined;

  // 다건 검토에서는 규칙을 저장하지 않고 수정안만 반환한다. 단건은 저장 성공 후에 검토 완료를 알린다.
  const applying = review && !review.directSave;
  const prepare = (reflectBalance = false, status?: string): RecurringSubmission => ({
    form: formWithAvailableStartMonth,
    payload: buildRecurringPayload(settings, kind, formWithAvailableStartMonth, taxMeta.showEmploymentField),
    existing: rule ? { id: rule.id, status: status ?? rule.status, version: rule.version } : undefined,
    applyToExistingMonths: !rule && kind === 'income' && applyToExistingMonths,
    balanceAccountVersion: reflectBalance ? backfillAssetState?.version : undefined
  });

  const save = useMutation({
    mutationFn: (action?: 'active' | 'paused' | 'deleted' | { reflectBalance: boolean }) =>
      saveRecurringRuleRequest(ledgerId, kind, prepare(typeof action === 'object' && action.reflectBalance, typeof action === 'string' ? action : undefined)),
    onSuccess: async (result, action) => {
      if (result.adjustedAccount) await updateAssetState(queryClient, ledgerId, result.adjustedAccount);
      const statusOverride = typeof action === 'string' ? action : undefined;
      if (review?.directSave) review.onApply(prepare(typeof action === 'object' && action.reflectBalance));
      else onClose();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] }),
        ...(kind === 'income' && !rule && applyToExistingMonths
          ? [queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'incomes'] }), queryClient.invalidateQueries({ queryKey: ['ledgers', ledgerId, 'settlement'] })]
          : [])
      ]);

      if (statusOverride === 'deleted') {
        void dialog.alert({ title: '고정 거래를 삭제했어요', description: '신규 생성 월부터 자동 생성을 멈추며, 이미 생성된 월의 내역은 유지돼요.' });
        return;
      }

      const savedId = (result as { id?: string }).id ?? rule?.id;
      const savedLabel = form.payer.trim() || form.title.trim() || (kind === 'income' ? '고정 수입' : '고정 지출');
      if (onSaved && savedId) {
        onSaved({ id: savedId, isEdit: Boolean(rule), label: savedLabel });
      } else {
        toast({
          title: rule ? (kind === 'income' ? '고정 수입을 수정했어요' : '고정 지출을 수정했어요') : kind === 'income' ? '고정 수입을 추가했어요' : '고정 지출을 추가했어요'
        });
      }
    },
    onError: (error, action) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      if (axios.isAxiosError(error) && error.response?.status === 409 && typeof action === 'object' && action.reflectBalance) {
        void queryClient.invalidateQueries({ queryKey: assetStatesQueryKey(ledgerId) });
      }
      const serverMessage =
        axios.isAxiosError(error) && error.response?.status === 400 && typeof (error.response.data as { message?: unknown } | undefined)?.message === 'string'
          ? (error.response.data as { message: string }).message
          : null;
      void dialog.alert({
        title: '고정 거래를 저장하지 못했어요',
        description: serverMessage ?? '입력 내용을 확인한 뒤 다시 시도해 주세요.'
      });
    }
  });

  const submit = async () => {
    if (!review && rule && !hasChanges) return;
    if (!startMonthIsValid) return;
    const day = form.day;
    const errors: Array<{ field: string; message: string }> = [
      ...(!form.payer.trim() ? [{ field: 'payer', message: kind === 'income' ? '지급처를 입력해 주세요.' : '사용처를 입력해 주세요.' }] : []),
      ...(review && kind === 'expense' && form.amount === null ? [{ field: 'amount', message: '지출 금액을 입력해 주세요.' }] : []),
      ...(kind === 'expense' && form.amount !== null && (!Number.isInteger(form.amount) || form.amount < 0) ? [{ field: 'amount', message: '금액을 0 이상의 정수로 입력해 주세요.' }] : []),
      ...(kind === 'expense' && form.discountAmount !== null && (!Number.isInteger(form.discountAmount) || form.discountAmount < 0)
        ? [{ field: 'discountAmount', message: '할인 금액을 0 이상의 정수로 입력해 주세요.' }]
        : []),
      ...(kind === 'expense' && isCardPayment && hasCardPerformanceCondition && form.performanceIncluded && (form.discountAmount ?? 0) > 0 && !form.discountPerformanceRule
        ? [{ field: 'discountPerformanceRule', message: '할인 거래의 카드 실적 반영 방식을 선택해 주세요.' }]
        : []),
      ...(kind === 'expense' && form.cardPoints !== null && (!Number.isInteger(form.cardPoints) || form.cardPoints < 0)
        ? [{ field: 'cardPoints', message: '포인트 적립을 0 이상의 정수로 입력해 주세요.' }]
        : []),
      ...(kind === 'expense' && !isValidExpensePaymentMethod ? [{ field: 'paymentMethod', message: '결제 수단을 선택해 주세요.' }] : []),
      ...(kind === 'expense' && !isValidExpenseCategory ? [{ field: 'categoryId', message: '분류를 선택해 주세요.' }] : []),
      ...(kind === 'expense' && expenseTaxMeta.businessIdInvalid ? [{ field: 'expenseBusinessId', message: '사업 경비로 기록할 사업자를 선택해 주세요.' }] : []),
      ...(kind === 'expense' && expenseTaxMeta.inputVatInvalid ? [{ field: 'expenseInputVat', message: '매입 부가세를 0 이상의 정수로 입력해 주세요.' }] : []),
      ...(kind === 'income' && !incomeDepositAccounts.some((asset) => `asset:${asset.id}` === form.paymentMethod) ? [{ field: 'account', message: '입금 계좌를 선택해 주세요.' }] : []),
      ...(kind === 'income' && incomePaymentTotal <= 0 ? [{ field: 'payments', message: '지급 항목에 1원 이상의 금액을 입력해 주세요.' }] : []),
      ...(kind === 'income' && incomeNetTotal < 0 ? [{ field: 'deductions', message: '공제 합계가 지급 합계보다 클 수 없어요.' }] : []),
      ...(kind === 'income' && (customPaymentNameErrors.size > 0 || customPaymentAmountErrors.size > 0 || customPaymentTaxErrors.size > 0)
        ? [{ field: 'payments', message: '직접 추가한 지급 항목의 이름·금액·과세 구분을 확인해 주세요.' }]
        : []),
      ...(kind === 'income' && (customDeductionNameErrors.size > 0 || customDeductionAmountErrors.size > 0)
        ? [{ field: 'deductions', message: '직접 추가한 공제 항목의 이름과 금액을 확인해 주세요.' }]
        : []),
      ...(day === null || !Number.isInteger(day) || day < 1 || day > 31 ? [{ field: 'day', message: '매월 예정일을 1일부터 31일 사이로 입력해 주세요.' }] : []),
      ...(kind === 'income' && taxMeta.employmentInvalid ? [{ field: 'employment', message: '근로 구분을 선택해 주세요.' }] : []),
      ...(kind === 'income' && taxMeta.invalidServiceRange ? [{ field: 'invalidServiceRange', message: '근속 종료일은 시작일 이후로 입력해 주세요.' }] : []),
      ...(kind === 'income' && taxMeta.invalidDetailAmountKeys.size > 0
        ? Array.from(taxMeta.invalidDetailAmountKeys).map((key) => ({ field: `detail:${key}`, message: '세무 정보의 금액을 확인해 주세요.' }))
        : [])
    ];
    if (errors.length) {
      if (errors.some(({ field }) => field === 'employment' || field === 'invalidServiceRange' || field.startsWith('detail:'))) {
        setIncomeTaxForced(true);
      }

      setInvalid(errors.map(({ field }) => field));
      void showValidationAlert(
        errors.map(({ message }) => message),
        '고정 거래 정보를 확인해 주세요'
      );
      return;
    }

    const displayLabel = form.title.trim() || form.payer.trim();
    const applyNowChecked = !rule && kind === 'income' && applyToExistingMonths;
    const ok =
      review ||
      (await dialog.confirm({
        title: `'${displayLabel}' 고정 ${kind === 'income' ? '수입' : '지출'}을 ${statusAction ?? (rule ? '저장' : '추가')}할까요?`,
        description: rule
          ? '수정한 내용은 신규 생성 월부터 적용해요. 이미 생성된 월의 내역은 바뀌지 않아요.'
          : applyNowChecked
            ? `신규 생성 월부터 자동 추가하며, ${formatDisplayMonth(formatYearMonth(startMonth))} 이후 수입 내역에도 바로 추가해요.`
            : '신규 생성 월부터 자동 추가하며, 이미 생성된 월의 내역은 바뀌지 않아요.',
        confirmText: statusAction ?? (rule ? '저장' : '추가'),
        cancelText: '취소'
      }));
    if (!ok) return;

    if (!applying && kind === 'income' && !rule && applyToExistingMonths && backfillBalanceDelta > 0) {
      setReflectBackfillBalance(canReflectBackfill);
      setPendingBalanceConfirmation(true);
      return;
    }
    if (applying) review.onApply(prepare());
    else save.mutate(nextStatus);
  };

  const handleDelete = async (closeOnCancel = false) => {
    if (!rule) return;

    const displayLabel = rule.payer || rule.title || (kind === 'income' ? '고정 수입' : '고정 지출');
    const ok = await dialog.confirm({
      title: `'${displayLabel}' 고정 ${kind === 'income' ? '수입' : '지출'}을 삭제할까요?`,
      description: '신규 생성 월부터 자동 생성을 멈춰요. 이미 생성된 월의 내역은 그대로 유지돼요.',
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!ok) {
      if (closeOnCancel) onClose();
      return;
    }
    save.mutate('deleted');
  };

  useAssistantConfirmation(confirmDeleteOnOpen && rule && !review ? () => void handleDelete(true) : undefined);
  const { open: overlayOpen, requestClose } = useDeferredOverlayClose(onClose);
  const title = rule ? (kind === 'income' ? '고정 수입 수정' : '고정 지출 수정') : kind === 'income' ? '고정 수입 추가' : '고정 지출 추가';
  const description = kind === 'income' ? '신규 생성 월 장부에 입금 예정 수입으로 자동 추가할 기본 구성을 설정해요.' : '신규 생성 월 장부에 예정 지출로 자동 추가할 기본 구성을 설정해요.';

  return (
    <ResponsiveOverlay open={overlayOpen} onOpenChange={(open) => !open && requestClose()}>
      <ResponsiveOverlayContent size="lg" preventOutsideDismiss>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>{title}</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>{statusAction ? `저장하면 고정 거래를 ${statusAction}해요. 이미 생성된 장부는 유지돼요.` : description}</ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>

        <ResponsiveOverlayBody>
          {review?.content}
          {review?.note && <NoticeBox>{review.note}</NoticeBox>}
          {review && !startMonthIsValid && createdMonthKeys.length > 0 && <NoticeBox>생성된 장부 중 적용 시작월을 선택해 주세요.</NoticeBox>}
          <div className="flex min-w-0 flex-col gap-3.5">
            {!rule && openAssistant ? (
              <AiChatEntryBanner
                source={kind === 'income' ? 'fixed-income' : 'fixed-expense'}
                prompt={kind === 'income' ? '고정 수입도 AI 채팅으로 등록할 수 있어요' : '고정 지출도 AI 채팅으로 등록할 수 있어요'}
                isDirty={() => hasChanges}
                onBeforeNavigate={onClose}
                onOpenAssistant={openAssistant}
              />
            ) : null}

            {ledgerMonthKeysQuery.isLoading ? (
              <NoticeBox variant="info" className="text-xs">
                장부 월 목록을 불러오고 있어요.
              </NoticeBox>
            ) : null}
            {ledgerMonthKeysQuery.isError ? (
              <NoticeBox variant="info" className="text-xs">
                장부 월 목록을 불러오지 못했어요. 다시 시도해 주세요.
              </NoticeBox>
            ) : null}
            {ledgerMonthKeysQuery.isSuccess && createdMonthKeys.length === 0 ? (
              <NoticeBox variant="info" className="text-xs">
                먼저 결산에서 장부 월을 생성한 뒤 고정 거래를 등록할 수 있어요.
              </NoticeBox>
            ) : null}

            {kind === 'income' ? (
              <RecurringIncomeFields
                manualEntry={!review && !rule}
                ledgerId={settings.ledger.id}
                form={formWithAvailableStartMonth}
                createdMonthKeys={createdMonthKeys}
                setForm={setForm}
                owners={owners}
                activeAccounts={incomeDepositAccounts}
                resolveDefaultPaymentMethod={!rule ? (ownerMemberId) => getDefaultDepositPaymentMethod(settings.assets, ownerMemberId) : undefined}
                relatedAssets={incomeRelatedAssets}
                taxEnabled={incomeTaxEnabled}
                ownerTaxProfile={ownerTaxProfile}
                retainedRecordBusinessId={retainedRecordBusinessId}
                incomeTaxOpen={incomeTaxOpen}
                onIncomeTaxOpenChange={handleIncomeTaxOpenChange}
                incomeNetTotal={incomeNetTotal}
                invalid={invalid}
                lineErrors={incomeLineErrors}
                clearInvalid={clearInvalid}
              />
            ) : (
              <RecurringExpenseFields
                ledgerId={settings.ledger.id}
                form={formWithAvailableStartMonth}
                createdMonthKeys={createdMonthKeys}
                setForm={setForm}
                owners={owners}
                ownerNameMap={ownerNameMap}
                activeCategories={activeCategories}
                activeCards={activeCards}
                activeBankAccounts={activeBankAccounts}
                activeCashAssets={activeCashAssets}
                allCards={settings.cards}
                allAssets={settings.assets}
                isCardPayment={isCardPayment}
                hasCardPerformanceCondition={hasCardPerformanceCondition}
                discountVisible={discountVisible}
                pointsVisible={pointsVisible}
                onExpandDiscount={() => setDiscountExpanded(true)}
                onCollapseDiscount={() => {
                  setDiscountExpanded(false);
                  setForm((prev) => ({ ...prev, discountAmount: 0, discountPerformanceRule: null }));
                  clearInvalid('discountAmount');
                  clearInvalid('discountPerformanceRule');
                }}
                onExpandPoints={() => setPointsExpanded(true)}
                onCollapsePoints={() => {
                  setPointsExpanded(false);
                  setForm((prev) => ({ ...prev, cardPoints: 0 }));
                  clearInvalid('cardPoints');
                }}
                taxEnabled={taxEnabled}
                expenseOwnerTaxProfile={expenseOwnerTaxProfile}
                expenseMethodKind={expenseMethodKind}
                expenseTaxMeta={expenseTaxMeta}
                invalid={invalid}
                clearInvalid={clearInvalid}
              />
            )}

            {!rule ? (
              kind === 'income' ? (
                <Checkbox
                  wrapperClassName="flex w-full rounded-xl border border-border bg-card px-3.5 py-3"
                  checked={applyToExistingMonths}
                  onCheckedChange={(checked) => setApplyToExistingMonths(checked === true)}
                  label={`적용 시작월(${formatDisplayMonth(formatYearMonth(startMonth))}) 이후 수입 내역에도 바로 추가`}
                />
              ) : (
                <Checkbox
                  wrapperClassName="flex w-full rounded-xl border border-border bg-card px-3.5 py-3"
                  disabled
                  checked={false}
                  label={`적용 시작월(${formatDisplayMonth(formatYearMonth(startMonth))}) 이후 지출 내역에도 바로 추가`}
                />
              )
            ) : null}

            <NoticeBox variant="info" className="text-xs">
              {rule
                ? '수정한 내용은 신규 생성 월부터 적용해요. 이미 생성된 월의 내역은 바뀌지 않아요.'
                : getCreateNoticeText(kind === 'income' ? '수입' : '지출', kind === 'income' && applyToExistingMonths, startMonth)}
            </NoticeBox>
          </div>
        </ResponsiveOverlayBody>

        <ResponsiveOverlayFooter sheetClassName="flex-wrap gap-2">
          {rule && !review ? (
            <Button type="button" variant="ghost" className="mr-auto text-destructive hover:bg-destructive-tint hover:text-destructive" disabled={save.isPending} onClick={() => void handleDelete()}>
              삭제
            </Button>
          ) : null}
          <FormSecondaryActions render={review?.renderSecondaryActions} saving={save.isPending} onClose={onClose} />
          <Button
            type="button"
            variant={kind === 'income' ? 'income' : 'expense'}
            disabled={save.isPending || ledgerMonthKeysQuery.isLoading || ledgerMonthKeysQuery.isError || !startMonthIsValid || (!review && Boolean(rule) && !hasChanges)}
            onClick={() => void submit()}
          >
            {save.isPending ? '저장 중...' : applying ? '적용' : statusAction ? statusAction : rule || review ? '저장' : '추가'}
          </Button>
        </ResponsiveOverlayFooter>
        {pendingBalanceConfirmation ? (
          <Dialog open onOpenChange={(nextOpen) => !nextOpen && !save.isPending && setPendingBalanceConfirmation(false)}>
            <DialogContent size="md" className="gap-0" onEscapeKeyDown={(event) => save.isPending && event.preventDefault()}>
              <DialogHeader className="gap-2">
                <DialogTitle>계좌 잔액에 반영할까요?</DialogTitle>
                <DialogDescription>시작월 이후 생성할 입금 완료 수입의 잔액 반영 여부를 선택해 주세요.</DialogDescription>
              </DialogHeader>
              <DialogBody className="mt-4">
                <section className="rounded-xl border border-border bg-card p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground">{form.title.trim() || form.payer.trim() || '고정 수입'}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {backfillMonthCount}개월 입금 완료 수입 · {backfillAsset?.name ?? '입금 계좌 없음'}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-bold tabular-nums text-income">{formatWon(backfillBalanceDelta)}</p>
                  </div>
                  <div className="mt-2 border-t border-border/70 pt-1.5">
                    <Checkbox
                      label="계좌 잔액에 반영"
                      disabled={!canReflectBackfill}
                      checked={canReflectBackfill && reflectBackfillBalance}
                      onCheckedChange={(checked) => setReflectBackfillBalance(checked === true)}
                    />
                    {canReflectBackfill && reflectBackfillBalance && backfillBalance !== null ? (
                      <div className="mt-1 rounded-md border border-border bg-muted/50 p-2.5">
                        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 tabular-nums">
                          <span className="min-w-0 break-all text-left text-sm font-semibold">{formatWon(backfillBalance)}</span>
                          <span aria-hidden="true" className="text-muted-foreground">
                            →
                          </span>
                          <span className="min-w-0 break-all text-right text-base font-extrabold text-income">{formatWon(backfillBalance + backfillBalanceDelta)}</span>
                        </div>
                      </div>
                    ) : null}
                    {!canReflectBackfill ? <p className="mt-1 text-xs text-muted-foreground">입출금 계좌 잔액을 조회할 수 없어 내역만 추가할 수 있어요.</p> : null}
                  </div>
                </section>
              </DialogBody>
              <DialogFooter className="mt-4">
                <Button type="button" variant="outline" disabled={save.isPending} onClick={() => setPendingBalanceConfirmation(false)}>
                  취소
                </Button>
                <Button
                  type="button"
                  variant="income"
                  disabled={save.isPending}
                  onClick={() => {
                    setPendingBalanceConfirmation(false);
                    save.mutate({ reflectBalance: canReflectBackfill && reflectBackfillBalance });
                  }}
                >
                  {save.isPending ? '저장 중...' : applying ? '적용' : '저장'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
