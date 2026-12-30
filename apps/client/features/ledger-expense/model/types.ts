import type {
  CardDiscountPerformanceRule,
  ExpenseCashReceiptType,
  ExpensePaymentStatusCode,
  ExpensePaymentStatusLabel,
  ExpenseProofType,
  ExpenseSourceKind,
  ExpenseYearEndTaxType,
  InstallmentKindCode
} from '@repo/domain';
import type { PeriodMonthValue } from '@repo/ui-composition';

import type { ExpenseAccountOptionDto, ExpenseCardOptionDto, ExpenseCategoryOptionDto, ExpenseMemberOptionDto, ExpenseOccurrenceRecordDto, ExpenseTaxFactsDto } from '@/shared/types';

export type PaymentPlan = 'lump-sum' | 'installment';
export type InstallmentType = 'interest-free' | 'interest';
export type PaymentStatus = ExpensePaymentStatusLabel;
export type PaymentMethodKind = 'card' | 'account' | 'cash';
export type ExpenseTaxScope = 'worker' | 'freelancer' | 'business';

export type ExpenseTaxInfo = {
  taxScope?: ExpenseTaxScope;
  yearEndTaxType?: ExpenseYearEndTaxType;
  cashReceiptType?: ExpenseCashReceiptType;
  isBusinessExpense?: boolean;
  businessId?: string;
  proofType?: ExpenseProofType;
  inputVatAmount?: number | null;
};

export type ExpenseCategorySplit = {
  id: string;
  categoryId: string;
  amount: number | null;
  discount: number | null;
  installmentFee: number | null;
  taxFacts?: ExpenseTaxInfo;
};

export type ExpenseRecoveryItem = {
  id: string;
  existingId?: string;
  counterpartyMemberId: string | null;
  counterpartyName: string;
  isCustomPerson?: boolean;
  targetAmount: number | null;
  receivedAmount: number | null;
  depositAccountId: string;
};

export type ExpenseFormDraft = {
  id?: string;
  expenseId?: string;
  version?: string;
  mode: 'create' | 'edit';
  initialPaymentStatus?: PaymentStatus;
  initialPaymentStatusCode?: ExpensePaymentStatusCode;
  isFixedExpenseGenerated?: boolean;
  isInstallmentPayoff?: boolean;
  sourceKind: ExpenseSourceKind;
  sourceRuleId: string | null;
  viewedMonth: PeriodMonthValue;
  paymentAmount: number | null;
  cardDiscount: number | null;
  discountPerformanceRule: CardDiscountPerformanceRule | null;
  cardPoints: number | null;
  prepaidAmount?: number | null;
  prepaidReceiptType?: ExpenseCashReceiptType | null;
  prepaidReceiptAmount?: number | null;
  splits: ExpenseCategorySplit[];
  merchant: string;
  memo: string;
  /** 'card:<uuid>' 또는 'asset:<uuid>' 형식 */
  paymentMethodKey: string;
  recommendedCardIds?: readonly string[];
  transactionDate: Date | null;
  paymentPlan: PaymentPlan;
  installmentType: InstallmentType;
  installmentMonths: number | null;
  installmentRound: number | null;
  installmentPrincipal: number | null;
  installmentFee: number | null;
  initialInstallmentRound?: number;
  initialTransactionDate?: string;
  initialBudgetMonth?: string;
  installmentStartNo?: number;
  hasLockedSiblingRounds?: boolean;
  installmentFixedPrincipalSum?: number;
  installmentRemainingEditableCount?: number;
  userMemberId: string;
  paymentStatus: PaymentStatus;
  paymentStatusManuallySet?: boolean;
  fundingAssetId: string;
  includeInCardPerformance: boolean;
  needsPerformanceChoice?: boolean;
  recoveries: ExpenseRecoveryItem[];
  taxInfo?: ExpenseTaxInfo;
};

export type ResolvedPaymentMethod = {
  key: string;
  kind: PaymentMethodKind;
  assetKind?: string;
  cardType?: 'credit' | 'debit';
  cardId: string | null;
  assetId: string | null;
  ownerMemberId: string;
  paymentAssetId: string;
  defaultFundingAssetId: string;
  label: string;
  issuer?: string;
  plateColor?: string | null;
  plateOrientation?: 'vertical' | 'horizontal';
  installmentRule?: string | null;
  performanceRuleConfirmed?: boolean;
  hasPerformanceCondition?: boolean;
  exclusionText?: string | null;
};

export type ExpenseFormContext = {
  cards: readonly ExpenseCardOptionDto[];
  accounts: readonly ExpenseAccountOptionDto[];
  categories: readonly ExpenseCategoryOptionDto[];
  members: readonly ExpenseMemberOptionDto[];
  memberNamesById: ReadonlyMap<string, string>;
};

export type AccountBalanceDelta = {
  accountId: string;
  amount: number;
};

export const toPaymentStatusCode = (label: PaymentStatus): ExpensePaymentStatusCode => {
  if (label === '납부 완료') return 'paid';
  if (label === '납부 대기') return 'pending';
  return 'needs_preparation';
};

export const toPaymentStatusLabel = (code: ExpensePaymentStatusCode): PaymentStatus => {
  if (code === 'paid') return '납부 완료';
  if (code === 'pending') return '납부 대기';
  return '납부 준비';
};

export const toInstallmentKindCode = (type: InstallmentType): InstallmentKindCode => (type === 'interest' ? 'interest_bearing' : 'interest_free');

export const toInstallmentType = (kind: InstallmentKindCode | null): InstallmentType => (kind === 'interest_bearing' ? 'interest' : 'interest-free');

export const fromTaxFactsDto = (dto: ExpenseTaxFactsDto | null | undefined): ExpenseTaxInfo | undefined => {
  if (!dto) return undefined;
  return {
    taxScope: dto.taxScope,
    yearEndTaxType: dto.yearEndTaxType,
    cashReceiptType: dto.cashReceiptType,
    isBusinessExpense: dto.isBusinessExpense,
    businessId: dto.businessId,
    proofType: dto.proofType,
    inputVatAmount: dto.inputVatAmount != null ? Number(dto.inputVatAmount) : null
  };
};

export const toTaxFactsPayload = (info: ExpenseTaxInfo | undefined): ExpenseTaxFactsDto | null => {
  if (!info) return null;
  const cleaned: ExpenseTaxFactsDto = {
    ...(info.taxScope ? { taxScope: info.taxScope } : {}),
    ...(info.yearEndTaxType ? { yearEndTaxType: info.yearEndTaxType } : {}),
    ...(info.cashReceiptType ? { cashReceiptType: info.cashReceiptType } : {}),
    ...(info.isBusinessExpense !== undefined ? { isBusinessExpense: info.isBusinessExpense } : {}),
    ...(info.businessId ? { businessId: info.businessId } : {}),
    ...(info.proofType ? { proofType: info.proofType } : {}),
    ...(info.inputVatAmount != null ? { inputVatAmount: String(Math.max(0, Math.trunc(info.inputVatAmount))) } : {})
  };
  return Object.keys(cleaned).length > 0 ? cleaned : null;
};

export const parseIsoDate = (value: string | null | undefined): Date | null => {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
};

export const formatIsoDate = (date: Date | null): string => {
  if (!date) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const formatMonthKey = ({ year, month }: PeriodMonthValue): string => `${year}-${String(month).padStart(2, '0')}`;

export const isCompletedEditLocked = (draft: ExpenseFormDraft): boolean => draft.mode === 'edit' && draft.initialPaymentStatus === '납부 완료';

export const toRecordMethodKey = (record: Pick<ExpenseOccurrenceRecordDto, 'cardId' | 'assetId'>): string =>
  record.cardId ? `card:${record.cardId}` : record.assetId ? `asset:${record.assetId}` : '';
