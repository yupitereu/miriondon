import { createHmac, randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { defaultPrepayMethod, prepayFunding, prepayPrincipals, type PrepayMethod } from '@repo/domain';
import type { CardDiscountPerformanceRule, ExpensePaymentStatusCode, ExpenseSourceKind, InstallmentKindCode } from '@repo/domain';
import { and, asc, eq, inArray, isNull, ne } from 'drizzle-orm';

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
  fundAdjustmentAllocations,
  fundTransitions,
  installmentClosureItems,
  installmentClosures,
  installments,
  operations,
  receivableReceipts,
  receivables
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { decodePrepaidDetails } from '../expenses/expense-prepaid';
import { computePriorInstallmentPrincipal } from '../expenses/installment.calculator';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { SettlementTotalsService } from '../settlement/settlement-totals.service';

import type {
  DeleteInstallmentResponseDto,
  InstallmentBalanceReflectionInput,
  InstallmentPlanDto,
  InstallmentRoundDto,
  InstallmentRoundRecoveryDto,
  InstallmentRoundSplitDto,
  InstallmentRoundTaxFactsDto,
  InstallmentsResponseDto,
  PrepayAdjustedAccountDto,
  PrepayInstallmentInput,
  PrepayInstallmentResponseDto
} from './installments.dto';

const SOURCE_ACCOUNT_SUBTYPES = new Set(['bank_account', 'cash', 'savings']);

const formatPrepayRoundLabel = (roundNumbers: readonly number[]): string => {
  if (roundNumbers.length === 0) return '선결제';
  if (roundNumbers.length === 1) return `${roundNumbers[0]}회차 선결제`;
  const isContiguous = roundNumbers.every((no, index) => index === 0 || no === roundNumbers[index - 1]! + 1);
  return isContiguous ? `${roundNumbers[0]}~${roundNumbers.at(-1)}회차 선결제` : `${roundNumbers.join(', ')}회차 선결제`;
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

const formatWon = (amount: number): string => `${Math.trunc(amount).toLocaleString('ko-KR')}원`;

@Injectable()
export class InstallmentsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService,
    private readonly settlementTotals: SettlementTotalsService
  ) {}

  // 이전 선결제에서 남긴 확보금은 납부 관리에서 이미 소진한 보정액을 제외한다.
  private async loadPrepayCredits(db: Pick<DbTransaction, 'select'>, ledgerId: string, key: Buffer, version: number) {
    const adjustments = await db.select().from(fundAdjustments).where(eq(fundAdjustments.ledgerId, ledgerId));
    const net = new Map<string, number>();
    const linked = new Map<string, number>();
    if (adjustments.some((row) => row.occurrenceId)) {
      const allocations = await db.select().from(fundAdjustmentAllocations).where(eq(fundAdjustmentAllocations.ledgerId, ledgerId));
      const used = new Map<string, number>();
      for (const row of allocations) {
        const value = parseIntAmount(this.crypto.decrypt(key, row.amountCipher, `ledger:${ledgerId}:fund_adjustment_allocations:${row.id}:amount:${version}`));
        used.set(row.adjustmentId, (used.get(row.adjustmentId) ?? 0) + value);
      }
      for (const row of adjustments) {
        const pair = `${row.assetId}:${row.sourceAssetId}`;
        const value = parseIntAmount(this.crypto.decrypt(key, row.amountCipher, `ledger:${ledgerId}:fund_adjustments:${row.id}:amount:${version}`)) - (used.get(row.id) ?? 0);
        net.set(pair, (net.get(pair) ?? 0) - value);
        if (row.occurrenceId) {
          const ref = `${pair}:${row.occurrenceId}`;
          linked.set(ref, (linked.get(ref) ?? 0) - value);
        }
      }
    }
    return (first: typeof expenseOccurrences.$inferSelect | undefined, occurrences: (typeof expenseOccurrences.$inferSelect)[]) => {
      if (!first) return 0;
      const pair = `${first.paymentAssetId}:${first.fundingAssetId}`;
      const available = occurrences.reduce((sum, occ) => (occ.installmentNo === null ? sum + (linked.get(`${pair}:${occ.id}`) ?? 0) : sum), 0);
      return Math.max(0, Math.min(available, net.get(pair) ?? 0));
    };
  }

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
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false))),
        this.db.orm.select().from(installmentClosures).where(eq(installmentClosures.ledgerId, ledgerId))
      ]);

      const expenseIds = instJoinRows.map((row) => row.expense.id);
      const closureIds = closureRows.map((row) => row.id);

      const [allOccurrences, closureItemRows, creditFor] = await Promise.all([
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
          : [],
        closureIds.length ? this.loadPrepayCredits(this.db.orm, ledgerId, key, nameVersion) : undefined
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
      const methods = new Map<string, PrepayMethod>();
      const cardNameById = new Map<string, string>();
      const activeCardOptionSet = new Set<string>();
      for (const card of cardRows) {
        const displayName = decrypt(card.displayNameCipher, 'cards', card.id, 'display_name') ?? '카드';
        cardNameById.set(card.id, displayName);
        methods.set(card.id, defaultPrepayMethod(decrypt(card.issuerCipher, 'cards', card.id, 'issuer') ?? ''));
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

      const closureByPayoffOccurrenceId = new Map(closureRows.map((row) => [row.payoffOccurrenceId, row]));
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
            const occClosure = closureByPayoffOccurrenceId.get(occ.id);
            const isPayoffRound = Boolean(occClosure);
            const occClosureItems = occClosure ? (closureItemsByClosureId.get(occClosure.id) ?? []) : [];
            const closedRoundNumbers = occClosureItems
              .map((item) => occurrenceById.get(item.occurrenceId)?.installmentNo)
              .filter((no): no is number => typeof no === 'number')
              .sort((a, b) => a - b);
            const payoffFirstRound = closedRoundNumbers[0] ?? installment.initialNo;
            const payoffRoundLabel = isPayoffRound ? (closedRoundNumbers.length ? formatPrepayRoundLabel(closedRoundNumbers) : '부분 선결제') : undefined;
            const roundNumber = isPayoffRound ? payoffFirstRound : (occ.installmentNo ?? installment.initialNo);
            const basePrincipal = decrypt(occ.principalCipher, 'expense_occurrences', occ.id, 'principal') ?? '0';
            const fee = decrypt(occ.feeCipher, 'expense_occurrences', occ.id, 'fee') ?? '0';
            const payable = decrypt(occ.payableCipher, 'expense_occurrences', occ.id, 'payable') ?? '0';
            const effectiveDate = occ.scheduledOn ?? occ.budgetMonth;
            const splits = splitsByOccurrenceId.get(occ.id) ?? [];
            const recoveries = recoveriesByOccurrenceId.get(occ.id) ?? [];
            const recoverySum = recoveries.reduce((sum, rec) => sum + parseIntAmount(rec.targetAmount), 0);

            const currentNo = occ.installmentNo;
            const lockedSiblings = siblingMeta.filter((sib) => sib.id !== occ.id && (sib.installmentNo === null || sib.status !== 'needs_preparation'));
            const fixedPrincipalSum =
              currentNo !== null
                ? computePriorInstallmentPrincipal(parseIntAmount(approvedAmount) - parseIntAmount(cardDiscount), installment.totalCount, installment.initialNo) +
                  siblingMeta.filter((sib) => (sib.installmentNo ?? 0) < currentNo || (sib.id !== occ.id && sib.status !== 'needs_preparation')).reduce((sum, sib) => sum + sib.principal, 0)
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
                discountPerformanceRule: expense.discountPerformanceRule as CardDiscountPerformanceRule | null,
                ...decodePrepaidDetails(decrypt(expense.prepaidDetailsCipher, 'expenses', expense.id, 'prepaid_details')),
                cardPoints:
                  occ.cardPointsCipher != null
                    ? decrypt(occ.cardPointsCipher, 'expense_occurrences', occ.id, 'card_points')
                    : occ.installmentNo === null || occ.installmentNo === 1
                      ? cardPoints
                      : null,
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

        const firstUnpaid = rounds.find((round) => !round.isPayoffRound && round.status !== 'paid');
        const credit = firstUnpaid ? creditFor?.(occurrenceById.get(firstUnpaid.id), expOccurrences) : 0;
        const firstCategoryId = rounds[0]?.occurrenceRecord.splits[0]?.categoryId;
        const categoryName = firstCategoryId ? (categoryNameById.get(firstCategoryId) ?? '기타') : '기타';
        const includeInCardPerformance = rounds.some((round) => round.occurrenceRecord.performanceState === 'included' || round.occurrenceRecord.performanceState === 'unknown');
        const isEarlyPaid = installment.status === 'early_paid';
        const isCompleted = isEarlyPaid || (rounds.length > 0 && rounds.every((round) => round.status === 'paid'));

        const payoffRounds = rounds.filter((round) => round.isPayoffRound);
        const latestPayoffRound = [...payoffRounds].sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0];
        const totalPayoffAmount = payoffRounds.reduce((sum, round) => sum + parseIntAmount(round.amount), 0);
        const latestRound = [...rounds].sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0];
        const settledNote =
          isEarlyPaid && latestPayoffRound
            ? payoffRounds.length > 1
              ? `${latestPayoffRound.yearMonth} 선결제 완료 · 총 ${formatWon(totalPayoffAmount)}`
              : `${latestPayoffRound.yearMonth} 선결제 · ${formatWon(totalPayoffAmount)}`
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
          ...(credit ? { prepayCredit: String(credit) } : {}),
          defaultPrepayMethod: methods.get(expense.cardId ?? '') ?? 'equal',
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

  /** 선결제 검토와 실행에서 같은 미납 회차와 회수 연결을 검사하고, 실행할 때는 검토한 버전까지 대조한다. */
  async checkPrepayment(tx: Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0], ledgerId: string, installmentId: string, rounds?: PrepayInstallmentInput['rounds']) {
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
      throw new BadRequestException('진행 중인 할부만 선결제할 수 있어요.');
    }

    const activeRounds = await tx
      .select()
      .from(expenseOccurrences)
      .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.expenseId, joined.expense.id), isNull(expenseOccurrences.deletedAt)))
      .orderBy(asc(expenseOccurrences.installmentNo));

    const remainingRegularRounds = activeRounds.filter((occ) => occ.installmentNo !== null && occ.status !== 'paid');
    if (remainingRegularRounds.length === 0) {
      throw new BadRequestException('남은 미납부 회차가 없어요.');
    }

    if (rounds && (rounds.length !== remainingRegularRounds.length || remainingRegularRounds.some((occ, i) => rounds[i]?.id !== occ.id || rounds[i]?.version !== occ.version.toString()))) {
      throw new ConflictException('할부 회차가 변경되었어요. 새로고침 후 다시 시도해 주세요.');
    }
    const roundIds = remainingRegularRounds.map((occ) => occ.id);
    const linkedReceivables = await tx
      .select({ id: receivables.id })
      .from(receivables)
      .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, roundIds), eq(receivables.state, 'active')));

    if (linkedReceivables.length > 0) {
      throw new BadRequestException('남은 회차에 지출금 회수 내역이 연결되어 있어요. 해당 회차의 회수 설정을 먼저 정리해 주세요.');
    }

    return { joined, activeRounds, remainingRegularRounds, roundIds };
  }

  async prepay(auth: AuthenticatedRequest['authenticated'], ledgerId: string, installmentId: string, input: PrepayInstallmentInput, secret: string): Promise<PrepayInstallmentResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const now = new Date();
      const budgetMonthDate = `${input.budgetMonth}-01`;
      const payoffAmount = parseIntAmount(input.payoffAmount);
      const payoffFee = parseIntAmount(input.payoffFee);
      const payoffPrincipal = payoffAmount - payoffFee;
      if (payoffPrincipal <= 0) {
        throw new BadRequestException('선결제 금액을 1원 이상의 정수로 입력해 주세요.');
      }

      const enc = (table: string, rowId: string, field: string, value: string | null) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      const payoffOccurrenceId = randomUUID();

      const txResult = await this.db.orm.transaction(async (tx) => {
        const { joined, activeRounds, remainingRegularRounds, roundIds } = await this.checkPrepayment(tx, ledgerId, installmentId, input.rounds);
        const principals = remainingRegularRounds.map((occ) =>
          parseIntAmount(this.crypto.decrypt(key, occ.principalCipher, `ledger:${ledgerId}:expense_occurrences:${occ.id}:principal:${nameVersion}`))
        );
        if (payoffPrincipal > principals.reduce((sum, value) => sum + value, 0)) throw new BadRequestException('남은 원금보다 많이 선결제할 수 없어요.');
        const nextPrincipals = prepayPrincipals(principals, payoffPrincipal, input.method);
        const closedRounds = remainingRegularRounds.filter((_, i) => nextPrincipals[i] === 0);
        const closedOccurrenceIds = closedRounds.map((occ) => occ.id);
        const firstRound = remainingRegularRounds[0]!;
        const reflections = aggregateBalanceReflections(input.balanceReflections ?? []);
        const paymentId = firstRound.paymentAssetId;
        const sameAccount = firstRound.fundingAssetId === paymentId;
        const fromAnotherAccount = input.status === 'paid' && reflections.length > 0 && reflections[0]?.accountId !== paymentId;
        const fees = remainingRegularRounds.map((rem) =>
          rem.feeCipher ? parseIntAmount(this.crypto.decrypt(key, rem.feeCipher, `ledger:${ledgerId}:expense_occurrences:${rem.id}:fee:${nameVersion}`)) : 0
        );
        const pending = remainingRegularRounds.map((occ, i) => (occ.status === 'pending' ? principals[i]! + fees[i]! : 0));
        const available = pending.reduce((sum, value, i) => (remainingRegularRounds[i]!.paymentAssetId === paymentId ? sum + value : sum), 0);
        const credit = activeRounds.some((occ) => occ.installmentNo === null) ? (await this.loadPrepayCredits(tx, ledgerId, key, nameVersion))(firstRound, activeRounds) : 0;
        const { reserved, creditUsed, transfer } = prepayFunding(payoffAmount, available, credit, fromAnotherAccount ? 'needs_preparation' : input.status, sameAccount);
        if (reflections.length) {
          const validPayment = input.status === 'paid' && reflections.length === 1 && reflections[0]!.netDelta === -BigInt(payoffAmount);
          const validTransfer =
            transfer > 0 &&
            reflections.length === 2 &&
            reflections.some((row) => row.accountId === paymentId && row.netDelta === BigInt(transfer)) &&
            reflections.some((row) => row.accountId !== paymentId && row.netDelta === -BigInt(transfer));
          if (!validPayment && !validTransfer) throw new BadRequestException('확보한 금액과 추가 이체액을 다시 확인해 주세요.');
        }
        const operationId = await this.createOperation(tx, key, ledgerId, access.memberId, 'installment_early_payoff', input, now);
        let monthlyPerformance = false;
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
              monthlyPerformance = true;
              performanceAmount = payoffAmount;
            } else {
              // 승인월 전액 반영 할부: 이미 납부된 1회차에 실적이 남아 있으면 중복 합산하지 않고,
              // 1회차가 이번 선결제로 함께 삭제되는 경우에만 승인월 인정 실적을 보존한다.
              const preservedPerformanceSum = closedRounds.reduce((sum, occ) => {
                if (occ.performanceState !== 'included' || !occ.performanceAmountCipher) return sum;
                return sum + parseIntAmount(this.crypto.decrypt(key, occ.performanceAmountCipher, `ledger:${ledgerId}:expense_occurrences:${occ.id}:performance_amount:${nameVersion}`));
              }, 0);
              if (preservedPerformanceSum > 0) {
                performanceState = 'included';
                performanceAmount = preservedPerformanceSum;
              } else {
                performanceState = 'excluded';
                performanceAmount = 0;
              }
            }
          }
        }

        const closedRoundIds = new Set(closedRounds.map((occ) => occ.id));
        let consumedLegacyExpensePoints = false;
        const transferredPoints = closedRounds.reduce((sum, occ) => {
          if (occ.cardPointsCipher != null) {
            return sum + parseIntAmount(this.crypto.decrypt(key, occ.cardPointsCipher, `ledger:${ledgerId}:expense_occurrences:${occ.id}:card_points:${nameVersion}`));
          }
          if (occ.installmentNo === 1 && joined.expense.cardPointsCipher != null && !consumedLegacyExpensePoints) {
            consumedLegacyExpensePoints = true;
            return sum + parseIntAmount(this.crypto.decrypt(key, joined.expense.cardPointsCipher, `ledger:${ledgerId}:expenses:${joined.expense.id}:card_points:${nameVersion}`));
          }
          return sum;
        }, 0);

        await tx.insert(expenseOccurrences).values({
          id: payoffOccurrenceId,
          ledgerId,
          expenseId: joined.expense.id,
          budgetMonth: budgetMonthDate,
          scheduledOn: input.payoffDate,
          installmentNo: null,
          status: input.status,
          fundingAssetId: firstRound.fundingAssetId,
          paymentAssetId: firstRound.paymentAssetId,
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
          performanceAmountCipher: performanceAmount !== null ? enc('expense_occurrences', payoffOccurrenceId, 'performance_amount', String(performanceAmount)) : null,
          cardPointsCipher: transferredPoints > 0 ? enc('expense_occurrences', payoffOccurrenceId, 'card_points', String(transferredPoints)) : null
        });
        if (consumedLegacyExpensePoints) {
          await tx.update(expenses).set({ cardPointsCipher: null, updatedAt: now }).where(and(eq(expenses.ledgerId, ledgerId), eq(expenses.id, joined.expense.id)));
        }

        const roundSplits = await tx
          .select()
          .from(expenseSplits)
          .where(and(eq(expenseSplits.ledgerId, ledgerId), inArray(expenseSplits.occurrenceId, roundIds)))
          .orderBy(asc(expenseSplits.sortOrder));

        const templateSplits = roundSplits.filter((split) => split.occurrenceId === firstRound.id);
        const gross = (split: typeof expenseSplits.$inferSelect) => parseIntAmount(this.crypto.decrypt(key, split.grossCipher, `ledger:${ledgerId}:expense_splits:${split.id}:gross:${nameVersion}`));
        const splitDiscount = (split: typeof expenseSplits.$inferSelect) =>
          split.discountCipher != null ? parseIntAmount(this.crypto.decrypt(key, split.discountCipher, `ledger:${ledgerId}:expense_splits:${split.id}:discount:${nameVersion}`)) : 0;
        const transferredDiscount = roundSplits.filter((split) => closedRoundIds.has(split.occurrenceId)).reduce((sum, split) => sum + splitDiscount(split), 0);
        const share = (amount: number, weight: number, total: number) => (total > 0 ? Number((BigInt(amount) * BigInt(weight)) / BigInt(total)) : 0);
        if (templateSplits.length > 0) {
          const baseTotal = templateSplits.reduce((sum, s) => sum + gross(s), 0);
          let allocatedPrincipal = 0;
          let allocatedDiscount = 0;
          let allocatedFee = 0;

          await tx.insert(expenseSplits).values(
            templateSplits.map((split, index) => {
              const newSplitId = randomUUID();
              const rawGross = gross(split);
              const nextPrincipal = index === templateSplits.length - 1 ? Math.max(0, payoffPrincipal - allocatedPrincipal) : share(payoffPrincipal, rawGross, baseTotal);
              const nextDiscount = index === templateSplits.length - 1 ? Math.max(0, transferredDiscount - allocatedDiscount) : share(transferredDiscount, rawGross, baseTotal);
              const nextFee = index === templateSplits.length - 1 ? Math.max(0, payoffFee - allocatedFee) : share(payoffFee, rawGross, baseTotal);
              allocatedPrincipal += nextPrincipal;
              allocatedDiscount += nextDiscount;
              allocatedFee += nextFee;

              const taxFactsRaw = split.taxFactsCipher ? this.crypto.decrypt(key, split.taxFactsCipher, `ledger:${ledgerId}:expense_splits:${split.id}:tax_facts:${nameVersion}`) : null;
              return {
                id: newSplitId,
                ledgerId,
                occurrenceId: payoffOccurrenceId,
                categoryId: split.categoryId,
                grossCipher: enc('expense_splits', newSplitId, 'gross', String(nextPrincipal + nextDiscount))!,
                discountCipher: enc('expense_splits', newSplitId, 'discount', String(nextDiscount))!,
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
            sourceAssetId: firstRound.fundingAssetId,
            paymentAssetId: firstRound.paymentAssetId,
            reversesId: null,
            createdAt: now
          });
        }

        const adjustedAccounts = await this.applyBalanceReflections(tx, key, nameVersion, ledgerId, access.memberId, input.balanceReflections ?? [], operationId, now);

        const closureId = randomUUID();
        await tx.insert(installmentClosures).values({
          id: closureId,
          ledgerId,
          installmentId: joined.installment.id,
          payoffOccurrenceId,
          operationId,
          createdAt: now
        });

        const adjustCredit = async (round: typeof firstRound, delta: number) => {
          if (!delta || round.fundingAssetId === round.paymentAssetId) return;
          const id = randomUUID();
          await tx.insert(fundAdjustments).values({
            id,
            ledgerId,
            operationId,
            assetId: round.paymentAssetId,
            sourceAssetId: round.fundingAssetId,
            occurrenceId: payoffOccurrenceId,
            amountCipher: enc('fund_adjustments', id, 'amount', String(delta))!,
            createdAt: now
          });
        };
        await adjustCredit(firstRound, creditUsed);
        let toUse = reserved;
        for (const [i, rem] of remainingRegularRounds.entries()) {
          const principal = nextPrincipals[i]!;
          const payable = principal > 0 ? principal + fees[i]! : 0;
          const used = rem.paymentAssetId === paymentId ? Math.min(toUse, pending[i]!) : 0;
          toUse -= used;
          const left = pending[i]! - used;
          // 일부만 남은 확보금은 다음 납부 준비 시 차감하고, 전액이 확보된 회차만 대기로 유지한다.
          const keepPending = rem.status === 'pending' && payable > 0 && (left >= payable || rem.fundingAssetId === rem.paymentAssetId);
          await adjustCredit(rem, -(left - (keepPending ? payable : 0)));
          const encryptAmount = (field: string, value: number) => enc('expense_occurrences', rem.id, field, String(value))!;
          const changes =
            principal === 0
              ? { deletedAt: now }
              : {
                  status: keepPending ? 'pending' : 'needs_preparation',
                  principalCipher: encryptAmount('principal', principal),
                  payableCipher: encryptAmount('payable', payable),
                  ...(monthlyPerformance && rem.performanceState === 'included' ? { performanceAmountCipher: encryptAmount('performance_amount', payable) } : {})
                };
          const [updated] = await tx
            .update(expenseOccurrences)
            .set({ ...changes, updatedAt: now, version: rem.version + BigInt(1) })
            .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.id, rem.id), eq(expenseOccurrences.version, rem.version), isNull(expenseOccurrences.deletedAt)))
            .returning({ id: expenseOccurrences.id });

          if (!updated) {
            throw new ConflictException('할부 회차가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
          }

          if (principal > 0 && rem.status === 'pending' && !keepPending) {
            const id = randomUUID();
            await tx.insert(fundTransitions).values({
              id,
              ledgerId,
              operationId,
              occurrenceId: rem.id,
              fromStatus: 'pending',
              toStatus: 'needs_preparation',
              appliedAmountCipher: enc('fund_transitions', id, 'applied_amount', String(pending[i]))!,
              sourceAssetId: rem.fundingAssetId,
              paymentAssetId: rem.paymentAssetId,
              createdAt: now
            });
          }
          if (principal > 0) {
            if (principal !== principals[i]) {
              const splits = roundSplits.filter((split) => split.occurrenceId === rem.id);
              const total = splits.reduce((sum, split) => sum + gross(split), 0);
              let left = principal;
              for (const [index, split] of splits.entries()) {
                const amount = index === splits.length - 1 ? left : share(principal, gross(split), total);
                left -= amount;
                await tx
                  .update(expenseSplits)
                  .set({
                    grossCipher: enc('expense_splits', split.id, 'gross', String(amount))!,
                    discountCipher: enc('expense_splits', split.id, 'discount', '0')!
                  })
                  .where(and(eq(expenseSplits.ledgerId, ledgerId), eq(expenseSplits.id, split.id)));
              }
            }
            continue;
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

        const isFullySettled = closedRounds.length === remainingRegularRounds.length;
        if (isFullySettled) {
          await tx
            .update(installments)
            .set({ status: 'early_paid', completedAt: now, updatedAt: now })
            .where(and(eq(installments.ledgerId, ledgerId), eq(installments.id, joined.installment.id)));
        } else {
          await tx
            .update(installments)
            .set({ updatedAt: now })
            .where(and(eq(installments.ledgerId, ledgerId), eq(installments.id, joined.installment.id)));
        }

        const affectedMonths = Array.from(new Set([budgetMonthDate, ...remainingRegularRounds.map((occ) => occ.budgetMonth)]));
        await this.settlementTotals.markExpenseMonthsDirty(tx, ledgerId, affectedMonths);

        const auditId = randomUUID();
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: access.memberId,
          operationId,
          entityType: 'installment',
          entityId: joined.installment.id,
          action: isFullySettled ? 'early_paid' : 'prepaid',
          beforeCipher: enc('audit_events', auditId, 'before', JSON.stringify({ closedOccurrenceIds })),
          afterCipher: enc('audit_events', auditId, 'after', JSON.stringify({ payoffOccurrenceId, payoffAmount, isFullySettled })),
          occurredAt: now,
          actorKind: 'member'
        });

        return { isFullySettled, closedOccurrenceIds, adjustedAccounts };
      });

      return {
        ok: true,
        installmentId,
        payoffOccurrenceId,
        isFullySettled: txResult.isFullySettled,
        closedOccurrenceIds: txResult.closedOccurrenceIds,
        ...(txResult.adjustedAccounts.length > 0 ? { adjustedAccounts: txResult.adjustedAccounts } : {})
      };
    } finally {
      key.fill(0);
    }
  }

  private async applyBalanceReflections(
    tx: DbTransaction,
    key: Buffer,
    nameVersion: number,
    ledgerId: string,
    actorMemberId: string,
    reflections: readonly InstallmentBalanceReflectionInput[],
    operationId: string,
    now: Date
  ): Promise<PrepayAdjustedAccountDto[]> {
    if (!reflections.length) return [];

    const adjusted: PrepayAdjustedAccountDto[] = [];
    for (const { accountId, accountVersion, netDelta } of aggregateBalanceReflections(reflections)) {
      const [asset] = await tx
        .select()
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, accountId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false)))
        .limit(1);

      if (!asset || !SOURCE_ACCOUNT_SUBTYPES.has(asset.subtype) || asset.valuationMode !== 'manual') {
        throw new BadRequestException('선택한 계좌의 잔액을 반영할 수 없습니다.');
      }
      if (accountVersion !== asset.version) {
        throw new ConflictException('계좌 잔액이 다른 곳에서 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
      }

      const previousBalance = asset.balanceCipher ? this.crypto.decrypt(key, asset.balanceCipher, `ledger:${ledgerId}:assets:${asset.id}:balance:${nameVersion}`) : '0';
      const nextBalance = BigInt(previousBalance ?? '0') + netDelta;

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
        throw new ConflictException('계좌 잔액이 다른 곳에서 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
      }

      const assetEventId = randomUUID();
      await tx.insert(assetEvents).values({
        id: assetEventId,
        ledgerId,
        assetId: asset.id,
        operationId,
        kind: 'fund_status_transition',
        valueKind: 'balance',
        effectRole: netDelta >= BigInt(0) ? 'destination' : 'source',
        beforeCipher: this.crypto.encrypt(key, previousBalance ?? '0', `ledger:${ledgerId}:asset_events:${assetEventId}:before:${nameVersion}`, nameVersion),
        afterCipher: this.crypto.encrypt(key, nextBalance.toString(), `ledger:${ledgerId}:asset_events:${assetEventId}:after:${nameVersion}`, nameVersion),
        deltaCipher: this.crypto.encrypt(key, netDelta.toString(), `ledger:${ledgerId}:asset_events:${assetEventId}:delta:${nameVersion}`, nameVersion),
        actorMemberId,
        occurredAt: now
      });

      adjusted.push({ id: updatedAsset.id, balance: nextBalance.toString(), version: updatedAsset.version.toString() });
    }

    return adjusted;
  }

  /** 할부 삭제는 전체 회차에 영향을 주므로 미납 여부와 회수 연결을 한 트랜잭션에서 확인한다. */
  async checkInstallmentDeletion(tx: Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0], ledgerId: string, installmentId: string) {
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
      throw new BadRequestException('납부 대기·납부 완료 상태의 회차가 포함된 할부는 삭제할 수 없어요. 모든 회차를 납부 준비 상태로 변경한 뒤 삭제해 주세요.');
    }

    const roundIds = activeRounds.map((occ) => occ.id);
    const linkedReceivables = await tx
      .select({ id: receivables.id })
      .from(receivables)
      .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, roundIds), eq(receivables.state, 'active')));

    if (linkedReceivables.length > 0) {
      throw new BadRequestException('회차에 지출금 회수 내역이 연결된 할부는 삭제할 수 없어요. 회수 설정을 먼저 해제해 주세요.');
    }

    return { joined, activeRounds, roundIds };
  }

  async deleteInstallment(auth: AuthenticatedRequest['authenticated'], ledgerId: string, installmentId: string, secret: string): Promise<DeleteInstallmentResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const now = new Date();
      const enc = (table: string, rowId: string, field: string, value: string) => this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      const deletedOccurrenceIds = await this.db.orm.transaction(async (tx) => {
        const { joined, activeRounds, roundIds } = await this.checkInstallmentDeletion(tx, ledgerId, installmentId);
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
