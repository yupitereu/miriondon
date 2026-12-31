import type { ExpenseYearEndTaxType } from "@repo/domain";

/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

export interface AiAssetDraftDto {
  kind: "cash_account" | "savings_deposit" | "investment" | "real_estate" | "other_asset" | "receivable_deposit" | "liability" | null;
  subtype: "cash" | "bank_account" | "savings" | "digital_asset" | "stock_bond_fund" | "pension" | "insurance" | "foreign_currency_account" | "foreign_cash" | "gold_account" | "physical_gold" | "silver_account" | "physical_silver" | "real_estate" | "luxury_goods" | "vehicle" | "collectible" | "membership" | "gift_card" | "other_asset" | "loan_receivable" | "rental_deposit_asset" | "loan_payable" | "borrowed_money" | "rental_deposit_liability" | "other_liability" | null;
  institution: string | null;
  balance: string | null;
  quantity: string | null;
  memo: string | null;
  isPrivate?: boolean | null;
}

export interface AiActionDto {
  paymentDate?: string | null;
  assetDraft?: AiAssetDraftDto | null;
  categoryType?: "consumption" | "saving_investment" | null;
  defaultBudget?: string | null;
  inviteEmail?: string | null;
  field?: "name" | "memo" | "institution" | "day" | "amount" | "title" | "payer" | "paymentDate" | "status" | "paymentAssetId" | "fundingAssetId" | "lastFour" | "categoryId" | "cardId" | "cardPoints" | "assetId" | "isPrivate" | null;
  kind: "assetBalance" | "assetCreate" | "assetEdit" | "assetDelete" | "assetOrder" | "cardCreate" | "cardEdit" | "cardDelete" | "cardOrder" | "expenseEdit" | "expenseDelete" | "incomeEdit" | "incomeDelete" | "ruleEdit" | "ruleDelete" | "installmentPrepay" | "installmentDelete" | "receive" | "fundStatus" | "fundAdjustment" | "confirmTransactions" | "categoryCreate" | "categoryEdit" | "categoryDelete" | "categoryDisable" | "categoryRestore" | "categoryOrder" | "defaultBudget" | "monthlyBudget" | "carryover" | "ledgerEdit" | "taxToggle" | "ledgerDelete" | "ledgerLeave" | "ledgerDefault" | "themeChange" | "openProfile" | "invite" | "reinvite" | "memberRole" | "transferOwner" | "memberRemove" | "outsiderCreate" | "outsiderEdit" | "outsiderDelete" | "memberTax" | "outsiderTax" | "aiPersonal" | "aiShared" | "trial" | "planChange" | "planSchedule" | "planCancel" | "charge";
  targetId: string | null;
  month: string | null;
  value: string | null;
  mode: "set" | "add" | "subtract" | null;
  unit: string | null;
}

export interface AiActionReviewDto {
  paymentDate?: string | null;
  assetDraft?: AiAssetDraftDto | null;
  categoryType?: "consumption" | "saving_investment" | null;
  defaultBudget?: string | null;
  inviteEmail?: string | null;
  field?: "name" | "memo" | "institution" | "day" | "amount" | "title" | "payer" | "paymentDate" | "status" | "paymentAssetId" | "fundingAssetId" | "lastFour" | "categoryId" | "cardId" | "cardPoints" | "assetId" | "isPrivate" | null;
  kind: "assetBalance" | "assetCreate" | "assetEdit" | "assetDelete" | "assetOrder" | "cardCreate" | "cardEdit" | "cardDelete" | "cardOrder" | "expenseEdit" | "expenseDelete" | "incomeEdit" | "incomeDelete" | "ruleEdit" | "ruleDelete" | "installmentPrepay" | "installmentDelete" | "receive" | "fundStatus" | "fundAdjustment" | "confirmTransactions" | "categoryCreate" | "categoryEdit" | "categoryDelete" | "categoryDisable" | "categoryRestore" | "categoryOrder" | "defaultBudget" | "monthlyBudget" | "carryover" | "ledgerEdit" | "taxToggle" | "ledgerDelete" | "ledgerLeave" | "ledgerDefault" | "themeChange" | "openProfile" | "invite" | "reinvite" | "memberRole" | "transferOwner" | "memberRemove" | "outsiderCreate" | "outsiderEdit" | "outsiderDelete" | "memberTax" | "outsiderTax" | "aiPersonal" | "aiShared" | "trial" | "planChange" | "planSchedule" | "planCancel" | "charge";
  targetId: string | null;
  month: string | null;
  value: string | null;
  mode: "set" | "add" | "subtract" | null;
  unit: string | null;
  label: string;
  previousPaymentDate?: string | null;
  previousStatus?: "pending" | "received";
  payer?: string;
  netAmount?: string;
  reason?: string;
  before?: string;
  after?: string;
  version?: string;
  quantity?: boolean;
  ruleKind?: "income" | "expense";
}

export interface AiActionApplyRequestDto {
  actions: AiActionDto[];
}

export interface AiActionApplyItemResultDto {
  index: number;
  kind: "assetBalance" | "assetCreate" | "assetEdit" | "assetDelete" | "assetOrder" | "cardCreate" | "cardEdit" | "cardDelete" | "cardOrder" | "expenseEdit" | "expenseDelete" | "incomeEdit" | "incomeDelete" | "ruleEdit" | "ruleDelete" | "installmentPrepay" | "installmentDelete" | "receive" | "fundStatus" | "fundAdjustment" | "confirmTransactions" | "categoryCreate" | "categoryEdit" | "categoryDelete" | "categoryDisable" | "categoryRestore" | "categoryOrder" | "defaultBudget" | "monthlyBudget" | "carryover" | "ledgerEdit" | "taxToggle" | "ledgerDelete" | "ledgerLeave" | "ledgerDefault" | "themeChange" | "openProfile" | "invite" | "reinvite" | "memberRole" | "transferOwner" | "memberRemove" | "outsiderCreate" | "outsiderEdit" | "outsiderDelete" | "memberTax" | "outsiderTax" | "aiPersonal" | "aiShared" | "trial" | "planChange" | "planSchedule" | "planCancel" | "charge";
  ok: boolean;
  message?: string;
}

export interface AiActionApplyResponseDto {
  appliedCount: number;
  failedCount: number;
  results: AiActionApplyItemResultDto[];
}

export interface AiRulesDto {
  shared: string;
  personal: string;
  revision: string;
  maxLength: number;
}

export interface LedgerAdjustedAccountDto {
  id: string;
  balance: string;
  version: string;
}

export interface LedgerOkDto {
  ok: boolean;
  adjustedAccount?: LedgerAdjustedAccountDto;
}

export interface AiImportProgressDto {
  id: string;
  completed: number;
  total: number;
  status: "running" | "paused" | "failed" | "review";
}

export interface AiNavigationActionDto {
  path: "/settlement/monthly" | "/settlement/annual" | "/expenses" | "/expenses/fixed" | "/income" | "/income/budget" | "/income/fixed" | "/funds" | "/installments" | "/receivables" | "/assets" | "/settings/ledger" | "/settings/members" | "/settings/plan" | "/settings/cards" | "/settings/budget";
  label: string;
}

export interface AiRecoveryDto {
  memberName: string;
  amount: number;
  receivedAmount: number;
  counterpartyMemberId: string | null;
  depositAccountId: string | null;
}

export interface AiRecurringDraftDto {
  day: number | null;
  monthOffset: number;
  holidayAdjustment?: "none" | "previous_business_day" | "next_business_day";
}

export interface AiIncomeLineDto {
  templateCode?: string | null;
  itemType: "payment" | "deduction";
  label: string;
  amount: number;
  taxClass: "taxable" | "non_taxable" | null;
}

export interface AiExpenseSplitDto {
  categoryId: string | null;
  categoryName: string | null;
  amount: number;
  discount: number;
}

export interface AiDuplicateCandidateDto {
  budgetMonth?: string;
  cardDiscount?: number;
  id: string;
  date: string;
  title: string;
  amount: number;
  paymentMethodName: string | null;
  categoryName: string | null;
}

export interface AiExpenseTaxInfoDto {
  taxScope?: "worker" | "freelancer" | "business" | null;
  yearEndTaxType?: ExpenseYearEndTaxType | null;
  cashReceiptType?: "소득공제용" | "지출증빙용" | "미발급" | null;
  isBusinessExpense?: boolean | null;
  businessId?: string | null;
  proofType?: "세금계산서" | "계산서" | "신용·체크카드" | "현금영수증(지출증빙)" | "간이영수증·기타" | null;
  inputVatAmount?: number | null;
}

export interface AiDraftItemDto {
  userExcluded?: boolean;
  sourceRowId?: string | null;
  paymentOwnerName?: string | null;
  installmentRound?: number | null;
  installmentPrincipal?: number | null;
  installmentFee?: number | null;
  installmentKind?: "interest_free" | "interest" | null;
  recoveries?: AiRecoveryDto[];
  approvalTime?: string | null;
  incomeDetails?: Record<string, unknown>;
  recurring?: AiRecurringDraftDto;
  incomeItems?: AiIncomeLineDto[];
  recommendedCardIds?: string[];
  splits?: AiExpenseSplitDto[];
  reviewNote?: string;
  autoExcluded?: boolean;
  cardDiscount?: number | null;
  includeInCardPerformance?: boolean | null;
  discountPerformanceRule?: "approved_amount" | "actual_paid" | "excluded" | null;
  performanceReason?: string;
  hasPerformanceCondition?: boolean;
  cardPoints?: number | null;
  prepaidAmount?: number | null;
  prepaidReceiptType?: "소득공제용" | "지출증빙용" | "미발급" | null;
  prepaidReceiptAmount?: number | null;
  taxInfo?: AiExpenseTaxInfoDto | null;
  id: string;
  kind: "expense" | "income";
  date: string;
  title: string;
  amount: number | null;
  categoryId: string | null;
  categoryName: string | null;
  cardId: string | null;
  assetId: string | null;
  paymentMethodName: string | null;
  memberId: string | null;
  memberName: string | null;
  memo: string | null;
  status: "needs_preparation" | "pending" | "paid" | "received";
  incomeType: "employment" | "business" | "interest" | "dividend" | "pension" | "other_income" | "retirement" | "asset_disposal" | "other_receipt" | null;
  payer: string | null;
  installmentMonths: number | null;
  missingFields: string[];
  duplicateCandidates?: AiDuplicateCandidateDto[];
}

export interface AiChatResponseDto {
  importJob?: AiImportProgressDto;
  needsInput?: boolean;
  actions?: AiActionReviewDto[];
  reply: string;
  navigation: AiNavigationActionDto | null;
  createMonth?: string;
  drafts?: AiDraftItemDto[] | null;
  creditsUsed: number;
  remainingCredits: number;
}

/** POST /ledgers/{ledgerId}/ai/actions/review — path params */
export interface ReviewAiActionParams {
  ledgerId: string;
}

/** POST /ledgers/{ledgerId}/ai/actions/apply — path params */
export interface ApplyAiActionsParams {
  ledgerId: string;
}

/** GET /ledgers/{ledgerId}/ai/rules — path params */
export interface GetAiRulesParams {
  ledgerId: string;
}

/** PATCH /ledgers/{ledgerId}/ai/rules — path params */
export interface UpdateAiRulesParams {
  ledgerId: string;
}

/** PATCH /ledgers/{ledgerId}/ai/rules — request body */
export interface UpdateAiRulesRequest {
  shared?: string;
  personal: string;
  revision: string;
}

/** POST /ledgers/{ledgerId}/ai/chat — path params */
export interface ChatWithAiAssistantParams {
  ledgerId: string;
}

/** POST /ledgers/{ledgerId}/ai/chat — request body */
export interface ChatWithAiAssistantRequest {
  messages: ({
    role: "user" | "assistant";
    content: string;
  })[];
  entrySource?: "expense" | "income" | "fixed-expense" | "fixed-income" | "asset";
  currentPath?: string;
  clientRequestId?: string;
}

/** POST /ledgers/{ledgerId}/ai/chat-with-files — path params */
export interface ChatWithAiAssistantFilesParams {
  ledgerId: string;
}

/** POST /ledgers/{ledgerId}/ai/imports/{id} — path params */
export interface ResumeAiImportParams {
  ledgerId: string;
  id: string;
}

/** POST /ledgers/{ledgerId}/ai/imports/{id} — request body */
export interface ResumeAiImportRequest {
  retry?: boolean;
  answer?: string;
}
