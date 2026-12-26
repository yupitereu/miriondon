'use client';

import {
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayDescription,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  dialog
} from '@repo/ui-composition';
import { Button, Tabs, TabsList, TabsTrigger, Tooltip, TooltipContent, TooltipTrigger, cn, useIsMobileView } from '@repo/ui-core';
import { useMemo, useRef, useState, type ReactNode, type SubmitEvent } from 'react';

import { buildPaymentMethodOptions, resolvePaymentMethodFromDraft, validateExpenseDraftDetailed } from '../model/calculations';
import type { ExpenseFormDraft } from '../model/types';

import { ExpenseFormFields } from './ExpenseFormFields';
import { resolveExpenseTaxEligibility } from './ExpenseTaxSection';
import { FixedExpenseImportSection } from './FixedExpenseImportDialog';

import { showValidationAlert } from '@/shared/lib';
import type { ExpenseAccountOptionDto, ExpenseCardOptionDto, ExpenseCategoryOptionDto, ExpenseMemberOptionDto, LedgerSettingsResponseDto } from '@/shared/types';
import { AiChatEntryBanner, type AiChatEntrySource, FormSecondaryActions, type RenderSecondaryActions, useUnsavedChanges } from '@/shared/ui';

type FixedExpenseRule = LedgerSettingsResponseDto['recurringRules'][number];

export type ExpenseFormOverlayProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ledgerId: string;
  draft: ExpenseFormDraft;
  baselineDraft?: ExpenseFormDraft;
  onDraftChange: (next: ExpenseFormDraft) => void;
  cards: readonly ExpenseCardOptionDto[];
  accounts: readonly ExpenseAccountOptionDto[];
  categories: readonly ExpenseCategoryOptionDto[];
  members: readonly ExpenseMemberOptionDto[];
  memberNamesById: ReadonlyMap<string, string>;
  taxRecordingEnabled: boolean;
  fixedExpenseRules?: readonly FixedExpenseRule[];
  appliedFixedExpenseRuleIds?: readonly string[];
  createdMonthKeys?: ReadonlySet<string>;
  saving?: boolean;
  onSave: (draft: ExpenseFormDraft) => Promise<void>;
  onDelete?: (draft: ExpenseFormDraft) => Promise<void>;
  onApplyFixedExpenses?: (rules: readonly FixedExpenseRule[]) => Promise<void>;
  onOpenAssistant?: (source?: AiChatEntrySource) => void;
  submitLabel?: '저장' | '적용';
  renderSecondaryActions?: RenderSecondaryActions;
  reviewContent?: ReactNode;
};

/** 고정 지출 설정에 해당하는 필드만 비교하기 위해 이번 달 납부·회수 실행 필드를 제외한다. */
const serializeRecurringRelevantDraft = (draft: ExpenseFormDraft) => {
  const { paymentStatus: _status, paymentStatusManuallySet: _statusManual, fundingAssetId: _fundingAssetId, recoveries: _recoveries, ...rest } = draft;
  return JSON.stringify(rest);
};

/** 단건 지출 추가/수정 및 고정 지출 불러오기를 담당하는 오버레이. */
export const ExpenseFormOverlay = ({
  open,
  onOpenChange,
  ledgerId,
  draft,
  baselineDraft,
  onDraftChange,
  cards,
  accounts,
  categories,
  members,
  memberNamesById,
  taxRecordingEnabled,
  fixedExpenseRules = [],
  appliedFixedExpenseRuleIds = [],
  createdMonthKeys,
  saving = false,
  onSave,
  onDelete,
  onApplyFixedExpenses,
  onOpenAssistant,
  submitLabel = '저장',
  renderSecondaryActions,
  reviewContent
}: ExpenseFormOverlayProps) => {
  const isMobile = useIsMobileView();
  const [entryMode, setEntryMode] = useState<'manual' | 'fixed'>('manual');
  const [selectedFixedIds, setSelectedFixedIds] = useState<Set<string>>(() => new Set());
  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [baselineSession, setBaselineSession] = useState<{ key: string; json: string; recurringJson: string } | null>(null);

  const sessionKey = open ? `${draft.mode}:${draft.id ?? 'new'}` : null;
  if (sessionKey && baselineSession?.key !== sessionKey) {
    const baseline = baselineDraft ?? draft;
    setBaselineSession({ key: sessionKey, json: JSON.stringify(baseline), recurringJson: serializeRecurringRelevantDraft(baseline) });
    setEntryMode('manual');
    setSelectedFixedIds(new Set());
    setShowFieldErrors(false);
  } else if (!sessionKey && baselineSession !== null) {
    setBaselineSession(null);
  }

  const isDirty = Boolean(baselineSession && JSON.stringify(draft) !== baselineSession.json);
  const hasRecurringRelevantChanges = Boolean(!baselineSession || serializeRecurringRelevantDraft(draft) !== baselineSession.recurringJson);
  const disableUnchangedEdit = draft.mode === 'edit' && !reviewContent && submitLabel === '저장' && !isDirty;
  useUnsavedChanges(open && isDirty);

  const methods = useMemo(() => buildPaymentMethodOptions(cards, accounts, memberNamesById), [cards, accounts, memberNamesById]);
  const methodMeta = resolvePaymentMethodFromDraft(draft, methods);
  const ownerMember = members.find((m) => m.id === methodMeta.ownerMemberId);
  const { showBusinessTax } = resolveExpenseTaxEligibility(ownerMember, methodMeta.kind, draft.taxInfo);

  const showDeleteButton = draft.mode === 'edit' && Boolean(onDelete);
  const currentInitialStatus = draft.initialPaymentStatus ?? draft.paymentStatus;
  const deleteDisabledReason =
    currentInitialStatus !== '납부 준비'
      ? `${currentInitialStatus} 상태의 거래는 삭제할 수 없어요. 납부 상태를 '납부 준비'로 먼저 변경해 저장해 주세요.`
      : draft.paymentPlan === 'installment' && (draft.initialInstallmentRound ?? draft.installmentRound ?? 1) > (draft.installmentStartNo ?? 1)
        ? '첫 등록 회차 이후 할부 거래는 삭제할 수 없어요.'
        : draft.paymentPlan === 'installment' && draft.hasLockedSiblingRounds
          ? '납부 대기·납부 완료 상태의 다른 회차가 있어 삭제할 수 없어요.'
          : draft.recoveries.some((rec) => (rec.receivedAmount ?? 0) > 0)
            ? '이미 받은 금액이 기록된 지출은 삭제할 수 없어요. 받은 금액을 0원으로 먼저 정정해 주세요.'
            : null;

  const renderDeleteButton = (size: 'lg' | 'md') => {
    if (!showDeleteButton) return null;
    const buttonClassName = cn('text-destructive hover:bg-destructive-tint hover:text-destructive', size === 'lg' && 'px-3.5');
    if (!deleteDisabledReason) {
      return (
        <Button type="button" variant="ghost" size={size} disabled={saving} className={cn('mr-auto shrink-0', buttonClassName)} onClick={() => void onDelete?.(draft)}>
          삭제
        </Button>
      );
    }
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            tabIndex={0}
            aria-label={`삭제 불가: ${deleteDisabledReason}`}
            className="mr-auto inline-flex shrink-0 cursor-not-allowed rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
          >
            <Button type="button" variant="ghost" size={size} disabled className={buttonClassName}>
              삭제
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" align="start">
          {deleteDisabledReason}
        </TooltipContent>
      </Tooltip>
    );
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && saving) return;
    if (!nextOpen) {
      setShowFieldErrors(false);
      setEntryMode('manual');
      setSelectedFixedIds(new Set());
    }
    onOpenChange(nextOpen);
  };

  const appliedFixedSet = new Set(appliedFixedExpenseRuleIds);
  const selectedFixedRules = fixedExpenseRules.filter((rule) => rule.status === 'active' && (rule.cardId || rule.assetId) && !appliedFixedSet.has(rule.id) && selectedFixedIds.has(rule.id));

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || disableUnchangedEdit) return;

    const { errors, fieldErrors } = validateExpenseDraftDetailed(draft, methods, memberNamesById, { checkTaxInfo: taxRecordingEnabled && showBusinessTax, createdMonthKeys });
    if (errors.length > 0) {
      setShowFieldErrors(true);
      await showValidationAlert(errors);
      if (fieldErrors.prepaidAmount) {
        formRef.current?.querySelector<HTMLInputElement>('[id$="-prepaid"]')?.focus();
      } else if (fieldErrors.prepaidReceiptAmount) {
        formRef.current?.querySelector<HTMLInputElement>('[id$="-prepaid-issued"]')?.focus();
      } else if (fieldErrors.discountPerformanceRule) {
        const trigger = formRef.current?.querySelector<HTMLElement>('[id$="-card-perf"][aria-invalid="true"],[aria-label="할인 거래 실적 반영 기준"]');
        trigger?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        window.setTimeout(() => trigger?.focus(), 0);
      }
      return;
    }

    setShowFieldErrors(false);
    if (draft.mode === 'edit' && draft.isFixedExpenseGenerated && hasRecurringRelevantChanges) {
      const confirmed = await dialog.confirm({
        title: '이 달 내역만 수정할까요?',
        description: '변경 사항은 이 달 내역에만 반영되고 고정 지출 설정은 바뀌지 않아요.',
        confirmText: submitLabel,
        cancelText: '취소'
      });
      if (!confirmed) return;
    }
    await onSave(draft);
  };

  const showCreateExtras = draft.mode === 'create';

  return (
    <ResponsiveOverlay open={open} onOpenChange={handleOpenChange}>
      <ResponsiveOverlayContent size="lg" preventOutsideDismiss>
        <form ref={formRef} onSubmit={(event) => void handleSubmit(event)} className={cn('flex min-h-0 flex-col gap-3', isMobile && 'flex-1')}>
          <ResponsiveOverlayHeader>
            <ResponsiveOverlayTitle>{draft.mode === 'edit' ? '지출 수정' : '지출 추가'}</ResponsiveOverlayTitle>
            <ResponsiveOverlayDescription className="sr-only">지출 금액, 분류 분할, 납부 방식과 1/N 정산 금액을 입력합니다.</ResponsiveOverlayDescription>
          </ResponsiveOverlayHeader>

          <ResponsiveOverlayBody className="gap-3.5" sheetClassName="pr-0.5" dialogClassName="pr-1">
            {reviewContent}
            {showCreateExtras && onOpenAssistant ? (
              <div className="mt-1">
                <AiChatEntryBanner source="expense" prompt="영수증·캡처·글로 빠르게 입력할까요?" isDirty={isDirty} onBeforeNavigate={() => handleOpenChange(false)} onOpenAssistant={onOpenAssistant} />
              </div>
            ) : null}

            {showCreateExtras && onApplyFixedExpenses ? (
              <Tabs variant="segment" value={entryMode} onValueChange={(value) => setEntryMode(value as typeof entryMode)}>
                <TabsList aria-label="지출 입력 방식" indicatorClassName="rounded-lg shadow-sm" className="grid min-h-0 grid-cols-2 gap-0 rounded-xl bg-muted p-1">
                  {(
                    [
                      ['manual', '직접 입력'],
                      ['fixed', '고정 지출 적용']
                    ] as const
                  ).map(([mode, label]) => (
                    <TabsTrigger
                      key={mode}
                      value={mode}
                      className="min-h-9 rounded-lg px-2 text-sm font-semibold text-muted-foreground data-[state=active]:text-primary data-[state=active]:shadow-sm"
                    >
                      {label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            ) : null}

            {entryMode === 'fixed' && onApplyFixedExpenses ? (
              <FixedExpenseImportSection
                ledgerId={ledgerId}
                rules={fixedExpenseRules}
                appliedRuleIds={appliedFixedExpenseRuleIds}
                selectedIds={selectedFixedIds}
                onSelectedIdsChange={setSelectedFixedIds}
              />
            ) : (
              <ExpenseFormFields
                ledgerId={ledgerId}
                draft={draft}
                onChange={onDraftChange}
                methods={methods}
                categories={categories}
                members={members}
                accounts={accounts}
                memberNamesById={memberNamesById}
                taxRecordingEnabled={taxRecordingEnabled}
                idPrefix={isMobile ? 'sheet-expense' : 'dialog-expense'}
                showFieldErrors={showFieldErrors}
              />
            )}
          </ResponsiveOverlayBody>

          <ResponsiveOverlayFooter sheetClassName="flex-row gap-2">
            {entryMode === 'manual' ? renderDeleteButton('md') : null}
            <div className="flex items-center gap-2">
              <FormSecondaryActions render={renderSecondaryActions} saving={saving} onClose={() => handleOpenChange(false)} />
              {entryMode === 'fixed' && onApplyFixedExpenses ? (
                <Button type="button" variant="expense" size="md" disabled={saving || selectedFixedRules.length === 0} onClick={() => void onApplyFixedExpenses(selectedFixedRules)}>
                  {saving ? '저장 중...' : '선택한 고정 지출 저장'}
                </Button>
              ) : (
                <Button type="submit" variant="primary" size="md" disabled={saving || disableUnchangedEdit}>
                  {saving ? '저장 중...' : submitLabel}
                </Button>
              )}
            </div>
          </ResponsiveOverlayFooter>
        </form>
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
