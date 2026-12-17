'use client';

import {
  DatePicker,
  PeriodPicker,
  ResponsiveOverlay,
  ResponsiveOverlayBody,
  ResponsiveOverlayContent,
  ResponsiveOverlayFooter,
  ResponsiveOverlayHeader,
  ResponsiveOverlayTitle,
  type PeriodMonthValue
} from '@repo/ui-composition';
import { Button, Checkbox, Input, Popover, PopoverContent, PopoverTrigger, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, cn, useIsMobileView } from '@repo/ui-core';
import { CircleHelp } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import {
  createIncomeLines,
  EMPLOYMENT_OPTIONS,
  INCOME_DETAIL_FIELDS,
  INCOME_KINDS,
  INCOME_KIND_DESCRIPTIONS,
  INCOME_OWNERS,
  INCOME_STATUSES,
  getEligibleDesignRelatedAssets,
  getIncomeDepositAccounts,
  netIncome,
  sumIncomeLines,
  type IncomeDetailKey,
  type IncomeLine,
  type IncomeRecord
} from '@/previews/income/income-model';
import type { FixedIncomeRuleRecord, LedgerAssetRecord } from '@/previews/settings/settings-model';
import { AiChatEntryPrompt } from '@/shared/AiChatEntryPrompt';
import { BalanceReflectionDialog, type BalanceReflectionItem } from '@/shared/BalanceReflectionDialog';
import { IncomeLineItemsEditor } from '@/shared/IncomeLineItemsEditor';
import { IncomeTaxSection, resolveIncomeTaxMeta } from '@/shared/IncomeTaxSection';
import { MemberAvatar } from '@/shared/MemberAvatar';
import { isPastTransactionDate } from '@/shared/design-date';
import { formatWon } from '@/shared/design-format';
import { useTaxRecordingEnabled } from '@/shared/design-ledger-settings';
import { useAllMemberTaxStatuses, usePersonalBusinesses, usePersonalProfile } from '@/shared/design-personal-businesses';
import { showValidationAlert } from '@/shared/design-validation';

const sectionClassName = 'flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-3.5 md:p-4';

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
  const id = useId();
  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="flex min-h-5 items-center gap-1">
        <label htmlFor={id} className="text-xs font-semibold text-foreground">
          {label}
        </label>
        {help ? (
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
        ) : null}
      </div>
      {children(id)}
    </div>
  );
};

const Choice = <T extends string>({
  id,
  value,
  options,
  onChange,
  placeholder,
  required,
  invalid,
  renderOption
}: {
  id: string;
  value: T | '';
  options: readonly T[];
  onChange: (value: T) => void;
  placeholder?: string;
  required?: boolean;
  invalid?: boolean;
  renderOption?: (option: T) => ReactNode;
}) => (
  <Select
    value={value}
    required={required}
    onValueChange={(next) => {
      const option = options.find((item) => item === next);
      if (option !== undefined) onChange(option);
    }}
  >
    <SelectTrigger id={id} invalid={invalid} className="w-full">
      <SelectValue placeholder={placeholder} />
    </SelectTrigger>
    <SelectContent>
      {options.map((option) => (
        <SelectItem key={option} value={option}>
          {renderOption ? renderOption(option) : option}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

const validAmount = (amount: string, payment = false) => (payment ? /^-?\d+$/ : /^\d+$/).test(amount) && Number.isSafeInteger(Number(amount));
const hasPositiveLine = (rows: IncomeLine[]) => rows.some((row) => row.amount !== '' && Number(row.amount) > 0);
const validLines = (rows: IncomeLine[], section: 'payments' | 'deductions', taxRecordingEnabled: boolean) =>
  rows.every((row) => {
    if (row.itemId) return !row.amount || validAmount(row.amount, section === 'payments');
    return Boolean(
      row.label?.trim() && row.amount && validAmount(row.amount, section === 'payments') && Number(row.amount) !== 0 && (section === 'deductions' || !taxRecordingEnabled || row.taxStatus)
    );
  }) && Number.isSafeInteger(sumIncomeLines(rows));

export const IncomeEditor = ({
  record,
  existing,
  onClose,
  onSave,
  onDelete,
  onApplyFixedIncomes,
  onReflectIncomeBalance,
  onViewAssets,
  initialFieldErrors = false,
  requireKindReview = false,
  reviewContent,
  duplicateReview,
  fixedIncomeRules = [],
  appliedFixedIncomeRuleIds = [],
  fixedIncomeAssets = []
}: {
  record: IncomeRecord;
  existing: boolean;
  onClose: () => void;
  onSave: (record: IncomeRecord) => void;
  onDelete?: (record: IncomeRecord) => void;
  onApplyFixedIncomes?: (rules: readonly FixedIncomeRuleRecord[], reflectedRuleIds: readonly string[]) => void;
  onReflectIncomeBalance?: (accountId: string, delta: number) => void;
  onViewAssets: () => void;
  initialFieldErrors?: boolean;
  requireKindReview?: boolean;
  reviewContent?: ReactNode;
  duplicateReview?: { decision: '' | 'exclude' | 'include'; onExclude: () => void };
  fixedIncomeRules?: readonly FixedIncomeRuleRecord[];
  appliedFixedIncomeRuleIds?: readonly string[];
  fixedIncomeAssets?: readonly Pick<LedgerAssetRecord, 'id' | 'name' | 'typeLabel' | 'currentBalance' | 'inactive'>[];
}) => {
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
  const [draft, setDraft] = useState(() => ({ ...record, attributionMonth: record.attributionMonth || record.month }));
  const [entryMode, setEntryMode] = useState<'manual' | 'fixed'>('manual');
  const [selectedFixedIncomeIds, setSelectedFixedIncomeIds] = useState<Set<string>>(() => new Set());
  const [fixedIncomeBalanceItems, setFixedIncomeBalanceItems] = useState<BalanceReflectionItem[] | null>(null);
  const [incomeBalanceItems, setIncomeBalanceItems] = useState<BalanceReflectionItem[] | null>(null);
  const [pendingIncomeSave, setPendingIncomeSave] = useState<IncomeRecord | null>(null);
  const [initialSnapshot] = useState(() => JSON.stringify({ ...record, attributionMonth: record.attributionMonth || record.month }));
  const statusManuallyChanged = useRef(false);
  const monthManuallyChanged = useRef(Boolean(existing && record.month && record.date && record.month !== record.date.slice(0, 7)));
  const attributionManuallyChanged = useRef(Boolean(existing && record.attributionMonth && record.date && record.attributionMonth !== record.date.slice(0, 7)));
  const [showFieldErrors, setShowFieldErrors] = useState(initialFieldErrors);
  const [kindConfirmed, setKindConfirmed] = useState(!requireKindReview);
  const isDirty = JSON.stringify(draft) !== initialSnapshot;
  const taxRecordingEnabled = useTaxRecordingEnabled() && draft.kind !== '기타 입금';
  const profile = usePersonalProfile();
  const allBusinesses = usePersonalBusinesses();
  const memberTaxStatuses = useAllMemberTaxStatuses();
  const details = draft.details ?? {};
  const { isOwnerWorker, selectedBusinessId, employmentInvalid, invalidServiceRange, invalidDetailAmountKeys } = resolveIncomeTaxMeta(
    {
      owner: draft.owner,
      kind: draft.kind,
      businessId: draft.businessId,
      retainedRecordBusinessId: record.businessId,
      details,
      taxRecordingEnabled
    },
    profile,
    allBusinesses,
    memberTaxStatuses
  );
  const [taxOpen, setTaxOpen] = useState(
    () =>
      Boolean(record.businessId) ||
      Boolean(existing && record.attributionMonth && record.attributionMonth !== record.month) ||
      Boolean(existing && record.kind === '근로소득' && isOwnerWorker && record.details?.employment) ||
      INCOME_DETAIL_FIELDS[record.kind].some(({ key }) => Boolean(record.details?.[key]))
  );
  const [paymentsOpen, setPaymentsOpen] = useState(true);
  const [deductionsOpen, setDeductionsOpen] = useState(() => hasPositiveLine(record.deductions));
  const [draftsByKind, setDraftsByKind] = useState<Partial<Record<IncomeRecord['kind'], Pick<IncomeRecord, 'payments' | 'deductions' | 'details'>>>>({});
  const title = existing ? '수입 수정' : '수입 추가';
  const showDeleteButton = existing && Boolean(onDelete);
  const net = netIncome(draft);
  const hasPositivePayment = draft.payments.reduce((sum, row) => sum + Number(row.amount), 0) > 0;
  const hasAmounts = hasPositivePayment && validLines(draft.payments, 'payments', taxRecordingEnabled) && validLines(draft.deductions, 'deductions', taxRecordingEnabled) && net >= 0;
  const depositAccounts = getIncomeDepositAccounts(draft.owner);
  const update = <K extends keyof IncomeRecord>(key: K, value: IncomeRecord[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const updateDetail = (key: IncomeDetailKey, value: string) => {
    setDraft((current) => {
      const next = { ...current.details, [key]: value || undefined };
      if (key === 'vatStatus' && value !== '포함' && value !== '별도') delete next.vatAmount;
      return { ...current, details: next };
    });
  };

  const eligibleFixedIncomeRules = fixedIncomeRules.filter((rule) => rule.startMonth <= draft.month);
  const availableFixedIncomeRules = eligibleFixedIncomeRules.filter((rule) => !appliedFixedIncomeRuleIds.includes(rule.id));
  const selectedFixedIncomes = availableFixedIncomeRules.filter((rule) => selectedFixedIncomeIds.has(rule.id));
  const requestFixedIncomeSave = () => {
    const budgetPeriod = parseMonth(draft.month);
    const balanceItems = budgetPeriod
      ? selectedFixedIncomes.flatMap((rule): BalanceReflectionItem[] => {
          const paymentDate = new Date(budgetPeriod.year, budgetPeriod.month - 1 - (rule.budgetRule === 'next' ? 1 : 0), 1);
          const paymentDay = Math.min(rule.day, new Date(paymentDate.getFullYear(), paymentDate.getMonth() + 1, 0).getDate());
          paymentDate.setDate(paymentDay);
          if (!isPastTransactionDate(paymentDate)) return [];

          const account = fixedIncomeAssets.find((asset) => asset.id === rule.accountId);
          const canReflect = Boolean(account && account.typeLabel === '입출금 계좌' && !account.inactive);
          const amount = sumIncomeLines(rule.payments) - sumIncomeLines(rule.deductions);
          return [
            {
              id: rule.id,
              kind: 'registration',
              title: rule.title || rule.payer || '고정 수입',
              memberName: rule.owner,
              defaultChecked: canReflect,
              amount,
              amountLabel: '잔액 반영 금액',
              ...(canReflect && account
                ? { preview: { accountId: account.id, accountName: account.name, before: account.currentBalance, delta: amount } }
                : { unavailableReason: '입출금 계좌가 아니거나 사용 중지된 계좌는 잔액에 반영할 수 없어요.' })
            }
          ];
        })
      : [];

    if (balanceItems.length) {
      setFixedIncomeBalanceItems(balanceItems);
      return;
    }

    onApplyFixedIncomes?.(selectedFixedIncomes, []);
    finishWithExit(onClose);
  };

  const paymentsOverflow = !Number.isSafeInteger(sumIncomeLines(draft.payments));
  const deductionsOverflow = !Number.isSafeInteger(sumIncomeLines(draft.deductions));
  const paymentNameErrors = new Set(draft.payments.filter((row) => !row.itemId && !row.label?.trim()).map((row) => row.id));
  const paymentAmountErrors = new Set(
    draft.payments
      .filter(
        (row) =>
          !hasPositivePayment ||
          (row.itemId ? Boolean(row.amount && !validAmount(row.amount, true)) : !row.amount || !validAmount(row.amount, true) || Number(row.amount) === 0) ||
          (paymentsOverflow && Boolean(row.amount))
      )
      .map((row) => row.id)
  );
  const paymentTaxErrors = new Set(taxRecordingEnabled ? draft.payments.filter((row) => !row.itemId && !row.taxStatus).map((row) => row.id) : []);
  const deductionNameErrors = new Set(draft.deductions.filter((row) => !row.itemId && !row.label?.trim()).map((row) => row.id));
  const deductionAmountErrors = new Set(
    draft.deductions
      .filter(
        (row) =>
          (row.itemId ? Boolean(row.amount && !validAmount(row.amount)) : !row.amount || !validAmount(row.amount) || Number(row.amount) <= 0) ||
          ((net < 0 || deductionsOverflow) && Boolean(row.amount))
      )
      .map((row) => row.id)
  );
  const fieldErrors = {
    title: !draft.title.trim(),
    payer: !draft.payer.trim(),
    date: !draft.date,
    month: !draft.month,
    attributionMonth: taxRecordingEnabled && !draft.attributionMonth,
    accountId: !depositAccounts.some((account) => account.id === draft.accountId),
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

  const save = async (confirmDeposit = false) => {
    if (duplicateReview?.decision === 'exclude') {
      finishWithExit(duplicateReview.onExclude);
      return;
    }
    const errors: string[] = [];
    if (duplicateReview && !duplicateReview.decision) errors.push('중복 내역 여부를 선택해 주세요.');
    if (!kindConfirmed) errors.push('분류를 선택해 주세요.');
    if (fieldErrors.payer || fieldErrors.month || fieldErrors.date || fieldErrors.attributionMonth) {
      errors.push(taxRecordingEnabled ? '지급처, 입금일, 예산 반영월과 귀속월을 입력해 주세요.' : '지급처, 입금일과 예산 반영월을 입력해 주세요.');
    }
    if (fieldErrors.accountId) {
      errors.push('입금 계좌를 선택해 주세요.');
    }
    if (fieldErrors.employment) {
      errors.push('근로 구분을 선택해 주세요.');
    }
    if (!hasAmounts) {
      errors.push('지급 금액을 입력하고, 추가한 항목을 확인해 주세요.');
    }
    if (fieldErrors.invalidServiceRange) {
      errors.push('근속 종료일을 시작일과 같거나 이후로 선택해 주세요.');
    }
    if (fieldErrors.invalidDetailAmountKeys.size > 0) {
      errors.push('세무 정보의 금액을 확인해 주세요.');
    }
    if (errors.length > 0) {
      setShowFieldErrors(true);
      if (fieldErrors.attributionMonth || fieldErrors.employment || fieldErrors.invalidServiceRange || fieldErrors.invalidDetailAmountKeys.size > 0) {
        setTaxOpen(true);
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
    const nextRecord: IncomeRecord = {
      ...draft,
      ...(draft.kind === '기타 입금' ? { attributionMonth: draft.month, details: undefined } : {}),
      businessId: draft.kind === '사업소득' ? selectedBusinessId : undefined,
      status: confirmDeposit ? '입금 완료' : draft.status
    };
    const statusRevertsReceived = existing && record.status === '입금 완료' && nextRecord.status === '입금 예정';
    const shouldConfirmBalance = (!existing && nextRecord.status === '입금 완료') || (existing && nextRecord.status !== record.status);
    if (shouldConfirmBalance) {
      const targetRecord = statusRevertsReceived ? record : nextRecord;
      const targetAsset = fixedIncomeAssets.find((asset) => asset.id === targetRecord.accountId);
      const amount = sumIncomeLines(statusRevertsReceived ? record.payments : nextRecord.payments) - sumIncomeLines(statusRevertsReceived ? record.deductions : nextRecord.deductions);
      const delta = statusRevertsReceived ? -amount : amount;
      const canReflect = Boolean(targetAsset && targetAsset.typeLabel === '입출금 계좌' && !targetAsset.inactive);
      const itemId = `income:${nextRecord.id}`;
      setPendingIncomeSave(nextRecord);
      setIncomeBalanceItems([
        {
          id: itemId,
          kind: existing ? 'status' : 'registration',
          title: targetRecord.title || targetRecord.payer || '수입',
          memberName: targetRecord.owner,
          defaultChecked: canReflect,
          amount: statusRevertsReceived ? delta : amount,
          amountLabel: '잔액 반영 금액',
          ...(canReflect && targetAsset
            ? { preview: { accountId: targetAsset.id, accountName: targetAsset.name, before: targetAsset.currentBalance, delta } }
            : { unavailableReason: '입출금 계좌가 아니거나 사용 중지된 계좌는 잔액에 반영할 수 없어요.' })
        }
      ]);
      return;
    }

    finishWithExit(() => onSave(nextRecord));
  };

  const fields = (
    <div className="flex min-w-0 flex-col gap-3.5">
      <section className={sectionClassName}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">수입 정보</h3>
        </div>
        <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
          <Field
            label="분류"
            help={
              <dl className="divide-y divide-border">
                {INCOME_KINDS.map((kind) => (
                  <div key={kind} className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-2 py-1.5 first:pt-0 last:pb-0">
                    <dt className="font-semibold text-foreground">{kind}</dt>
                    <dd className="text-muted-foreground">{INCOME_KIND_DESCRIPTIONS[kind]}</dd>
                  </div>
                ))}
              </dl>
            }
          >
            {(id) => (
              <Choice
                id={id}
                value={kindConfirmed ? draft.kind : ''}
                options={INCOME_KINDS}
                placeholder="분류 선택"
                invalid={!kindConfirmed}
                onChange={(kind) => {
                  setKindConfirmed(true);
                  if (kind === draft.kind) return;
                  setDraftsByKind((current) => ({ ...current, [draft.kind]: { payments: draft.payments, deductions: draft.deductions, details: draft.details } }));
                  const eligible = getEligibleDesignRelatedAssets(kind);
                  const defaultRelatedAssetId = kind === '이자소득' || kind === '배당소득' || kind === '자산 처분' ? eligible[0]?.id : undefined;
                  const next = draftsByKind[kind] ?? {
                    payments: createIncomeLines(kind, 'payments'),
                    deductions: createIncomeLines(kind, 'deductions'),
                    details: kind === '근로소득' ? { employment: EMPLOYMENT_OPTIONS[0] } : defaultRelatedAssetId ? { relatedAssetId: defaultRelatedAssetId } : undefined
                  };
                  setDraft({ ...draft, kind, ...next });
                  setPaymentsOpen(true);
                  setDeductionsOpen(hasPositiveLine(next.deductions));
                  setTaxOpen(INCOME_DETAIL_FIELDS[kind].some(({ key }) => Boolean(next.details?.[key])));
                }}
              />
            )}
          </Field>
          <Field label="구성원">
            {(id) => (
              <Choice
                id={id}
                value={draft.owner}
                options={INCOME_OWNERS}
                renderOption={(owner) => <MemberAvatar name={owner} size="xs" />}
                onChange={(owner) => setDraft((current) => (current.owner === owner ? current : { ...current, owner, accountId: '', businessId: undefined }))}
              />
            )}
          </Field>
          <Field label="지급처">{(id) => <Input id={id} maxLength={50} invalid={Boolean(invalidFields?.payer)} value={draft.payer} onChange={(e) => update('payer', e.target.value)} />}</Field>
          <Field label="상세내역 (선택)">{(id) => <Input id={id} maxLength={80} value={draft.title} onChange={(e) => update('title', e.target.value)} />}</Field>
          <Field label="입금 계좌">
            {(id) => (
              <Select value={draft.accountId} disabled={!depositAccounts.length} onValueChange={(value) => update('accountId', value)}>
                <SelectTrigger id={id} invalid={Boolean(invalidFields?.accountId)} className="min-w-0">
                  <SelectValue placeholder={depositAccounts.length ? '계좌 선택' : '등록된 계좌 없음'} />
                </SelectTrigger>
                <SelectContent>
                  {depositAccounts.map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="입금 상태">
            {(id) => (
              <Choice
                id={id}
                value={draft.status}
                options={INCOME_STATUSES}
                onChange={(value) => {
                  statusManuallyChanged.current = true;
                  setDraft((current) => ({ ...current, status: value, date: value === '입금 완료' && current.status === '입금 예정' && current.date === record.date ? '' : current.date }));
                }}
              />
            )}
          </Field>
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
                    status: date && !statusManuallyChanged.current ? (isPastTransactionDate(date) ? '입금 완료' : '입금 예정') : current.status
                  }));
                }}
                presets={[]}
                placeholder="날짜 선택"
                className="min-w-0"
              />
            )}
          </Field>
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
        {existing && record.status === '입금 완료' ? (
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={onViewAssets}>
            입금 계좌 잔액 확인
          </Button>
        ) : null}
      </section>
      <IncomeLineItemsEditor
        key={draft.kind}
        kind={draft.kind}
        payments={draft.payments}
        deductions={draft.deductions}
        taxRecordingEnabled={taxRecordingEnabled}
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
        onLinesChange={(section, rows) => update(section, rows)}
      />
      <IncomeTaxSection
        owner={draft.owner}
        kind={draft.kind}
        businessId={draft.businessId}
        retainedRecordBusinessId={record.businessId}
        details={draft.details}
        onBusinessIdChange={(next) => update('businessId', next)}
        relatedAssets={getEligibleDesignRelatedAssets(draft.kind)}
        onRelatedAssetIdChange={(next) =>
          setDraft((current) => ({
            ...current,
            details: { ...current.details, relatedAssetId: next }
          }))
        }
        onDetailChange={updateDetail}
        open={taxOpen}
        onOpenChange={setTaxOpen}
        invalidFields={invalidFields ?? undefined}
        attributionMonthProps={{
          value: draft.attributionMonth,
          fallbackMonth: draft.month,
          onChange: (ym) => {
            attributionManuallyChanged.current = true;
            update('attributionMonth', ym);
          }
        }}
      />
      <section className={cn(sectionClassName, 'gap-2 border-income/20 bg-income-tint')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">실수령액</h3>
          <output className="text-base font-extrabold text-income tabular-nums">{hasAmounts ? formatWon(net) : '—'}</output>
        </div>
      </section>
    </div>
  );

  const footer = (
    <div className="flex w-full flex-wrap items-center justify-end gap-2">
      {showDeleteButton && entryMode !== 'fixed' ? (
        <Button type="button" variant="ghost" size="md" className="mr-auto shrink-0 text-destructive hover:bg-destructive-tint hover:text-destructive" onClick={() => onDelete?.(record)}>
          삭제
        </Button>
      ) : null}
      <Button type="button" variant="outline" size="md" onClick={() => finishWithExit(onClose)}>
        취소
      </Button>
      {entryMode === 'fixed' && !existing ? (
        <Button
          type="button"
          variant="income"
          size="md"
          disabled={!selectedFixedIncomes.length}
          onClick={() => {
            requestFixedIncomeSave();
          }}
        >
          선택한 고정 수입 저장
        </Button>
      ) : (
        <Button type="button" variant="income" size="md" onClick={() => void save(existing && record.status === '입금 예정' && draft.status === '입금 완료')}>
          {existing && record.status === '입금 예정' && draft.status === '입금 완료' ? '입금 완료' : '저장'}
        </Button>
      )}
    </div>
  );

  return (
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
          {!existing ? <AiChatEntryPrompt source="income" isDirty={isDirty} onBeforeNavigate={() => finishWithExit(onClose)} className="mt-1" /> : null}
          {reviewContent}
          {!existing && !requireKindReview ? (
            <div role="tablist" aria-label="수입 입력 방식" className="grid grid-cols-2 rounded-xl bg-muted p-1">
              {(
                [
                  { key: 'manual', label: '직접 입력' },
                  { key: 'fixed', label: '고정 수입 적용' }
                ] as const
              ).map(({ key, label }) => {
                const active = entryMode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setEntryMode(key)}
                    className={cn(
                      'flex min-h-9 cursor-pointer items-center justify-center rounded-lg px-2 text-xs font-bold transition-colors min-[360px]:text-sm',
                      active ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : null}
          {entryMode === 'fixed' && !existing ? (
            <section aria-label="고정 수입 적용" className="flex w-full min-w-0 max-w-full flex-col gap-2.5 overflow-x-hidden">
              <p className="text-xs leading-relaxed text-muted-foreground">고정 수입을 선택해서 현재 선택한 월의 수입 내역에 간단히 추가하세요.</p>
              {availableFixedIncomeRules.length ? (
                <div className="grid max-h-72 w-full min-w-0 max-w-full gap-2 overflow-y-auto overscroll-contain">
                  {availableFixedIncomeRules.map((rule) => {
                    const amount = sumIncomeLines(rule.payments) - sumIncomeLines(rule.deductions);
                    return (
                      <label
                        key={rule.id}
                        aria-label={`${rule.payer || rule.title || '고정 수입'}, ${rule.title || '상세내역 없음'}, ${rule.owner}, ${formatWon(amount)}`}
                        className={cn(
                          'flex min-h-16 w-full min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-xl border bg-card px-3 py-3 text-left transition-colors hover:border-primary/40 hover:bg-primary-tint/20 min-[360px]:gap-3 min-[360px]:px-3.5',
                          selectedFixedIncomeIds.has(rule.id) ? 'border-primary/60 bg-primary-tint/20' : 'border-border'
                        )}
                      >
                        <Checkbox
                          checked={selectedFixedIncomeIds.has(rule.id)}
                          aria-label={`${rule.title || rule.payer || '고정 수입'} 선택`}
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
                          <span className="truncate text-sm font-semibold text-foreground">{rule.title || rule.payer || '고정 수입'}</span>
                          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                            <MemberAvatar name={rule.owner} size="xs" mode="icon-label" className="min-w-0 shrink-0" labelClassName="text-xs font-normal text-muted-foreground" />
                            {rule.payer && rule.payer !== rule.title ? <span className="min-w-0 truncate">· {rule.payer}</span> : null}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <span className="whitespace-nowrap text-sm font-bold text-income tabular-nums">{formatWon(amount)}</span>
                        </span>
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
          ) : entryMode === 'manual' || existing ? (
            fields
          ) : null}
        </ResponsiveOverlayBody>
        <ResponsiveOverlayFooter>{footer}</ResponsiveOverlayFooter>
        {incomeBalanceItems && pendingIncomeSave ? (
          <BalanceReflectionDialog
            items={incomeBalanceItems}
            confirmVariant="income"
            onClose={() => {
              setIncomeBalanceItems(null);
              setPendingIncomeSave(null);
            }}
            onConfirm={(reflectedIncomeIds) => {
              const reflectedIncome = incomeBalanceItems.find((item) => reflectedIncomeIds.includes(item.id) && item.preview);
              const preview = reflectedIncome?.preview;
              if (preview) onReflectIncomeBalance?.(preview.accountId, preview.delta);
              setIncomeBalanceItems(null);
              const incomeToSave = pendingIncomeSave;
              if (incomeToSave) finishWithExit(() => onSave(incomeToSave));
              setPendingIncomeSave(null);
            }}
          />
        ) : null}
        {fixedIncomeBalanceItems ? (
          <BalanceReflectionDialog
            items={fixedIncomeBalanceItems}
            confirmVariant="income"
            onClose={() => setFixedIncomeBalanceItems(null)}
            onConfirm={(reflectedRuleIds) => {
              onApplyFixedIncomes?.(selectedFixedIncomes, reflectedRuleIds);
              setFixedIncomeBalanceItems(null);
              finishWithExit(onClose);
            }}
          />
        ) : null}
      </ResponsiveOverlayContent>
    </ResponsiveOverlay>
  );
};
