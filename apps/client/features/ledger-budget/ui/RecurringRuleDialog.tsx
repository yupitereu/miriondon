'use client';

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
import { Button, Checkbox, NoticeBox } from '@repo/ui-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useState } from 'react';

import { resolveExpenseTaxMeta, type ExpenseMethodKind } from '../model/expense-tax';
import { sumIncomeLines, type IncomeTaxClass } from '../model/income-templates';
import { createInitialRecurringRuleForm, formatDisplayMonth, formatYearMonth, sanitizeExpenseDetails, sanitizeIncomeDetails, type RecurringRule } from '../model/recurring-rule';

import { resolveIncomeTaxMeta } from './IncomeTaxSection';
import { RecurringExpenseFields } from './RecurringExpenseFields';
import { RecurringIncomeFields } from './RecurringIncomeFields';

import type { MemberTaxProfile } from '@/entities/ledger';
import { fetchLedgerPlan, ledgerPlanQueryKey } from '@/features/ledger-plan';
import { apiClient } from '@/shared/api';
import type { LedgerSettingsResponseDto, OnboardingTaxProfileResponseDto } from '@/shared/types';
import { AiChatEntryBanner, type AiChatEntrySource } from '@/shared/ui';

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
  rule?: RecurringRule;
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

  const [form, setForm] = useState(() => createInitialRecurringRuleForm({ kind, memberId, rule }));
  const [initialFormJson] = useState(() => JSON.stringify(form));
  const [incomeTaxOpen, setIncomeTaxOpen] = useState(() => Boolean(rule?.incomeDetails && Object.keys(rule.incomeDetails).length > 0));
  const [discountExpanded, setDiscountExpanded] = useState(() => Number(rule?.discountAmount ?? 0) > 0);
  const [pointsExpanded, setPointsExpanded] = useState(() => Number(rule?.cardPoints ?? 0) > 0);
  const [invalid, setInvalid] = useState<string[]>([]);

  const owners = [...settings.members, ...settings.outsiders];
  const ownerNameMap = new Map(owners.map((owner) => [owner.id, owner.name]));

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

          {kind === 'income' ? (
            <RecurringIncomeFields
              isEdit={Boolean(rule)}
              form={form}
              setForm={setForm}
              owners={owners}
              activeAccounts={activeAccounts}
              taxEnabled={taxEnabled}
              ownerTaxProfile={ownerTaxProfile}
              retainedRecordBusinessId={retainedRecordBusinessId}
              incomeTaxOpen={incomeTaxOpen}
              onIncomeTaxOpenChange={setIncomeTaxOpen}
              incomeNetTotal={incomeNetTotal}
              invalid={invalid}
              clearInvalid={clearInvalid}
            />
          ) : (
            <RecurringExpenseFields
              form={form}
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
              discountVisible={discountVisible}
              pointsVisible={pointsVisible}
              onExpandDiscount={() => setDiscountExpanded(true)}
              onCollapseDiscount={() => {
                setDiscountExpanded(false);
                setForm((prev) => ({ ...prev, discountAmount: 0 }));
                clearInvalid('discountAmount');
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
