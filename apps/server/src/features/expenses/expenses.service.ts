import { createHmac, randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { getKstDateParts, getKstYearMonth, type CardDiscountPerformanceRule, type ExpensePaymentStatusCode, type ExpenseSourceKind, type InstallmentKindCode } from '@repo/domain';
import { and, asc, desc, eq, exists, inArray, isNull, ne, or } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { aggregateBalanceReflections } from '../../infra/database/balance-reflections';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assetEvents,
  assets,
  auditEvents,
  cardConditions,
  cardPerformanceRules,
  cards,
  categories,
  expenseOccurrences,
  expenseSplits,
  expenses,
  fundAdjustments,
  fundTransitions,
  installments,
  ledgerMembers,
  ledgers,
  operations,
  receivableReceipts,
  receivables,
  recurringRules
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { SettlementTotalsService } from '../settlement/settlement-totals.service';

import { computeRoundPerformanceAmount, hasCardPerformanceCondition, PAYMENT_ACCOUNT_SUBTYPES, resolvePaymentMethod, type ResolvedPaymentMethod } from './expense-payment';
import { decodePrepaidDetails, encodePrepaidDetails } from './expense-prepaid';
import type {
  CreateExpenseInput,
  DeleteExpenseQueryInput,
  ExpenseAccountOptionDto,
  ExpenseAdjustedAccountDto,
  ExpenseAdjustmentReflectionInput,
  ExpenseBalanceReflectionInput,
  ExpenseCardOptionDto,
  ExpenseCategoryOptionDto,
  ExpenseDeleteResponseDto,
  ExpenseMemberOptionDto,
  ExpenseMemberTaxProfileDto,
  ExpenseMutationResponseDto,
  ExpenseOccurrenceRecordDto,
  ExpenseRecoveryDto,
  ExpenseRecoveryInput,
  ExpenseSplitDto,
  ExpenseSplitInput,
  ExpenseTaxFactsDto,
  ExpensesMonthlyResponseDto,
  ExpensesQueryInput,
  UpdateExpenseInput
} from './expenses.dto';
import { computePriorInstallmentPrincipal, distributeEqualShares, remainingRoundPrincipals } from './installment.calculator';

const toMonthDate = (yearMonth: string): string => `${yearMonth}-01`;
const fromMonthDate = (monthDate: string): string => monthDate.slice(0, 7);

const addMonthsToMonthDate = (monthDate: string, delta: number): string => {
  const year = Number(monthDate.slice(0, 4));
  const month = Number(monthDate.slice(5, 7));
  const zeroBased = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(zeroBased / 12);
  const nextMonth = (((zeroBased % 12) + 12) % 12) + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;
};

const parseIntAmount = (raw: string | null | undefined): number => {
  if (!raw) return 0;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : 0;
};

const parseJsonSafe = <T>(raw: string | null | undefined): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

/** 회수 대상 합계를 각 분류 분할 항목의 순부담액 비율로 정수 배분한다. */
const allocateReceivableShares = (splits: readonly { netAmount: number }[], recoveryTotal: number): number[] => {
  if (!splits.length) return [];
  const safeRecovery = Math.max(0, Math.trunc(recoveryTotal));
  if (safeRecovery === 0) return splits.map(() => 0);

  const weights = splits.map((split) => Math.max(0, split.netAmount));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (totalWeight <= 0) {
    return splits.map((_, index) => (index === splits.length - 1 ? safeRecovery : 0));
  }

  let allocated = 0;
  return weights.map((weight, index) => {
    if (index === weights.length - 1) return Math.max(0, safeRecovery - allocated);
    const share = Math.floor((safeRecovery * weight) / totalWeight);
    allocated += share;
    return share;
  });
};

type DbTransaction = Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0];

@Injectable()
export class ExpensesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService,
    private readonly settlementTotals: SettlementTotalsService
  ) {}

  async getMonthlyExpenses(auth: AuthenticatedRequest['authenticated'], ledgerId: string, query: ExpensesQueryInput, secret: string): Promise<ExpensesMonthlyResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const kstNow = getKstYearMonth();
      const year = query.year ?? kstNow.year;
      const month = query.month ?? kstNow.month;
      const targetMonthDate = `${year}-${String(month).padStart(2, '0')}-01`;

      const decrypt = (cipher: Buffer | null | undefined, table: string, rowId: string, field: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`) : null;

      const [[ledgerRow], memberRows, categoryRows, cardRows, assetRows, occurrenceJoinRows, activeInstallmentRows] = await Promise.all([
        this.db.orm.select({ taxRecordingEnabled: ledgers.taxRecordingEnabled }).from(ledgers).where(eq(ledgers.id, ledgerId)).limit(1),
        this.db.orm
          .select({ id: ledgerMembers.id, taxProfileCipher: ledgerMembers.taxProfileCipher })
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), isNull(ledgerMembers.hiddenAt)))
          .orderBy(asc(ledgerMembers.createdAt)),
        this.db.orm
          .select({
            id: categories.id,
            name: categories.name,
            iconKey: categories.iconKey,
            color: categories.color,
            categoryType: categories.categoryType,
            status: categories.status,
            sortOrder: categories.sortOrder
          })
          .from(categories)
          .where(eq(categories.ledgerId, ledgerId))
          .orderBy(asc(categories.sortOrder), asc(categories.createdAt)),
        this.db.orm
          .select()
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted')))
          .orderBy(asc(cards.sortOrder), asc(cards.createdAt)),
        this.db.orm
          .select({
            id: assets.id,
            nameCipher: assets.nameCipher,
            ownerMemberId: assets.ownerMemberId,
            kind: assets.kind,
            subtype: assets.subtype,
            valuationMode: assets.valuationMode,
            status: assets.status
          })
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted'), or(eq(assets.isPrivate, false), eq(assets.ownerMemberId, access.memberId))))
          .orderBy(asc(assets.sortOrder), asc(assets.createdAt)),
        this.db.orm
          .select({ occurrence: expenseOccurrences, expense: expenses })
          .from(expenseOccurrences)
          .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
          .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.budgetMonth, targetMonthDate), isNull(expenseOccurrences.deletedAt), isNull(expenses.deletedAt)))
          .orderBy(desc(expenses.transactionDate), desc(expenseOccurrences.createdAt)),
        this.db.orm
          .select({ id: installments.id })
          .from(installments)
          .innerJoin(expenses, and(eq(expenses.ledgerId, installments.ledgerId), eq(expenses.id, installments.expenseId)))
          .where(
            and(
              eq(installments.ledgerId, ledgerId),
              ne(installments.status, 'early_paid'),
              isNull(expenses.deletedAt),
              exists(
                this.db.orm
                  .select({ id: expenseOccurrences.id })
                  .from(expenseOccurrences)
                  .where(
                    and(
                      eq(expenseOccurrences.ledgerId, ledgerId),
                      eq(expenseOccurrences.expenseId, installments.expenseId),
                      isNull(expenseOccurrences.deletedAt),
                      ne(expenseOccurrences.status, 'paid')
                    )
                  )
              )
            )
          )
      ]);

      const conditionIds = Array.from(new Set(cardRows.map((card) => card.conditionId)));
      const [conditionRows, ruleRows] = conditionIds.length
        ? await Promise.all([
            this.db.orm.select().from(cardConditions).where(inArray(cardConditions.id, conditionIds)),
            this.db.orm
              .select({ conditionId: cardPerformanceRules.conditionId, periodType: cardPerformanceRules.periodType })
              .from(cardPerformanceRules)
              .where(inArray(cardPerformanceRules.conditionId, conditionIds))
          ])
        : [[], []];
      const conditionById = new Map(conditionRows.map((condition) => [condition.id, condition]));
      const conditionIdsWithRules = new Set(ruleRows.filter((rule) => rule.periodType !== 'none').map((rule) => rule.conditionId));
      const conditionIdsWithNoPerformanceRule = new Set(ruleRows.filter((rule) => rule.periodType === 'none').map((rule) => rule.conditionId));

      const occurrenceIds = occurrenceJoinRows.map((row) => row.occurrence.id);
      const expenseIds = Array.from(new Set(occurrenceJoinRows.map((row) => row.expense.id)));

      const [splitRows, receivableRows, installmentRows, allExpenseOccurrenceRows] = await Promise.all([
        occurrenceIds.length
          ? this.db.orm
              .select()
              .from(expenseSplits)
              .where(and(eq(expenseSplits.ledgerId, ledgerId), inArray(expenseSplits.occurrenceId, occurrenceIds)))
              .orderBy(asc(expenseSplits.sortOrder))
          : [],
        occurrenceIds.length
          ? this.db.orm
              .select()
              .from(receivables)
              .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, occurrenceIds), eq(receivables.state, 'active')))
              .orderBy(asc(receivables.createdAt))
          : [],
        expenseIds.length
          ? this.db.orm
              .select()
              .from(installments)
              .where(and(eq(installments.ledgerId, ledgerId), inArray(installments.expenseId, expenseIds)))
          : [],
        expenseIds.length
          ? this.db.orm
              .select({
                id: expenseOccurrences.id,
                expenseId: expenseOccurrences.expenseId,
                installmentNo: expenseOccurrences.installmentNo,
                status: expenseOccurrences.status,
                principalCipher: expenseOccurrences.principalCipher
              })
              .from(expenseOccurrences)
              .where(and(eq(expenseOccurrences.ledgerId, ledgerId), inArray(expenseOccurrences.expenseId, expenseIds), isNull(expenseOccurrences.deletedAt)))
          : []
      ]);

      const receivableIds = receivableRows.map((row) => row.id);
      const receiptRows = receivableIds.length
        ? await this.db.orm
            .select()
            .from(receivableReceipts)
            .where(and(eq(receivableReceipts.ledgerId, ledgerId), inArray(receivableReceipts.receivableId, receivableIds)))
            .orderBy(asc(receivableReceipts.createdAt))
        : [];

      const receiptsByReceivableId = new Map<string, { receivedAmount: number; depositAccountId: string | null }>();
      for (const receipt of receiptRows) {
        const amount = parseIntAmount(decrypt(receipt.amountCipher, 'receivable_receipts', receipt.id, 'amount'));
        const prev = receiptsByReceivableId.get(receipt.receivableId) ?? { receivedAmount: 0, depositAccountId: null };
        receiptsByReceivableId.set(receipt.receivableId, {
          receivedAmount: prev.receivedAmount + amount,
          depositAccountId: receipt.toAssetId ?? prev.depositAccountId
        });
      }

      const splitsByOccurrenceId = new Map<string, ExpenseSplitDto[]>();
      const referencedCategoryIds = new Set<string>();
      for (const split of splitRows) {
        referencedCategoryIds.add(split.categoryId);
        const taxFacts = parseJsonSafe<ExpenseTaxFactsDto>(decrypt(split.taxFactsCipher, 'expense_splits', split.id, 'tax_facts'));
        const mapped: ExpenseSplitDto = {
          id: split.id,
          categoryId: split.categoryId,
          grossAmount: decrypt(split.grossCipher, 'expense_splits', split.id, 'gross') ?? '0',
          discountAmount: decrypt(split.discountCipher, 'expense_splits', split.id, 'discount') ?? '0',
          feeAmount: decrypt(split.feeCipher, 'expense_splits', split.id, 'fee') ?? '0',
          receivableShare: decrypt(split.receivableShareCipher, 'expense_splits', split.id, 'receivable_share') ?? '0',
          taxFacts
        };
        const bucket = splitsByOccurrenceId.get(split.occurrenceId) ?? [];
        bucket.push(mapped);
        splitsByOccurrenceId.set(split.occurrenceId, bucket);
      }

      const recoveriesByOccurrenceId = new Map<string, ExpenseRecoveryDto[]>();
      for (const rec of receivableRows) {
        const receiptInfo = receiptsByReceivableId.get(rec.id) ?? { receivedAmount: 0, depositAccountId: null };
        const mapped: ExpenseRecoveryDto = {
          id: rec.id,
          counterpartyMemberId: rec.counterpartyMemberId,
          counterpartyName: decrypt(rec.counterpartyNameCipher, 'receivables', rec.id, 'counterparty_name'),
          targetAmount: decrypt(rec.targetCipher, 'receivables', rec.id, 'target') ?? '0',
          receivedAmount: String(Math.max(0, receiptInfo.receivedAmount)),
          depositAccountId: receiptInfo.depositAccountId ?? rec.sourceAssetId ?? null,
          version: rec.version.toString()
        };
        const bucket = recoveriesByOccurrenceId.get(rec.occurrenceId) ?? [];
        bucket.push(mapped);
        recoveriesByOccurrenceId.set(rec.occurrenceId, bucket);
      }

      const installmentByExpenseId = new Map(installmentRows.map((row) => [row.expenseId, row]));
      const siblingOccurrencesByExpenseId = new Map<string, Array<{ id: string; installmentNo: number | null; status: string; principal: number }>>();
      for (const row of allExpenseOccurrenceRows) {
        const principal = parseIntAmount(decrypt(row.principalCipher, 'expense_occurrences', row.id, 'principal'));
        const bucket = siblingOccurrencesByExpenseId.get(row.expenseId) ?? [];
        bucket.push({ id: row.id, installmentNo: row.installmentNo, status: row.status, principal });
        siblingOccurrencesByExpenseId.set(row.expenseId, bucket);
      }

      const referencedCardIds = new Set<string>();
      const referencedAssetIds = new Set<string>();
      const expenseRecords: ExpenseOccurrenceRecordDto[] = occurrenceJoinRows.map(({ occurrence, expense }) => {
        if (expense.cardId) referencedCardIds.add(expense.cardId);
        if (expense.assetId) referencedAssetIds.add(expense.assetId);
        referencedAssetIds.add(occurrence.paymentAssetId);
        if (occurrence.fundingAssetId) referencedAssetIds.add(occurrence.fundingAssetId);

        const inst = installmentByExpenseId.get(expense.id);
        const siblings = siblingOccurrencesByExpenseId.get(expense.id) ?? [];
        const currentNo = occurrence.installmentNo;
        const approvedAmountStr = decrypt(expense.approvedAmountCipher, 'expenses', expense.id, 'approved_amount') ?? '0';
        const discountAmountStr = decrypt(expense.discountAmountCipher, 'expenses', expense.id, 'discount_amount') ?? '0';
        const actualPaid = Math.max(0, parseIntAmount(approvedAmountStr) - parseIntAmount(discountAmountStr));
        const priorPrincipal = inst && inst.initialNo > 1 ? computePriorInstallmentPrincipal(actualPaid, inst.totalCount, inst.initialNo) : 0;
        const lockedSiblings = siblings.filter((sib) => sib.id !== occurrence.id && (sib.installmentNo === null || sib.status !== 'needs_preparation'));
        const fixedPrincipalSum =
          currentNo !== null
            ? priorPrincipal +
              siblings.filter((sib) => (sib.installmentNo ?? 0) < currentNo || (sib.id !== occurrence.id && sib.status !== 'needs_preparation')).reduce((sum, sib) => sum + sib.principal, 0)
            : 0;
        const remainingEditableCount =
          currentNo !== null && inst ? Math.max(1, siblings.filter((sib) => (sib.installmentNo ?? 0) >= currentNo && (sib.id === occurrence.id || sib.status === 'needs_preparation')).length) : 1;

        return {
          id: occurrence.id,
          expenseId: expense.id,
          version: occurrence.version.toString(),
          expenseVersion: expense.version.toString(),
          transactionDate: expense.transactionDate,
          budgetMonth: fromMonthDate(occurrence.budgetMonth),
          scheduledOn: occurrence.scheduledOn,
          merchant: decrypt(expense.merchantCipher, 'expenses', expense.id, 'merchant') ?? '',
          memo: decrypt(expense.memoCipher, 'expenses', expense.id, 'memo'),
          approvedAmount: approvedAmountStr,
          cardDiscount: discountAmountStr,
          discountPerformanceRule: expense.discountPerformanceRule as CardDiscountPerformanceRule | null,
          ...decodePrepaidDetails(decrypt(expense.prepaidDetailsCipher, 'expenses', expense.id, 'prepaid_details')),
          cardPoints:
            occurrence.cardPointsCipher != null
              ? decrypt(occurrence.cardPointsCipher, 'expense_occurrences', occurrence.id, 'card_points')
              : occurrence.installmentNo === null || occurrence.installmentNo === 1
                ? decrypt(expense.cardPointsCipher, 'expenses', expense.id, 'card_points')
                : null,
          cardId: expense.cardId,
          assetId: expense.assetId,
          ownerMemberId: expense.ownerMemberId,
          userMemberId: expense.userMemberId,
          paymentAssetId: occurrence.paymentAssetId,
          fundingAssetId: occurrence.fundingAssetId,
          status: occurrence.status as ExpensePaymentStatusCode,
          sourceKind: expense.sourceKind as ExpenseSourceKind,
          sourceRuleId: occurrence.sourceRuleId,
          installmentNo: occurrence.installmentNo,
          installmentTotalCount: inst?.totalCount ?? null,
          installmentKind: (inst?.kind as InstallmentKindCode | undefined) ?? null,
          installmentInitialNo: inst?.initialNo ?? null,
          installmentPrincipal: decrypt(occurrence.principalCipher, 'expense_occurrences', occurrence.id, 'principal') ?? '0',
          installmentFee: decrypt(occurrence.feeCipher, 'expense_occurrences', occurrence.id, 'fee') ?? '0',
          payableAmount: decrypt(occurrence.payableCipher, 'expense_occurrences', occurrence.id, 'payable') ?? '0',
          installmentFixedPrincipalSum: String(fixedPrincipalSum),
          installmentRemainingEditableCount: remainingEditableCount,
          hasLockedSiblingRounds: lockedSiblings.length > 0,
          performanceState: occurrence.performanceState,
          splits: splitsByOccurrenceId.get(occurrence.id) ?? [],
          recoveries: recoveriesByOccurrenceId.get(occurrence.id) ?? []
        };
      });

      const members: ExpenseMemberOptionDto[] = memberRows.map((row) => {
        const rawTaxProfile = parseJsonSafe<{
          taxStatus?: string;
          isWorker?: boolean;
          isBusiness?: boolean;
          isFreelancer?: boolean;
          businesses?: ExpenseMemberTaxProfileDto['businesses'];
        }>(decrypt(row.taxProfileCipher, 'ledger_members', row.id, 'tax_profile'));
        const businesses = Array.isArray(rawTaxProfile?.businesses) ? rawTaxProfile.businesses : [];
        const hasActiveBusiness = businesses.some((business) => business.active);
        const isWorker = rawTaxProfile?.taxStatus === '근로자' || (rawTaxProfile?.taxStatus === '근로자의 부양가족' && !hasActiveBusiness) || Boolean(rawTaxProfile?.isWorker);
        const isBusiness = hasActiveBusiness || Boolean(rawTaxProfile?.isBusiness);
        const isFreelancer = Boolean(rawTaxProfile?.isFreelancer);
        return {
          id: row.id,
          taxProfile: rawTaxProfile
            ? {
                isWorker,
                isBusiness,
                isFreelancer,
                businesses
              }
            : null
        };
      });

      const categoryOptions: ExpenseCategoryOptionDto[] = categoryRows
        .filter((row) => row.status === 'active' || referencedCategoryIds.has(row.id))
        .map((row) => ({
          id: row.id,
          name: row.name,
          iconKey: row.iconKey,
          color: row.color,
          status: row.status,
          isSavings: row.categoryType === 'saving_investment'
        }));

      const cardOptions: ExpenseCardOptionDto[] = cardRows
        .filter((row) => row.status === 'active' || referencedCardIds.has(row.id))
        .map((row) => {
          const cond = conditionById.get(row.conditionId);
          const hasRules = conditionIdsWithRules.has(row.conditionId);
          const hasNoPerformanceRule = conditionIdsWithNoPerformanceRule.has(row.conditionId);
          const performanceRuleConfirmed = Boolean(
            cond && (hasRules || hasNoPerformanceRule || cond.performancePeriod === 'none' || cond.performancePeriod === 'month' || cond.performancePeriod === 'quarter')
          );
          return {
            id: row.id,
            displayName: decrypt(row.displayNameCipher, 'cards', row.id, 'display_name') ?? '',
            lastFour: decrypt(row.lastFourCipher, 'cards', row.id, 'last_four') ?? '',
            issuer: decrypt(row.issuerCipher, 'cards', row.id, 'issuer') ?? '',
            plateColor: row.plateColor ?? null,
            plateOrientation: row.plateOrientation === 'horizontal' ? 'horizontal' : 'vertical',
            cardType: row.cardType === 'debit' ? 'debit' : 'credit',
            ownerMemberId: row.ownerMemberId,
            paymentAssetId: row.paymentAssetId,
            fundingAssetId: row.fundingAssetId,
            status: row.status,
            installmentRule: cond?.installmentRule ?? 'first_month_total',
            performanceRuleConfirmed,
            hasPerformanceCondition: hasCardPerformanceCondition(
              cond,
              ruleRows.filter((rule) => rule.conditionId === row.conditionId).map((rule) => rule.periodType)
            ),
            exclusionText: cond?.exclusionText ?? null
          };
        });

      const accountOptions: ExpenseAccountOptionDto[] = assetRows
        .filter((row) => (PAYMENT_ACCOUNT_SUBTYPES.has(row.subtype) && row.status === 'active') || referencedAssetIds.has(row.id))
        .map((row) => ({
          id: row.id,
          name: decrypt(row.nameCipher, 'assets', row.id, 'name') ?? '',
          ownerMemberId: row.ownerMemberId,
          kind: row.kind,
          subtype: row.subtype,
          valuationMode: row.valuationMode,
          status: row.status
        }));

      return {
        ledgerId,
        year,
        month,
        role: access.role as 'owner' | 'admin' | 'member' | null,
        myMemberId: access.memberId,
        taxRecordingEnabled: Boolean(ledgerRow?.taxRecordingEnabled),
        activeInstallmentCount: activeInstallmentRows.length,
        categories: categoryOptions,
        members,
        cards: cardOptions,
        accounts: accountOptions,
        expenses: expenseRecords
      };
    } finally {
      key.fill(0);
    }
  }

  async createExpense(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: CreateExpenseInput, secret: string): Promise<ExpenseMutationResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const method = await resolvePaymentMethod(this.db.orm, ledgerId, input.cardId ?? null, input.assetId ?? null);

      if (input.sourceRuleId) {
        const [rule] = await this.db.orm
          .select({ id: recurringRules.id, kind: recurringRules.kind, status: recurringRules.status })
          .from(recurringRules)
          .where(and(eq(recurringRules.ledgerId, ledgerId), eq(recurringRules.id, input.sourceRuleId)))
          .limit(1);
        if (!rule || rule.kind !== 'expense' || rule.status !== 'active') {
          throw new ConflictException('고정 지출 설정이 변경되었어요. 목록을 새로고침해 주세요.');
        }
      }

      await this.assertValidExpenseInput(ledgerId, input, method, undefined, undefined, access.memberId);

      const data = this.prepareExpense(ledgerId, access.memberId, key, nameVersion, input, method);
      const { primaryOccurrenceId, expenseId, now, affectedMonthDates } = data;
      const result = await this.db.orm.transaction(async (tx) => {
        await this.insertExpenses(tx, [data]);
        let operationId: string | null = null;
        if (input.recoveries.some((rec) => parseIntAmount(rec.receivedAmount) > 0) || (input.balanceReflections?.length ?? 0) > 0 || (input.adjustmentReflections?.length ?? 0) > 0) {
          operationId = await this.createOperation(tx, key, ledgerId, access.memberId, 'expense_created', input, now);
        }

        if (input.recoveries.length > 0) {
          await this.insertRecoveries(tx, key, nameVersion, ledgerId, primaryOccurrenceId, input.recoveries, operationId, now);
        }

        const adjustedAccounts = await this.applyBalanceReflections(tx, key, nameVersion, ledgerId, access.memberId, access.role, input.balanceReflections ?? [], operationId, 'expense_created', now);
        await this.applyAdjustmentReflections(tx, key, nameVersion, ledgerId, access.memberId, operationId, input.adjustmentReflections ?? [], now);

        await tx.insert(auditEvents).values({ ...data.audit, operationId });
        await this.settlementTotals.markExpenseMonthsDirty(tx, ledgerId, affectedMonthDates);
        return { occurrenceId: primaryOccurrenceId, expenseId, version: '1', adjustedAccounts };
      });

      return { ok: true, ...result };
    } finally {
      key.fill(0);
    }
  }

  /** 단건 등록과 카드 파일 일괄 등록에 동일한 금액·할부·암호화 규칙을 적용한다. */
  private prepareExpense(ledgerId: string, actorMemberId: string, key: Buffer, nameVersion: number, input: CreateExpenseInput, method: ResolvedPaymentMethod) {
    const now = new Date();
    const expenseId = randomUUID();
    const isCard = method.kind === 'card';
    const approved = parseIntAmount(input.approvedAmount);
    const discount = isCard ? parseIntAmount(input.cardDiscount) : 0;
    const actualPaid = approved - discount;
    const points = isCard && input.cardPoints !== undefined && input.cardPoints !== null ? parseIntAmount(input.cardPoints) : null;
    const isInstallment = input.paymentPlan === 'installment';
    const totalMonths = isInstallment ? (input.installmentMonths ?? 3) : 1;
    const initialRound = isInstallment ? (input.installmentRound ?? 1) : 1;
    const baseMonthDate = isInstallment ? addMonthsToMonthDate(input.transactionDate, initialRound - 1) : toMonthDate(input.budgetMonth);
    const installmentKind: InstallmentKindCode = input.installmentKind ?? 'interest_free';
    const firstRoundPrincipal = isInstallment ? parseIntAmount(input.installmentPrincipal) : actualPaid;
    const firstRoundFee = isInstallment && installmentKind === 'interest_bearing' ? parseIntAmount(input.installmentFee) : 0;
    const fundingAssetId = input.fundingAssetId ?? method.defaultFundingAssetId;
    const enc = (table: string, rowId: string, field: string, value: string | null) =>
      value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

    const expense: typeof expenses.$inferInsert = {
      id: expenseId,
      ledgerId,
      cardId: method.cardId,
      assetId: method.assetId,
      ownerMemberId: method.ownerMemberId,
      userMemberId: input.userMemberId,
      transactionDate: input.transactionDate,
      merchantCipher: enc('expenses', expenseId, 'merchant', input.merchant.trim())!,
      descriptionCipher: null,
      memoCipher: enc('expenses', expenseId, 'memo', input.memo?.trim() ? input.memo.trim() : null),
      approvedAmountCipher: enc('expenses', expenseId, 'approved_amount', String(approved))!,
      discountAmountCipher: enc('expenses', expenseId, 'discount_amount', String(discount))!,
      discountPerformanceRule: isCard && discount > 0 ? (input.discountPerformanceRule ?? null) : null,
      originalCurrency: null,
      originalAmountCipher: null,
      sourceKind: input.sourceKind ?? 'manual',
      conditionId: method.kind === 'card' ? method.conditionId : null,
      version: BigInt(1),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      prepaidDetailsCipher: enc('expenses', expenseId, 'prepaid_details', encodePrepaidDetails(input)),
      cardPointsCipher: null
    };
    const plans: (typeof installments.$inferInsert)[] = [];
    const occurrences: (typeof expenseOccurrences.$inferInsert)[] = [];
    const splits: (typeof expenseSplits.$inferInsert)[] = [];
    if (isInstallment) {
      plans.push({
        id: randomUUID(),
        ledgerId,
        expenseId,
        totalCount: totalMonths,
        initialNo: initialRound,
        kind: installmentKind,
        status: input.status === 'paid' && initialRound === totalMonths ? 'completed' : 'active',
        completedAt: input.status === 'paid' && initialRound === totalMonths ? now : null,
        createdAt: now,
        updatedAt: now
      });
    }

    const affectedMonthDates: string[] = [];
    let primaryOccurrenceId = '';

    const priorPrincipal = isInstallment ? computePriorInstallmentPrincipal(actualPaid, totalMonths, initialRound) : 0;
    const expectedLastBalance = Math.max(0, actualPaid - priorPrincipal);
    const remainingRoundCount = isInstallment ? Math.max(0, totalMonths - initialRound) : 0;
    if (isInstallment && remainingRoundCount === 0 && firstRoundPrincipal !== expectedLastBalance) {
      throw new BadRequestException('남은 할부 회차가 없어 이번 회차 납부원금은 남은 원금 잔액과 일치해야 해요.');
    }
    const remainingPrincipalBalance = Math.max(0, expectedLastBalance - firstRoundPrincipal);
    const subsequentPrincipals = distributeEqualShares(remainingPrincipalBalance, remainingRoundCount);
    const firstRecoveryTotal = input.recoveries.reduce((sum, rec) => sum + parseIntAmount(rec.targetAmount), 0);

    const roundConfigs = isInstallment
      ? [
          { roundNo: initialRound, monthOffset: 0, principal: firstRoundPrincipal, fee: firstRoundFee, status: input.status, isFirst: true },
          ...subsequentPrincipals.map((principal, index) => ({
            roundNo: initialRound + 1 + index,
            monthOffset: 1 + index,
            principal,
            fee: 0,
            status: 'needs_preparation' as ExpensePaymentStatusCode,
            isFirst: false
          }))
        ]
      : [{ roundNo: null as number | null, monthOffset: 0, principal: actualPaid, fee: 0, status: input.status, isFirst: true }];

    for (const roundCfg of roundConfigs) {
      const occId = randomUUID();
      if (roundCfg.isFirst) primaryOccurrenceId = occId;
      const budgetMonth = addMonthsToMonthDate(baseMonthDate, roundCfg.monthOffset);
      affectedMonthDates.push(budgetMonth);
      const payable = roundCfg.principal + roundCfg.fee;

      const perf = isCard
        ? computeRoundPerformanceAmount({
            includeInCardPerformance: input.includeInCardPerformance && method.hasPerformanceCondition,
            performanceRuleConfirmed: method.performanceRuleConfirmed,
            discountPerformanceRule: input.discountPerformanceRule ?? null,
            installmentRule: method.installmentRule,
            isInstallment,
            installmentNo: roundCfg.roundNo ?? 1,
            installmentCount: totalMonths,
            installmentPrincipal: roundCfg.principal,
            approvedAmount: approved,
            discountAmount: discount,
            payableAmount: payable
          })
        : { performanceState: null, performanceAmount: null };

      occurrences.push({
        id: occId,
        ledgerId,
        expenseId,
        budgetMonth,
        scheduledOn: (roundCfg.roundNo ?? 1) === 1 ? input.transactionDate : budgetMonth,
        installmentNo: roundCfg.roundNo,
        status: roundCfg.status,
        fundingAssetId,
        paymentAssetId: method.paymentAssetId,
        principalCipher: enc('expense_occurrences', occId, 'principal', String(roundCfg.principal))!,
        feeCipher: enc('expense_occurrences', occId, 'fee', String(roundCfg.fee))!,
        payableCipher: enc('expense_occurrences', occId, 'payable', String(payable))!,
        sourceRuleId: roundCfg.isFirst ? (input.sourceRuleId ?? null) : null,
        generation: null,
        version: BigInt(1),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        performanceState: perf.performanceState,
        performanceAmountCipher: perf.performanceAmount !== null ? enc('expense_occurrences', occId, 'performance_amount', String(perf.performanceAmount)) : null,
        cardPointsCipher: roundCfg.isFirst && points !== null ? enc('expense_occurrences', occId, 'card_points', String(points)) : null
      });

      const splitRowsToInsert: ExpenseSplitInput[] = roundCfg.isFirst ? input.splits : this.scaleSplitsForInstallmentRound(input.splits, roundCfg.principal);
      splits.push(...this.splitRows(key, nameVersion, ledgerId, occId, splitRowsToInsert, roundCfg.isFirst ? firstRecoveryTotal : 0));
    }

    const auditId = randomUUID();
    const audit: typeof auditEvents.$inferInsert = {
      id: auditId,
      ledgerId,
      actorMemberId,

      entityType: 'expense',
      entityId: expenseId,
      action: 'created',
      afterCipher: enc('audit_events', auditId, 'after', JSON.stringify({ expenseId, occurrenceId: primaryOccurrenceId, budgetMonth: fromMonthDate(baseMonthDate) })),
      occurredAt: now,
      actorKind: 'member'
    };

    return { expenseId, primaryOccurrenceId, now, affectedMonthDates, expense, plans, occurrences, splits, audit };
  }

  private async insertExpenses(tx: DbTransaction, rows: ReturnType<ExpensesService['prepareExpense']>[]) {
    await tx.insert(expenses).values(rows.map((row) => row.expense));
    const plans = rows.flatMap((row) => row.plans);
    if (plans.length) await tx.insert(installments).values(plans);
    await tx.insert(expenseOccurrences).values(rows.flatMap((row) => row.occurrences));
    const splits = rows.flatMap((row) => row.splits);
    for (let i = 0; i < splits.length; i += 500) await tx.insert(expenseSplits).values(splits.slice(i, i + 500));
  }

  /** 검토한 지출 묶음을 원자적으로 기록한다. 이미 저장된 초안은 동일한 요청에 한해서만 건너뛴다. */
  async importExpenses(auth: AuthenticatedRequest['authenticated'], ledgerId: string, items: { id: string; input: CreateExpenseInput }[], secret: string) {
    const { row, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const methods = new Map<string, ResolvedPaymentMethod>();
      const now = new Date();
      const ops = items.map(({ id, input }) => ({
        id: randomUUID(),
        ledgerId,
        actorMemberId: row.memberId,
        operationType: 'expense_import',
        idempotencyKey: id,
        requestHash: createHmac('sha256', key).update(JSON.stringify(input)).digest(),
        requestHashKeyVersion: nameVersion,
        createdAt: now,
        completedAt: now,
        resultExpiresAt: new Date(now.getTime() + 7 * 86400000)
      }));
      return await this.db.orm.transaction(async (tx) => {
        const inserted = await tx
          .insert(operations)
          .values([...ops].sort((a, b) => a.idempotencyKey.localeCompare(b.idempotencyKey)))
          .onConflictDoNothing({ target: [operations.ledgerId, operations.idempotencyKey] })
          .returning({ id: operations.id });
        const fresh = new Set(inserted.map((r) => r.id));
        const repeated = ops.filter((o) => !fresh.has(o.id));
        if (repeated.length) {
          const prior = await tx
            .select()
            .from(operations)
            .where(
              and(
                eq(operations.ledgerId, ledgerId),
                inArray(
                  operations.idempotencyKey,
                  repeated.map((o) => o.idempotencyKey)
                )
              )
            );
          if (
            repeated.some(
              (o) => !prior.some((p) => p.idempotencyKey === o.idempotencyKey && p.actorMemberId === row.memberId && p.operationType === o.operationType && o.requestHash.equals(p.requestHash))
            )
          )
            throw new ConflictException('이미 다른 내용으로 저장된 초안이 있어요. 지출 내역을 확인해 주세요.');
        }
        const pending = items.filter((_, i) => fresh.has(ops[i]!.id));
        if (!pending.length) return { saved: 0 };
        const references = new Set<string>();
        const data = [];
        for (const { id, input } of pending) {
          const methodKey = input.cardId ? 'card:' + input.cardId : 'asset:' + input.assetId;
          let method = methods.get(methodKey);
          if (!method) {
            method = await resolvePaymentMethod(tx, ledgerId, input.cardId ?? null, input.assetId ?? null);
            methods.set(methodKey, method);
          }
          await this.assertValidExpenseInput(ledgerId, input, method, undefined, { tx, references }, row.memberId);
          data.push({ ...this.prepareExpense(ledgerId, row.memberId, key, nameVersion, input, method), operationId: ops.find((o) => o.idempotencyKey === id)?.id });
        }
        await this.insertExpenses(tx, data);
        await tx.insert(auditEvents).values(data.map((item) => ({ ...item.audit, operationId: item.operationId })));
        await this.settlementTotals.markExpenseMonthsDirty(tx, ledgerId, [...new Set(data.flatMap((r) => r.affectedMonthDates))]);
        return { saved: data.length };
      });
    } finally {
      key.fill(0);
    }
  }

  async updateExpense(auth: AuthenticatedRequest['authenticated'], ledgerId: string, occurrenceId: string, input: UpdateExpenseInput, secret: string): Promise<ExpenseMutationResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const [existingOcc] = await this.db.orm
        .select()
        .from(expenseOccurrences)
        .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.id, occurrenceId), isNull(expenseOccurrences.deletedAt)))
        .limit(1);
      if (!existingOcc) throw new NotFoundException('지출 내역을 찾을 수 없습니다.');
      if (BigInt(input.version) !== existingOcc.version) {
        throw new ConflictException('지출 내역이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
      }

      const [existingExpense] = await this.db.orm
        .select()
        .from(expenses)
        .where(and(eq(expenses.ledgerId, ledgerId), eq(expenses.id, existingOcc.expenseId), isNull(expenses.deletedAt)))
        .limit(1);
      if (!existingExpense) throw new NotFoundException('지출 원거래를 찾을 수 없습니다.');

      const method = await resolvePaymentMethod(this.db.orm, ledgerId, input.cardId ?? null, input.assetId ?? null, existingExpense.cardId, existingExpense.assetId);
      await this.assertValidExpenseInput(ledgerId, input, method, existingOcc.id, undefined, access.memberId);

      const decrypt = (cipher: Buffer | null | undefined, table: string, rowId: string, field: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`) : null;

      const previousPrepaid = decodePrepaidDetails(decrypt(existingExpense.prepaidDetailsCipher, 'expenses', existingExpense.id, 'prepaid_details'));
      const prepaidChanged = input.prepaidAmount !== undefined && parseIntAmount(input.prepaidAmount) !== parseIntAmount(previousPrepaid.prepaidAmount);
      const isPaidLocked = existingOcc.status === 'paid' && input.status === 'paid';
      if (isPaidLocked) {
        const prevApproved = decrypt(existingExpense.approvedAmountCipher, 'expenses', existingExpense.id, 'approved_amount') ?? '0';
        const prevDiscount = decrypt(existingExpense.discountAmountCipher, 'expenses', existingExpense.id, 'discount_amount') ?? '0';
        if (
          prepaidChanged ||
          prevApproved !== input.approvedAmount ||
          prevDiscount !== input.cardDiscount ||
          (existingExpense.cardId ?? null) !== (input.cardId ?? null) ||
          (existingExpense.assetId ?? null) !== (input.assetId ?? null) ||
          (existingOcc.installmentNo === null && existingExpense.transactionDate !== input.transactionDate)
        ) {
          throw new BadRequestException(
            existingOcc.installmentNo === null
              ? '납부 완료된 지출의 금액·결제수단·거래일은 납부 상태를 되돌린 뒤 수정해 주세요.'
              : '납부 완료된 할부의 금액·결제수단은 납부 상태를 되돌린 뒤 수정해 주세요.'
          );
        }
      }

      const now = new Date();
      const nextOccVersion = existingOcc.version + BigInt(1);
      const nextExpenseVersion = existingExpense.version + BigInt(1);
      const isCard = method.kind === 'card';
      const approved = parseIntAmount(input.approvedAmount);
      const discount = isCard ? parseIntAmount(input.cardDiscount) : 0;
      const actualPaid = approved - discount;
      const points = isCard && input.cardPoints !== undefined && input.cardPoints !== null ? parseIntAmount(input.cardPoints) : null;
      const isInstallment = input.paymentPlan === 'installment';
      const targetNo = isInstallment ? (input.installmentRound ?? existingOcc.installmentNo ?? 1) : null;
      const totalCount = isInstallment ? (input.installmentMonths ?? 3) : 1;
      const kind = input.installmentKind ?? 'interest_free';
      const roundPrincipal = isInstallment ? parseIntAmount(input.installmentPrincipal) : actualPaid;
      const roundFee = isInstallment && input.installmentKind === 'interest_bearing' ? parseIntAmount(input.installmentFee) : 0;
      const payable = roundPrincipal + roundFee;
      const dateChanged = existingExpense.transactionDate !== input.transactionDate;
      const moveRounds = isInstallment && (dateChanged || targetNo !== existingOcc.installmentNo);
      const nextBudgetMonthDate = moveRounds ? addMonthsToMonthDate(input.transactionDate, targetNo! - 1) : isInstallment ? existingOcc.budgetMonth : toMonthDate(input.budgetMonth);
      const sameCard = !!method.cardId && method.cardId === existingExpense.cardId;
      const paymentAssetId = sameCard ? existingOcc.paymentAssetId : method.paymentAssetId;
      const fundingAssetId = input.fundingAssetId ?? (sameCard ? existingOcc.fundingAssetId : null) ?? method.defaultFundingAssetId;
      if (actualPaid === 0 && existingOcc.status === 'needs_preparation' && (input.status === 'pending' || input.status === 'paid') && fundingAssetId !== paymentAssetId) {
        throw new BadRequestException('출금계좌와 결제계좌가 다른 0원 지출은 납부 대기·납부 완료로 변경할 수 없어요.');
      }
      const enc = (table: string, rowId: string, field: string, value: string | null) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      const perf = isCard
        ? computeRoundPerformanceAmount({
            includeInCardPerformance: input.includeInCardPerformance && method.hasPerformanceCondition,
            performanceRuleConfirmed: method.performanceRuleConfirmed,
            discountPerformanceRule: input.discountPerformanceRule ?? null,
            installmentRule: method.installmentRule,
            isInstallment,
            installmentNo: targetNo ?? 1,
            installmentCount: totalCount,
            installmentPrincipal: roundPrincipal,
            approvedAmount: approved,
            discountAmount: discount,
            payableAmount: payable
          })
        : { performanceState: null, performanceAmount: null };

      const result = await this.db.orm.transaction(async (tx) => {
        const affectedMonths = new Set<string>([existingOcc.budgetMonth, nextBudgetMonthDate]);
        const hasPlan = existingOcc.installmentNo !== null;
        const [instRow] = await tx
          .select()
          .from(installments)
          .where(and(eq(installments.ledgerId, ledgerId), eq(installments.expenseId, existingExpense.id)))
          .limit(1);
        if (hasPlan && !instRow) throw new ConflictException('할부 정보가 변경되었어요.');
        const isInstallmentPayoff = !hasPlan && Boolean(instRow);
        const siblingRows = hasPlan
          ? await tx
              .select()
              .from(expenseOccurrences)
              .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.expenseId, existingExpense.id), isNull(expenseOccurrences.deletedAt)))
              .orderBy(asc(expenseOccurrences.installmentNo))
              .for('update')
          : [];
        const others = siblingRows.filter((row) => row.id !== existingOcc.id);
        const structureChanged = targetNo !== existingOcc.installmentNo || (instRow && (instRow.totalCount !== totalCount || instRow.kind !== kind));
        const locked = (existingOcc.installmentNo ?? 1) !== 1 || existingOcc.status === 'paid' || others.some((row) => row.installmentNo === null || row.status !== 'needs_preparation');
        const originalChanged =
          hasPlan &&
          (prepaidChanged ||
            existingExpense.cardId !== method.cardId ||
            parseIntAmount(decrypt(existingExpense.approvedAmountCipher, 'expenses', existingExpense.id, 'approved_amount')) !== approved ||
            parseIntAmount(decrypt(existingExpense.discountAmountCipher, 'expenses', existingExpense.id, 'discount_amount')) !== discount);
        if ((structureChanged || originalChanged) && locked) throw new ConflictException('납부 상태나 회차가 변경되어 할부 조건을 수정할 수 없어요.');
        if (isInstallment && input.recoveries.reduce((sum, rec) => sum + parseIntAmount(rec.targetAmount), 0) > payable)
          throw new BadRequestException('회수 대상 금액이 이번 회차 납부액을 초과할 수 없어요.');
        if (structureChanged) {
          // 삭제된 회차도 회차 번호 유일 제약에 포함되므로 연결 번호를 함께 해제한다.
          const obsolete = others.filter((row) => !isInstallment || row.installmentNo! > totalCount || row.installmentNo! <= targetNo!);
          if (obsolete.length) {
            const ids = obsolete.map((row) => row.id);
            const linked = await tx
              .select({ id: receivables.id })
              .from(receivables)
              .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, ids), eq(receivables.state, 'active')));
            if (linked.length) throw new BadRequestException('회수 내역이 연결된 회차는 제거할 수 없어요.');
            for (const row of obsolete) affectedMonths.add(row.budgetMonth);
            await tx
              .update(expenseOccurrences)
              .set({ deletedAt: now, updatedAt: now, installmentNo: null })
              .where(and(eq(expenseOccurrences.ledgerId, ledgerId), inArray(expenseOccurrences.id, ids)));
          }
          if (!isInstallment) {
            await tx.delete(installments).where(and(eq(installments.ledgerId, ledgerId), eq(installments.expenseId, existingExpense.id)));
          } else {
            const plan = { totalCount, initialNo: targetNo!, kind, updatedAt: now };
            if (instRow)
              await tx
                .update(installments)
                .set(plan)
                .where(and(eq(installments.ledgerId, ledgerId), eq(installments.expenseId, existingExpense.id)));
            else await tx.insert(installments).values({ ...plan, id: randomUUID(), ledgerId, expenseId: existingExpense.id, status: 'active', createdAt: now });
          }
        }

        const [updatedOcc] = await tx
          .update(expenseOccurrences)
          .set({
            installmentNo: targetNo,
            budgetMonth: nextBudgetMonthDate,
            scheduledOn: !isInstallment || targetNo === 1 ? input.transactionDate : moveRounds ? nextBudgetMonthDate : existingOcc.scheduledOn,
            status: input.status,
            fundingAssetId,
            paymentAssetId,
            principalCipher: enc('expense_occurrences', existingOcc.id, 'principal', String(roundPrincipal))!,
            feeCipher: enc('expense_occurrences', existingOcc.id, 'fee', String(roundFee))!,
            payableCipher: enc('expense_occurrences', existingOcc.id, 'payable', String(payable))!,
            performanceState: perf.performanceState,
            performanceAmountCipher: perf.performanceAmount !== null ? enc('expense_occurrences', existingOcc.id, 'performance_amount', String(perf.performanceAmount)) : null,
            cardPointsCipher: points !== null ? enc('expense_occurrences', existingOcc.id, 'card_points', String(points)) : null,
            version: nextOccVersion,
            updatedAt: now
          })
          .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.id, existingOcc.id), eq(expenseOccurrences.version, existingOcc.version), isNull(expenseOccurrences.deletedAt)))
          .returning({ id: expenseOccurrences.id });

        if (!updatedOcc) {
          throw new ConflictException('지출 내역이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
        }

        const [updatedExpense] = await tx
          .update(expenses)
          .set({
            cardId: method.cardId,
            assetId: method.assetId,
            ownerMemberId: method.ownerMemberId,
            userMemberId: input.userMemberId,
            transactionDate: input.transactionDate,
            merchantCipher: enc('expenses', existingExpense.id, 'merchant', input.merchant.trim())!,
            memoCipher: enc('expenses', existingExpense.id, 'memo', input.memo?.trim() ? input.memo.trim() : null),
            ...(!isInstallmentPayoff
              ? {
                  approvedAmountCipher: enc('expenses', existingExpense.id, 'approved_amount', String(approved))!,
                  discountAmountCipher: enc('expenses', existingExpense.id, 'discount_amount', String(discount))!,
                  discountPerformanceRule: isCard && discount > 0 ? (input.discountPerformanceRule ?? null) : null
                }
              : {}),
            ...(input.prepaidAmount !== undefined ? { prepaidDetailsCipher: enc('expenses', existingExpense.id, 'prepaid_details', encodePrepaidDetails(input)) } : {}),
            ...(existingOcc.installmentNo === null || existingOcc.installmentNo === 1 ? { cardPointsCipher: null } : {}),
            conditionId: method.kind === 'card' ? method.conditionId : null,
            version: nextExpenseVersion,
            updatedAt: now
          })
          .where(and(eq(expenses.ledgerId, ledgerId), eq(expenses.id, existingExpense.id), eq(expenses.version, existingExpense.version), isNull(expenses.deletedAt)))
          .returning({ id: expenses.id });
        if (!updatedExpense) throw new ConflictException('지출 원거래가 변경되었어요. 다시 조회해 주세요.');

        const principalUnchanged = roundPrincipal === parseIntAmount(decrypt(existingOcc.principalCipher, 'expense_occurrences', existingOcc.id, 'principal'));
        const planUnchanged = !structureChanged && !originalChanged && principalUnchanged;
        // 날짜나 메모만 바뀌면 후속 회차에서 개별 조정한 원금·분류를 유지한다.
        const moveOnly = moveRounds && planUnchanged;
        let redistributeRounds = isInstallment && !moveOnly;
        if (
          redistributeRounds &&
          planUnchanged &&
          perf.performanceState === existingOcc.performanceState &&
          (discount === 0 || (input.discountPerformanceRule ?? null) === existingExpense.discountPerformanceRule) &&
          others.some((row) => row.installmentNo !== null && targetNo !== null && row.installmentNo > targetNo && row.status === 'needs_preparation')
        ) {
          const previousSplits = await tx
            .select({ id: expenseSplits.id, categoryId: expenseSplits.categoryId, grossCipher: expenseSplits.grossCipher })
            .from(expenseSplits)
            .where(and(eq(expenseSplits.ledgerId, ledgerId), eq(expenseSplits.occurrenceId, existingOcc.id)));
          const previousAmounts = previousSplits.map((split) => JSON.stringify([split.categoryId, parseIntAmount(decrypt(split.grossCipher, 'expense_splits', split.id, 'gross'))])).sort();
          const nextAmounts = input.splits.map((split) => JSON.stringify([split.categoryId, parseIntAmount(split.grossAmount)])).sort();
          redistributeRounds = previousAmounts.length !== nextAmounts.length || previousAmounts.some((value, index) => value !== nextAmounts[index]);
        }

        const recoveryTotal = input.recoveries.reduce((sum, rec) => sum + parseIntAmount(rec.targetAmount), 0);
        await tx.delete(expenseSplits).where(and(eq(expenseSplits.ledgerId, ledgerId), eq(expenseSplits.occurrenceId, existingOcc.id)));
        await tx.insert(expenseSplits).values(this.splitRows(key, nameVersion, ledgerId, existingOcc.id, input.splits, recoveryTotal));

        if (moveRounds) {
          if (input.transactionDate > getKstDateParts(now).iso && others.some((row) => row.status === 'paid')) throw new BadRequestException('납부 완료된 회차가 있어 미래 거래일로 변경할 수 없어요.');
          for (const row of others) {
            const no = row.installmentNo;
            // 조기 완납 거래는 별도로 지정한 반영월을 유지한다. 재배분할 회차는 아래에서 함께 갱신한다.
            if (no === null || structureChanged || (!moveOnly && no > targetNo! && row.status === 'needs_preparation')) continue;
            const budgetMonth = addMonthsToMonthDate(input.transactionDate, no - 1);
            affectedMonths.add(row.budgetMonth);
            affectedMonths.add(budgetMonth);
            await tx
              .update(expenseOccurrences)
              .set({ budgetMonth, scheduledOn: no === 1 ? input.transactionDate : budgetMonth, version: row.version + BigInt(1), updatedAt: now })
              .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.id, row.id)));
          }
        }
        if (redistributeRounds && targetNo !== null) {
          const initialNo = structureChanged ? targetNo : (instRow?.initialNo ?? targetNo);
          const priorPrincipal = computePriorInstallmentPrincipal(actualPaid, totalCount, initialNo);
          const fixedPrincipalSum =
            priorPrincipal +
            (structureChanged
              ? 0
              : others
                  .filter((row) => row.installmentNo! < targetNo || row.status !== 'needs_preparation')
                  .reduce((sum, row) => sum + parseIntAmount(decrypt(row.principalCipher, 'expense_occurrences', row.id, 'principal')), 0));
          const editableAfter = structureChanged
            ? Array.from({ length: totalCount - targetNo }, (_, index) => targetNo + index + 1)
            : others.filter((row) => row.installmentNo! > targetNo && row.status === 'needs_preparation').map((row) => row.installmentNo!);
          const redistributed = remainingRoundPrincipals(actualPaid, fixedPrincipalSum, roundPrincipal, editableAfter.length);
          if (!redistributed) throw new BadRequestException('남은 할부 회차가 없어 이번 회차 납부원금은 남은 원금 잔액과 일치해야 해요.');
          const siblingIds = others.filter((s) => editableAfter.includes(s.installmentNo!)).map((s) => s.id);
          const recoveryByOccurrence = new Map<string, number>();
          if (siblingIds.length) {
            const linked = await tx
              .select()
              .from(receivables)
              .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, siblingIds), eq(receivables.state, 'active')));
            for (const rec of linked)
              recoveryByOccurrence.set(rec.occurrenceId, (recoveryByOccurrence.get(rec.occurrenceId) ?? 0) + parseIntAmount(decrypt(rec.targetCipher, 'receivables', rec.id, 'target')));
          }
          for (const [index, no] of editableAfter.entries()) {
            const sib = others.find((row) => row.installmentNo === no);
            const id = sib?.id ?? randomUUID();
            const budgetMonth = addMonthsToMonthDate(nextBudgetMonthDate, no - targetNo);
            if (sib) affectedMonths.add(sib.budgetMonth);
            const nextSibPrincipal = redistributed[index]!;
            const sibFee = sib && kind === 'interest_bearing' ? parseIntAmount(decrypt(sib.feeCipher, 'expense_occurrences', id, 'fee')) : 0;
            const sibPayable = nextSibPrincipal + sibFee;
            const sibRecovery = recoveryByOccurrence.get(id) ?? 0;
            if (sibRecovery > sibPayable) throw new BadRequestException(`${no}회차 납부액이 기존 회수 대상 금액보다 작아질 수 없어요.`);
            const scaled = this.scaleSplitsForInstallmentRound(input.splits, nextSibPrincipal);
            if (sibFee > 0) {
              // 후속 회차에 별도로 입력한 이자는 원금 재배분 시에도 보존한다.
              const previous = await tx
                .select()
                .from(expenseSplits)
                .where(and(eq(expenseSplits.ledgerId, ledgerId), eq(expenseSplits.occurrenceId, id)));
              const fees = new Map(previous.map((split) => [split.categoryId, parseIntAmount(decrypt(split.feeCipher, 'expense_splits', split.id, 'fee'))]));
              const preserved = scaled.map((split) => fees.get(split.categoryId) ?? 0);
              const allocation =
                preserved.reduce((sum, value) => sum + value, 0) === sibFee ? preserved : this.scaleSplitsForInstallmentRound(scaled, sibFee).map((split) => parseIntAmount(split.grossAmount));
              scaled.forEach((split, i) => {
                split.feeAmount = String(allocation[i]);
              });
            }
            const sibPerf = isCard
              ? computeRoundPerformanceAmount({
                  includeInCardPerformance: input.includeInCardPerformance && method.hasPerformanceCondition,
                  performanceRuleConfirmed: method.performanceRuleConfirmed,
                  discountPerformanceRule: input.discountPerformanceRule ?? null,
                  installmentRule: method.installmentRule,
                  isInstallment: true,
                  installmentNo: no,
                  installmentCount: totalCount,
                  installmentPrincipal: nextSibPrincipal,
                  approvedAmount: approved,
                  discountAmount: discount,
                  payableAmount: sibPayable
                })
              : { performanceState: null, performanceAmount: null };

            const values = {
              budgetMonth,
              scheduledOn: budgetMonth,
              fundingAssetId: sib && sameCard ? sib.fundingAssetId : fundingAssetId,
              paymentAssetId: sib && sameCard ? sib.paymentAssetId : paymentAssetId,
              principalCipher: enc('expense_occurrences', id, 'principal', String(nextSibPrincipal))!,
              feeCipher: enc('expense_occurrences', id, 'fee', String(sibFee))!,
              payableCipher: enc('expense_occurrences', id, 'payable', String(sibPayable))!,
              performanceState: sibPerf.performanceState,
              performanceAmountCipher: sibPerf.performanceAmount !== null ? enc('expense_occurrences', id, 'performance_amount', String(sibPerf.performanceAmount)) : null,
              version: (sib?.version ?? 0n) + 1n,
              updatedAt: now
            };
            if (sib) {
              await tx
                .update(expenseOccurrences)
                .set(values)
                .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.id, id)));
              await tx.delete(expenseSplits).where(and(eq(expenseSplits.ledgerId, ledgerId), eq(expenseSplits.occurrenceId, id)));
            } else {
              await tx.insert(expenseOccurrences).values({ ...values, id, ledgerId, expenseId: existingExpense.id, installmentNo: no, status: 'needs_preparation', createdAt: now });
            }
            await tx.insert(expenseSplits).values(this.splitRows(key, nameVersion, ledgerId, id, scaled, sibRecovery));
            affectedMonths.add(budgetMonth);
          }
        }

        const statusChanged = existingOcc.status !== input.status;
        const needsOperation = statusChanged || (input.balanceReflections?.length ?? 0) > 0 || (input.adjustmentReflections?.length ?? 0) > 0 || input.recoveries.length > 0;
        const operationId = needsOperation ? await this.createOperation(tx, key, ledgerId, access.memberId, 'expense_updated', input, now) : null;

        if (statusChanged && operationId) {
          await tx.insert(fundTransitions).values({
            id: randomUUID(),
            ledgerId,
            operationId,
            occurrenceId: existingOcc.id,
            fromStatus: existingOcc.status,
            toStatus: input.status,
            appliedAmountCipher: enc('fund_transitions', existingOcc.id, 'applied_amount', String(payable))!,
            sourceAssetId: fundingAssetId,
            paymentAssetId,
            reversesId: null,
            createdAt: now
          });
        }

        await this.reconcileRecoveries(tx, key, nameVersion, ledgerId, existingOcc.id, input.recoveries, operationId, now);
        const adjustedAccounts = await this.applyBalanceReflections(tx, key, nameVersion, ledgerId, access.memberId, access.role, input.balanceReflections ?? [], operationId, 'expense_updated', now);
        await this.applyAdjustmentReflections(tx, key, nameVersion, ledgerId, access.memberId, operationId, input.adjustmentReflections ?? [], now);

        const auditId = randomUUID();
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: access.memberId,
          operationId,
          entityType: 'expense',
          entityId: existingExpense.id,
          action: 'updated',
          beforeCipher: enc(
            'audit_events',
            auditId,
            'before',
            JSON.stringify({
              occurrenceId: existingOcc.id,
              transactionDate: existingExpense.transactionDate,
              budgetMonth: existingOcc.budgetMonth,
              status: existingOcc.status,
              version: existingOcc.version.toString()
            })
          ),
          afterCipher: enc(
            'audit_events',
            auditId,
            'after',
            JSON.stringify({ occurrenceId: existingOcc.id, transactionDate: input.transactionDate, budgetMonth: nextBudgetMonthDate, status: input.status, version: nextOccVersion.toString() })
          ),
          occurredAt: now,
          actorKind: 'member'
        });

        await this.settlementTotals.markExpenseMonthsDirty(tx, ledgerId, Array.from(affectedMonths));
        return { occurrenceId: existingOcc.id, expenseId: existingExpense.id, version: nextOccVersion.toString(), adjustedAccounts };
      });

      return { ok: true, ...result };
    } finally {
      key.fill(0);
    }
  }

  /** 접근 확인을 마친 가계부에서 납부 상태·할부 회차·실제 회수액을 대조한다. 삭제 직전에도 동일하게 검사한다. */
  async checkExpenseDeletion(ledgerId: string, occurrenceId: string, key: Buffer, nameVersion: number, version?: string) {
    const [existingOcc] = await this.db.orm
      .select()
      .from(expenseOccurrences)
      .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.id, occurrenceId), isNull(expenseOccurrences.deletedAt)))
      .limit(1);
    if (!existingOcc) throw new NotFoundException('지출 내역을 찾을 수 없습니다.');
    if (version !== undefined && BigInt(version) !== existingOcc.version) {
      throw new ConflictException('지출 내역이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
    }
    if (existingOcc.status !== 'needs_preparation') {
      throw new BadRequestException('납부 준비 상태의 지출만 삭제할 수 있어요.');
    }

    const [existingExpense] = await this.db.orm
      .select()
      .from(expenses)
      .where(and(eq(expenses.ledgerId, ledgerId), eq(expenses.id, existingOcc.expenseId), isNull(expenses.deletedAt)))
      .limit(1);
    if (!existingExpense) throw new NotFoundException('지출 원거래를 찾을 수 없습니다.');

    const siblingRows = await this.db.orm
      .select()
      .from(expenseOccurrences)
      .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.expenseId, existingExpense.id), isNull(expenseOccurrences.deletedAt)));

    if (existingOcc.installmentNo !== null) {
      const [instRow] = await this.db.orm
        .select({ initialNo: installments.initialNo })
        .from(installments)
        .where(and(eq(installments.ledgerId, ledgerId), eq(installments.expenseId, existingExpense.id)))
        .limit(1);
      const startRound = instRow?.initialNo ?? 1;
      if (existingOcc.installmentNo > startRound) {
        throw new BadRequestException('첫 등록 회차 이후 할부 거래는 삭제할 수 없어요.');
      }
      if (siblingRows.some((sib) => sib.id !== existingOcc.id && sib.status !== 'needs_preparation')) {
        throw new BadRequestException('납부 대기·납부 완료 상태의 다른 할부 회차가 있어 삭제할 수 없어요.');
      }
    }

    const occIdsToCheck = siblingRows.map((row) => row.id);
    const activeReceivables = occIdsToCheck.length
      ? await this.db.orm
          .select({ id: receivables.id })
          .from(receivables)
          .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, occIdsToCheck), eq(receivables.state, 'active')))
      : [];
    if (activeReceivables.length > 0) {
      const receiptRows = await this.db.orm
        .select({ id: receivableReceipts.id, amountCipher: receivableReceipts.amountCipher })
        .from(receivableReceipts)
        .where(
          and(
            eq(receivableReceipts.ledgerId, ledgerId),
            inArray(
              receivableReceipts.receivableId,
              activeReceivables.map((r) => r.id)
            )
          )
        );
      const receivedSum = receiptRows.reduce((sum, row) => {
        const raw = this.crypto.decrypt(key, row.amountCipher, `ledger:${ledgerId}:receivable_receipts:${row.id}:amount:${nameVersion}`);
        return sum + parseIntAmount(raw);
      }, 0);
      if (receivedSum > 0) {
        throw new BadRequestException('이미 회수한 금액이 기록된 지출은 삭제할 수 없어요.');
      }
    }

    return { existingOcc, existingExpense, siblingRows, activeReceivables };
  }

  async deleteExpense(auth: AuthenticatedRequest['authenticated'], ledgerId: string, occurrenceId: string, input: DeleteExpenseQueryInput, secret: string): Promise<ExpenseDeleteResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const { existingOcc, existingExpense, siblingRows, activeReceivables } = await this.checkExpenseDeletion(ledgerId, occurrenceId, key, nameVersion, input.version);
      const now = new Date();
      const targetOccurrences = existingOcc.installmentNo !== null ? siblingRows : [existingOcc];
      const deletedOccurrenceIds = targetOccurrences.map((row) => row.id);
      const affectedMonths = targetOccurrences.map((row) => row.budgetMonth);
      const enc = (table: string, rowId: string, field: string, value: string) => this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      await this.db.orm.transaction(async (tx) => {
        for (const occ of targetOccurrences) {
          const [updated] = await tx
            .update(expenseOccurrences)
            .set({ deletedAt: now, updatedAt: now, version: occ.version + BigInt(1) })
            .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.id, occ.id), eq(expenseOccurrences.version, occ.version), isNull(expenseOccurrences.deletedAt)))
            .returning({ id: expenseOccurrences.id });
          if (!updated) {
            throw new ConflictException('지출 내역이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
          }
        }

        await tx
          .update(expenses)
          .set({ deletedAt: now, updatedAt: now, version: existingExpense.version + BigInt(1) })
          .where(and(eq(expenses.ledgerId, ledgerId), eq(expenses.id, existingExpense.id), isNull(expenses.deletedAt)));

        if (activeReceivables.length > 0) {
          await tx
            .update(receivables)
            .set({ state: 'inactive', updatedAt: now })
            .where(
              and(
                eq(receivables.ledgerId, ledgerId),
                inArray(
                  receivables.id,
                  activeReceivables.map((r) => r.id)
                )
              )
            );
        }

        const auditId = randomUUID();
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: access.memberId,
          operationId: null,
          entityType: 'expense',
          entityId: existingExpense.id,
          action: 'deleted',
          beforeCipher: enc('audit_events', auditId, 'before', JSON.stringify({ expenseId: existingExpense.id, deletedOccurrenceIds })),
          afterCipher: enc('audit_events', auditId, 'after', JSON.stringify({ deleted: true })),
          occurredAt: now,
          actorKind: 'member'
        });

        await this.settlementTotals.markExpenseMonthsDirty(tx, ledgerId, affectedMonths);
      });

      return { ok: true, deletedOccurrenceIds };
    } finally {
      key.fill(0);
    }
  }

  private async assertValidExpenseInput(
    ledgerId: string,
    input: CreateExpenseInput,
    method: ResolvedPaymentMethod,
    existingOccurrenceId?: string,
    batch?: { tx: DbTransaction; references: Set<string> },
    actorMemberId?: string
  ) {
    if (input.status === 'paid') {
      const todayIso = getKstDateParts().iso;
      if (input.transactionDate > todayIso) throw new BadRequestException('미래 거래일은 납부 완료로 등록할 수 없습니다.');
    }

    const isRecurringRuleApply = !existingOccurrenceId && input.sourceKind === 'recurring' && Boolean(input.sourceRuleId);
    const approved = parseIntAmount(input.approvedAmount);
    const discount = method.kind === 'card' ? parseIntAmount(input.cardDiscount) : 0;
    if (approved < 0) throw new BadRequestException('결제 금액은 0원 이상이어야 합니다.');
    if (discount < 0 || discount > approved) throw new BadRequestException('할인 금액이 결제 금액을 초과할 수 없습니다.');
    if (!isRecurringRuleApply && method.kind === 'card' && method.hasPerformanceCondition && discount > 0 && input.includeInCardPerformance && !input.discountPerformanceRule) {
      throw new BadRequestException('할인 거래의 카드 실적 반영 방식을 선택해 주세요.');
    }

    const actualPaid = approved - discount;
    if (!existingOccurrenceId && actualPaid === 0 && (input.status === 'pending' || input.status === 'paid')) {
      const effectiveFunding = input.fundingAssetId ?? method.defaultFundingAssetId;
      if (effectiveFunding !== method.paymentAssetId) {
        throw new BadRequestException('출금계좌와 결제계좌가 다른 0원 지출은 납부 준비 상태로 등록해 주세요.');
      }
    }
    const isInstallment = input.paymentPlan === 'installment';
    if (isInstallment) {
      if (method.kind !== 'card' || method.cardType !== 'credit') {
        throw new BadRequestException('신용카드만 할부를 선택할 수 있습니다.');
      }
      const round = input.installmentRound ?? 1;
      const months = input.installmentMonths ?? 3;
      if (round < 1 || round > months) throw new BadRequestException('할부 회차 범위를 확인해 주세요.');
      const principal = parseIntAmount(input.installmentPrincipal);
      if (principal <= 0 || principal > actualPaid) throw new BadRequestException('이번 회차 납부원금을 확인해 주세요.');
    }

    const expectedPrincipal = isInstallment ? parseIntAmount(input.installmentPrincipal) : approved;
    const expectedDiscount = isInstallment || method.kind !== 'card' ? 0 : discount;
    const expectedFee = isInstallment && input.installmentKind === 'interest_bearing' ? parseIntAmount(input.installmentFee) : 0;

    const splitGross = input.splits.reduce((sum, s) => sum + parseIntAmount(s.grossAmount), 0);
    const splitDiscount = input.splits.reduce((sum, s) => sum + parseIntAmount(s.discountAmount), 0);
    const splitFee = input.splits.reduce((sum, s) => sum + parseIntAmount(s.feeAmount), 0);
    if (splitGross !== expectedPrincipal || splitDiscount !== expectedDiscount || splitFee !== expectedFee) {
      throw new BadRequestException('분류별 배분 합계가 결제 금액과 일치하지 않습니다.');
    }

    const recoveryTotal = input.recoveries.reduce((sum, rec) => sum + parseIntAmount(rec.targetAmount), 0);
    if (isInstallment && recoveryTotal > expectedPrincipal + expectedFee) throw new BadRequestException('회수 대상 금액이 이번 회차 납부액을 초과할 수 없어요.');
    if (!isInstallment && recoveryTotal > actualPaid) {
      throw new BadRequestException('회수 대상 금액 합계가 전체 실결제 금액을 초과할 수 없습니다.');
    }
    for (const rec of input.recoveries) {
      if (parseIntAmount(rec.targetAmount) <= 0) throw new BadRequestException('회수 대상 금액은 0원보다 커야 합니다.');
      if (parseIntAmount(rec.receivedAmount) > parseIntAmount(rec.targetAmount)) {
        throw new BadRequestException('회수한 금액이 회수 대상 금액을 초과할 수 없습니다.');
      }
    }

    const categoryIds = Array.from(new Set(input.splits.map((s) => s.categoryId)));
    const memberIdsToCheck = Array.from(new Set([input.userMemberId, ...input.recoveries.flatMap((rec) => (rec.counterpartyMemberId ? [rec.counterpartyMemberId] : []))]));
    const reference = JSON.stringify([categoryIds, memberIdsToCheck, input.fundingAssetId]);
    if (batch?.references.has(reference)) return;
    const db = batch?.tx ?? this.db.orm;
    const [foundCategories, foundMembers] = await Promise.all([
      db
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.ledgerId, ledgerId), inArray(categories.id, categoryIds))),
      db
        .select({ id: ledgerMembers.id })
        .from(ledgerMembers)
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), inArray(ledgerMembers.id, memberIdsToCheck), isNull(ledgerMembers.hiddenAt)))
    ]);
    if (foundCategories.length !== categoryIds.length) throw new BadRequestException('선택한 지출 분류를 확인할 수 없습니다.');
    if (foundMembers.length !== memberIdsToCheck.length) throw new BadRequestException('선택한 구성원을 확인할 수 없습니다.');

    if (input.fundingAssetId && (input.balanceReflections?.length ?? 0) > 0) {
      const [fundingAsset] = await db
        .select({ id: assets.id })
        .from(assets)
        .where(
          and(
            eq(assets.ledgerId, ledgerId),
            eq(assets.id, input.fundingAssetId),
            ne(assets.status, 'deleted'),
            actorMemberId ? or(eq(assets.isPrivate, false), eq(assets.ownerMemberId, actorMemberId)) : eq(assets.isPrivate, false)
          )
        )
        .limit(1);
      if (!fundingAsset) throw new BadRequestException('송금 계좌를 확인할 수 없습니다.');
    }
    batch?.references.add(reference);
  }

  private scaleSplitsForInstallmentRound(splits: readonly ExpenseSplitInput[], targetPrincipal: number): ExpenseSplitInput[] {
    if (splits.length === 1) {
      const only = splits[0]!;
      return [{ ...only, grossAmount: String(targetPrincipal), discountAmount: '0', feeAmount: '0' }];
    }
    const baseTotal = splits.reduce((sum, s) => sum + parseIntAmount(s.grossAmount), 0);
    if (baseTotal <= 0) {
      return splits.map((s, idx) => ({
        ...s,
        grossAmount: idx === splits.length - 1 ? String(targetPrincipal) : '0',
        discountAmount: '0',
        feeAmount: '0'
      }));
    }
    let allocated = 0;
    return splits.map((s, idx) => {
      if (idx === splits.length - 1) {
        return { ...s, grossAmount: String(Math.max(0, targetPrincipal - allocated)), discountAmount: '0', feeAmount: '0' };
      }
      const share = Math.floor((targetPrincipal * parseIntAmount(s.grossAmount)) / baseTotal);
      allocated += share;
      return { ...s, grossAmount: String(share), discountAmount: '0', feeAmount: '0' };
    });
  }

  private splitRows(key: Buffer, nameVersion: number, ledgerId: string, occurrenceId: string, splits: readonly ExpenseSplitInput[], recoveryTotal: number) {
    const netPerSplit = splits.map((s) => ({
      netAmount: parseIntAmount(s.grossAmount) - parseIntAmount(s.discountAmount) + parseIntAmount(s.feeAmount)
    }));
    const shares = allocateReceivableShares(netPerSplit, recoveryTotal);

    return splits.map((split, index) => {
      const splitId = randomUUID();
      const encSplit = (field: string, value: string | null) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:expense_splits:${splitId}:${field}:${nameVersion}`, nameVersion);
      return {
        id: splitId,
        ledgerId,
        occurrenceId,
        categoryId: split.categoryId,
        grossCipher: encSplit('gross', split.grossAmount)!,
        discountCipher: encSplit('discount', split.discountAmount)!,
        feeCipher: encSplit('fee', split.feeAmount)!,
        sortOrder: index,
        taxFactsCipher: split.taxFacts ? encSplit('tax_facts', JSON.stringify(split.taxFacts)) : null,
        allocationOrder: index,
        receivableShareCipher: encSplit('receivable_share', String(shares[index] ?? 0))!
      };
    });
  }

  private async insertRecoveries(
    tx: DbTransaction,
    key: Buffer,
    nameVersion: number,
    ledgerId: string,
    occurrenceId: string,
    items: readonly ExpenseRecoveryInput[],
    operationId: string | null,
    now: Date
  ) {
    for (const item of items) {
      const recId = randomUUID();
      const encRec = (field: string, value: string | null) => (value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:receivables:${recId}:${field}:${nameVersion}`, nameVersion));
      const received = parseIntAmount(item.receivedAmount);
      await tx.insert(receivables).values({
        id: recId,
        ledgerId,
        occurrenceId,
        counterpartyMemberId: item.counterpartyMemberId ?? null,
        counterpartyNameCipher: item.counterpartyMemberId ? null : encRec('counterparty_name', item.counterpartyName?.trim() ?? ''),
        targetCipher: encRec('target', item.targetAmount)!,
        sourceAssetId: item.depositAccountId ?? null,
        externalSource: !item.depositAccountId,
        version: BigInt(1),
        createdAt: now,
        updatedAt: now,
        state: 'active'
      });

      if (received > 0 && operationId && item.depositAccountId) {
        const receiptId = randomUUID();
        await tx.insert(receivableReceipts).values({
          id: receiptId,
          ledgerId,
          receivableId: recId,
          operationId,
          fromAssetId: null,
          toAssetId: item.depositAccountId,
          amountCipher: this.crypto.encrypt(key, String(received), `ledger:${ledgerId}:receivable_receipts:${receiptId}:amount:${nameVersion}`, nameVersion),
          reversesId: null,
          createdAt: now,
          entryKind: 'receipt'
        });
      }
    }
  }

  private async reconcileRecoveries(
    tx: DbTransaction,
    key: Buffer,
    nameVersion: number,
    ledgerId: string,
    occurrenceId: string,
    items: readonly ExpenseRecoveryInput[],
    operationId: string | null,
    now: Date
  ) {
    const existingRows = await tx
      .select()
      .from(receivables)
      .where(and(eq(receivables.ledgerId, ledgerId), eq(receivables.occurrenceId, occurrenceId), eq(receivables.state, 'active')));

    const existingIds = existingRows.map((row) => row.id);
    const existingReceipts = existingIds.length
      ? await tx
          .select()
          .from(receivableReceipts)
          .where(and(eq(receivableReceipts.ledgerId, ledgerId), inArray(receivableReceipts.receivableId, existingIds)))
      : [];

    const existingReceivedMap = new Map<string, { sum: number; lastReceiptId: string | null; toAssetId: string | null }>();
    for (const receipt of existingReceipts) {
      const amount = parseIntAmount(this.crypto.decrypt(key, receipt.amountCipher, `ledger:${ledgerId}:receivable_receipts:${receipt.id}:amount:${nameVersion}`));
      const prev = existingReceivedMap.get(receipt.receivableId) ?? { sum: 0, lastReceiptId: null, toAssetId: null };
      existingReceivedMap.set(receipt.receivableId, {
        sum: prev.sum + amount,
        lastReceiptId: receipt.entryKind === 'receipt' ? receipt.id : prev.lastReceiptId,
        toAssetId: receipt.toAssetId ?? prev.toAssetId
      });
    }

    const incomingById = new Map(items.filter((item) => Boolean(item.id)).map((item) => [item.id!, item]));

    for (const existing of existingRows) {
      const next = incomingById.get(existing.id);
      const prevInfo = existingReceivedMap.get(existing.id) ?? { sum: 0, lastReceiptId: null, toAssetId: existing.sourceAssetId };

      if (!next) {
        if (prevInfo.sum > 0) {
          throw new BadRequestException('이미 회수한 금액이 있는 정산 대상은 삭제할 수 없습니다. 회수한 금액을 0원으로 먼저 정정해 주세요.');
        }
        await tx
          .update(receivables)
          .set({ state: 'inactive', updatedAt: now, version: existing.version + BigInt(1) })
          .where(eq(receivables.id, existing.id));
        continue;
      }

      const encRec = (field: string, value: string | null) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:receivables:${existing.id}:${field}:${nameVersion}`, nameVersion);

      await tx
        .update(receivables)
        .set({
          counterpartyMemberId: next.counterpartyMemberId ?? null,
          counterpartyNameCipher: next.counterpartyMemberId ? null : encRec('counterparty_name', next.counterpartyName?.trim() ?? ''),
          targetCipher: encRec('target', next.targetAmount)!,
          sourceAssetId: next.depositAccountId ?? null,
          externalSource: !next.depositAccountId,
          version: existing.version + BigInt(1),
          updatedAt: now
        })
        .where(eq(receivables.id, existing.id));

      const nextReceived = parseIntAmount(next.receivedAmount);
      const delta = nextReceived - prevInfo.sum;
      const nextDepositAccountId = next.depositAccountId ?? null;
      if (delta === 0 && nextDepositAccountId && existingReceipts.some((receipt) => receipt.receivableId === existing.id && receipt.toAssetId !== nextDepositAccountId)) {
        await tx
          .update(receivableReceipts)
          .set({ toAssetId: nextDepositAccountId })
          .where(and(eq(receivableReceipts.ledgerId, ledgerId), eq(receivableReceipts.receivableId, existing.id)));
      }
      if (delta !== 0 && operationId) {
        const toAssetId = next.depositAccountId ?? prevInfo.toAssetId;
        if (!toAssetId) throw new BadRequestException('회수 입금 계좌를 선택해 주세요.');
        const receiptId = randomUUID();
        const isCorrection = delta < 0 && prevInfo.lastReceiptId !== null;
        await tx.insert(receivableReceipts).values({
          id: receiptId,
          ledgerId,
          receivableId: existing.id,
          operationId,
          fromAssetId: null,
          toAssetId,
          amountCipher: this.crypto.encrypt(key, String(delta), `ledger:${ledgerId}:receivable_receipts:${receiptId}:amount:${nameVersion}`, nameVersion),
          reversesId: isCorrection ? prevInfo.lastReceiptId : null,
          createdAt: now,
          entryKind: isCorrection ? 'correction' : 'receipt'
        });
      }
    }

    const newItems = items.filter((item) => !item.id || !existingRows.some((existing) => existing.id === item.id));
    if (newItems.length > 0) {
      await this.insertRecoveries(tx, key, nameVersion, ledgerId, occurrenceId, newItems, operationId, now);
    }
  }

  private async createOperation(tx: DbTransaction, key: Buffer, ledgerId: string, actorMemberId: string, operationType: string, payload: unknown, now: Date): Promise<string> {
    const operationId = randomUUID();
    const requestHash = createHmac('sha256', key).update(JSON.stringify(payload)).digest();
    await tx.insert(operations).values({
      id: operationId,
      ledgerId,
      actorMemberId,
      operationType,
      idempotencyKey: randomUUID(),
      requestHash,
      requestHashKeyVersion: 1,
      createdAt: now,
      completedAt: now,
      resultExpiresAt: new Date(now.getTime() + 7 * 86400000)
    });
    return operationId;
  }

  private async applyBalanceReflections(
    tx: DbTransaction,
    key: Buffer,
    nameVersion: number,
    ledgerId: string,
    actorMemberId: string,
    actorRole: string | null,
    reflections: readonly ExpenseBalanceReflectionInput[],
    operationId: string | null,
    eventKind: string,
    now: Date
  ): Promise<ExpenseAdjustedAccountDto[]> {
    if (!reflections.length || !operationId) return [];

    const adjusted: ExpenseAdjustedAccountDto[] = [];
    for (const { accountId, accountVersion, netDelta } of aggregateBalanceReflections(reflections)) {
      const balanceDelta = netDelta;

      const [asset] = await tx
        .select()
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, accountId), ne(assets.status, 'deleted'), or(eq(assets.isPrivate, false), eq(assets.ownerMemberId, actorMemberId))))
        .limit(1);

      if (!asset || !PAYMENT_ACCOUNT_SUBTYPES.has(asset.subtype) || asset.valuationMode !== 'manual') {
        throw new BadRequestException('선택한 계좌의 잔액을 반영할 수 없습니다.');
      }
      if (accountVersion !== asset.version) {
        throw new ConflictException('계좌 잔액이 다른 곳에서 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
      }

      const previousBalance = asset.balanceCipher ? this.crypto.decrypt(key, asset.balanceCipher, `ledger:${ledgerId}:assets:${asset.id}:balance:${nameVersion}`) : '0';
      const nextBalance = BigInt(previousBalance ?? '0') + balanceDelta;

      const [updatedAsset] = await tx
        .update(assets)
        .set({
          balanceCipher: this.crypto.encrypt(key, nextBalance.toString(), `ledger:${ledgerId}:assets:${asset.id}:balance:${nameVersion}`, nameVersion),
          version: asset.version + BigInt(1),
          updatedAt: now
        })
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, asset.id), eq(assets.version, asset.version), ne(assets.status, 'deleted')))
        .returning({ id: assets.id, version: assets.version });

      if (!updatedAsset) {
        throw new ConflictException('계좌 잔액이 다른 곳에서 변경되었어요. 다시 불러온 뒤 저장해 주세요.');
      }

      const assetEventId = randomUUID();
      await tx.insert(assetEvents).values({
        id: assetEventId,
        ledgerId,
        assetId: asset.id,
        operationId,
        kind: eventKind,
        valueKind: 'balance',
        effectRole: balanceDelta >= BigInt(0) ? 'destination' : 'source',
        beforeCipher: this.crypto.encrypt(key, previousBalance ?? '0', `ledger:${ledgerId}:asset_events:${assetEventId}:before:${nameVersion}`, nameVersion),
        afterCipher: this.crypto.encrypt(key, nextBalance.toString(), `ledger:${ledgerId}:asset_events:${assetEventId}:after:${nameVersion}`, nameVersion),
        deltaCipher: this.crypto.encrypt(key, balanceDelta.toString(), `ledger:${ledgerId}:asset_events:${assetEventId}:delta:${nameVersion}`, nameVersion),
        actorMemberId,
        occurredAt: now
      });

      adjusted.push({ id: updatedAsset.id, balance: nextBalance.toString(), version: updatedAsset.version.toString() });
    }

    return adjusted;
  }

  private async applyAdjustmentReflections(
    tx: DbTransaction,
    key: Buffer,
    nameVersion: number,
    ledgerId: string,
    actorMemberId: string,
    operationId: string | null,
    reflections: readonly ExpenseAdjustmentReflectionInput[],
    now: Date
  ): Promise<void> {
    if (!reflections.length || !operationId) return;

    for (const reflection of reflections) {
      const delta = BigInt(reflection.delta);
      if (delta === BigInt(0)) continue;

      const [asset] = await tx
        .select({ id: assets.id })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, reflection.assetId), ne(assets.status, 'deleted')))
        .limit(1);
      if (!asset) throw new NotFoundException('조정 금액을 반영할 계좌를 찾을 수 없습니다.');

      if (reflection.sourceAssetId) {
        const [sourceAsset] = await tx
          .select({ id: assets.id })
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, reflection.sourceAssetId), ne(assets.status, 'deleted')))
          .limit(1);
        if (!sourceAsset) throw new NotFoundException('송금 계좌를 찾을 수 없습니다.');
      }

      const adjId = randomUUID();
      await tx.insert(fundAdjustments).values({
        id: adjId,
        ledgerId,
        operationId,
        assetId: asset.id,
        sourceAssetId: reflection.sourceAssetId ?? null,
        occurrenceId: null,
        transitionId: null,
        amountCipher: this.crypto.encrypt(key, delta.toString(), `ledger:${ledgerId}:fund_adjustments:${adjId}:amount:${nameVersion}`, nameVersion)!,
        reversesId: null,
        createdAt: now
      });
    }
  }
}
