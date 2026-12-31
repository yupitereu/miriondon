'use client';

import { INCOME_KINDS, INCOME_KIND_DESCRIPTIONS, INCOME_TYPE_LABELS, type IncomeKind } from '@repo/domain';
import {
  DatePicker,
  PaymentStatusChip,
  PeriodPicker,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  type PeriodMonthValue
} from '@repo/ui-composition';
import { Button, Checkbox, FormField, Input, Popover, PopoverContent, PopoverTrigger, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Tabs, TabsList, TabsTrigger, cn, useIsMobileView } from '@repo/ui-core';
import { CircleHelp } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import {
  INCOME_CODE_BY_KIND,
  INCOME_STATUS_LABELS,
  INCOME_STATUS_OPTIONS,
  isFutureTransactionDate,
  isPastTransactionDate,
  toIncomeItemInputs,
  type IncomeEditorDraft,
  type IncomeStatusCode
} from '../model/types';

import { IncomeKindIcon } from './IncomeKindIcon';

import { getAssetBalance, type AssetStates } from '@/entities/asset';
import { MemberAvatar, MemberSelect, PaymentMethodIcon, RecurringEditScopeDialog, hasMultipleLedgerMembers, shouldShowLedgerMember, type MemberTaxProfile, type RecurringEditScope } from '@/entities/ledger';
import {
  EMPLOYMENT_OPTIONS,
  IncomeLineItemsEditor,
  IncomeTaxSection,
  createDefaultIncomeLines,
  getEligibleRelatedAssets,
  resolveIncomeTaxMeta,
  sumIncomeLines,
  type IncomeDetailKey,
  type IncomeDetails,
  type IncomeLineDraft
} from '@/features/ledger-budget';
import { formatSignedWon, formatWon, showValidationAlert, useAssistantConfirmation, useStoredJson } from '@/shared/lib';
import type { CreateIncomeRequest, IncomeDepositAccountDto, IncomeMemberDto, IncomeRelatedAssetDto } from '@/shared/types';
import type { LedgerSettingsResponseDto } from '@/shared/types';
import { AiChatEntryBanner, BalanceReflectionDialog, type AiChatEntrySource, type BalanceReflectionItem, FormSecondaryActions, type RenderSecondaryActions, useUnsavedChanges } from '@/shared/ui';

const sectionClassName = 'flex min-w-0 flex-col gap-3';

const parseDate = (value: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
};

const formatDate = (value: Date | null) => (value ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}` : '');

const parseMonth = (value: string): PeriodMonthValue | null => {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  return match ? { year: Number(match[1]), month: Number(match[2]) } : null;
};

const formatMonth = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;

const Field = ({ label, help, children }: { label: string; help?: ReactNode; children: (id: string) => ReactNode }) => {
  return (
    <FormField
      label={label}
      help={
        help ? (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`${label} 안내`}
                className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <CircleHelp className="size-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              aria-label={`${label} 안내`}
              tabIndex={0}
              className="max-h-[min(28rem,var(--radix-popover-content-available-height))] w-[min(18rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain p-3 text-xs leading-relaxed whitespace-pre-line break-keep"
            >
              {help}
            </PopoverContent>
          </Popover>
        ) : null
      }
    >
      {children}
    </FormField>
  );
};

const validLineAmount = (amount: number | null, payment = false) => amount === null || (Number.isSafeInteger(amount) && (payment || amount >= 0));
const hasPositiveLine = (rows: readonly IncomeLineDraft[]) => rows.some((row) => row.amount !== null && row.amount > 0);
const validLines = (rows: readonly IncomeLineDraft[], section: 'payments' | 'deductions', taxEnabled: boolean) =>
  rows.every((row) => {
    if (row.templateCode) return validLineAmount(row.amount, section === 'payments');
    return Boolean(
      row.label.trim() &&
      row.amount !== null &&
      (section === 'payments' ? row.amount !== 0 : row.amount > 0) &&
      Number.isSafeInteger(row.amount) &&
      (section === 'deductions' || !taxEnabled || row.taxClass)
    );
  }) && Number.isSafeInteger(sumIncomeLines(rows));

const toMemberTaxProfile = (member: IncomeMemberDto | undefined): MemberTaxProfile | undefined => {
  if (!member?.taxProfile) return undefined;
  return {
    businesses: member.taxProfile.businesses.map((b) => ({ id: b.id, name: b.name, active: b.active }))
  };
};

export type IncomeEditorProps = {
  ledgerId: string;
  initialDraft: IncomeEditorDraft;
  confirmDeleteOnOpen?: boolean;
  reviewDraft?: IncomeEditorDraft;
  fromAssistant?: boolean;
  members: readonly IncomeMemberDto[];
  depositAccounts: readonly IncomeDepositAccountDto[];
  assetStates: AssetStates;
  relatedAssets?: readonly IncomeRelatedAssetDto[];
  recurringIncome?: boolean;
  linkedRecurringRuleId?: string | null;
  fixedIncomeRules?: readonly LedgerSettingsResponseDto['recurringRules'][number][];
  appliedFixedIncomeRuleIds?: readonly string[];
  createdMonthKeys?: ReadonlySet<string>;
  taxRecordingEnabled: boolean;
  saving?: boolean;
  onClose: () => void;
  onSave: (
    payload: CreateIncomeRequest,
    options: {
      existing: boolean;
      id: string | null;
      version: string | null;
      previousStatus: IncomeStatusCode;
      reflectAccountBalance?: boolean;
      balanceAccountVersion?: string;
      previousBalanceAccountVersion?: string;
      syncToRecurringRule?: boolean;
    },
    draft?: IncomeEditorDraft
  ) => Promise<void>;
  onDelete?: (draft: IncomeEditorDraft, options?: { confirmed?: boolean; reflectAccountBalance?: boolean; balanceAccountVersion?: string }) => Promise<void>;
  onApplyFixedIncomes?: (rules: readonly LedgerSettingsResponseDto['recurringRules'][number][], reflectRuleIds: readonly string[]) => Promise<void>;
  onOpenAssistant?: (source?: AiChatEntrySource) => void;
  submitLabel?: '저장' | '적용';
  renderSecondaryActions?: RenderSecondaryActions;
  reviewContent?: ReactNode;
};

type PendingBalanceConfirmation =
  | {
      kind: 'save';
      payload: CreateIncomeRequest;
      options: { existing: boolean; id: string | null; version: string | null; previousStatus: IncomeStatusCode; syncToRecurringRule?: boolean };
    }
  | { kind: 'delete'; draft: IncomeEditorDraft };

/** 고정 수입 설정에 해당하는 공통 필드만 직렬화한다. 입금일·예정일·귀속월·예산 반영월·상태는 제외한다. */
const serializeRecurringRelevantIncomeDraft = (draft: IncomeEditorDraft) => {
  const { serviceStart: _serviceStart, serviceEnd: _serviceEnd, ...details } = draft.details ?? {};
  return JSON.stringify({
    title: draft.title.trim(),
    payer: draft.payer.trim(),
    kind: draft.kind,
    accountId: draft.accountId,
    ownerMemberId: draft.ownerMemberId,
    payments: draft.payments.map((row) => ({ itemType: row.itemType, label: row.label.trim(), amount: row.amount, taxClass: row.taxClass, templateCode: row.templateCode })),
    deductions: draft.deductions.map((row) => ({ itemType: row.itemType, label: row.label.trim(), amount: row.amount, taxClass: row.taxClass, templateCode: row.templateCode })),
    details
  });
};

const INCOME_TAX_OPEN_KEY = 'miriondon:tax-section-open';
const parseStoredBoolean = (parsed: unknown): boolean | null => (typeof parsed === 'boolean' ? parsed : null);

const getDefaultDepositAccountId = (accounts: readonly IncomeDepositAccountDto[], ownerMemberId: string) =>
  accounts.find(
    (account) =>
      account.ownerMemberId === ownerMemberId &&
      account.status === 'active' &&
      account.subtype === 'bank_account' &&
      (!account.kind || account.kind === 'cash_account')
  )?.id ?? '';

/** 수입 내역을 편집하고 입금 상태에 따라 잔액 반영 여부를 확인한 뒤 저장을 호출자에게 맡긴다. */
export const IncomeEditor = ({
  ledgerId,
  initialDraft,
  confirmDeleteOnOpen,
  reviewDraft,
  fromAssistant = false,
  members,
  depositAccounts,
  assetStates,
  relatedAssets = [],
  recurringIncome = false,
  linkedRecurringRuleId = null,
  fixedIncomeRules = [],
  appliedFixedIncomeRuleIds = [],
  createdMonthKeys,
  taxRecordingEnabled,
  saving = false,
  onClose,
  onSave,
  onDelete,
  onApplyFixedIncomes,
  onOpenAssistant,
  submitLabel = '저장',
  renderSecondaryActions,
  reviewContent
}: IncomeEditorProps) => {
  const isMobile = useIsMobileView();
  const [open, setOpen] = useState(true);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const finishWithExit = (done: () => void) => {
    if (!isMobile) {
      done();
      return;
    }
    if (!open) return;
    setOpen(false);
    closeTimerRef.current = setTimeout(done, 220);
  };

  const [resolvedInitialDraft] = useState<IncomeEditorDraft>(() =>
    !initialDraft.existing && !initialDraft.accountId
      ? { ...initialDraft, accountId: getDefaultDepositAccountId(depositAccounts, initialDraft.ownerMemberId) }
      : initialDraft
  );
  const [draft, setDraft] = useState<IncomeEditorDraft>(() => reviewDraft ?? resolvedInitialDraft);
  const [entryMode, setEntryMode] = useState<'manual' | 'fixed'>('manual');
  const [selectedFixedIncomeIds, setSelectedFixedIncomeIds] = useState<Set<string>>(() => new Set());
  const [pendingFixedIncomeRules, setPendingFixedIncomeRules] = useState<readonly LedgerSettingsResponseDto['recurringRules'][number][] | null>(null);
  const [fixedIncomeSaving, setFixedIncomeSaving] = useState(false);
  const [pendingBalanceConfirmation, setPendingBalanceConfirmation] = useState<PendingBalanceConfirmation | null>(null);
  const [initialSnapshot] = useState(() => JSON.stringify(resolvedInitialDraft));
  const statusManuallyChanged = useRef(false);
  const monthManuallyChanged = useRef(Boolean(initialDraft.existing && initialDraft.month && initialDraft.date && initialDraft.month !== initialDraft.date.slice(0, 7)));
  const attributionManuallyChanged = useRef(Boolean(initialDraft.existing && initialDraft.attributionMonth && initialDraft.date && initialDraft.attributionMonth !== initialDraft.date.slice(0, 7)));
  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const [pendingRecurringSave, setPendingRecurringSave] = useState<{
    payload: CreateIncomeRequest;
    options: { existing: boolean; id: string | null; version: string | null; previousStatus: IncomeStatusCode };
    finalStatus: IncomeStatusCode;
  } | null>(null);
  const [initialRecurringSnapshot] = useState(() => serializeRecurringRelevantIncomeDraft(initialDraft));
  const [storedTaxOpen, setStoredTaxOpen] = useStoredJson<boolean | null>(INCOME_TAX_OPEN_KEY, null, parseStoredBoolean);
  const [taxOpenForced, setTaxOpenForced] = useState(false);
  const taxOpen = taxOpenForced || (storedTaxOpen ?? false);
  const handleTaxOpenChange = (nextOpen: boolean) => {
    setTaxOpenForced(false);
    setStoredTaxOpen(nextOpen);
  };
  const [paymentsOpen, setPaymentsOpen] = useState(true);
  const [deductionsOpen, setDeductionsOpen] = useState(() => hasPositiveLine(initialDraft.deductions));
  const [budgetMonthExpanded, setBudgetMonthExpanded] = useState(() => Boolean(initialDraft.existing && initialDraft.month && initialDraft.date && initialDraft.month !== initialDraft.date.slice(0, 7)));
  const [draftsByKind, setDraftsByKind] = useState<Partial<Record<IncomeKind, Pick<IncomeEditorDraft, 'payments' | 'deductions' | 'details'>>>>({});

  const activeRelatedAssets = relatedAssets.filter((asset) => asset.status === 'active' || asset.id === initialDraft.details.relatedAssetId);
  const isDirty = JSON.stringify(draft) !== initialSnapshot;
  useUnsavedChanges(isDirty);
  const ownerMember = members.find((m) => m.id === draft.ownerMemberId);
  const ownerTaxProfile = toMemberTaxProfile(ownerMember);
  const ownerAccounts = depositAccounts.filter((account) => account.ownerMemberId === draft.ownerMemberId && (account.status === 'active' || account.id === initialDraft.accountId));

  const isOtherReceipt = draft.kind === INCOME_TYPE_LABELS.other_receipt;
  const ownerTaxInfo = ownerMember?.taxProfile;
  const hasOwnerTaxEligibility = Boolean(
    ownerTaxInfo?.isWorker || ownerTaxInfo?.isFreelancer || ownerTaxInfo?.isBusiness || ownerTaxInfo?.businesses.some((b) => b.active)
  );
  const incomeTaxEnabled = taxRecordingEnabled && !isOtherReceipt && hasOwnerTaxEligibility;
  const { selectedBusinessId, employmentInvalid, invalidServiceRange, invalidDetailAmountKeys } = resolveIncomeTaxMeta({
    kind: draft.kind,
    taxEnabled: incomeTaxEnabled,
    ownerTaxProfile,
    details: draft.details,
    retainedRecordBusinessId: initialDraft.details.businessId
  });

  const paymentSum = sumIncomeLines(draft.payments);
  const deductionSum = sumIncomeLines(draft.deductions);
  const net = paymentSum - deductionSum;
  const hasPositivePayment = paymentSum > 0;
  const hasAmounts = hasPositivePayment && validLines(draft.payments, 'payments', incomeTaxEnabled) && validLines(draft.deductions, 'deductions', incomeTaxEnabled) && net >= 0;
  const eligibleFixedIncomeRules = fixedIncomeRules.filter((rule) => rule.kind === 'income' && rule.status === 'active' && rule.assetId && rule.incomeType);
  const availableFixedIncomeRules = eligibleFixedIncomeRules.filter((rule) => !appliedFixedIncomeRuleIds.includes(rule.id));
  const selectedFixedIncomeRules = availableFixedIncomeRules.filter((rule) => selectedFixedIncomeIds.has(rule.id));
  const fixedIncomeBalanceEntries = (pendingFixedIncomeRules ?? []).map((rule) => {
    const budget = parseMonth(draft.month);
    const paymentMonthDate = budget ? new Date(budget.year, budget.month - 1 - rule.monthOffset, 1) : null;
    const paymentDay = paymentMonthDate ? Math.min(rule.day, new Date(paymentMonthDate.getFullYear(), paymentMonthDate.getMonth() + 1, 0).getDate()) : 1;
    const paymentDate = paymentMonthDate ? new Date(paymentMonthDate.getFullYear(), paymentMonthDate.getMonth(), paymentDay) : null;
    const received = Boolean(paymentDate && isPastTransactionDate(paymentDate));
    const account = rule.assetId ? depositAccounts.find((item) => item.id === rule.assetId) : undefined;
    const state = rule.assetId ? assetStates[rule.assetId] : undefined;
    const balance = getAssetBalance(state);
    const amount = rule.items.reduce((total, item) => total + (item.amount ? Number(item.amount) * (item.itemType === 'payment' ? 1 : -1) : 0), 0);
    const canReflect = received && account?.subtype === 'bank_account' && balance !== null;
    return { rule, account, state, balance, amount, received, canReflect };
  });
  const fixedIncomeBalanceTransitions = new Map<string, { before: number; after: number }>();
  const projectedBalanceByAccount = new Map<string, number>();
  for (const entry of fixedIncomeBalanceEntries) {
    const accountId = entry.account?.id;
    if (!accountId || entry.balance === null) continue;
    const before = projectedBalanceByAccount.get(accountId) ?? entry.balance;
    const after = entry.canReflect ? before + entry.amount : before;
    fixedIncomeBalanceTransitions.set(entry.rule.id, { before, after });
    projectedBalanceByAccount.set(accountId, after);
  }

  const update = <K extends keyof IncomeEditorDraft>(key: K, value: IncomeEditorDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const updateDetail = (key: IncomeDetailKey, value: string) => {
    setDraft((current) => {
      const next = { ...current.details, [key]: value || undefined };
      if (key === 'vatStatus' && value !== '포함' && value !== '별도') delete next.vatAmount;
      return { ...current, details: next };
    });
  };

  const paymentsOverflow = !Number.isSafeInteger(paymentSum);
  const deductionsOverflow = !Number.isSafeInteger(deductionSum);
  const paymentNameErrors = new Set(draft.payments.filter((row) => !row.templateCode && !row.label.trim()).map((row) => row.id));
  const paymentAmountErrors = new Set(
    draft.payments
      .filter(
        (row) =>
          !hasPositivePayment ||
          (row.templateCode ? !validLineAmount(row.amount, true) : row.amount === null || row.amount === 0 || !Number.isSafeInteger(row.amount)) ||
          (paymentsOverflow && row.amount !== null)
      )
      .map((row) => row.id)
  );
  const paymentTaxErrors = new Set(incomeTaxEnabled ? draft.payments.filter((row) => !row.templateCode && !row.taxClass).map((row) => row.id) : []);
  const deductionNameErrors = new Set(draft.deductions.filter((row) => !row.templateCode && !row.label.trim()).map((row) => row.id));
  const deductionAmountErrors = new Set(
    draft.deductions
      .filter(
        (row) =>
          (row.templateCode ? !validLineAmount(row.amount) : row.amount === null || row.amount <= 0 || !Number.isSafeInteger(row.amount)) || ((net < 0 || deductionsOverflow) && row.amount !== null)
      )
      .map((row) => row.id)
  );

  const fieldErrors = {
    payer: !draft.payer.trim(),
    date: !draft.date,
    month: !draft.month,
    attributionMonth: incomeTaxEnabled && !draft.attributionMonth,
    accountId: !ownerAccounts.some((account) => account.id === draft.accountId),
    employment: employmentInvalid,
    invalidServiceRange,
    invalidDetailAmountKeys,
    paymentNameErrors,
    paymentAmountErrors,
    paymentTaxErrors,
    deductionNameErrors,
    deductionAmountErrors
  };
  const invalidFields = showFieldErrors ? fieldErrors : null;
  const parsedPaymentDate = parseDate(draft.date);
  const isFuturePaymentDate = parsedPaymentDate ? isFutureTransactionDate(parsedPaymentDate) : false;

  const handleSave = async (confirmDeposit = false) => {
    if (draft.existing && !isDirty) return;

    const errors: string[] = [];
    if (fieldErrors.payer) errors.push('지급처를 입력해 주세요.');
    if (fieldErrors.date) errors.push('입금일을 선택해 주세요.');
    if (isFuturePaymentDate && (confirmDeposit || draft.status === 'received')) errors.push('미래 입금일은 입금 예정으로만 등록할 수 있어요.');
    if (fieldErrors.month) errors.push('예산 반영월을 선택해 주세요.');
    else if (createdMonthKeys && createdMonthKeys.size > 0 && !createdMonthKeys.has(draft.month)) {
      errors.push(`아직 가계부가 생성되지 않은 월(${draft.month.replace('-', '.')})에는 수입을 등록할 수 없어요.`);
    }
    if (fieldErrors.attributionMonth) errors.push('귀속월을 선택해 주세요.');
    if (fieldErrors.accountId) errors.push('입금 계좌를 선택해 주세요.');
    if (fieldErrors.employment) errors.push('근로 구분을 선택해 주세요.');
    if (!hasAmounts) {
      const lineMessages: string[] = [];
      const addLineMessage = (label: string, nameMissing: boolean, amountMissing: boolean) => {
        if (nameMissing && amountMissing) lineMessages.push(`추가한 ${label}의 이름과 금액을 입력해 주세요.`);
        else if (nameMissing) lineMessages.push(`추가한 ${label}의 이름을 입력해 주세요.`);
        else if (amountMissing) lineMessages.push(`추가한 ${label}의 금액을 입력해 주세요.`);
      };

      if (draft.payments.length === 0 && !hasPositivePayment) {
        lineMessages.push('지급 항목을 추가해 주세요.');
      } else {
        addLineMessage('지급 항목', fieldErrors.paymentNameErrors.size > 0, fieldErrors.paymentAmountErrors.size > 0 || !hasPositivePayment);
      }
      const hasDeductionRowError = draft.deductions.some(
        (row) => (row.templateCode ? !validLineAmount(row.amount) : row.amount === null || row.amount <= 0 || !Number.isSafeInteger(row.amount)) || (deductionsOverflow && row.amount !== null)
      );
      if (net < 0) {
        lineMessages.push('공제 합계가 지급 합계를 초과할 수 없어요.');
      } else {
        addLineMessage('공제 항목', fieldErrors.deductionNameErrors.size > 0, hasDeductionRowError);
      }
      if (fieldErrors.paymentTaxErrors.size > 0) lineMessages.push('추가한 지급 항목의 과세 유형을 선택해 주세요.');
      errors.push(...lineMessages);
    }
    if (fieldErrors.invalidServiceRange) errors.push('근속 종료일을 시작일과 같거나 이후로 선택해 주세요.');
    if (fieldErrors.invalidDetailAmountKeys.size > 0) errors.push('세무 정보의 금액을 확인해 주세요.');

    if (errors.length > 0) {
      setShowFieldErrors(true);
      if (fieldErrors.attributionMonth || fieldErrors.employment || fieldErrors.invalidServiceRange || fieldErrors.invalidDetailAmountKeys.size > 0) {
        setTaxOpenForced(true);
      }
      if (fieldErrors.paymentNameErrors.size > 0 || fieldErrors.paymentAmountErrors.size > 0 || fieldErrors.paymentTaxErrors.size > 0) {
        setPaymentsOpen(true);
      }
      if (fieldErrors.deductionNameErrors.size > 0 || fieldErrors.deductionAmountErrors.size > 0) {
        setDeductionsOpen(true);
      }
      await showValidationAlert(errors);
      return;
    }

    setShowFieldErrors(false);
    const finalStatus: IncomeStatusCode = confirmDeposit ? 'received' : draft.status;
    const cleanedDetails: IncomeDetails = { ...draft.details };
    if (draft.kind === '사업소득' && selectedBusinessId) {
      cleanedDetails.businessId = selectedBusinessId;
    } else {
      delete cleanedDetails.businessId;
    }
    delete cleanedDetails.attributionMonthRule;

    const payload: CreateIncomeRequest = {
      ownerMemberId: draft.ownerMemberId,
      assetId: draft.accountId,
      incomeType: INCOME_CODE_BY_KIND[draft.kind],
      title: draft.title.trim() || draft.payer.trim(),
      payer: draft.payer.trim() || null,
      paymentDate: draft.date,
      budgetMonth: draft.month,
      attributionMonth: incomeTaxEnabled ? draft.attributionMonth : draft.month,
      status: finalStatus,
      items: toIncomeItemInputs(draft.payments, draft.deductions),
      details: !isOtherReceipt && Object.keys(cleanedDetails).length > 0 ? cleanedDetails : undefined
    };

    const options = {
      existing: draft.existing,
      id: draft.id,
      version: draft.version,
      previousStatus: draft.existingStatus
    };

    if (submitLabel === '적용') {
      await onSave(payload, options, { ...draft, status: finalStatus });
      return;
    }

    const linkedRule = linkedRecurringRuleId ? fixedIncomeRules.find((rule) => rule.id === linkedRecurringRuleId && rule.status !== 'deleted') : undefined;
    const hasRecurringRelevantChanges = serializeRecurringRelevantIncomeDraft(draft) !== initialRecurringSnapshot;
    if (draft.existing && linkedRule && hasRecurringRelevantChanges) {
      setPendingRecurringSave({ payload, options, finalStatus });
      return;
    }

    await proceedWithIncomeSave(payload, options, finalStatus);
  };

  const proceedWithIncomeSave = async (
    payload: CreateIncomeRequest,
    options: { existing: boolean; id: string | null; version: string | null; previousStatus: IncomeStatusCode; syncToRecurringRule?: boolean },
    finalStatus: IncomeStatusCode
  ) => {
    const previousTakeHome = sumIncomeLines(initialDraft.payments) - sumIncomeLines(initialDraft.deductions);
    const nextTakeHome = sumIncomeLines(draft.payments) - sumIncomeLines(draft.deductions);
    const receivedAccountChanged = draft.existing && draft.existingStatus === 'received' && finalStatus === 'received' && draft.accountId !== initialDraft.accountId;
    const receivedTakeHomeChanged =
      draft.existing && draft.existingStatus === 'received' && finalStatus === 'received' && draft.accountId === initialDraft.accountId && previousTakeHome !== nextTakeHome;

    if ((!draft.existing && finalStatus === 'received') || (draft.existing && finalStatus !== draft.existingStatus) || receivedTakeHomeChanged || receivedAccountChanged) {
      setPendingBalanceConfirmation({ kind: 'save', payload, options });
      return;
    }

    if (fromAssistant) await onSave(payload, options, draft);
    else await onSave(payload, options);
  };

  const handleSelectRecurringIncomeScope = async (scope: RecurringEditScope) => {
    if (!pendingRecurringSave) return;
    const pending = pendingRecurringSave;
    setPendingRecurringSave(null);
    await proceedWithIncomeSave(
      pending.payload,
      scope === 'include_recurring' ? { ...pending.options, syncToRecurringRule: true } : pending.options,
      pending.finalStatus
    );
  };

  const title = draft.existing ? '수입 수정' : '수입 추가';
  const showDeleteButton = draft.existing && Boolean(onDelete);
  // 입금 완료 수입은 수동 삭제와 똑같이 계좌 반영 선택을 거쳐야 한다.
  const requestDelete = () => {
    if (initialDraft.existingStatus === 'received') setPendingBalanceConfirmation({ kind: 'delete', draft: initialDraft });
    else void onDelete?.(draft);
  };
  useAssistantConfirmation(confirmDeleteOnOpen && showDeleteButton ? requestDelete : undefined);
  const showConfirmDepositButton = draft.existing && draft.existingStatus === 'pending' && draft.status === 'received';
  const pendingSave = pendingBalanceConfirmation?.kind === 'save' ? pendingBalanceConfirmation : null;
  const pendingDelete = pendingBalanceConfirmation?.kind === 'delete' ? pendingBalanceConfirmation : null;
  const statusRevertsReceived = pendingSave?.options.previousStatus === 'received' && pendingSave.payload.status === 'pending';
  const isAccountSwitch = Boolean(
    pendingSave && pendingSave.options.previousStatus === 'received' && pendingSave.payload.status === 'received' && pendingSave.payload.assetId !== initialDraft.accountId
  );
  const receivedTakeHomeChanged = pendingSave?.options.previousStatus === 'received' && pendingSave.payload.status === 'received' && !isAccountSwitch;
  const previousTakeHome = sumIncomeLines(initialDraft.payments) - sumIncomeLines(initialDraft.deductions);
  const nextSaveTakeHome = pendingSave ? pendingSave.payload.items.reduce((total, item) => total + (item.amount ? Number(item.amount) * (item.itemType === 'payment' ? 1 : -1) : 0), 0) : 0;
  const balanceAdjustmentAmount = pendingDelete
    ? previousTakeHome
    : pendingSave
      ? statusRevertsReceived
        ? previousTakeHome
        : isAccountSwitch
          ? nextSaveTakeHome
          : receivedTakeHomeChanged
            ? nextSaveTakeHome - previousTakeHome
            : nextSaveTakeHome
      : 0;
  const balanceAccountId = pendingDelete ? initialDraft.accountId : statusRevertsReceived ? initialDraft.accountId : pendingSave?.payload.assetId;
  const balanceAdjustmentAccount = balanceAccountId ? depositAccounts.find((account) => account.id === balanceAccountId) : undefined;
  const balanceAdjustmentState = balanceAdjustmentAccount ? assetStates[balanceAdjustmentAccount.id] : undefined;
  const currentBalance = getAssetBalance(balanceAdjustmentState);
  const previousAccount = isAccountSwitch ? depositAccounts.find((account) => account.id === initialDraft.accountId) : undefined;
  const previousAccountState = previousAccount ? assetStates[previousAccount.id] : undefined;
  const previousAccountBalance = getAssetBalance(previousAccountState);
  const canReflectSingleBalance = balanceAdjustmentAccount?.subtype === 'bank_account' && currentBalance !== null;
  const canReflectPreviousAccount = previousAccount?.subtype === 'bank_account' && previousAccountBalance !== null;
  const canReflectBalance = isAccountSwitch ? canReflectSingleBalance && canReflectPreviousAccount : canReflectSingleBalance;
  const balanceAdjustmentDelta = pendingDelete || statusRevertsReceived ? -balanceAdjustmentAmount : balanceAdjustmentAmount;
  const reflectionTitle = pendingDelete || statusRevertsReceived ? initialDraft.title.trim() || initialDraft.payer : pendingSave?.payload.title;
  const reflectionMemberId = pendingDelete || statusRevertsReceived ? initialDraft.ownerMemberId : pendingSave?.payload.ownerMemberId;
  const confirmBalanceAction = (shouldReflect: boolean) => {
    if (pendingDelete) {
      void onDelete?.(initialDraft, {
        confirmed: true,
        ...(shouldReflect && canReflectBalance && balanceAdjustmentState ? { reflectAccountBalance: true, balanceAccountVersion: balanceAdjustmentState.version } : {})
      });
      return;
    }
    if (pendingSave) {
      const options = {
        ...pendingSave.options,
        ...(shouldReflect && canReflectBalance && balanceAdjustmentState
          ? {
              reflectAccountBalance: true,
              balanceAccountVersion: balanceAdjustmentState.version,
              ...(isAccountSwitch && previousAccountState ? { previousBalanceAccountVersion: previousAccountState.version } : {})
            }
          : {})
      };
      if (fromAssistant) void onSave(pendingSave.payload, options, { ...draft, status: pendingSave.payload.status });
      else void onSave(pendingSave.payload, options);
    }
  };

  const beginFixedIncomeSave = () => {
    setPendingFixedIncomeRules(selectedFixedIncomeRules);
  };

  return (
    <>
      <ResponsiveOverlay
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) finishWithExit(onClose);
      }}
    >
      <ResponsiveOverlayContent size="lg" aria-describedby={undefined} preventOutsideDismiss>
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>{title}</ResponsiveOverlayTitle>
        </ResponsiveOverlayHeader>
        <ResponsiveOverlayBody className="gap-3.5">
          {reviewContent}
          {!draft.existing && onOpenAssistant ? (
            <div className="mt-1">
              <AiChatEntryBanner source="income" prompt="급여명세서 캡처나 채팅 한 줄로 입력해요" isDirty={isDirty} onBeforeNavigate={() => finishWithExit(onClose)} onOpenAssistant={onOpenAssistant} />
            </div>
          ) : null}

          {!draft.existing && onApplyFixedIncomes ? (
            <Tabs variant="underline" value={entryMode} onValueChange={(value) => setEntryMode(value as typeof entryMode)}>
              <TabsList aria-label="수입 입력 방식" className="grid w-full grid-cols-2 border-b border-border">
                {(
                  [
                    ['manual', '직접 입력'],
                    ['fixed', '고정 수입 적용']
                  ] as const
                ).map(([mode, label]) => (
                  <TabsTrigger key={mode} value={mode} className="min-h-9 px-2 text-sm font-semibold">
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          ) : null}

          {entryMode === 'fixed' && !draft.existing ? (
            <section aria-label="고정 수입 적용" className="flex min-w-0 flex-col gap-2.5 overflow-x-hidden">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs leading-relaxed text-muted-foreground">고정 수입을 선택해서 현재 선택한 월의 수입 내역에 간단히 추가하세요.</p>
                {availableFixedIncomeRules.length > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="shrink-0"
                    onClick={() => {
                      const allSelected = availableFixedIncomeRules.every((rule) => selectedFixedIncomeIds.has(rule.id));
                      setSelectedFixedIncomeIds(allSelected ? new Set() : new Set(availableFixedIncomeRules.map((rule) => rule.id)));
                    }}
                  >
                    {availableFixedIncomeRules.every((rule) => selectedFixedIncomeIds.has(rule.id)) ? '전체 해제' : '전체 선택'}
                  </Button>
                ) : null}
              </div>
              {availableFixedIncomeRules.length ? (
                <div className="grid max-h-72 gap-2 overflow-y-auto overscroll-contain">
                  {availableFixedIncomeRules.map((rule) => {
                    const amount = rule.items.reduce((total, item) => total + (item.amount ? Number(item.amount) * (item.itemType === 'payment' ? 1 : -1) : 0), 0);
                    return (
                      <label
                        key={rule.id}
                        className={cn(
                          'flex min-h-16 min-w-0 cursor-pointer items-center gap-3 rounded-xl border bg-card px-3 py-3',
                          selectedFixedIncomeIds.has(rule.id) ? 'border-income/60 bg-income-tint/30' : 'border-border'
                        )}
                      >
                        <Checkbox
                          checked={selectedFixedIncomeIds.has(rule.id)}
                          aria-label={`${rule.payer || rule.title || '고정 수입'} 선택`}
                          onCheckedChange={(checked) =>
                            setSelectedFixedIncomeIds((current) => {
                              const next = new Set(current);
                              if (checked === true) next.add(rule.id);
                              else next.delete(rule.id);
                              return next;
                            })
                          }
                        />
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="truncate text-sm font-semibold text-foreground">{rule.payer || rule.title || '고정 수입'}</span>
                          {hasMultipleLedgerMembers(members) || (rule.payer && rule.title && rule.title !== rule.payer) ? (
                            <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                              {hasMultipleLedgerMembers(members) ? <MemberAvatar ledgerId={ledgerId} memberId={rule.ownerMemberId} size="xs" variant="description" /> : null}
                              {rule.payer && rule.title && rule.title !== rule.payer ? (
                                <span className="min-w-0 truncate">
                                  {hasMultipleLedgerMembers(members) ? '· ' : ''}
                                  {rule.title}
                                </span>
                              ) : null}
                            </span>
                          ) : null}
                        </span>
                        <span className="shrink-0 text-sm font-bold tabular-nums text-income">{formatWon(amount)}</span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center">
                  <p className="text-sm font-semibold text-foreground">{eligibleFixedIncomeRules.length ? '모든 고정 수입 항목이 등록되었습니다.' : '적용할 고정 수입이 없어요.'}</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {eligibleFixedIncomeRules.length ? '선택한 월에 추가로 등록할 항목이 없습니다.' : '선택한 월에 적용할 수 있는 고정 수입을 등록해 주세요.'}
                  </p>
                </div>
              )}
            </section>
          ) : entryMode === 'manual' || draft.existing ? (
            <div className="flex min-w-0 flex-col gap-3.5">
              <section className={sectionClassName}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-foreground">수입 정보</h3>
                  {!budgetMonthExpanded && draft.month === draft.date.slice(0, 7) && !invalidFields?.month ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => setBudgetMonthExpanded(true)}>
                      예산 반영월 변경
                    </Button>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
                  <div className="min-[360px]:col-span-2 sm:col-span-1">
                    <Field label="지급처">
                      {(id) => <Input id={id} maxLength={50} invalid={Boolean(invalidFields?.payer)} value={draft.payer} onChange={(event) => update('payer', event.target.value)} />}
                    </Field>
                  </div>

                  <div className="min-[360px]:col-span-2 sm:col-span-1">
                    <Field label="상세내역 (선택)">{(id) => <Input id={id} maxLength={80} value={draft.title} onChange={(event) => update('title', event.target.value)} />}</Field>
                  </div>

                  <div className={shouldShowLedgerMember(members.map((member) => member.id), draft.ownerMemberId) ? undefined : 'min-[360px]:col-span-2'}>
                    <Field
                      label="분류"
                      help={
                        <dl className="divide-y divide-border">
                          {INCOME_KINDS.map((kind) => (
                            <div key={kind} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 py-1.5 first:pt-0 last:pb-0">
                              <dt className="flex items-center gap-1.5 font-semibold text-foreground">
                                <IncomeKindIcon kind={kind} size="xs" withChip decorative />
                                <span>{kind}</span>
                              </dt>
                              <dd className="text-muted-foreground">{INCOME_KIND_DESCRIPTIONS[kind]}</dd>
                            </div>
                          ))}
                        </dl>
                      }
                    >
                      {(id) => (
                        <Select
                          value={draft.kind}
                          onValueChange={(next) => {
                            const kind = INCOME_KINDS.find((item) => item === next);
                            if (!kind || kind === draft.kind) return;
                            setDraftsByKind((current) => ({ ...current, [draft.kind]: { payments: draft.payments, deductions: draft.deductions, details: draft.details } }));
                            const cached = draftsByKind[kind];
                            const eligible = getEligibleRelatedAssets(kind, activeRelatedAssets);
                            const defaultRelatedAssetId = kind === '이자소득' || kind === '배당소득' || kind === '자산 처분' ? eligible[0]?.id : undefined;
                            const defaults = cached ?? {
                              ...createDefaultIncomeLines(kind),
                              details: kind === '근로소득' ? { employment: EMPLOYMENT_OPTIONS[0] } : defaultRelatedAssetId ? { relatedAssetId: defaultRelatedAssetId } : {}
                            };
                            setDraft((current) => ({ ...current, kind, ...defaults }));
                            setPaymentsOpen(true);
                            setDeductionsOpen(hasPositiveLine(defaults.deductions));
                          }}
                        >
                          <SelectTrigger id={id} className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {INCOME_KINDS.map((kind) => (
                              <SelectItem key={kind} value={kind}>
                                <span className="inline-flex items-center gap-2">
                                  <IncomeKindIcon kind={kind} size="xs" withChip decorative />
                                  <span>{kind}</span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </Field>
                  </div>

                  {shouldShowLedgerMember(members.map((member) => member.id), draft.ownerMemberId) ? (
                    <Field label="구성원">
                      {(id) => (
                        <MemberSelect
                          ledgerId={ledgerId}
                          label="구성원"
                          id={id}
                          triggerClassName="w-full"
                          value={draft.ownerMemberId}
                          options={members.map(({ id: memberId }) => ({ id: memberId }))}
                          onChange={(ownerMemberId) =>
                            setDraft((current) =>
                              current.ownerMemberId === ownerMemberId
                                ? current
                                : {
                                    ...current,
                                    ownerMemberId,
                                    accountId: current.existing ? '' : getDefaultDepositAccountId(depositAccounts, ownerMemberId),
                                    details: { ...current.details, businessId: undefined }
                                  }
                            )
                          }
                        />
                      )}
                    </Field>
                  ) : null}

                  <Field label="입금일">
                    {(id) => (
                      <DatePicker
                        id={id}
                        value={parseDate(draft.date)}
                        invalid={Boolean(invalidFields?.date)}
                        onChange={(date) => {
                          const nextMonth = date ? formatMonth({ year: date.getFullYear(), month: date.getMonth() + 1 }) : null;
                          setDraft((current) => ({
                            ...current,
                            date: formatDate(date),
                            month: nextMonth && !monthManuallyChanged.current ? nextMonth : current.month,
                            attributionMonth: nextMonth && !attributionManuallyChanged.current ? nextMonth : current.attributionMonth,
                            status: date && isFutureTransactionDate(date) ? 'pending' : date && !statusManuallyChanged.current ? (isPastTransactionDate(date) ? 'received' : 'pending') : current.status
                          }));
                        }}
                        presets={[]}
                        placeholder="날짜 선택"
                        className="min-w-0"
                      />
                    )}
                  </Field>

                  <Field
                    label="입금 상태"
                    help={
                      <div className="space-y-2.5 text-xs">
                        <div className="flex items-start gap-2">
                          <PaymentStatusChip tone="scheduled" label="입금 예정" decorative className="mt-0.5 size-4 [&_svg]:size-2.5" />
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground">입금 예정</p>
                            <p className="text-muted-foreground">아직 입금되지 않은 상태예요. 미래 입금일은 입금 예정으로만 등록할 수 있어요.</p>
                          </div>
                        </div>
                        <div className="flex items-start gap-2">
                          <PaymentStatusChip tone="done" label="입금 완료" decorative className="mt-0.5 size-4 [&_svg]:size-2.5" />
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground">입금 완료</p>
                            <p className="text-muted-foreground">실제로 계좌에 입금된 상태예요.</p>
                          </div>
                        </div>
                      </div>
                    }
                  >
                    {(id) => (
                      <Select
                        value={INCOME_STATUS_LABELS[draft.status]}
                        onValueChange={(label) => {
                          const nextStatus: IncomeStatusCode = label === '입금 완료' ? 'received' : 'pending';
                          statusManuallyChanged.current = true;
                          setDraft((current) => ({ ...current, status: nextStatus }));
                        }}
                      >
                        <SelectTrigger id={id} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {INCOME_STATUS_OPTIONS.map((option) => (
                            <SelectItem key={option} value={option} disabled={option === '입금 완료' && isFuturePaymentDate}>
                              <span className="inline-flex items-center gap-2">
                                <PaymentStatusChip tone={option === '입금 완료' ? 'done' : 'scheduled'} label={option} decorative />
                                <span>{option}</span>
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </Field>

                  <div className={budgetMonthExpanded || draft.month !== draft.date.slice(0, 7) || Boolean(invalidFields?.month) ? 'min-w-0' : 'min-[360px]:col-span-2'}>
                    <Field label="입금 계좌" help={<p className="text-muted-foreground">구성원 본인이 소유한 계좌만 입금 계좌로 선택할 수 있어요.</p>}>
                      {(id) => (
                        <Select value={draft.accountId} disabled={!ownerAccounts.length} onValueChange={(value) => update('accountId', value)}>
                          <SelectTrigger id={id} invalid={Boolean(invalidFields?.accountId)} className="w-full min-w-0">
                            <SelectValue placeholder={ownerAccounts.length ? '계좌 선택' : '등록된 계좌 없음'} />
                          </SelectTrigger>
                          <SelectContent>
                            {ownerAccounts.map((account) => (
                              <SelectItem key={account.id} value={account.id}>
                                <span className="inline-flex min-w-0 items-center gap-1.5">
                                  <PaymentMethodIcon kind={account.subtype === 'cash' ? 'cash' : 'account'} assetKind={account.kind} />
                                  <span className="truncate">{account.name}</span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </Field>
                  </div>

                  {budgetMonthExpanded || draft.month !== draft.date.slice(0, 7) || Boolean(invalidFields?.month) ? (
                    <div className="min-w-0">
                      <Field label="예산 반영월" help={'이 수입을 예산에 반영할 월을 선택해 주세요.\n입금일과 다른 월을 선택할 수 있어요.'}>
                      {(id) => {
                        const value = parseMonth(draft.month);
                        return value ? (
                          <PeriodPicker
                            id={id}
                            mode="month"
                            size="default"
                            value={value}
                            invalid={Boolean(invalidFields?.month)}
                            onChange={(month) => {
                              monthManuallyChanged.current = true;
                              const formatted = formatMonth(month);
                              if (!taxRecordingEnabled && !attributionManuallyChanged.current) {
                                setDraft((current) => ({ ...current, month: formatted, attributionMonth: formatted }));
                              } else {
                                update('month', formatted);
                              }
                            }}
                            className="min-w-0"
                          />
                        ) : null;
                      }}
                      </Field>
                    </div>
                  ) : null}
                </div>
              </section>

              <IncomeLineItemsEditor
                manualEntry={!draft.existing && !fromAssistant}
                kind={draft.kind}
                key={draft.kind}
                payments={draft.payments}
                deductions={draft.deductions}
                taxEnabled={incomeTaxEnabled}
                expandedSections={{ payments: paymentsOpen, deductions: deductionsOpen }}
                onExpandedChange={(section, expanded) => {
                  if (section === 'payments') setPaymentsOpen(expanded);
                  else setDeductionsOpen(expanded);
                }}
                errors={
                  invalidFields
                    ? {
                        payments: {
                          name: invalidFields.paymentNameErrors,
                          amount: invalidFields.paymentAmountErrors,
                          taxStatus: invalidFields.paymentTaxErrors
                        },
                        deductions: {
                          name: invalidFields.deductionNameErrors,
                          amount: invalidFields.deductionAmountErrors
                        }
                      }
                    : undefined
                }
                onChange={(section, rows) => update(section, rows)}
              />

              <IncomeTaxSection
                kind={draft.kind}
                taxEnabled={incomeTaxEnabled}
                ownerTaxProfile={ownerTaxProfile}
                details={draft.details}
                retainedRecordBusinessId={initialDraft.details.businessId}
                open={taxOpen}
                onOpenChange={handleTaxOpenChange}
                onBusinessIdChange={(next) =>
                  setDraft((current) => ({
                    ...current,
                    details: { ...current.details, businessId: next }
                  }))
                }
                relatedAssets={activeRelatedAssets}
                onRelatedAssetIdChange={(next) =>
                  setDraft((current) => ({
                    ...current,
                    details: { ...current.details, relatedAssetId: next }
                  }))
                }
                attributionMonthProps={{
                  value: draft.attributionMonth,
                  fallbackMonth: draft.month,
                  invalid: Boolean(invalidFields?.attributionMonth),
                  onChange: (ym) => {
                    attributionManuallyChanged.current = true;
                    update('attributionMonth', ym);
                  }
                }}
                onDetailChange={updateDetail}
                invalidFields={invalidFields ?? undefined}
              />

              <section className="flex min-w-0 flex-col gap-2 rounded-lg border border-income/20 bg-income-tint px-3.5 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-foreground">실수령액</h3>
                  <output className="text-base font-extrabold text-income tabular-nums">{hasAmounts ? formatWon(net) : '—'}</output>
                </div>
              </section>
            </div>
          ) : null}
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter>
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            {showDeleteButton ? (
              <Button type="button" variant="ghost" size="md" disabled={saving} className="mr-auto shrink-0 text-destructive hover:bg-destructive-tint hover:text-destructive" onClick={requestDelete}>
                삭제
              </Button>
            ) : null}
            <FormSecondaryActions render={renderSecondaryActions} saving={saving} onClose={() => finishWithExit(onClose)} />
            <Button
              type="button"
              variant="income"
              size="md"
              disabled={saving || (entryMode === 'fixed' ? selectedFixedIncomeRules.length === 0 : draft.existing && !isDirty)}
              onClick={() => (entryMode === 'fixed' ? beginFixedIncomeSave() : void handleSave(showConfirmDepositButton))}
            >
              {entryMode === 'fixed' ? '선택한 고정 수입 저장' : showConfirmDepositButton && submitLabel === '저장' ? '입금 완료' : submitLabel}
            </Button>
          </div>
        </ResponsiveOverlayFooter>
        {pendingBalanceConfirmation ? (
          <BalanceReflectionDialog
            items={[
              {
                id: 'income-balance',
                title: reflectionTitle || '수입',
                headerMeta: shouldShowLedgerMember(members.map((member) => member.id), reflectionMemberId ?? initialDraft.ownerMemberId) ? (
                  <MemberAvatar ledgerId={ledgerId} memberId={reflectionMemberId ?? initialDraft.ownerMemberId} size="xs" variant="compact" className="mt-1" />
                ) : undefined,
                defaultChecked: canReflectBalance,
                amount: balanceAdjustmentDelta,
                signedAmount: true,
                amountTone: 'auto',
                unavailableReason: canReflectBalance ? undefined : '입출금 계좌가 아니어서 잔액에 반영할 수 없어요.',
                previews: isAccountSwitch
                  ? [
                      ...(previousAccount
                        ? [
                            {
                              accountId: previousAccount.id,
                              accountName: `${previousAccount.name} (기존 계좌)`,
                              badge: formatSignedWon(-previousTakeHome),
                              before: previousAccountBalance ?? 0,
                              delta: -previousTakeHome
                            }
                          ]
                        : []),
                      ...(balanceAdjustmentAccount
                        ? [
                            {
                              accountId: balanceAdjustmentAccount.id,
                              accountName: `${balanceAdjustmentAccount.name} (변경 계좌)`,
                              badge: formatSignedWon(nextSaveTakeHome),
                              before: currentBalance ?? 0,
                              delta: nextSaveTakeHome
                            }
                          ]
                        : [])
                    ]
                  : balanceAdjustmentAccount
                    ? [
                        {
                          accountId: balanceAdjustmentAccount.id,
                          accountName: balanceAdjustmentAccount.name,
                          before: currentBalance ?? 0,
                          delta: balanceAdjustmentDelta
                        }
                      ]
                    : []
              }
            ]}
            description={
              pendingDelete
                ? recurringIncome
                  ? '이 달의 수입 내역만 삭제되고 고정 수입 설정은 유지돼요. 잔액 조정 여부를 선택해 주세요.'
                  : '수입 내역을 삭제할 때 계좌 잔액도 조정할지 선택해 주세요.'
                : statusRevertsReceived
                  ? '입금을 취소하거나 되돌리는 경우 계좌 잔액에 반영해 주세요.'
                  : isAccountSwitch || receivedTakeHomeChanged
                    ? '변경된 금액이나 입금 계좌에 맞춰 계좌 잔액에 반영해 주세요.'
                    : '실제 입금을 확인한 후 계좌 잔액에 반영해 주세요.'
            }
            confirmLabel={pendingDelete ? '삭제' : submitLabel}
            confirmVariant={pendingDelete ? 'destructive' : 'income'}
            saving={saving}
            unselectedNotice={
              pendingDelete
                ? '자산 현황의 계좌 잔액 반영을 선택하지 않아도 수입 내역은 삭제돼요.'
                : pendingSave && pendingSave.options.previousStatus && pendingSave.options.previousStatus !== pendingSave.payload.status
                  ? '입금 상태만 변경하며, 자산 현황의 현재 계좌 잔액은 바뀌지 않아요.'
                  : '내역만 저장하며, 자산 현황의 현재 계좌 잔액은 바뀌지 않아요.'
            }
            onClose={() => {
              if (pendingDelete && confirmDeleteOnOpen) onClose();
              else setPendingBalanceConfirmation(null);
            }}
            onConfirm={(selectedIds) => confirmBalanceAction(selectedIds.includes('income-balance'))}
          />
        ) : null}
        {pendingFixedIncomeRules ? (
          <BalanceReflectionDialog
            items={fixedIncomeBalanceEntries.map((entry): BalanceReflectionItem => {
              const { rule, account, state, amount, received, canReflect } = entry;
              const transition = fixedIncomeBalanceTransitions.get(rule.id);
              return {
                id: rule.id,
                title: rule.title || rule.payer || '고정 수입',
                detail: `${account?.name ?? '입금 계좌 없음'}${!received ? ' · 입금 예정' : ''}`,
                headerMeta: <MemberAvatar ledgerId={ledgerId} memberId={rule.ownerMemberId} size="xs" variant="compact" className="mt-1" />,
                defaultChecked: canReflect,
                amount,
                amountTone: 'income',
                unavailableReason: !canReflect && received ? '이 계좌에는 잔액을 반영할 수 없어요.' : state && !canReflect && !received ? '입금 예정 건은 내역만 저장돼요.' : undefined,
                previews:
                  account && transition
                    ? [
                        {
                          accountId: account.id,
                          accountName: account.name,
                          before: transition.before,
                          delta: amount
                        }
                      ]
                    : []
              };
            })}
            description="선택한 고정 수입을 저장할 때 입금 완료 건의 계좌 잔액 반영 여부를 확인해 주세요."
            confirmLabel="선택한 고정 수입 저장"
            confirmVariant="income"
            saving={saving || fixedIncomeSaving}
            onClose={() => setPendingFixedIncomeRules(null)}
            onConfirm={(selectedIds) => {
              setFixedIncomeSaving(true);
              void onApplyFixedIncomes?.(pendingFixedIncomeRules, selectedIds)
                .then(() => setPendingFixedIncomeRules(null))
                .finally(() => setFixedIncomeSaving(false));
            }}
          />
        ) : null}
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
    <RecurringEditScopeDialog
      open={Boolean(pendingRecurringSave)}
      kind="income"
      saving={saving}
      onSelect={(scope) => void handleSelectRecurringIncomeScope(scope)}
      onClose={() => setPendingRecurringSave(null)}
    />
  </>
  );
};
