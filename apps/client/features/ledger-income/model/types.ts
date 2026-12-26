import { getKstDateParts, INCOME_TYPE_CODES, INCOME_TYPE_LABELS, type IncomeKind, type IncomeTypeCode } from '@repo/domain';

import { EMPLOYMENT_OPTIONS, createDefaultIncomeLines, restoreEmploymentPayments, type IncomeDetails, type IncomeLineDraft } from '@/features/ledger-budget';
import type { IncomeDetailsDto, IncomeItemDto, IncomeRecordDto } from '@/shared/types';

export const INCOME_STATUS_LABELS = {
  received: '입금 완료',
  pending: '입금 예정'
} as const;

export type IncomeStatusCode = keyof typeof INCOME_STATUS_LABELS;
export type IncomeStatusLabel = (typeof INCOME_STATUS_LABELS)[IncomeStatusCode];
export const INCOME_STATUS_OPTIONS: readonly IncomeStatusLabel[] = ['입금 완료', '입금 예정'];

export const INCOME_CODE_BY_KIND: Record<IncomeKind, IncomeTypeCode> = Object.fromEntries(INCOME_TYPE_CODES.map((code) => [INCOME_TYPE_LABELS[code], code])) as Record<IncomeKind, IncomeTypeCode>;

export const getIncomeKindLabel = (code: IncomeTypeCode): IncomeKind => INCOME_TYPE_LABELS[code] ?? '기타 입금';

export const sumIncomeItemDtos = (items: readonly IncomeItemDto[]): number => items.reduce((sum, item) => sum + (item.amount ? Number(item.amount) || 0 : 0), 0);

export const netIncomeRecord = (record: Pick<IncomeRecordDto, 'payments' | 'deductions'>): number => sumIncomeItemDtos(record.payments) - sumIncomeItemDtos(record.deductions);

export const isPastTransactionDate = (date: Date): boolean => {
  const todayStr = getKstDateParts().iso;
  const targetStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return targetStr <= todayStr;
};

export const isFutureTransactionDate = (date: Date): boolean => !isPastTransactionDate(date);

export type IncomeEditorDraft = {
  id: string | null;
  version: string | null;
  existing: boolean;
  existingStatus: IncomeStatusCode;
  kind: IncomeKind;
  ownerMemberId: string;
  accountId: string;
  title: string;
  payer: string;
  date: string;
  month: string;
  attributionMonth: string;
  status: IncomeStatusCode;
  payments: IncomeLineDraft[];
  deductions: IncomeLineDraft[];
  details: IncomeDetails;
};

const mapDtosToLineDrafts = (kind: IncomeKind, itemType: 'payment' | 'deduction', rows: readonly IncomeItemDto[]): IncomeLineDraft[] => {
  if (kind === '근로소득' && itemType === 'payment') return restoreEmploymentPayments(rows.map((row) => ({ ...row, amount: row.amount === null ? null : Number(row.amount) })));
  const defaults = createDefaultIncomeLines(kind)[itemType === 'payment' ? 'payments' : 'deductions'];
  const mapped: IncomeLineDraft[] = defaults.map((tpl) => {
    const matched = rows.find((row) => row.templateCode === tpl.templateCode || (!row.templateCode && row.label === tpl.label));
    return matched
      ? {
          ...tpl,
          id: matched.id,
          amount: matched.amount !== null ? Number(matched.amount) : null,
          taxClass: matched.taxClass ?? tpl.taxClass
        }
      : tpl;
  });

  for (const row of rows) {
    const alreadyMapped = defaults.some((tpl) => row.templateCode === tpl.templateCode || (!row.templateCode && row.label === tpl.label));
    if (!alreadyMapped) {
      mapped.push({
        id: row.id,
        itemType,
        templateCode: null,
        label: row.label,
        amount: row.amount !== null ? Number(row.amount) : null,
        taxClass: row.taxClass ?? (itemType === 'payment' ? 'taxable' : null)
      });
    }
  }
  return mapped;
};

export const createEmptyIncomeDraft = (month: string, defaultOwnerMemberId: string, taxRecordingEnabled: boolean): IncomeEditorDraft => {
  const kind: IncomeKind = taxRecordingEnabled ? '근로소득' : '기타 입금';
  const defaults = createDefaultIncomeLines(kind);
  return {
    id: null,
    version: null,
    existing: false,
    existingStatus: 'pending',
    kind,
    ownerMemberId: defaultOwnerMemberId,
    accountId: '',
    title: '',
    payer: '',
    date: '',
    month,
    attributionMonth: month,
    status: 'pending',
    payments: defaults.payments,
    deductions: defaults.deductions,
    details: kind === '근로소득' ? { employment: EMPLOYMENT_OPTIONS[0] } : {}
  };
};

export const toIncomeEditorDraft = (record: IncomeRecordDto): IncomeEditorDraft => {
  const kind = getIncomeKindLabel(record.incomeType);
  const detailsDto: IncomeDetailsDto = record.details ?? {};
  return {
    id: record.id,
    version: record.version,
    existing: true,
    existingStatus: record.status,
    kind,
    ownerMemberId: record.ownerMemberId,
    accountId: record.assetId,
    // 상세내역 없이 지급처를 제목 대체값으로 저장한 기록은 수정 폼에서 상세내역을 비워 둔다.
    title: record.payer && record.title === record.payer ? '' : record.title,
    payer: record.payer ?? '',
    date: record.paymentDate ?? '',
    month: record.budgetMonth,
    attributionMonth: record.attributionMonth || record.budgetMonth,
    status: record.status,
    payments: mapDtosToLineDrafts(kind, 'payment', record.payments),
    deductions: mapDtosToLineDrafts(kind, 'deduction', record.deductions),
    details: { ...detailsDto }
  };
};

export const toIncomeItemInputs = (payments: readonly IncomeLineDraft[], deductions: readonly IncomeLineDraft[]) => {
  const mapRow = (row: IncomeLineDraft) => ({
    itemType: row.itemType,
    label: row.label.trim(),
    amount: row.amount !== null ? String(row.amount) : null,
    taxClass: row.taxClass,
    templateCode: row.templateCode
  });
  return [...payments, ...deductions].filter((row) => row.templateCode || (row.label.trim() && row.amount !== null && (row.itemType === 'payment' ? row.amount !== 0 : row.amount > 0))).map(mapRow);
};

/** AI 수입 수정 제안(단일 필드 델타)을 기존 수입 초안에 병합한다. */
export const applyIncomeAssistantPatch = (
  original: IncomeEditorDraft,
  patch: { field?: string | null; value?: string | null; mode?: string | null; paymentDate?: string | null }
): IncomeEditorDraft | undefined => {
  const { field, value, mode, paymentDate } = patch;
  if (!value && !paymentDate) return undefined;
  return {
    ...original,
    ...(field === 'title' && value ? { title: value } : {}),
    ...(field === 'payer' && value ? { payer: value } : {}),
    ...(field === 'assetId' && value ? { accountId: value } : {}),
    // 실제 수령일만 바뀌어도 기존 장부 월과 소득 귀속월은 그대로 유지한다.
    ...(paymentDate ? { date: paymentDate } : {}),
    ...(field === 'status' && (value === 'pending' || value === 'received') ? { status: value } : {}),
    ...(field === 'amount' && mode === 'set' && original.payments.length === 1 && value && /^\d{1,15}$/.test(value)
      ? { payments: original.payments.map((row) => ({ ...row, amount: Number(value) })) }
      : {})
  };
};
