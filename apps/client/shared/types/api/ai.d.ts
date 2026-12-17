/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */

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

export interface AiNavigationActionDto {
  path: "/settlement/monthly" | "/settlement/annual" | "/expenses" | "/income" | "/funds" | "/installments" | "/receivables" | "/assets" | "/settings/ledger" | "/settings/assets" | "/settings/budget" | "/settings/fixed";
  label: string;
}

export interface AiRecurringDraftDto {
  day: number | null;
  startMonth: string | null;
  monthOffset: number;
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

export interface AiDraftItemDto {
  incomeDetails?: Record<string, unknown>;
  recurring?: AiRecurringDraftDto;
  incomeItems?: AiIncomeLineDto[];
  recommendedCardIds?: string[];
  splits?: AiExpenseSplitDto[];
  reviewNote?: string;
  autoExcluded?: boolean;
  cardDiscount?: number | null;
  includeInCardPerformance?: boolean | null;
  performanceReason?: string;
  hasPerformanceCondition?: boolean;
  cardPoints?: number | null;
  prepaidAmount?: number | null;
  prepaidReceiptType?: "소득공제용" | "지출증빙용" | "미발급" | null;
  prepaidReceiptAmount?: number | null;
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
  reply: string;
  navigation: AiNavigationActionDto | null;
  createMonth?: string;
  drafts?: AiDraftItemDto[] | null;
  creditsUsed: number;
  remainingCredits: number;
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
}

/** POST /ledgers/{ledgerId}/ai/chat-with-files — path params */
export interface ChatWithAiAssistantFilesParams {
  ledgerId: string;
}
