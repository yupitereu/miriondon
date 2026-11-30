import { canCreateImportRow, getFeeOnlyAdjustment, type CardImportSample, type ImportRow, type getImportCards } from '@/previews/card-import/card-import-model';
import { formatSignedWon, formatWon } from '@/shared/design-format';
import {
  ACTUAL_USERS,
  computeExpensePreview,
  createEmptyExpensePreset,
  getDefaultPaymentStatusForMethod,
  syncSingleSplitDraft,
  validateExpenseDraftDetailed,
  type ExpenseDraft,
  type PaymentMethodMeta
} from '@/shared/expense-form/expense-form-model';

export type ImportDiffFieldKey = 'amount' | 'principal' | 'fee' | 'merchant';
export type ImportDiffDecision = 'apply' | 'ignore';
export type ImportDiffDecisionMap = Partial<Record<ImportDiffFieldKey, ImportDiffDecision>>;

export type ImportDiffItem = {
  key: ImportDiffFieldKey;
  label: string;
  value: string;
  delta?: string;
  decision?: ImportDiffDecision;
};

export type ImportReviewRow = ImportRow & {
  draft?: ExpenseDraft;
  draftKey?: string;
  previewAmount: number;
  diffItems: ImportDiffItem[];
};
type ImportCard = ReturnType<typeof getImportCards>[number];

export const IMPORT_ACTUAL_USERS = [...ACTUAL_USERS, '정숙', '광수'];

export const needsImportReview = (row: ImportReviewRow) =>
  row.action === 'review' ||
  row.diffItems.some((item) => !item.decision) ||
  ((row.action === 'create' || row.action === 'link') && (!row.draft || validateExpenseDraftDetailed(row.draft, { checkTaxInfo: false }).errors.length > 0));

export const getImportPreviewAmount = (kind: CardImportSample['kind'], draft: ExpenseDraft) => {
  const metrics = computeExpensePreview(draft);
  return kind === 'usage' && draft.paymentPlan === 'installment' ? metrics.approved : metrics.paymentReserve;
};

export const getReviewedFeeOnlyAdjustment = (row: ImportReviewRow) => {
  if (!row.draft || row.draft.paymentPlan !== 'installment') return undefined;
  const { round, months, principal, fee } = computeExpensePreview(row.draft);
  return getFeeOnlyAdjustment(row, { round, months, principal, fee }, row.previewAmount);
};

export const buildImportDiffItems = (row: ImportRow, decisions?: ImportDiffDecisionMap): ImportDiffItem[] => {
  if (row.action !== 'link' || !row.existing) return [];

  const diffs: ImportDiffItem[] = [];
  const existingAmount = row.existing.amount;
  const amountDelta = row.amount - existingAmount;

  let installmentComponentDelta = 0;
  let hasInstallmentComponentDiff = false;

  if (row.installmentCharge && row.existing.installmentCharge) {
    const prevPrincipal = row.existing.installmentCharge.principal;
    const nextPrincipal = row.installmentCharge.principal;
    if (prevPrincipal !== nextPrincipal) {
      const principalDelta = nextPrincipal - prevPrincipal;
      installmentComponentDelta += principalDelta;
      hasInstallmentComponentDiff = true;
      diffs.push({
        key: 'principal',
        label: `${row.installmentCharge.round}/${row.installmentCharge.months}회차 납부원금`,
        value: `${formatWon(prevPrincipal)} → ${formatWon(nextPrincipal)}`,
        delta: formatSignedWon(principalDelta),
        decision: decisions?.principal
      });
    }

    const prevFee = row.existing.installmentCharge.fee;
    const nextFee = row.installmentCharge.fee;
    if (prevFee !== nextFee) {
      const feeDelta = nextFee - prevFee;
      installmentComponentDelta += feeDelta;
      hasInstallmentComponentDiff = true;
      diffs.push({
        key: 'fee',
        label: `${row.installmentCharge.round}/${row.installmentCharge.months}회차 이자·수수료`,
        value: `${formatWon(prevFee)} → ${formatWon(nextFee)}`,
        delta: formatSignedWon(feeDelta),
        decision: decisions?.fee
      });
    }
  }

  if (amountDelta !== 0 && !(hasInstallmentComponentDiff && installmentComponentDelta === amountDelta)) {
    diffs.unshift({
      key: 'amount',
      label: '결제 금액',
      value: `${formatWon(existingAmount)} → ${formatWon(row.amount)}`,
      delta: formatSignedWon(amountDelta),
      decision: decisions?.amount
    });
  }

  if (row.existing.merchant && row.existing.merchant !== row.merchant) {
    diffs.push({
      key: 'merchant',
      label: '가맹점',
      value: `${row.existing.merchant} → ${row.merchant}`,
      decision: decisions?.merchant
    });
  }

  return diffs;
};

export const applyDiffDecisionToDraft = (draft: ExpenseDraft, row: ImportRow, fieldKey: ImportDiffFieldKey, decision: ImportDiffDecision): ExpenseDraft => {
  const existing = row.existing;
  if (!existing) return draft;

  if (fieldKey === 'amount') {
    const nextAmount = decision === 'apply' ? row.amount : (existing.approvedAmount ?? existing.amount);
    return syncSingleSplitDraft({ ...draft, approvedAmount: nextAmount });
  }

  if (fieldKey === 'principal' && row.installmentCharge && existing.installmentCharge) {
    const nextPrincipal = decision === 'apply' ? row.installmentCharge.principal : existing.installmentCharge.principal;
    return syncSingleSplitDraft({ ...draft, installmentPrincipal: nextPrincipal });
  }

  if (fieldKey === 'fee' && row.installmentCharge && existing.installmentCharge) {
    const nextFee = decision === 'apply' ? row.installmentCharge.fee : existing.installmentCharge.fee;
    return syncSingleSplitDraft({
      ...draft,
      installmentFee: nextFee,
      installmentType: nextFee > 0 ? 'interest' : (existing.installmentType ?? 'interest-free')
    });
  }

  if (fieldKey === 'merchant') {
    const nextMerchant = decision === 'apply' ? row.merchant : (existing.merchant ?? row.merchant);
    return { ...draft, merchant: nextMerchant };
  }

  return draft;
};

export const applyAllDiffDecisionsToDraft = (baseDraft: ExpenseDraft, row: ImportRow, decisions?: ImportDiffDecisionMap): ExpenseDraft => {
  if (!decisions) return baseDraft;
  let nextDraft = baseDraft;
  for (const key of ['amount', 'principal', 'fee', 'merchant'] as const) {
    const decision = decisions[key];
    if (decision) {
      nextDraft = applyDiffDecisionToDraft(nextDraft, row, key, decision);
    }
  }
  return nextDraft;
};

export const makeImportReviewRow = (
  sample: CardImportSample,
  row: ImportRow,
  card: ImportCard | undefined,
  editedDrafts: Record<string, ExpenseDraft>,
  diffDecisions: Record<string, ImportDiffDecisionMap>
): ImportReviewRow => {
  if (!card || row.action === 'skip' || row.action === 'matched') return { ...row, previewAmount: row.amount, diffItems: [] };
  const useExisting = row.action === 'link' || (row.action === 'review' && Boolean(row.existing));
  if (!useExisting && !canCreateImportRow(sample, row)) return { ...row, previewAmount: row.amount, diffItems: [] };

  const mode = useExisting ? 'edit' : 'create';
  const draftKey = `${row.id}:${card.id}:${mode}`;
  const rowDecisions = diffDecisions[draftKey];
  const editedDraft = editedDrafts[draftKey];
  const draft = editedDraft ?? applyAllDiffDecisionsToDraft(makeExpenseDraft(row, card, mode), row, rowDecisions);
  const previewAmount = getImportPreviewAmount(sample.kind, draft);
  const diffItems = buildImportDiffItems(row, rowDecisions);
  return { ...row, draft, draftKey, previewAmount, diffItems };
};

const makeExpenseDraft = (row: ImportRow, card: ImportCard, mode: ExpenseDraft['mode']): ExpenseDraft => {
  const owner = card.owner;
  const paymentMethod: PaymentMethodMeta = {
    label: card.label,
    kind: 'card',
    cardType: card.id === 'kb-2' ? 'debit' : 'credit',
    owner,
    installmentRule: 'first-month-total',
    performanceRuleConfirmed: card.id !== 'hyundai-3'
  };
  const existing = mode === 'edit' ? row.existing : undefined;
  const date = existing?.transactionDate ?? existing?.date ?? row.date;
  const transactionDate = new Date(`${date.replaceAll('.', '-')}T00:00:00`);
  const paymentStatus = existing?.paymentStatus ?? getDefaultPaymentStatusForMethod(paymentMethod, transactionDate);
  const charge = existing ? existing.installmentCharge : row.installmentCharge;
  const months = charge?.months ?? (existing ? undefined : row.installmentMonths);
  const round = charge?.round ?? 1;
  const fee = charge?.fee ?? 0;
  const category = existing?.category ?? row.category;
  const approvedAmount = existing?.approvedAmount ?? existing?.amount ?? row.amount;

  return syncSingleSplitDraft({
    ...createEmptyExpensePreset(),
    mode,
    initialPaymentStatus: mode === 'edit' ? paymentStatus : undefined,
    merchant: existing?.merchant ?? row.merchant,
    approvedAmount,
    paymentMethod: paymentMethod.label,
    fixedPaymentMethod: paymentMethod,
    actualUser: owner,
    transactionDate,
    paymentStatus,
    paymentPlan: months ? 'installment' : 'lump-sum',
    installmentType: existing?.installmentType ?? (fee ? 'interest' : 'interest-free'),
    installmentMonths: months ?? null,
    installmentRound: months ? round : null,
    initialInstallmentRound: mode === 'edit' && months ? round : undefined,
    installmentPrincipal: charge?.principal ?? (months ? Math.ceil(approvedAmount / months) : null),
    installmentFee: fee,
    includeInCardPerformance: row.includeInCardPerformance ?? true,
    splits: [{ id: 'split-1', category, amount: approvedAmount, discount: 0 }]
  });
};
