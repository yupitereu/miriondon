'use client';

import {
  PeriodPicker,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog,
  toast,
  type PeriodMonthValue
} from '@repo/ui-composition';
import {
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
  SelectTrigger,
  SelectValue,
  cn
} from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { CircleHelp, Plus, X } from 'lucide-react';
import { useState } from 'react';

import { resolveExpenseTaxMeta, type ExpenseMethodKind, type ExpenseTaxInfo } from '../model/expense-tax';
import {
  EMPLOYMENT_OPTIONS,
  INCOME_KINDS,
  INCOME_KIND_DESCRIPTIONS,
  createDefaultIncomeLines,
  resolveIncomeKind,
  sumIncomeLines,
  type IncomeDetailKey,
  type IncomeDetails,
  type IncomeKind,
  type IncomeLineDraft,
  type IncomeTaxClass
} from '../model/income-templates';

import { ExpenseTaxSection } from './ExpenseTaxSection';
import { IncomeLineItemsEditor } from './IncomeLineItemsEditor';
import { IncomeTaxSection, resolveIncomeTaxMeta } from './IncomeTaxSection';

import type { MemberTaxProfile } from '@/entities/ledger';
import { fetchLedgerPlan, ledgerPlanQueryKey } from '@/features/ledger-plan';
import { apiClient } from '@/shared/api';
import { formatWon } from '@/shared/lib';
import type { LedgerSettingsResponseDto, OnboardingTaxProfileResponseDto } from '@/shared/types';
import { AiChatEntryBanner, type AiChatEntrySource } from '@/shared/ui';

type Rule = LedgerSettingsResponseDto['recurringRules'][number];

const STATUS_OPTIONS = [
  { value: 'active', label: '사용 중' },
  { value: 'paused', label: '일시중지' }
] as const;

const parseYearMonth = (ym: string): PeriodMonthValue => ({
  year: Number(ym.slice(0, 4)) || new Date().getFullYear(),
  month: Number(ym.slice(5, 7)) || new Date().getMonth() + 1
});

const formatYearMonth = ({ year, month }: PeriodMonthValue) => `${year}-${String(month).padStart(2, '0')}`;
const formatDisplayMonth = (ym: string) => ym.replace('-', '.');

const resolveInitialMethod = (rule?: Rule) => {
  if (rule?.cardId) return `card:${rule.cardId}`;
  if (rule?.assetId) return `asset:${rule.assetId}`;
  return 'none';
};

const toInitialLines = (rule: Rule | undefined, incomeKind: IncomeKind): { payments: IncomeLineDraft[]; deductions: IncomeLineDraft[] } => {
  if (!rule || !rule.items.length) return createDefaultIncomeLines(incomeKind);
  const mapRow = (item: Rule['items'][number]): IncomeLineDraft => ({
    id: item.id,
    itemType: item.itemType,
    templateCode: item.templateCode,
    label: item.label,
    amount: item.amount !== null ? Number(item.amount) : null,
    taxClass: item.taxClass === 'non_taxable' ? 'non_taxable' : item.taxClass === 'taxable' ? 'taxable' : null
  });
  return {
    payments: rule.items.filter((item) => item.itemType === 'payment').map(mapRow),
    deductions: rule.items.filter((item) => item.itemType === 'deduction').map(mapRow)
  };
};

const toInitialIncomeDetails = (raw?: Record<string, unknown> | null): IncomeDetails => {
  if (!raw) return {};
  const next: IncomeDetails = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string' && value.trim()) {
      (next as Record<string, unknown>)[key] = value;
    }
  }
  return next;
};

const sanitizeIncomeDetails = (details: IncomeDetails): IncomeDetails | null => {
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(details)) {
    if (typeof value === 'string' && value.trim()) {
      cleaned[key] = value.trim();
    }
  }
  return Object.keys(cleaned).length > 0 ? (cleaned as IncomeDetails) : null;
};

const toInitialExpenseDetails = (raw?: Record<string, unknown> | null): ExpenseTaxInfo | undefined => {
  if (!raw) return undefined;
  const next: ExpenseTaxInfo = {};
  if (raw.taxScope === 'worker' || raw.taxScope === 'business') next.taxScope = raw.taxScope;
  if (typeof raw.yearEndTaxType === 'string' && raw.yearEndTaxType) next.yearEndTaxType = raw.yearEndTaxType as ExpenseTaxInfo['yearEndTaxType'];
  if (typeof raw.cashReceiptType === 'string' && raw.cashReceiptType) next.cashReceiptType = raw.cashReceiptType as ExpenseTaxInfo['cashReceiptType'];
  if (typeof raw.isBusinessExpense === 'boolean') next.isBusinessExpense = raw.isBusinessExpense;
  if (typeof raw.businessId === 'string' && raw.businessId) next.businessId = raw.businessId;
  if (typeof raw.proofType === 'string' && raw.proofType) next.proofType = raw.proofType as ExpenseTaxInfo['proofType'];
  if (typeof raw.inputVatAmount === 'string' && /^\d+$/.test(raw.inputVatAmount)) next.inputVatAmount = Number(raw.inputVatAmount);
  else if (typeof raw.inputVatAmount === 'number' && Number.isFinite(raw.inputVatAmount)) next.inputVatAmount = raw.inputVatAmount;
  return Object.keys(next).length > 0 ? next : undefined;
};

const sanitizeExpenseDetails = (details?: ExpenseTaxInfo): Record<string, unknown> | null => {
  if (!details) return null;
  const next: Record<string, unknown> = {};
  if (details.taxScope) next.taxScope = details.taxScope;
  if (details.yearEndTaxType) next.yearEndTaxType = details.yearEndTaxType;
  if (details.cashReceiptType) next.cashReceiptType = details.cashReceiptType;
  if (typeof details.isBusinessExpense === 'boolean') next.isBusinessExpense = details.isBusinessExpense;
  if (details.businessId) next.businessId = details.businessId;
  if (details.proofType) next.proofType = details.proofType;
  if (details.inputVatAmount !== null && details.inputVatAmount !== undefined && Number.isInteger(details.inputVatAmount) && details.inputVatAmount >= 0) {
    next.inputVatAmount = String(details.inputVatAmount);
  }
  return Object.keys(next).length > 0 ? next : null;
};

/** 고정 수입·고정 지출 규칙 추가/수정 모달. */
export const RecurringRuleDialog = ({
  settings,
  kind,
  rule,
  onClose,
  onOpenAssistant: openAssistant
}: {
  settings: LedgerSettingsResponseDto;
  kind: 'income' | 'expense';
  rule?: Rule;
  onClose: () => void;
  onOpenAssistant?: ((source?: AiChatEntrySource) => void) | null;
}) => {
  const { id: ledgerId, memberId, taxEnabled } = settings.ledger;
  const queryClient = useQueryClient();

  const plan = useQuery({
    queryKey: ledgerPlanQueryKey(ledgerId),
    queryFn: () => fetchLedgerPlan(ledgerId),
    enabled: !rule && Boolean(openAssistant)
  });
  const hasCredits = (plan.data?.credits.totalAvailable ?? 0) > 0;

  const personalTaxProfile = useQuery({
    queryKey: ['onboarding', 'tax-profile'],
    enabled: taxEnabled,
    queryFn: async () => (await apiClient.get<OnboardingTaxProfileResponseDto>('/onboarding/tax-profile')).data
  });

  const [form, setForm] = useState(() => {
    const now = new Date();
    const defaultStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const initialKind = resolveIncomeKind(rule?.incomeType);
    const initialLines = kind === 'income' ? toInitialLines(rule, initialKind) : { payments: [], deductions: [] };
    return {
      title: rule?.title ?? '',
      payer: rule?.payer ?? '',
      amount: rule?.amount !== null && rule?.amount !== undefined ? Number(rule.amount) : (null as number | null),
      ownerMemberId: kind === 'expense' ? (rule?.personId ?? rule?.ownerMemberId ?? memberId) : (rule?.ownerMemberId ?? memberId),
      personId: rule?.personId ?? 'same',
      paymentMethod: resolveInitialMethod(rule),
      categoryId: rule?.categoryId ?? 'none',
      startMonth: parseYearMonth(rule?.startMonth.slice(0, 7) ?? defaultStart),
      day: rule ? rule.day : (25 as number | null),
      monthOffset: rule?.monthOffset ?? 0,
      status: rule?.status ?? 'active',
      incomeType: initialKind,
      incomeDetails: rule ? toInitialIncomeDetails(rule.incomeDetails) : initialKind === '근로소득' ? { employment: EMPLOYMENT_OPTIONS[0] } : {},
      discountAmount: (rule?.discountAmount !== null && rule?.discountAmount !== undefined ? Number(rule.discountAmount) : 0) as number | null,
      cardPoints: (rule?.cardPoints !== null && rule?.cardPoints !== undefined ? Number(rule.cardPoints) : 0) as number | null,
      performanceIncluded: resolveInitialMethod(rule).startsWith('card:') ? (rule?.performanceIncluded ?? true) : false,
      expenseDetails: toInitialExpenseDetails(rule?.expenseDetails),
      payments: initialLines.payments,
      deductions: initialLines.deductions
    };
  });
  const [initialFormJson] = useState(() => JSON.stringify(form));
  const [incomeTaxOpen, setIncomeTaxOpen] = useState(() => Boolean(rule?.incomeDetails && Object.keys(rule.incomeDetails).length > 0));
  const [discountExpanded, setDiscountExpanded] = useState(() => Number(rule?.discountAmount ?? 0) > 0);
  const [pointsExpanded, setPointsExpanded] = useState(() => Number(rule?.cardPoints ?? 0) > 0);
  const [invalid, setInvalid] = useState<string[]>([]);

  const owners = [...settings.members, ...settings.outsiders];
  const ownerNameMap = new Map(owners.map((owner) => [owner.id, owner.name]));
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
  const taxMeta = resolveIncomeTaxMeta({
    kind: form.incomeType,
    taxEnabled: kind === 'income' && taxEnabled,
    ownerTaxProfile,
    details: form.incomeDetails,
    retainedRecordBusinessId
  });
  const selectedAsset = form.paymentMethod.startsWith('asset:') ? settings.assets.find((asset) => asset.id === form.paymentMethod.slice('asset:'.length)) : undefined;
  const selectedCard = form.paymentMethod.startsWith('card:') ? settings.cards.find((card) => card.id === form.paymentMethod.slice('card:'.length)) : undefined;
  const isCardPayment = kind === 'expense' && Boolean(selectedCard);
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
  const activeBankAccounts = activeAccounts.filter((asset) => asset.subtype === 'bank_account');
  const activeCashAssets = activeAccounts.filter((asset) => asset.subtype === 'cash');
  const activeCards = settings.cards.filter((card) => card.status === 'active');
  const activeCategories = settings.categories.filter((category) => category.status === 'active');

  const clearInvalid = (field: string) => setInvalid((prev) => prev.filter((item) => item !== field));

  const incomePaymentTotal = sumIncomeLines(form.payments);
  const incomeDeductionTotal = sumIncomeLines(form.deductions);
  const incomeNetTotal = incomePaymentTotal - incomeDeductionTotal;

  const buildPayload = (statusOverride?: 'active' | 'paused' | 'deleted') => {
    const assetId = form.paymentMethod.startsWith('asset:') ? form.paymentMethod.slice('asset:'.length) : null;
    const cardId = kind === 'expense' && form.paymentMethod.startsWith('card:') ? form.paymentMethod.slice('card:'.length) : null;
    const methodOwnerId =
      kind === 'expense'
        ? ((cardId ? settings.cards.find((c) => c.id === cardId)?.ownerMemberId : assetId ? settings.assets.find((a) => a.id === assetId)?.ownerMemberId : undefined) ?? form.ownerMemberId)
        : form.ownerMemberId;

    const items =
      kind === 'income'
        ? [...form.payments, ...form.deductions]
            .filter((row) => row.label.trim() && (row.templateCode || row.amount !== null))
            .map((row) => ({
              itemType: row.itemType,
              label: row.label.trim(),
              amount: row.amount !== null ? String(row.amount) : null,
              taxClass: (row.taxClass ?? null) as IncomeTaxClass | null,
              templateCode: row.templateCode
            }))
        : undefined;
    const amount = kind === 'income' ? String(Math.max(0, incomeNetTotal)) : form.amount !== null ? String(form.amount) : null;

    return {
      title: form.title.trim(),
      payer: form.payer.trim() || null,
      amount,
      ownerMemberId: methodOwnerId,
      personId: kind === 'expense' ? (form.ownerMemberId === methodOwnerId ? null : form.ownerMemberId) : null,
      assetId,
      cardId,
      categoryId: kind === 'expense' && form.categoryId !== 'none' ? form.categoryId : null,
      startMonth: formatYearMonth(form.startMonth),
      day: form.day ?? 25,
      monthOffset: kind === 'income' ? form.monthOffset : (rule?.monthOffset ?? 0),
      ...(statusOverride ? { status: statusOverride } : {}),
      ...(kind === 'income'
        ? {
            incomeDetails: taxEnabled ? sanitizeIncomeDetails(taxMeta.showEmploymentField ? form.incomeDetails : { ...form.incomeDetails, employment: undefined }) : null
          }
        : {
            discountAmount: form.discountAmount !== null && form.discountAmount > 0 ? String(form.discountAmount) : null,
            cardPoints: form.cardPoints !== null && form.cardPoints > 0 ? String(form.cardPoints) : null,
            performanceIncluded: isCardPayment ? form.performanceIncluded : null,
            expenseDetails: taxEnabled ? sanitizeExpenseDetails(form.expenseDetails) : null
          }),
      ...(items ? { items } : {})
    };
  };

  const save = useMutation({
    mutationFn: async (statusOverride?: 'active' | 'paused' | 'deleted') => {
      const endpoint = `/ledgers/${ledgerId}/recurring-rules`;
      const payload = buildPayload(statusOverride);

      if (!rule) {
        await apiClient.post(endpoint, { ...payload, kind, incomeType: kind === 'income' ? form.incomeType : null });
        return statusOverride;
      }

      await apiClient.patch(`${endpoint}/${rule.id}`, { ...payload, status: statusOverride ?? form.status, version: rule.version });
      return statusOverride;
    },
    onSuccess: async (statusOverride) => {
      onClose();
      await queryClient.invalidateQueries({ queryKey: ['ledger-settings', ledgerId] });

      if (statusOverride === 'deleted') {
        void dialog.alert({ title: '고정 거래를 삭제했어요', description: '신규 생성 월부터 자동 생성을 멈추며, 이미 생성된 월의 내역은 유지돼요.' });
        return;
      }

      toast({
        title: rule ? (kind === 'income' ? '고정 수입을 수정했어요' : '고정 지출을 수정했어요') : kind === 'income' ? '고정 수입을 추가했어요' : '고정 지출을 추가했어요'
      });
    },
    onError: (error) => {
      if (axios.isAxiosError(error) && error.response?.status === 401) return;
      void dialog.alert({ title: '고정 거래를 저장하지 못했어요', description: '입력 내용을 확인한 뒤 다시 시도해 주세요.' });
    }
  });

  const submit = async () => {
    const day = form.day;
    const errors: Array<{ field: string; message: string }> = [
      ...(!form.payer.trim() ? [{ field: 'payer', message: kind === 'income' ? '지급처를 입력해 주세요.' : '사용처를 입력해 주세요.' }] : []),
      ...(kind === 'expense' && form.amount !== null && (!Number.isInteger(form.amount) || form.amount < 0) ? [{ field: 'amount', message: '금액을 0 이상의 정수로 입력해 주세요.' }] : []),
      ...(kind === 'expense' && form.discountAmount !== null && (!Number.isInteger(form.discountAmount) || form.discountAmount < 0)
        ? [{ field: 'discountAmount', message: '할인 금액을 0 이상의 정수로 입력해 주세요.' }]
        : []),
      ...(kind === 'expense' && form.cardPoints !== null && (!Number.isInteger(form.cardPoints) || form.cardPoints < 0)
        ? [{ field: 'cardPoints', message: '포인트 적립을 0 이상의 정수로 입력해 주세요.' }]
        : []),
      ...(kind === 'expense' && expenseTaxMeta.businessIdInvalid ? [{ field: 'expenseBusinessId', message: '사업 경비로 기록할 사업자를 선택해 주세요.' }] : []),
      ...(kind === 'expense' && expenseTaxMeta.inputVatInvalid ? [{ field: 'expenseInputVat', message: '매입 부가세를 0 이상의 정수로 입력해 주세요.' }] : []),
      ...(kind === 'income' && incomePaymentTotal <= 0 ? [{ field: 'payments', message: '지급 항목에 1원 이상의 금액을 입력해 주세요.' }] : []),
      ...(kind === 'income' && [...form.payments, ...form.deductions].some((row) => !row.templateCode && row.amount !== null && !row.label.trim())
        ? [{ field: 'payments', message: '직접 추가한 항목의 이름을 입력해 주세요.' }]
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
        setIncomeTaxOpen(true);
      }

      setInvalid(errors.map(({ field }) => field));
      void dialog.alert({ title: '고정 거래 정보를 확인해 주세요', description: errors.map(({ message }) => message).join('\n') });
      return;
    }

    const displayLabel = form.title.trim() || form.payer.trim();
    const ok = await dialog.confirm({
      title: `'${displayLabel}' 고정 ${kind === 'income' ? '수입' : '지출'}을 ${rule ? '저장' : '추가'}할까요?`,
      description: rule ? '수정한 내용은 신규 생성 월부터 적용해요. 이미 생성된 월의 내역은 바뀌지 않아요.' : '신규 생성 월 장부부터 자동 반영되며, 이미 생성된 월의 내역은 바뀌지 않아요.',
      confirmText: rule ? '저장' : '추가',
      cancelText: '취소'
    });
    if (!ok) return;

    save.mutate(undefined);
  };

  const handleDelete = async () => {
    if (!rule) return;

    const displayLabel = rule.title || rule.payer || (kind === 'income' ? '고정 수입' : '고정 지출');
    const ok = await dialog.confirm({
      title: `'${displayLabel}' 고정 ${kind === 'income' ? '수입' : '지출'}을 삭제할까요?`,
      description: '신규 생성 월부터 자동 생성을 멈춰요. 이미 생성된 월의 내역은 그대로 유지돼요.',
      confirmText: '삭제',
      variant: 'destructive'
    });
    if (!ok) return;

    save.mutate('deleted');
  };

  const title = rule ? (kind === 'income' ? '고정 수입 수정' : '고정 지출 수정') : kind === 'income' ? '고정 수입 추가' : '고정 지출 추가';
  const description = kind === 'income' ? '신규 생성 월 장부에 입금 예정 수입으로 자동 추가할 기본 구성을 설정해요.' : '신규 생성 월 장부에 예정 지출로 자동 추가할 기본 구성을 설정해요.';

  return (
    <ResponsiveOverlay open onOpenChange={(open) => !open && onClose()}>
      <ResponsiveOverlayContent size="lg">
        <ResponsiveOverlayHeader>
          <ResponsiveOverlayTitle>{title}</ResponsiveOverlayTitle>
          <ResponsiveOverlayDescription>{description}</ResponsiveOverlayDescription>
        </ResponsiveOverlayHeader>

        <ResponsiveOverlayBody sheetClassName="gap-3" dialogClassName="gap-3">
          {!rule && openAssistant ? (
            <AiChatEntryBanner
              source={kind === 'income' ? 'fixed-income' : 'fixed-expense'}
              prompt={kind === 'income' ? '고정 수입도 AI 채팅으로 등록할 수 있어요' : '고정 지출도 AI 채팅으로 등록할 수 있어요'}
              hasCredits={hasCredits}
              isDirty={() => JSON.stringify(form) !== initialFormJson}
              onBeforeNavigate={onClose}
              onOpenAssistant={openAssistant}
            />
          ) : null}
          {kind === 'expense' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="recurring-payer" className="text-xs font-semibold text-foreground">
                  사용처
                </label>
                <Input
                  id="recurring-payer"
                  value={form.payer}
                  placeholder="예: KT, 관리사무소"
                  aria-invalid={invalid.includes('payer')}
                  onChange={(event) => {
                    setForm((prev) => ({ ...prev, payer: event.target.value }));
                    clearInvalid('payer');
                  }}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="recurring-title" className="text-xs font-semibold text-foreground">
                  상세내역 <span className="font-normal text-muted-foreground">(선택)</span>
                </label>
                <Input
                  id="recurring-title"
                  value={form.title}
                  placeholder="예: 월세 · 관리비, 통신비"
                  onChange={(event) => {
                    setForm((prev) => ({ ...prev, title: event.target.value }));
                  }}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-foreground">분류</label>
                <Select value={form.categoryId} onValueChange={(value) => setForm((prev) => ({ ...prev, categoryId: value }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">선택 안 함</SelectItem>
                    {activeCategories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-foreground">실사용자</label>
                <Select value={form.ownerMemberId} onValueChange={(value) => setForm((prev) => ({ ...prev, ownerMemberId: value }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {owners.map((owner) => (
                      <SelectItem key={owner.id} value={owner.id}>
                        {owner.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-foreground">적용 시작월</label>
                <PeriodPicker
                  mode="month"
                  variant="outlined"
                  size="default"
                  value={form.startMonth}
                  onChange={(value) => setForm((prev) => ({ ...prev, startMonth: value }))}
                  aria-label="적용 시작월 선택"
                  className="px-2"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="recurring-day" className="text-xs font-semibold text-foreground">
                  매월 예정일
                </label>
                <NumberInput
                  id="recurring-day"
                  value={form.day}
                  placeholder="1~31"
                  suffix="일"
                  allowNegative={false}
                  aria-invalid={invalid.includes('day')}
                  onValueChange={(value) => {
                    setForm((prev) => ({ ...prev, day: value }));
                    clearInvalid('day');
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {!rule ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-1">
                    <label className="text-xs font-semibold text-foreground">분류</label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          aria-label="분류 안내"
                          className="inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                        >
                          <CircleHelp aria-hidden="true" className="size-3.5" />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="start"
                        aria-label="분류 안내"
                        tabIndex={0}
                        className="max-h-[min(28rem,var(--radix-popover-content-available-height))] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain p-3 text-xs leading-relaxed break-keep"
                      >
                        <dl className="divide-y divide-border">
                          {INCOME_KINDS.map((type) => (
                            <div key={type} className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-2 py-1.5 first:pt-0 last:pb-0">
                              <dt className="font-semibold text-foreground">{type}</dt>
                              <dd className="text-muted-foreground">{INCOME_KIND_DESCRIPTIONS[type]}</dd>
                            </div>
                          ))}
                        </dl>
                      </PopoverContent>
                    </Popover>
                  </div>
                  <Select
                    value={form.incomeType}
                    onValueChange={(value) => {
                      const nextKind = resolveIncomeKind(value);
                      const nextLines = createDefaultIncomeLines(nextKind);
                      setForm((prev) => ({
                        ...prev,
                        incomeType: nextKind,
                        incomeDetails: {
                          ...(prev.incomeDetails.attributionMonthRule ? { attributionMonthRule: prev.incomeDetails.attributionMonthRule } : {}),
                          ...(nextKind === '근로소득' ? { employment: EMPLOYMENT_OPTIONS[0] } : {})
                        },
                        payments: nextLines.payments,
                        deductions: nextLines.deductions
                      }));
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {INCOME_KINDS.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-foreground">구성원</label>
                <Select value={form.ownerMemberId} onValueChange={(value) => setForm((prev) => ({ ...prev, ownerMemberId: value }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {owners.map((owner) => (
                      <SelectItem key={owner.id} value={owner.id}>
                        {owner.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="recurring-payer" className="text-xs font-semibold text-foreground">
                  지급처
                </label>
                <Input
                  id="recurring-payer"
                  value={form.payer}
                  placeholder="예: (주)미리온돈"
                  aria-invalid={invalid.includes('payer')}
                  onChange={(event) => {
                    setForm((prev) => ({ ...prev, payer: event.target.value }));
                    clearInvalid('payer');
                  }}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="recurring-title" className="text-xs font-semibold text-foreground">
                  상세내역 <span className="font-normal text-muted-foreground">(선택)</span>
                </label>
                <Input
                  id="recurring-title"
                  value={form.title}
                  placeholder="예: 정규 월 급여"
                  onChange={(event) => {
                    setForm((prev) => ({ ...prev, title: event.target.value }));
                  }}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-foreground">입금 계좌</label>
                <Select value={form.paymentMethod} onValueChange={(value) => setForm((prev) => ({ ...prev, paymentMethod: value }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">선택 안 함</SelectItem>
                    {activeAccounts.length > 0 ? (
                      <SelectGroup>
                        <SelectLabel>입금 계좌</SelectLabel>
                        {activeAccounts.map((asset) => (
                          <SelectItem key={asset.id} value={`asset:${asset.id}`}>
                            {asset.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ) : null}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="recurring-day" className="text-xs font-semibold text-foreground">
                  입금 예정일
                </label>
                <NumberInput
                  id="recurring-day"
                  value={form.day}
                  placeholder="1~31"
                  suffix="일"
                  allowNegative={false}
                  aria-invalid={invalid.includes('day')}
                  onValueChange={(value) => {
                    setForm((prev) => ({ ...prev, day: value }));
                    clearInvalid('day');
                  }}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-foreground">예산 반영 방식</label>
                <Select value={String(form.monthOffset)} onValueChange={(value) => setForm((prev) => ({ ...prev, monthOffset: Number(value) }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">입금 당월 예산에 반영</SelectItem>
                    <SelectItem value="1">익월(다음 달) 예산에 배정</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-foreground">적용 시작월</label>
                <PeriodPicker
                  mode="month"
                  variant="outlined"
                  size="default"
                  value={form.startMonth}
                  onChange={(value) => setForm((prev) => ({ ...prev, startMonth: value }))}
                  aria-label="적용 시작월 선택"
                  className="px-2"
                />
              </div>

              {rule ? (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-foreground">상태</label>
                  <Select value={form.status} onValueChange={(value) => setForm((prev) => ({ ...prev, status: value }))}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
          )}

          {kind === 'income' ? (
            <>
              <IncomeLineItemsEditor
                payments={form.payments}
                deductions={form.deductions}
                taxEnabled={taxEnabled}
                onChange={(section, rows) => {
                  setForm((prev) => ({ ...prev, [section]: rows }));
                  clearInvalid('payments');
                }}
              />
              <IncomeTaxSection
                kind={form.incomeType}
                taxEnabled={taxEnabled}
                ownerTaxProfile={ownerTaxProfile}
                details={form.incomeDetails}
                retainedRecordBusinessId={retainedRecordBusinessId}
                open={incomeTaxOpen}
                onOpenChange={setIncomeTaxOpen}
                onBusinessIdChange={(next) => setForm((prev) => ({ ...prev, incomeDetails: { ...prev.incomeDetails, businessId: next } }))}
                onAttributionRuleChange={(next) => setForm((prev) => ({ ...prev, incomeDetails: { ...prev.incomeDetails, attributionMonthRule: next } }))}
                onDetailChange={(key: IncomeDetailKey, value: string) => {
                  setForm((prev) => {
                    const nextDetails = { ...prev.incomeDetails, [key]: value || undefined };
                    if (key === 'vatStatus' && value !== '포함' && value !== '별도') {
                      delete nextDetails.vatAmount;
                    }
                    return { ...prev, incomeDetails: nextDetails };
                  });
                  clearInvalid(key === 'employment' ? 'employment' : `detail:${key}`);
                }}
                invalidFields={{
                  employment: invalid.includes('employment'),
                  invalidServiceRange: invalid.includes('invalidServiceRange'),
                  invalidDetailAmountKeys: new Set(invalid.filter((item) => item.startsWith('detail:')).map((item) => item.slice('detail:'.length)))
                }}
              />
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/35 px-3.5 py-2.5 text-sm tabular-nums">
                <span className="font-semibold text-foreground">예정 실수령액 (지급 − 공제)</span>
                <strong className={cn('text-base font-extrabold', incomeNetTotal > 0 ? 'text-income' : 'text-destructive')}>{formatWon(incomeNetTotal)}</strong>
              </div>
            </>
          ) : null}

          {kind === 'expense' ? (
            <>
              <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 md:p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-foreground">결제 정보</h3>
                </div>
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-foreground">결제 수단</label>
                    <Select
                      value={form.paymentMethod}
                      onValueChange={(value) => {
                        const nextOwnerId = value.startsWith('card:')
                          ? settings.cards.find((card) => card.id === value.slice('card:'.length))?.ownerMemberId
                          : value.startsWith('asset:')
                            ? settings.assets.find((asset) => asset.id === value.slice('asset:'.length))?.ownerMemberId
                            : undefined;
                        setForm((prev) => ({
                          ...prev,
                          paymentMethod: value,
                          ownerMemberId: nextOwnerId ?? prev.ownerMemberId,
                          performanceIncluded: value.startsWith('card:'),
                          expenseDetails: value.startsWith('card:') && prev.expenseDetails?.cashReceiptType ? { ...prev.expenseDetails, cashReceiptType: undefined } : prev.expenseDetails
                        }));
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">선택 안 함</SelectItem>
                        {activeCards.length > 0 ? (
                          <SelectGroup>
                            <SelectLabel>카드</SelectLabel>
                            {activeCards.map((card) => {
                              const ownerName = ownerNameMap.get(card.ownerMemberId);
                              return (
                                <SelectItem key={card.id} value={`card:${card.id}`}>
                                  {card.name} · {card.lastFour}
                                  {ownerName ? ` (${ownerName})` : ''}
                                </SelectItem>
                              );
                            })}
                          </SelectGroup>
                        ) : null}
                        {activeBankAccounts.length > 0 ? (
                          <SelectGroup>
                            <SelectLabel>계좌 이체</SelectLabel>
                            {activeBankAccounts.map((asset) => {
                              const ownerName = ownerNameMap.get(asset.ownerMemberId);
                              return (
                                <SelectItem key={asset.id} value={`asset:${asset.id}`}>
                                  {asset.name}
                                  {ownerName ? ` (${ownerName})` : ''}
                                </SelectItem>
                              );
                            })}
                          </SelectGroup>
                        ) : null}
                        {activeCashAssets.length > 0 ? (
                          <SelectGroup>
                            <SelectLabel>현금</SelectLabel>
                            {activeCashAssets.map((asset) => (
                              <SelectItem key={asset.id} value={`asset:${asset.id}`}>
                                {asset.name}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        ) : null}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="recurring-amount" className="text-xs font-semibold text-foreground">
                        {discountVisible ? '결제 금액 (할인 전)' : '결제 금액'}
                      </label>
                      {!discountVisible || !pointsVisible ? (
                        <div className="flex shrink-0 items-center gap-1">
                          {!discountVisible ? (
                            <button
                              type="button"
                              onClick={() => setDiscountExpanded(true)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint"
                            >
                              <Plus aria-hidden="true" className="size-3" />
                              <span>할인</span>
                            </button>
                          ) : null}
                          {!pointsVisible ? (
                            <button
                              type="button"
                              onClick={() => setPointsExpanded(true)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint"
                            >
                              <Plus aria-hidden="true" className="size-3" />
                              <span>포인트</span>
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                    <NumberInput
                      id="recurring-amount"
                      value={form.amount}
                      placeholder="금액 입력 (선택)"
                      suffix="원"
                      allowNegative={false}
                      aria-invalid={invalid.includes('amount')}
                      onValueChange={(value) => {
                        setForm((prev) => ({ ...prev, amount: value }));
                        clearInvalid('amount');
                      }}
                    />
                  </div>

                  {discountVisible || pointsVisible ? (
                    <div className={cn('grid items-end gap-2 md:gap-3', discountVisible && pointsVisible ? 'grid-cols-2' : 'grid-cols-1')}>
                      {discountVisible ? (
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="recurring-discount" className="text-xs font-semibold text-foreground">
                              할인 금액
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setDiscountExpanded(false);
                                setForm((prev) => ({ ...prev, discountAmount: 0 }));
                                clearInvalid('discountAmount');
                              }}
                              className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                            >
                              <X aria-hidden="true" className="size-3" />
                              <span>닫기</span>
                            </button>
                          </div>
                          <NumberInput
                            id="recurring-discount"
                            value={form.discountAmount}
                            placeholder="0"
                            suffix="원"
                            allowNegative={false}
                            aria-invalid={invalid.includes('discountAmount')}
                            onValueChange={(value) => {
                              setForm((prev) => ({ ...prev, discountAmount: value }));
                              clearInvalid('discountAmount');
                            }}
                          />
                        </div>
                      ) : null}

                      {pointsVisible ? (
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label htmlFor="recurring-points" className="text-xs font-semibold text-foreground">
                              포인트 적립
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setPointsExpanded(false);
                                setForm((prev) => ({ ...prev, cardPoints: 0 }));
                                clearInvalid('cardPoints');
                              }}
                              className="inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                            >
                              <X aria-hidden="true" className="size-3" />
                              <span>닫기</span>
                            </button>
                          </div>
                          <NumberInput
                            id="recurring-points"
                            value={form.cardPoints}
                            placeholder="0"
                            suffix="P"
                            allowNegative={false}
                            aria-invalid={invalid.includes('cardPoints')}
                            onValueChange={(value) => {
                              setForm((prev) => ({ ...prev, cardPoints: value }));
                              clearInvalid('cardPoints');
                            }}
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {isCardPayment ? (
                    <Checkbox
                      wrapperClassName="min-h-7"
                      label="카드 이용 실적에 반영"
                      checked={form.performanceIncluded}
                      onCheckedChange={(checked) => setForm((prev) => ({ ...prev, performanceIncluded: checked === true }))}
                    />
                  ) : null}
                </div>
              </section>

              <ExpenseTaxSection
                taxEnabled={taxEnabled}
                ownerTaxProfile={expenseOwnerTaxProfile}
                methodKind={expenseMethodKind}
                taxInfo={form.expenseDetails}
                businessIdInvalid={invalid.includes('expenseBusinessId')}
                inputVatInvalid={invalid.includes('expenseInputVat')}
                onTaxInfoChange={(next) => {
                  setForm((prev) => ({ ...prev, expenseDetails: next }));
                  clearInvalid('expenseBusinessId');
                  clearInvalid('expenseInputVat');
                }}
              />
            </>
          ) : null}

          {!rule ? (
            <Checkbox
              wrapperClassName="min-h-7"
              disabled
              checked={false}
              label={`적용 시작월(${formatDisplayMonth(formatYearMonth(form.startMonth))}) 이후 ${kind === 'income' ? '수입' : '지출'} 내역에도 지금 바로 추가`}
              description="수입·지출 내역 기능 구현 후 활성화될 예정이에요."
            />
          ) : null}

          <NoticeBox variant="info" className="text-xs">
            {rule ? '수정한 내용은 신규 생성 월부터 적용해요. 이미 생성된 월의 내역은 바뀌지 않아요.' : '신규 생성 월 장부부터 자동 반영되며, 이미 생성된 월의 내역은 바뀌지 않아요.'}
          </NoticeBox>
        </ResponsiveOverlayBody>

        <ResponsiveOverlayFooter sheetClassName="flex-wrap gap-2">
          {rule ? (
            <Button type="button" variant="ghost" className="mr-auto text-destructive hover:bg-destructive-tint hover:text-destructive" disabled={save.isPending} onClick={() => void handleDelete()}>
              삭제
            </Button>
          ) : null}
          <Button type="button" variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button type="button" variant={kind === 'income' ? 'income' : 'expense'} disabled={save.isPending} onClick={() => void submit()}>
            {save.isPending ? '저장 중...' : rule ? '저장' : '추가'}
          </Button>
        </ResponsiveOverlayFooter>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
