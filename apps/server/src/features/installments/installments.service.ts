import { createHmac, randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { ExpensePaymentStatusCode, ExpenseSourceKind, InstallmentKindCode } from '@repo/domain';
import { and, asc, eq, inArray, isNull, ne } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assets,
  auditEvents,
  cardConditions,
  cardPerformanceRules,
  cards,
  categories,
  expenseOccurrences,
  expenseSplits,
  expenses,
  fundTransitions,
  installmentClosureItems,
  installmentClosures,
  installments,
  operations,
  receivableReceipts,
  receivables
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { SettlementTotalsService } from '../settlement/settlement-totals.service';

import type {
  DeleteInstallmentResponseDto,
  EarlyPayoffInstallmentInput,
  EarlyPayoffResponseDto,
  InstallmentPlanDto,
  InstallmentRoundDto,
  InstallmentRoundRecoveryDto,
  InstallmentRoundSplitDto,
  InstallmentRoundTaxFactsDto,
  InstallmentsResponseDto
} from './installments.dto';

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

const formatWon = (amount: number): string => `${Math.trunc(amount).toLocaleString('ko-KR')}원`;

@Injectable()
export class InstallmentsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService,
    private readonly settlementTotals: SettlementTotalsService
  ) {}

  async getInstallments(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string): Promise<InstallmentsResponseDto> {
    const { key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const decrypt = (cipher: Buffer | null | undefined, table: string, rowId: string, field: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`) : null;

      const [instJoinRows, categoryRows, cardRows, assetRows, closureRows] = await Promise.all([
        this.db.orm
          .select({ installment: installments, expense: expenses })
          .from(installments)
          .innerJoin(expenses, and(eq(expenses.ledgerId, installments.ledgerId), eq(expenses.id, installments.expenseId)))
          .where(and(eq(installments.ledgerId, ledgerId), isNull(expenses.deletedAt))),
        this.db.orm.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.ledgerId, ledgerId)),
        this.db.orm
          .select()
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted')))
          .orderBy(asc(cards.sortOrder), asc(cards.createdAt)),
        this.db.orm
          .select({ id: assets.id, nameCipher: assets.nameCipher })
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted'))),
        this.db.orm.select().from(installmentClosures).where(eq(installmentClosures.ledgerId, ledgerId))
      ]);

      const expenseIds = instJoinRows.map((row) => row.expense.id);
      const closureIds = closureRows.map((row) => row.id);

      const [allOccurrences, closureItemRows] = await Promise.all([
        expenseIds.length
          ? this.db.orm
              .select()
              .from(expenseOccurrences)
              .where(and(eq(expenseOccurrences.ledgerId, ledgerId), inArray(expenseOccurrences.expenseId, expenseIds)))
              .orderBy(asc(expenseOccurrences.budgetMonth), asc(expenseOccurrences.createdAt))
          : [],
        closureIds.length
          ? this.db.orm
              .select()
              .from(installmentClosureItems)
              .where(and(eq(installmentClosureItems.ledgerId, ledgerId), inArray(installmentClosureItems.closureId, closureIds)))
          : []
      ]);

      const activeOccurrences = allOccurrences.filter((occ) => occ.deletedAt === null);
      const activeOccurrenceIds = activeOccurrences.map((occ) => occ.id);
      const occurrenceById = new Map(allOccurrences.map((occ) => [occ.id, occ]));

      const [splitRows, receivableRows] = await Promise.all([
        activeOccurrenceIds.length
          ? this.db.orm
              .select()
              .from(expenseSplits)
              .where(and(eq(expenseSplits.ledgerId, ledgerId), inArray(expenseSplits.occurrenceId, activeOccurrenceIds)))
              .orderBy(asc(expenseSplits.sortOrder))
          : [],
        activeOccurrenceIds.length
          ? this.db.orm
              .select()
              .from(receivables)
              .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, activeOccurrenceIds), eq(receivables.state, 'active')))
              .orderBy(asc(receivables.createdAt))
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

      const categoryNameById = new Map(categoryRows.map((row) => [row.id, row.name]));
      const assetNameById = new Map(assetRows.map((row) => [row.id, decrypt(row.nameCipher, 'assets', row.id, 'name') ?? '계좌']));
      const cardNameById = new Map<string, string>();
      const activeCardOptionSet = new Set<string>();
      for (const card of cardRows) {
        const displayName = decrypt(card.displayNameCipher, 'cards', card.id, 'display_name') ?? '카드';
        cardNameById.set(card.id, displayName);
        if (card.status === 'active') {
          activeCardOptionSet.add(displayName);
        }
      }

      const splitsByOccurrenceId = new Map<string, InstallmentRoundSplitDto[]>();
      for (const split of splitRows) {
        const taxFacts = parseJsonSafe<InstallmentRoundTaxFactsDto>(decrypt(split.taxFactsCipher, 'expense_splits', split.id, 'tax_facts'));
        const bucket = splitsByOccurrenceId.get(split.occurrenceId) ?? [];
        bucket.push({
          id: split.id,
          categoryId: split.categoryId,
          grossAmount: decrypt(split.grossCipher, 'expense_splits', split.id, 'gross') ?? '0',
          discountAmount: decrypt(split.discountCipher, 'expense_splits', split.id, 'discount') ?? '0',
          feeAmount: decrypt(split.feeCipher, 'expense_splits', split.id, 'fee') ?? '0',
          receivableShare: decrypt(split.receivableShareCipher, 'expense_splits', split.id, 'receivable_share') ?? '0',
          taxFacts
        });
        splitsByOccurrenceId.set(split.occurrenceId, bucket);
      }

      const recoveriesByOccurrenceId = new Map<string, InstallmentRoundRecoveryDto[]>();
      for (const rec of receivableRows) {
        const info = receiptsByReceivableId.get(rec.id) ?? { receivedAmount: 0, depositAccountId: null };
        const bucket = recoveriesByOccurrenceId.get(rec.occurrenceId) ?? [];
        bucket.push({
          id: rec.id,
          counterpartyMemberId: rec.counterpartyMemberId,
          counterpartyName: decrypt(rec.counterpartyNameCipher, 'receivables', rec.id, 'counterparty_name'),
          targetAmount: decrypt(rec.targetCipher, 'receivables', rec.id, 'target') ?? '0',
          receivedAmount: String(Math.max(0, info.receivedAmount)),
          depositAccountId: info.depositAccountId ?? rec.sourceAssetId ?? null,
          version: rec.version.toString()
        });
        recoveriesByOccurrenceId.set(rec.occurrenceId, bucket);
      }

      const closureByInstallmentId = new Map(closureRows.map((row) => [row.installmentId, row]));
      const closureItemsByClosureId = new Map<string, typeof closureItemRows>();
      for (const item of closureItemRows) {
        const bucket = closureItemsByClosureId.get(item.closureId) ?? [];
        bucket.push(item);
        closureItemsByClosureId.set(item.closureId, bucket);
      }

      const activeOccurrencesByExpenseId = new Map<string, typeof activeOccurrences>();
      for (const occ of activeOccurrences) {
        const bucket = activeOccurrencesByExpenseId.get(occ.expenseId) ?? [];
        bucket.push(occ);
        activeOccurrencesByExpenseId.set(occ.expenseId, bucket);
      }

      const plans: InstallmentPlanDto[] = instJoinRows.map(({ installment, expense }) => {
        const expOccurrences = activeOccurrencesByExpenseId.get(expense.id) ?? [];
        const closure = closureByInstallmentId.get(installment.id);
        const closureItems = closure ? (closureItemsByClosureId.get(closure.id) ?? []) : [];

        const closedRoundNumbers = closureItems
          .map((item) => occurrenceById.get(item.occurrenceId)?.installmentNo)
          .filter((no): no is number => typeof no === 'number')
          .sort((a, b) => a - b);
        const payoffFirstRound = closedRoundNumbers[0] ?? installment.initialNo;
        const payoffLastRound = closedRoundNumbers.at(-1) ?? installment.totalCount;
        const payoffRoundLabel = payoffFirstRound === payoffLastRound ? `${payoffFirstRound}회차 선결제` : `${payoffFirstRound}~${payoffLastRound}회차 선결제`;

        const siblingMeta = expOccurrences.map((occ) => ({
          id: occ.id,
          installmentNo: occ.installmentNo,
          status: occ.status,
          principal: parseIntAmount(decrypt(occ.principalCipher, 'expense_occurrences', occ.id, 'principal'))
        }));

        const merchant = decrypt(expense.merchantCipher, 'expenses', expense.id, 'merchant') ?? '할부 지출';
        const memo = decrypt(expense.memoCipher, 'expenses', expense.id, 'memo');
        const approvedAmount = decrypt(expense.approvedAmountCipher, 'expenses', expense.id, 'approved_amount') ?? '0';
        const cardDiscount = decrypt(expense.discountAmountCipher, 'expenses', expense.id, 'discount_amount') ?? '0';
        const cardPoints = decrypt(expense.cardPointsCipher, 'expenses', expense.id, 'card_points');
        const paymentMethod = expense.cardId ? (cardNameById.get(expense.cardId) ?? '카드') : expense.assetId ? (assetNameById.get(expense.assetId) ?? '계좌') : '결제 수단';
        activeCardOptionSet.add(paymentMethod);

        const rounds: InstallmentRoundDto[] = expOccurrences
          .map((occ) => {
            const isPayoffRound = Boolean(closure && closure.payoffOccurrenceId === occ.id);
            const roundNumber = isPayoffRound ? payoffFirstRound : (occ.installmentNo ?? installment.initialNo);
            const basePrincipal = decrypt(occ.principalCipher, 'expense_occurrences', occ.id, 'principal') ?? '0';
            const fee = decrypt(occ.feeCipher, 'expense_occurrences', occ.id, 'fee') ?? '0';
            const payable = decrypt(occ.payableCipher, 'expense_occurrences', occ.id, 'payable') ?? '0';
            const effectiveDate = occ.scheduledOn ?? occ.budgetMonth;
            const splits = splitsByOccurrenceId.get(occ.id) ?? [];
            const recoveries = recoveriesByOccurrenceId.get(occ.id) ?? [];
            const recoverySum = recoveries.reduce((sum, rec) => sum + parseIntAmount(rec.targetAmount), 0);

            const currentNo = occ.installmentNo;
            const lockedSiblings = siblingMeta.filter((sib) => sib.id !== occ.id && sib.status !== 'needs_preparation');
            const fixedPrincipalSum =
              currentNo !== null
                ? siblingMeta.filter((sib) => (sib.installmentNo ?? 0) < currentNo || (sib.id !== occ.id && sib.status !== 'needs_preparation')).reduce((sum, sib) => sum + sib.principal, 0)
                : 0;
            const remainingEditableCount =
              currentNo !== null ? Math.max(1, siblingMeta.filter((sib) => (sib.installmentNo ?? 0) >= currentNo && (sib.id === occ.id || sib.status === 'needs_preparation')).length) : 1;

            return {
              id: occ.id,
              version: occ.version.toString(),
              roundNumber,
              totalMonths: installment.totalCount,
              ...(isPayoffRound ? { roundLabel: payoffRoundLabel } : {}),
              isPayoffRound,
              yearMonth: `${occ.budgetMonth.slice(0, 4)}.${occ.budgetMonth.slice(5, 7)}`,
              dateLabel: `${effectiveDate.slice(5, 7)}.${effectiveDate.slice(8, 10)}`,
              dueDate: effectiveDate,
              basePrincipal,
              amount: payable,
              status: occ.status as ExpensePaymentStatusCode,
              hasRecovery: recoveries.length > 0,
              recoveryAmount: String(recoverySum),
              occurrenceRecord: {
                id: occ.id,
                expenseId: expense.id,
                version: occ.version.toString(),
                expenseVersion: expense.version.toString(),
                transactionDate: expense.transactionDate,
                budgetMonth: occ.budgetMonth.slice(0, 7),
                scheduledOn: occ.scheduledOn,
                merchant,
                memo,
                approvedAmount,
                cardDiscount,
                cardPoints,
                cardId: expense.cardId,
                assetId: expense.assetId,
                ownerMemberId: expense.ownerMemberId,
                userMemberId: expense.userMemberId,
                paymentAssetId: occ.paymentAssetId,
                fundingAssetId: occ.fundingAssetId,
                status: occ.status as ExpensePaymentStatusCode,
                sourceKind: expense.sourceKind as ExpenseSourceKind,
                sourceRuleId: occ.sourceRuleId,
                installmentNo: occ.installmentNo,
                installmentTotalCount: isPayoffRound ? null : installment.totalCount,
                installmentKind: installment.kind as InstallmentKindCode,
                installmentInitialNo: installment.initialNo,
                installmentPrincipal: basePrincipal,
                installmentFee: fee,
                payableAmount: payable,
                installmentFixedPrincipalSum: String(fixedPrincipalSum),
                installmentRemainingEditableCount: remainingEditableCount,
                hasLockedSiblingRounds: lockedSiblings.length > 0,
                performanceState: occ.performanceState,
                splits,
                recoveries
              }
            };
          })
          .sort((a, b) => a.roundNumber - b.roundNumber || a.dueDate.localeCompare(b.dueDate));

        const firstCategoryId = rounds[0]?.occurrenceRecord.splits[0]?.categoryId;
        const categoryName = firstCategoryId ? (categoryNameById.get(firstCategoryId) ?? '기타') : '기타';
        const includeInCardPerformance = rounds.some((round) => round.occurrenceRecord.performanceState === 'included' || round.occurrenceRecord.performanceState === 'unknown');
        const isEarlyPaid = installment.status === 'early_paid';
        const isCompleted = isEarlyPaid || (rounds.length > 0 && rounds.every((round) => round.status === 'paid'));

        const payoffRound = rounds.find((round) => round.isPayoffRound);
        const latestRound = [...rounds].sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0];
        const settledNote =
          isEarlyPaid && payoffRound
            ? `${payoffRound.yearMonth} 조기 완납 · ${formatWon(parseIntAmount(payoffRound.amount))}`
            : isCompleted && latestRound
              ? `${latestRound.yearMonth} ${installment.totalCount}/${installment.totalCount}회차 완납`
              : undefined;

        return {
          id: installment.id,
          expenseId: expense.id,
          merchant,
          memo: memo ?? '',
          categoryName,
          paymentMethod,
          cardId: expense.cardId,
          userMemberId: expense.userMemberId,
          approvalDate: expense.transactionDate,
          approvedAmount,
          cardDiscount,
          installmentKind: installment.kind as InstallmentKindCode,
          totalMonths: installment.totalCount,
          includeInCardPerformance,
          status: isCompleted ? 'completed' : 'active',
          isEarlyPaid,
          ...(settledNote ? { settledNote } : {}),
          ...(isCompleted ? { completedDate: latestRound?.dueDate ?? expense.transactionDate } : {}),
          rounds
        };
      });

      plans.sort((a, b) => b.approvalDate.localeCompare(a.approvalDate));

      return {
        plans,
        cardOptions: Array.from(activeCardOptionSet)
      };
    } finally {
      key.fill(0);
    }
  }

  async earlyPayoff(auth: AuthenticatedRequest['authenticated'], ledgerId: string, installmentId: string, input: EarlyPayoffInstallmentInput, secret: string): Promise<EarlyPayoffResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const now = new Date();
      const budgetMonthDate = `${input.budgetMonth}-01`;
      const payoffAmount = parseIntAmount(input.payoffAmount);
      if (payoffAmount <= 0) {
        throw new BadRequestException('선결제 금액을 1원 이상의 정수로 입력해 주세요.');
      }

      const enc = (table: string, rowId: string, field: string, value: string | null) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      const payoffOccurrenceId = randomUUID();

      await this.db.orm.transaction(async (tx) => {
        const [joined] = await tx
          .select({ installment: installments, expense: expenses })
          .from(installments)
          .innerJoin(expenses, and(eq(expenses.ledgerId, installments.ledgerId), eq(expenses.id, installments.expenseId)))
          .where(and(eq(installments.ledgerId, ledgerId), eq(installments.id, installmentId), isNull(expenses.deletedAt)))
          .limit(1);

        if (!joined) {
          throw new NotFoundException('할부 내역을 찾을 수 없습니다.');
        }
        if (joined.installment.status !== 'active') {
          throw new BadRequestException('진행 중인 할부만 조기 완납할 수 있어요.');
        }

        const activeRounds = await tx
          .select()
          .from(expenseOccurrences)
          .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.expenseId, joined.expense.id), isNull(expenseOccurrences.deletedAt)))
          .orderBy(asc(expenseOccurrences.installmentNo));

        const remainingRounds = activeRounds.filter((occ) => occ.status !== 'paid');
        if (remainingRounds.length === 0) {
          throw new BadRequestException('남은 미납부 회차가 없어요.');
        }
        if (remainingRounds.some((occ) => occ.status === 'pending')) {
          throw new BadRequestException('남은 회차 중 납부 대기 상태가 있어요. 납부 관리에서 납부 준비 필요 또는 납부 완료로 정리한 뒤 다시 시도해 주세요.');
        }

        const remainingIds = remainingRounds.map((occ) => occ.id);
        const linkedReceivables = await tx
          .select({ id: receivables.id })
          .from(receivables)
          .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, remainingIds), eq(receivables.state, 'active')));

        if (linkedReceivables.length > 0) {
          throw new BadRequestException('남은 회차에 지출금 회수 내역이 연결되어 있어요. 해당 회차의 회수 설정을 먼저 정리해 주세요.');
        }

        const operationId = await this.createOperation(tx, key, ledgerId, access.memberId, 'installment_early_payoff', input, now);
        const firstRemaining = remainingRounds[0]!;
        const remainingPrincipalSum = remainingRounds.reduce(
          (sum, occ) => sum + parseIntAmount(this.crypto.decrypt(key, occ.principalCipher, `ledger:${ledgerId}:expense_occurrences:${occ.id}:principal:${nameVersion}`)),
          0
        );
        const payoffPrincipal = Math.min(payoffAmount, remainingPrincipalSum);
        const payoffFee = Math.max(0, payoffAmount - payoffPrincipal);

        let performanceState: string | null = null;
        let performanceAmount: number | null = null;
        if (joined.expense.cardId) {
          const [card] = await tx
            .select()
            .from(cards)
            .where(and(eq(cards.ledgerId, ledgerId), eq(cards.id, joined.expense.cardId)))
            .limit(1);
          if (card) {
            const [cond, ruleRows] = await Promise.all([
              tx.select().from(cardConditions).where(eq(cardConditions.id, card.conditionId)).limit(1),
              tx.select({ id: cardPerformanceRules.id }).from(cardPerformanceRules).where(eq(cardPerformanceRules.conditionId, card.conditionId)).limit(1)
            ]);
            const condition = cond[0];
            const performanceRuleConfirmed = Boolean(
              condition && (ruleRows.length > 0 || condition.performancePeriod === 'none' || condition.performancePeriod === 'month' || condition.performancePeriod === 'quarter')
            );
            const anyPerformanceIncluded = activeRounds.some((occ) => occ.performanceState === 'included' || occ.performanceState === 'unknown');
            if (!anyPerformanceIncluded) {
              performanceState = 'excluded';
              performanceAmount = 0;
            } else if (!performanceRuleConfirmed) {
              performanceState = 'unknown';
              performanceAmount = null;
            } else if (condition?.installmentRule === 'monthly_payment') {
              performanceState = 'included';
              performanceAmount = payoffAmount;
            } else {
              // 승인월 전액 반영 할부는 조기 완납 시 실적을 중복 합산하지 않음
              performanceState = 'excluded';
              performanceAmount = 0;
            }
          }
        }

        await tx.insert(expenseOccurrences).values({
          id: payoffOccurrenceId,
          ledgerId,
          expenseId: joined.expense.id,
          budgetMonth: budgetMonthDate,
          scheduledOn: input.payoffDate,
          installmentNo: null,
          status: input.status,
          fundingAssetId: firstRemaining.fundingAssetId,
          paymentAssetId: firstRemaining.paymentAssetId,
          principalCipher: enc('expense_occurrences', payoffOccurrenceId, 'principal', String(payoffPrincipal))!,
          feeCipher: enc('expense_occurrences', payoffOccurrenceId, 'fee', String(payoffFee))!,
          payableCipher: enc('expense_occurrences', payoffOccurrenceId, 'payable', String(payoffAmount))!,
          sourceRuleId: null,
          generation: null,
          version: BigInt(1),
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          performanceState,
          performanceAmountCipher: performanceAmount !== null ? enc('expense_occurrences', payoffOccurrenceId, 'performance_amount', String(performanceAmount)) : null
        });

        const templateSplits = await tx
          .select()
          .from(expenseSplits)
          .where(and(eq(expenseSplits.ledgerId, ledgerId), eq(expenseSplits.occurrenceId, firstRemaining.id)))
          .orderBy(asc(expenseSplits.sortOrder));

        if (templateSplits.length > 0) {
          const baseTotal = templateSplits.reduce((sum, s) => sum + parseIntAmount(this.crypto.decrypt(key, s.grossCipher, `ledger:${ledgerId}:expense_splits:${s.id}:gross:${nameVersion}`)), 0);
          let allocatedPrincipal = 0;
          let allocatedFee = 0;

          await tx.insert(expenseSplits).values(
            templateSplits.map((split, index) => {
              const newSplitId = randomUUID();
              const rawGross = parseIntAmount(this.crypto.decrypt(key, split.grossCipher, `ledger:${ledgerId}:expense_splits:${split.id}:gross:${nameVersion}`));
              const nextGross = index === templateSplits.length - 1 ? Math.max(0, payoffPrincipal - allocatedPrincipal) : baseTotal > 0 ? Math.floor((payoffPrincipal * rawGross) / baseTotal) : 0;
              const nextFee = index === templateSplits.length - 1 ? Math.max(0, payoffFee - allocatedFee) : baseTotal > 0 ? Math.floor((payoffFee * rawGross) / baseTotal) : 0;
              allocatedPrincipal += nextGross;
              allocatedFee += nextFee;

              const taxFactsRaw = split.taxFactsCipher ? this.crypto.decrypt(key, split.taxFactsCipher, `ledger:${ledgerId}:expense_splits:${split.id}:tax_facts:${nameVersion}`) : null;
              return {
                id: newSplitId,
                ledgerId,
                occurrenceId: payoffOccurrenceId,
                categoryId: split.categoryId,
                grossCipher: enc('expense_splits', newSplitId, 'gross', String(nextGross))!,
                discountCipher: enc('expense_splits', newSplitId, 'discount', '0')!,
                feeCipher: enc('expense_splits', newSplitId, 'fee', String(nextFee))!,
                sortOrder: index,
                taxFactsCipher: taxFactsRaw !== null ? enc('expense_splits', newSplitId, 'tax_facts', taxFactsRaw) : null,
                allocationOrder: index,
                receivableShareCipher: enc('expense_splits', newSplitId, 'receivable_share', '0')!
              };
            })
          );
        }

        if (input.status !== 'needs_preparation') {
          const transitionId = randomUUID();
          await tx.insert(fundTransitions).values({
            id: transitionId,
            ledgerId,
            operationId,
            occurrenceId: payoffOccurrenceId,
            fromStatus: 'needs_preparation',
            toStatus: input.status,
            appliedAmountCipher: enc('fund_transitions', transitionId, 'applied_amount', String(payoffAmount))!,
            sourceAssetId: firstRemaining.fundingAssetId,
            paymentAssetId: firstRemaining.paymentAssetId,
            reversesId: null,
            createdAt: now
          });
        }

        const closureId = randomUUID();
        await tx.insert(installmentClosures).values({
          id: closureId,
          ledgerId,
          installmentId: joined.installment.id,
          payoffOccurrenceId,
          operationId,
          createdAt: now
        });

        for (const rem of remainingRounds) {
          const [deleted] = await tx
            .update(expenseOccurrences)
            .set({ deletedAt: now, updatedAt: now, version: rem.version + BigInt(1) })
            .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.id, rem.id), eq(expenseOccurrences.version, rem.version), isNull(expenseOccurrences.deletedAt)))
            .returning({ id: expenseOccurrences.id });

          if (!deleted) {
            throw new ConflictException('할부 회차가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
          }

          await tx.insert(installmentClosureItems).values({
            id: randomUUID(),
            ledgerId,
            closureId,
            occurrenceId: rem.id,
            principalCipher: this.crypto.encrypt(
              key,
              this.crypto.decrypt(key, rem.principalCipher, `ledger:${ledgerId}:expense_occurrences:${rem.id}:principal:${nameVersion}`) ?? '0',
              `ledger:${ledgerId}:installment_closure_items:${rem.id}:principal:${nameVersion}`,
              nameVersion
            )
          });
        }

        await tx
          .update(installments)
          .set({ status: 'early_paid', completedAt: now, updatedAt: now })
          .where(and(eq(installments.ledgerId, ledgerId), eq(installments.id, joined.installment.id)));

        const affectedMonths = Array.from(new Set([budgetMonthDate, ...remainingRounds.map((occ) => occ.budgetMonth)]));
        await this.settlementTotals.markExpenseMonthsDirty(tx, ledgerId, affectedMonths);

        const auditId = randomUUID();
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: access.memberId,
          operationId,
          entityType: 'installment',
          entityId: joined.installment.id,
          action: 'early_paid',
          beforeCipher: enc('audit_events', auditId, 'before', JSON.stringify({ remainingOccurrenceIds: remainingIds })),
          afterCipher: enc('audit_events', auditId, 'after', JSON.stringify({ payoffOccurrenceId, payoffAmount })),
          occurredAt: now,
          actorKind: 'member'
        });
      });

      return { ok: true, installmentId, payoffOccurrenceId };
    } finally {
      key.fill(0);
    }
  }

  async deleteInstallment(auth: AuthenticatedRequest['authenticated'], ledgerId: string, installmentId: string, secret: string): Promise<DeleteInstallmentResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const now = new Date();
      const enc = (table: string, rowId: string, field: string, value: string) => this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      const deletedOccurrenceIds = await this.db.orm.transaction(async (tx) => {
        const [joined] = await tx
          .select({ installment: installments, expense: expenses })
          .from(installments)
          .innerJoin(expenses, and(eq(expenses.ledgerId, installments.ledgerId), eq(expenses.id, installments.expenseId)))
          .where(and(eq(installments.ledgerId, ledgerId), eq(installments.id, installmentId), isNull(expenses.deletedAt)))
          .limit(1);

        if (!joined) {
          throw new NotFoundException('할부 내역을 찾을 수 없습니다.');
        }

        const activeRounds = await tx
          .select()
          .from(expenseOccurrences)
          .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.expenseId, joined.expense.id), isNull(expenseOccurrences.deletedAt)));

        if (activeRounds.length === 0) {
          throw new BadRequestException('삭제할 할부 회차가 없어요.');
        }
        if (activeRounds.some((occ) => occ.status !== 'needs_preparation')) {
          throw new BadRequestException('납부 대기·납부 완료 상태의 회차가 포함된 할부는 삭제할 수 없어요. 모든 회차를 납부 준비 필요 상태로 변경한 뒤 삭제해 주세요.');
        }

        const roundIds = activeRounds.map((occ) => occ.id);
        const linkedReceivables = await tx
          .select({ id: receivables.id })
          .from(receivables)
          .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, roundIds), eq(receivables.state, 'active')));

        if (linkedReceivables.length > 0) {
          throw new BadRequestException('회차에 지출금 회수 내역이 연결된 할부는 삭제할 수 없어요. 회수 설정을 먼저 해제해 주세요.');
        }

        for (const occ of activeRounds) {
          const [updated] = await tx
            .update(expenseOccurrences)
            .set({ deletedAt: now, updatedAt: now, version: occ.version + BigInt(1) })
            .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.id, occ.id), eq(expenseOccurrences.version, occ.version), isNull(expenseOccurrences.deletedAt)))
            .returning({ id: expenseOccurrences.id });

          if (!updated) {
            throw new ConflictException('할부 회차가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
          }
        }

        await tx
          .update(expenses)
          .set({ deletedAt: now, updatedAt: now, version: joined.expense.version + BigInt(1) })
          .where(and(eq(expenses.ledgerId, ledgerId), eq(expenses.id, joined.expense.id), isNull(expenses.deletedAt)));

        await this.settlementTotals.markExpenseMonthsDirty(
          tx,
          ledgerId,
          activeRounds.map((occ) => occ.budgetMonth)
        );

        const auditId = randomUUID();
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: access.memberId,
          operationId: null,
          entityType: 'installment',
          entityId: joined.installment.id,
          action: 'deleted',
          beforeCipher: enc('audit_events', auditId, 'before', JSON.stringify({ expenseId: joined.expense.id, roundIds })),
          afterCipher: null,
          occurredAt: now,
          actorKind: 'member'
        });

        return roundIds;
      });

      return { ok: true, installmentId, deletedOccurrenceIds };
    } finally {
      key.fill(0);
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
}

type DbTransaction = Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0];
