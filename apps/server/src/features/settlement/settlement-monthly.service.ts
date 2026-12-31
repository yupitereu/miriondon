import { randomUUID } from 'node:crypto';

import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { getKstDateParts } from '@repo/domain';
import { and, asc, eq, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { getCardBillingCycles } from '../../infra/database/card-billing-cycles';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assets,
  cardConditions,
  cardConditionTiers,
  cardPerformanceRules,
  cards,
  categories,
  expenseOccurrences,
  expenses,
  expenseSplits,
  ledgerInitialCarryovers,
  ledgers,
  ledgerMonths,
  monthlyBudgets,
  receivables
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { readOccurrenceCardPoints } from '../expenses/occurrence-card-points';
import { LedgerMonthsService } from '../ledger-months/ledger-months.service';
import { shiftMonth, toMonthDate } from '../ledger-months/month-date';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';

import { cycleKey, resolveCardBilling } from './card-billing.calculator';
import { quarterAmount, quarterWindow, type QuarterPerformanceEntry } from './card-quarter.calculator';
import { allocateOccurrenceCategoryExpenses, createDailyExpenses } from './expense-allocation';
import { SettlementTotalsService } from './settlement-totals.service';
import type {
  MonthlyQueryInput,
  MonthlySettlementResponseDto,
  SettlementAccountPaymentDto,
  SettlementAccountPaymentItemDto,
  SettlementCardBillDto,
  UpdateInitialCarryoversInput,
  UpdateMonthlyBudgetsInput
} from './settlement.dto';

/** 예정 거래가 없는 달은 기존 실적을 그대로 사용한다. 예정 거래만 있으면 현재 실적은 0원이다. */
export const performanceThroughToday = (items: { planned: boolean; performanceAmount: number }[]) =>
  items.some((item) => item.planned) ? { amountThroughToday: items.reduce((sum, item) => (item.planned ? sum : sum + item.performanceAmount), 0) } : {};

/** 실적 인정 여부가 불분명한 예정 거래가 있어도 오늘까지의 분기 실적은 별도로 계산한다. */
export const quarterPerformance = (entries: (QuarterPerformanceEntry & { planned: boolean })[], start: string, end: string) => {
  const currentAmount = quarterAmount(entries, start, end);
  if (!entries.some((entry) => entry.planned && entry.state !== 'excluded' && entry.month >= start && entry.month <= end)) return { currentAmount };
  return {
    currentAmount,
    amountThroughToday: quarterAmount(
      entries.filter((entry) => !entry.planned),
      start,
      end
    )
  };
};

const parseIntAmount = (raw: string | null | undefined) => {
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) ? parsed : 0;
};

/** 선택 월의 각 회차·선결제 건별 혜택을 중복 없이 거래처별로 합산한다. */
export const groupCardMerchantBenefits = <T extends { expenseId: string; occurrenceId?: string; budgetMonth?: string; cardId: string | null; transactionDate: string }>(
  occurrences: T[],
  cardId: string,
  month: string,
  readBenefit: (occ: T) => { merchant: string; discount: number; points: number }
) => {
  const seenKeys = new Set<string>();
  const benefits = new Map<string, { merchant: string; discount: number; points: number }>();
  for (const occ of occurrences) {
    const key = occ.occurrenceId ?? occ.expenseId;
    const targetMonth = (occ.budgetMonth ?? occ.transactionDate).slice(0, 7);
    if (occ.cardId !== cardId || targetMonth !== month.slice(0, 7) || seenKeys.has(key)) continue;
    seenKeys.add(key);
    const item = readBenefit(occ);
    if (!item.discount && !item.points) continue;
    const merchant = item.merchant.trim() || '거래처 미입력';
    const benefit = benefits.get(merchant) ?? { merchant, discount: 0, points: 0 };
    benefit.discount += item.discount;
    benefit.points += item.points;
    benefits.set(merchant, benefit);
  }
  return Array.from(benefits.values()).sort((a, b) => a.merchant.localeCompare(b.merchant, 'ko'));
};

export function groupAccountPayments<
  T extends { occurrenceId: string; paymentAssetId: string; transactionDate: string; status: string; cardId: string | null; billing?: ReturnType<typeof resolveCardBilling> }
>(
  occurrences: readonly T[],
  targetMonth: string,
  previousMonth: string,
  assets: ReadonlyMap<string, { name: string; ownerMemberId: string }>,
  cards: ReadonlyMap<string, { name: string }>,
  readPayable: (occ: T) => number,
  readTransferName: (occ: T) => string
) {
  const accounts = new Map<string, SettlementAccountPaymentDto>();
  const cardEntries = new Map<string, SettlementAccountPaymentItemDto>();
  for (const occ of occurrences) {
    const dueMonth = occ.billing?.withdrawalMonth ?? occ.transactionDate.slice(0, 7) + '-01';
    const previous = dueMonth === previousMonth;
    if (!previous && dueMonth !== targetMonth) continue;
    if (occ.status !== 'needs_preparation' && occ.status !== 'pending') continue;
    const amount = readPayable(occ);
    if (amount <= 0) continue;
    const accountId = occ.paymentAssetId;
    let account = accounts.get(accountId);
    if (!account) {
      const asset = assets.get(accountId);
      account = { accountId, accountName: asset?.name ?? '결제 계좌 미지정', ownerMemberId: asset?.ownerMemberId ?? '', totalDue: 0, previousMonthUnpaid: 0, entries: [], previousMonthEntries: [] };
      accounts.set(accountId, account);
    }
    const card = occ.cardId ? cards.get(occ.cardId) : undefined;
    const date = occ.billing?.withdrawalDate ?? occ.transactionDate.slice(5, 10).replace('-', '.');
    const entries = previous ? account.previousMonthEntries : account.entries;
    const groupId = occ.billing && occ.cardId ? `${accountId}:${occ.cardId}:${dueMonth}:${date}` : null;
    const existing = groupId ? cardEntries.get(groupId) : undefined;
    if (existing) existing.amount += amount;
    else {
      const entry: SettlementAccountPaymentItemDto = { id: groupId ?? occ.occurrenceId, name: card?.name ?? readTransferName(occ), amount, date, kind: card ? 'card' : 'transfer' };
      entries.push(entry);
      if (groupId) cardEntries.set(groupId, entry);
    }
    if (previous) account.previousMonthUnpaid += amount;
    else account.totalDue += amount;
  }
  for (const account of accounts.values()) {
    account.entries.sort((a, b) => a.date.localeCompare(b.date));
    account.previousMonthEntries.sort((a, b) => a.date.localeCompare(b.date));
  }
  return Array.from(accounts.values());
}

const NO_PERFORMANCE_CONDITION_PATTERN = /(?:실적|이용\s*금액)\s*조건\s*없음/;

export const isNoPerformanceCondition = (condition: Pick<typeof cardConditions.$inferSelect, 'performancePeriod' | 'performanceDescription'> | undefined, hasPerformanceRules: boolean) =>
  Boolean(condition) &&
  !hasPerformanceRules &&
  (condition!.performancePeriod === 'none' ||
    (condition!.performancePeriod === 'unknown' && Boolean(condition!.performanceDescription && NO_PERFORMANCE_CONDITION_PATTERN.test(condition!.performanceDescription))));

export const hasIncompleteCardConditions = (
  condition: Pick<typeof cardConditions.$inferSelect, 'performancePeriod' | 'performanceDescription'> | undefined,
  _cardType: string,
  hasPerformanceRules: boolean
) => !condition || (!hasPerformanceRules && !isNoPerformanceCondition(condition, hasPerformanceRules) && (!condition.performancePeriod || condition.performancePeriod === 'unknown'));

@Injectable()
export class SettlementMonthlyService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService,
    private readonly totals: SettlementTotalsService,
    private readonly months: LedgerMonthsService
  ) {}

  async getMonthly(auth: AuthenticatedRequest['authenticated'], ledgerId: string, query: MonthlyQueryInput, secret: string): Promise<MonthlySettlementResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const seoulToday = getKstDateParts();
      const year = query.year ?? seoulToday.year;
      const month = query.month ?? seoulToday.month;
      const prev = shiftMonth(year, month, -1);
      const next = shiftMonth(year, month, 1);

      const targetMonthDate = toMonthDate(year, month);
      const prevMonthDate = toMonthDate(prev.year, prev.month);
      const nextMonthDate = toMonthDate(next.year, next.month);
      const yearStartDate = toMonthDate(year, 1);

      const decrypt = (cipher: Buffer | null | undefined, table: string, id: string, column: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${id}:${column}:${nameVersion}`) : null;

      const [ledgerRows, yearMonthRows, categoryRows, assetRows, cardRows] = await Promise.all([
        this.db.orm.select({ onboardingCheckedSteps: ledgers.onboardingCheckedSteps, onboardingDismissedAt: ledgers.onboardingDismissedAt }).from(ledgers).where(eq(ledgers.id, ledgerId)),
        this.db.orm
          .select({ id: ledgerMonths.id, month: ledgerMonths.month, totalsVersion: ledgerMonths.totalsVersion })
          .from(ledgerMonths)
          .where(eq(ledgerMonths.ledgerId, ledgerId))
          .orderBy(asc(ledgerMonths.month)),
        this.db.orm
          .select()
          .from(categories)
          .where(and(eq(categories.ledgerId, ledgerId), eq(categories.status, 'active')))
          .orderBy(asc(categories.sortOrder)),
        this.db.orm
          .select()
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false)))
          .orderBy(asc(assets.sortOrder), asc(assets.createdAt)),
        this.db.orm
          .select()
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted')))
          .orderBy(asc(cards.sortOrder), asc(cards.createdAt))
      ]);

      const createdMonths = yearMonthRows
        .filter((row) => row.month.slice(0, 4) === String(year))
        .map((row) => Number.parseInt(row.month.slice(5, 7), 10))
        .filter((m) => m >= 1 && m <= 12);
      const targetMonthRow = yearMonthRows.find((row) => row.month === targetMonthDate);
      const { carry: carryOverByCategory, initialCarryovers } = await this.totals.readCarryOver(ledgerId, year, month, key, nameVersion);
      const targetMonthSource = targetMonthRow ? [targetMonthRow] : [];
      const targetMonthTotals = await this.totals.readMonthlyTotals(ledgerId, targetMonthSource, key, nameVersion);

      // 1. Budgets & carryOver
      const budgetRows = targetMonthRow
        ? await this.db.orm
            .select()
            .from(monthlyBudgets)
            .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, targetMonthRow.id)))
        : [];

      const isMonthCreated = budgetRows.length > 0;
      // 과거 장부는 기존 범위를 유지하고, 당월부터는 예산 행이 누락된 활성 분류도 표시한다.
      const includeActive = targetMonthDate >= seoulToday.monthDate || !isMonthCreated;
      const hasMonthBudgets = categoryRows.length > 0;

      // 2. Expenses & occurrences across year (up to targetMonth) + previous month (for cross-year Jan comparison)
      const previousQuarter = quarterWindow(year, month, -1);
      const expenseStartDate = previousQuarter.start < yearStartDate ? previousQuarter.start : yearStartDate;
      // 청구월은 이용월에서 최대 두 달 뒤이며 휴일 이월로 한 달 더 넘어갈 수 있다.
      const earliestUsage = shiftMonth(year, month, -4);
      const afterNext = shiftMonth(year, month, 2);
      const annualRuleStart = shiftMonth(year, month, -11);
      const allOccurrences = await this.db.orm
        .select({
          occurrenceId: expenseOccurrences.id,
          expenseId: expenseOccurrences.expenseId,
          budgetMonth: expenseOccurrences.budgetMonth,
          scheduledOn: expenseOccurrences.scheduledOn,
          installmentNo: expenseOccurrences.installmentNo,
          status: expenseOccurrences.status,
          paymentAssetId: expenseOccurrences.paymentAssetId,
          payableCipher: expenseOccurrences.payableCipher,
          performanceState: expenseOccurrences.performanceState,
          performanceAmountCipher: expenseOccurrences.performanceAmountCipher,
          occurrenceCardPointsCipher: expenseOccurrences.cardPointsCipher,
          cardId: expenses.cardId,
          ownerMemberId: expenses.ownerMemberId,
          sourceKind: expenses.sourceKind,
          merchantCipher: expenses.merchantCipher,
          discountAmountCipher: expenses.discountAmountCipher,
          cardPointsCipher: expenses.cardPointsCipher,
          transactionDate: expenses.transactionDate
        })
        .from(expenseOccurrences)
        .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
        .where(
          and(
            eq(expenseOccurrences.ledgerId, ledgerId),
            isNull(expenseOccurrences.deletedAt),
            isNull(expenses.deletedAt),
            or(
              and(gte(expenseOccurrences.budgetMonth, expenseStartDate), lte(expenseOccurrences.budgetMonth, nextMonthDate)),
              ...(cardRows.some((card) => card.status === 'active' && card.annualFeeMonth != null)
                ? [
                    and(
                      sql`${expenses.cardId} is not null`,
                      gte(expenseOccurrences.budgetMonth, toMonthDate(annualRuleStart.year, annualRuleStart.month)),
                      lte(expenseOccurrences.budgetMonth, targetMonthDate)
                    )
                  ]
                : []),
              sql`${expenses.transactionDate} >= ${prevMonthDate}::date and ${expenses.transactionDate} < ${toMonthDate(afterNext.year, afterNext.month)}::date`,
              sql`${expenses.cardId} is not null and
                date_trunc('month', ${expenses.transactionDate}::timestamp) + (coalesce(${expenseOccurrences.installmentNo}, 1) - 1) * interval '1 month'
                between ${toMonthDate(earliestUsage.year, earliestUsage.month)}::date and ${nextMonthDate}::date`
            )
          )
        );

      // 카드 실적·청구에는 전체 조회 범위가 필요하고, 분할 및 회수금 배분은 비교할 두 달만 필요하다.
      const occurrenceRows = allOccurrences.filter((occ) => occ.budgetMonth === targetMonthDate || occ.budgetMonth === prevMonthDate);
      const occurrenceIds = occurrenceRows.map((o) => o.occurrenceId);
      const [splitRows, receivableRows] = occurrenceIds.length
        ? await Promise.all([
            this.db.orm
              .select({
                id: expenseSplits.id,
                occurrenceId: expenseSplits.occurrenceId,
                categoryId: expenseSplits.categoryId,
                grossCipher: expenseSplits.grossCipher,
                discountCipher: expenseSplits.discountCipher,
                feeCipher: expenseSplits.feeCipher
              })
              .from(expenseSplits)
              .where(and(eq(expenseSplits.ledgerId, ledgerId), inArray(expenseSplits.occurrenceId, occurrenceIds)))
              .orderBy(asc(expenseSplits.occurrenceId), asc(expenseSplits.allocationOrder)),
            this.db.orm
              .select({ id: receivables.id, occurrenceId: receivables.occurrenceId, targetCipher: receivables.targetCipher })
              .from(receivables)
              .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, occurrenceIds), eq(receivables.state, 'active')))
          ])
        : [[], []];

      const receivableTargetByOccurrenceId = new Map<string, number>();
      for (const rec of receivableRows) {
        const target = parseIntAmount(decrypt(rec.targetCipher, 'receivables', rec.id, 'target'));
        receivableTargetByOccurrenceId.set(rec.occurrenceId, (receivableTargetByOccurrenceId.get(rec.occurrenceId) ?? 0) + target);
      }

      const splitsByOccurrenceId = new Map<string, Array<{ categoryId: string; amount: number }>>();
      const discountByOccurrenceId = new Map<string, number>();
      for (const split of splitRows) {
        const gross = parseIntAmount(decrypt(split.grossCipher, 'expense_splits', split.id, 'gross'));
        const discount = parseIntAmount(decrypt(split.discountCipher, 'expense_splits', split.id, 'discount'));
        const fee = parseIntAmount(decrypt(split.feeCipher, 'expense_splits', split.id, 'fee'));
        const net = gross - discount + fee;
        const list = splitsByOccurrenceId.get(split.occurrenceId) ?? [];
        list.push({ categoryId: split.categoryId, amount: net });
        splitsByOccurrenceId.set(split.occurrenceId, list);
        discountByOccurrenceId.set(split.occurrenceId, (discountByOccurrenceId.get(split.occurrenceId) ?? 0) + discount);
      }
      for (const [occurrenceId, splits] of splitsByOccurrenceId.entries()) {
        splitsByOccurrenceId.set(occurrenceId, allocateOccurrenceCategoryExpenses(splits, receivableTargetByOccurrenceId.get(occurrenceId) ?? 0));
      }

      const targetBudgetByCategory = new Map<string, number>();
      for (const b of budgetRows) {
        const amount = parseIntAmount(decrypt(b.budgetCipher, 'monthly_budgets', b.id, 'budget'));
        targetBudgetByCategory.set(b.categoryId, amount);
      }

      const targetSpentByCategory = new Map(targetMonthTotals.map((total) => [total.categoryId, total.expense]));
      const targetSpentByCategoryAndMember = new Map(targetMonthTotals.map((total) => [total.categoryId, total.expenseByMemberId]));
      const previousMonthExpenseByCategoryAndMember: Record<string, Record<string, number>> = {};

      const currMonthDays = new Date(year, month, 0).getDate();
      const prevMonthDays = new Date(prev.year, prev.month, 0).getDate();
      const currentDaily = createDailyExpenses(currMonthDays);
      const previousDaily = createDailyExpenses(prevMonthDays);
      const todayIso = `${seoulToday.year}-${String(seoulToday.month).padStart(2, '0')}-${String(seoulToday.day).padStart(2, '0')}`;
      const includedCategoryIds = new Set(
        categoryRows.filter((c) => includeActive || targetBudgetByCategory.has(c.id) || (initialCarryovers.amounts.has(c.id) && carryOverByCategory.has(c.id))).map((c) => c.id)
      );
      const initialCarryover =
        access.role !== 'member' && targetMonthRow && targetMonthRow.id === initialCarryovers.monthId
          ? {
              monthId: targetMonthRow.id,
              categories: categoryRows.filter((c) => includedCategoryIds.has(c.id)).map(({ id, name }) => ({ id, name, amount: initialCarryovers.amounts.get(id) ?? null }))
            }
          : null;
      const consumptionCategoryIds = new Set(categoryRows.filter((c) => c.categoryType !== 'saving_investment').map((c) => c.id));
      let plannedSpent = 0;
      let expenseCount = 0;
      const expenseCountByMemberId: Record<string, number> = {};
      const expenseStructure = {
        fixedSpent: 0,
        variableSpent: 0,
        installmentSpent: 0,
        byMemberId: {} as Record<string, { fixedSpent: number; variableSpent: number; installmentSpent: number }>
      };

      for (const occ of occurrenceRows) {
        const splits = splitsByOccurrenceId.get(occ.occurrenceId) ?? [];
        const occDate = occ.scheduledOn ?? occ.transactionDate;
        const occDay = Number.parseInt(occDate.slice(8, 10), 10);

        if (occ.budgetMonth === targetMonthDate) {
          let countedOccurrence = false;
          for (const split of splits) {
            if (!includedCategoryIds.has(split.categoryId)) continue;
            if (!countedOccurrence) {
              expenseCount += 1;
              expenseCountByMemberId[occ.ownerMemberId] = (expenseCountByMemberId[occ.ownerMemberId] ?? 0) + 1;
              countedOccurrence = true;
            }
            currentDaily.add(occ.ownerMemberId, occDay, split.amount, consumptionCategoryIds.has(split.categoryId));
            if (occDate > todayIso) {
              plannedSpent += split.amount;
            }
            const memberBucket = (expenseStructure.byMemberId[occ.ownerMemberId] ??= { fixedSpent: 0, variableSpent: 0, installmentSpent: 0 });
            if (occ.sourceKind === 'recurring') {
              expenseStructure.fixedSpent += split.amount;
              memberBucket.fixedSpent += split.amount;
            } else {
              expenseStructure.variableSpent += split.amount;
              memberBucket.variableSpent += split.amount;
              if (occ.installmentNo !== null) {
                expenseStructure.installmentSpent += split.amount;
                memberBucket.installmentSpent += split.amount;
              }
            }
          }
        }

        if (occ.budgetMonth === prevMonthDate) {
          for (const split of splits) {
            if (!previousMonthExpenseByCategoryAndMember[split.categoryId]) {
              previousMonthExpenseByCategoryAndMember[split.categoryId] = {};
            }
            const bucket = previousMonthExpenseByCategoryAndMember[split.categoryId]!;
            bucket[occ.ownerMemberId] = (bucket[occ.ownerMemberId] ?? 0) + split.amount;
            previousDaily.add(occ.ownerMemberId, occDay, split.amount, consumptionCategoryIds.has(split.categoryId));
          }
        }
      }

      const categoryItems = categoryRows
        .filter((c) => includedCategoryIds.has(c.id))
        .map((c) => {
          const fallbackDefaultBudget = parseIntAmount(decrypt(c.defaultBudgetCipher, 'categories', c.id, 'default_budget'));
          return {
            id: c.id,
            name: c.name,
            nature: c.categoryType === 'saving_investment' ? ('saving' as const) : ('consumption' as const),
            color: c.color,
            iconKey: c.iconKey,
            budget: isMonthCreated ? (targetBudgetByCategory.get(c.id) ?? 0) : fallbackDefaultBudget,
            defaultBudget: fallbackDefaultBudget,
            carryOver: carryOverByCategory.get(c.id) ?? 0,
            spent: targetSpentByCategory.get(c.id) ?? 0,
            spentByMemberId: targetSpentByCategoryAndMember.get(c.id) ?? {}
          };
        });

      const isFutureSeoulMonth = year > seoulToday.year || (year === seoulToday.year && month > seoulToday.month);
      const isCurrentSeoulMonth = year === seoulToday.year && month === seoulToday.month;
      const referenceDay = isFutureSeoulMonth ? 0 : isCurrentSeoulMonth ? Math.min(seoulToday.day, currMonthDays) : currMonthDays;

      const { all: dailyCumulativeCurrent, byMemberId: dailyCumulativeCurrentByMemberId } = currentDaily.cumulative();
      const { all: dailyCumulativePrevious, byMemberId: dailyCumulativePreviousByMemberId } = previousDaily.cumulative();

      // 3. Income totals (target month + previous month); detailed records come from the shared incomes API.
      const incomeTotals = await this.totals.ensureMonthlyIncomeTotals(ledgerId, [targetMonthDate, prevMonthDate], key, nameVersion);
      const incomeTotalsByMonth = new Map(incomeTotals.map((item) => [item.month, item.byMemberId]));
      const incomeByMemberId = incomeTotalsByMonth.get(targetMonthDate) ?? {};
      const previousMonthIncomeByMemberId = Object.fromEntries(Object.entries(incomeTotalsByMonth.get(prevMonthDate) ?? {}).map(([memberId, total]) => [memberId, total.net]));

      // 4. Account payments for the selected and previous budget months.
      const assetById = new Map(
        assetRows.map((a) => [
          a.id,
          {
            id: a.id,
            name: decrypt(a.nameCipher, 'assets', a.id, 'name') ?? '',
            ownerMemberId: a.ownerMemberId
          }
        ])
      );
      const cardMetaById = new Map(
        cardRows
          .filter((c) => c.status === 'active')
          .map((c) => [
            c.id,
            {
              id: c.id,
              name: decrypt(c.displayNameCipher, 'cards', c.id, 'display_name') ?? '',
              issuer: decrypt(c.issuerCipher, 'cards', c.id, 'issuer') ?? '',
              lastFour: decrypt(c.lastFourCipher, 'cards', c.id, 'last_four') ?? '',
              plateColor: c.plateColor ?? null,
              plateOrientation: c.plateOrientation === 'horizontal' ? ('horizontal' as const) : ('vertical' as const),
              plateLabel: c.plateLabelCipher ? decrypt(c.plateLabelCipher, 'cards', c.id, 'plate_label') : null,
              cardType: c.cardType === 'debit' ? ('debit' as const) : ('credit' as const),
              ownerMemberId: c.ownerMemberId,
              paymentDay: c.paymentDay,
              annualFeeMonth: c.annualFeeMonth,
              conditionId: c.conditionId
            }
          ])
      );

      // 5. Card billing schedules and performance
      const conditionIds = Array.from(new Set(cardRows.map((c) => c.conditionId)));
      const [conditionRows, perfRuleRows, tierRows, billingCycleRows] = await Promise.all([
        conditionIds.length ? this.db.orm.select().from(cardConditions).where(inArray(cardConditions.id, conditionIds)) : Promise.resolve([]),
        conditionIds.length
          ? this.db.orm.select().from(cardPerformanceRules).where(inArray(cardPerformanceRules.conditionId, conditionIds)).orderBy(asc(cardPerformanceRules.sortOrder))
          : Promise.resolve([]),
        conditionIds.length ? this.db.orm.select().from(cardConditionTiers).where(inArray(cardConditionTiers.conditionId, conditionIds)).orderBy(asc(cardConditionTiers.rank)) : Promise.resolve([]),
        cardRows.length ? getCardBillingCycles(this.db) : Promise.resolve([])
      ]);
      const billingCycleByKey = new Map(billingCycleRows.map((row) => [cycleKey(row.issuer, row.paymentDay), row]));
      const paymentRows = allOccurrences.map((occ) => {
        const card = occ.cardId ? cardMetaById.get(occ.cardId) : undefined;
        const billing = card?.cardType === 'credit' && card.paymentDay ? resolveCardBilling(occ, card.paymentDay, billingCycleByKey.get(cycleKey(card.issuer, card.paymentDay))) : undefined;
        // 카드 대금의 출금일이나 납부 상태가 아닌 원거래일로 지출 목록과 동일하게 판단한다.
        return { ...occ, billing, planned: occ.transactionDate > todayIso };
      });
      const accountPayments = groupAccountPayments(
        paymentRows,
        targetMonthDate,
        prevMonthDate,
        assetById,
        cardMetaById,
        (occ) => parseIntAmount(decrypt(occ.payableCipher, 'expense_occurrences', occ.occurrenceId, 'payable')),
        (occ) => decrypt(occ.merchantCipher, 'expenses', occ.expenseId, 'merchant') || '지출'
      );

      const conditionById = new Map(conditionRows.map((c) => [c.id, c]));
      const perfRulesByConditionId = new Map<string, typeof perfRuleRows>();
      for (const rule of perfRuleRows) {
        const list = perfRulesByConditionId.get(rule.conditionId) ?? [];
        list.push(rule);
        perfRulesByConditionId.set(rule.conditionId, list);
      }

      const tiersByRuleId = new Map<string, Array<{ step: number; threshold: number; benefits: Array<{ name: string; limit: string }> }>>();
      const tiersByConditionId = new Map<string, Array<{ step: number; threshold: number; benefits: Array<{ name: string; limit: string }> }>>();
      for (const tier of tierRows) {
        const threshold = Number(tier.threshold ?? 0);
        const benefitText = tier.benefitText ?? '';
        const mapped = {
          step: tier.rank,
          threshold,
          benefits: benefitText ? [{ name: benefitText, limit: '' }] : []
        };
        if (tier.performanceRuleId) {
          const ruleList = tiersByRuleId.get(tier.performanceRuleId) ?? [];
          ruleList.push(mapped);
          tiersByRuleId.set(tier.performanceRuleId, ruleList);
        }
        const condList = tiersByConditionId.get(tier.conditionId) ?? [];
        condList.push(mapped);
        tiersByConditionId.set(tier.conditionId, condList);
      }

      // 사용을 중지한 카드도 해당 주기에 이미 기록한 실적은 유지한다.
      const issuerCards = cardRows
        .filter((row) => row.status === 'inactive')
        .map((row) => ({
          id: row.id,
          ownerMemberId: row.ownerMemberId,
          issuer: decrypt(row.issuerCipher, 'cards', row.id, 'issuer') ?? ''
        }));
      issuerCards.push(...cardMetaById.values());

      const cardsResult = Array.from(cardMetaById.values()).map((card) => {
        const cond = conditionById.get(card.conditionId);
        const tiers = tiersByConditionId.get(card.conditionId) ?? [];

        const merchantBenefits = groupCardMerchantBenefits(allOccurrences, card.id, targetMonthDate, (occ) => ({
          merchant: decrypt(occ.merchantCipher, 'expenses', occ.expenseId, 'merchant') ?? '',
          discount: discountByOccurrenceId.get(occ.occurrenceId) ?? parseIntAmount(decrypt(occ.discountAmountCipher, 'expenses', occ.expenseId, 'discount_amount')),
          points: parseIntAmount(
            readOccurrenceCardPoints(
              { id: occ.occurrenceId, installmentNo: occ.installmentNo, cardPointsCipher: occ.occurrenceCardPointsCipher },
              { id: occ.expenseId, cardPointsCipher: occ.cardPointsCipher },
              decrypt
            )
          )
        }));

        let currPerf = 0;
        let hasCurrPerf = false;
        let prevPerf = 0;
        let hasPrevPerf = false;
        let annualPerf = 0;
        let annualPlanned = 0;
        let hasAnnualPlanned = false;

        const quarterEntries: (QuarterPerformanceEntry & { planned: boolean })[] = [];
        const performanceItems: Array<{ planned: boolean; occurrenceId: string; transactionDate: string; merchant: string; payableAmount: number; performanceAmount: number }> = [];

        const definedRules = perfRulesByConditionId.get(card.conditionId) ?? [];
        const feeRule = definedRules.find((rule) => rule.periodUnit === 'year' && rule.anchorType === 'annual_fee_month');
        const cycleMonth = feeRule && card.annualFeeMonth ? shiftMonth(year, card.annualFeeMonth, feeRule.periodOffset).month : null;
        const annualCycleStart = cycleMonth ? toMonthDate(year - (month < cycleMonth ? 1 : 0), cycleMonth) : null;
        const annualIssuerCardIds = annualCycleStart
          ? new Set(issuerCards.filter((candidate) => candidate.ownerMemberId === card.ownerMemberId && candidate.issuer === card.issuer).map((candidate) => candidate.id))
          : null;

        const billsMap = new Map<string, SettlementCardBillDto>();
        for (const occ of paymentRows) {
          if (
            annualCycleStart &&
            occ.cardId &&
            annualIssuerCardIds?.has(occ.cardId) &&
            occ.budgetMonth >= annualCycleStart &&
            occ.budgetMonth <= targetMonthDate &&
            occ.performanceState !== 'excluded'
          ) {
            const amount = occ.performanceAmountCipher
              ? parseIntAmount(decrypt(occ.performanceAmountCipher, 'expense_occurrences', occ.occurrenceId, 'performance_amount'))
              : parseIntAmount(decrypt(occ.payableCipher, 'expense_occurrences', occ.occurrenceId, 'payable'));
            annualPerf += amount;
            if (occ.planned) {
              annualPlanned += amount;
              hasAnnualPlanned = true;
            }
          }
          if (occ.cardId !== card.id) continue;
          const payable = parseIntAmount(decrypt(occ.payableCipher, 'expense_occurrences', occ.occurrenceId, 'payable'));
          const dueMonth = occ.billing?.scheduledMonth ?? occ.transactionDate.slice(0, 7) + '-01';
          if (dueMonth === targetMonthDate || dueMonth === nextMonthDate) {
            const monthKey = dueMonth.slice(0, 7).replace('-', '.');
            const bill = billsMap.get(monthKey) ?? {
              monthKey,
              amount: 0,
              date: occ.billing?.withdrawalDate ?? occ.transactionDate.slice(5, 10).replace('-', '.'),
              usagePeriod: occ.billing?.usagePeriod ?? ''
            };
            bill.amount += payable;
            billsMap.set(monthKey, bill);
          }
          if (occ.budgetMonth < expenseStartDate || occ.budgetMonth > nextMonthDate) continue;
          const perfAmount = occ.performanceAmountCipher ? parseIntAmount(decrypt(occ.performanceAmountCipher, 'expense_occurrences', occ.occurrenceId, 'performance_amount')) : payable;
          const quarterRaw = decrypt(occ.performanceAmountCipher, 'expense_occurrences', occ.occurrenceId, 'performance_amount');
          const quarterNumber = quarterRaw !== null && /^-?\d+$/.test(quarterRaw) ? Number(quarterRaw) : null;
          quarterEntries.push({
            planned: occ.planned,
            month: occ.budgetMonth,
            state: occ.performanceState,
            amount: quarterNumber !== null && Number.isSafeInteger(quarterNumber) ? quarterNumber : null
          });

          if (occ.budgetMonth === targetMonthDate) {
            if (occ.performanceState !== 'excluded') {
              currPerf += perfAmount;
              hasCurrPerf = true;
              performanceItems.push({
                planned: occ.planned,
                occurrenceId: occ.occurrenceId,
                transactionDate: occ.transactionDate,
                merchant: decrypt(occ.merchantCipher, 'expenses', occ.expenseId, 'merchant') ?? '',
                payableAmount: payable,
                performanceAmount: perfAmount
              });
            }
          } else if (occ.budgetMonth === prevMonthDate) {
            if (occ.performanceState !== 'excluded') {
              prevPerf += perfAmount;
              hasPrevPerf = true;
            }
          }
        }

        const bills = Array.from(billsMap.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
        performanceItems.sort((a, b) => b.transactionDate.localeCompare(a.transactionDate) || a.occurrenceId.localeCompare(b.occurrenceId));

        const monthlyActual = performanceThroughToday(performanceItems);
        const rules = definedRules.length
          ? definedRules.map((rule) => {
              const ruleTiers = tiersByRuleId.get(rule.id) ?? tiers;
              if (rule.periodUnit === 'quarter' && rule.anchorType === 'calendar_quarter') {
                const currentQuarter = quarterWindow(year, month);
                const previousAmount = quarterAmount(quarterEntries, previousQuarter.start, previousQuarter.end);
                return {
                  id: rule.id,
                  title: rule.name,
                  periodCaption: `${currentQuarter.caption} · ${year}.${String(month).padStart(2, '0')}까지`,
                  ...(rule.periodOffset === -1 ? { applied: { title: `${month}월 적용 혜택`, basisLabel: `직전 분기 ${previousQuarter.caption}`, amount: previousAmount } } : {}),
                  ...quarterPerformance(quarterEntries, currentQuarter.start, targetMonthDate),
                  tiers: tiersByRuleId.get(rule.id) ?? []
                };
              }
              if (rule.periodUnit === 'year' && rule.anchorType === 'annual_fee_month') {
                return {
                  id: rule.id,
                  title: rule.name,
                  periodCaption: annualCycleStart ? `${annualCycleStart.slice(0, 7).replace('-', '.')}~${targetMonthDate.slice(0, 7).replace('-', '.')} 누적` : '연회비 결제월 확인 필요',
                  ...(hasAnnualPlanned ? { amountThroughToday: annualPerf - annualPlanned } : {}),
                  currentAmount: annualCycleStart ? annualPerf : null,
                  tiers: ruleTiers
                };
              }
              const isRuleNoCondition = rule.periodType === 'none' || ruleTiers.length === 0;
              if (isRuleNoCondition) {
                return {
                  id: rule.id,
                  title: `${month}월 이용 금액`,
                  isNoCondition: true,
                  ...monthlyActual,
                  currentAmount: hasCurrPerf ? currPerf : 0,
                  tiers: []
                };
              }
              const isCurrentMonthRule = rule.periodUnit === 'month' && rule.periodOffset === 0;
              const monthLastDay = String(new Date(year, month, 0).getDate()).padStart(2, '0');
              const monthStr = String(month).padStart(2, '0');
              return {
                id: rule.id,
                title: rule.name,
                periodCaption: rule.anchorType === 'calendar_year' ? `${year}.01~${year}.12` : `${year}.${monthStr}.01~${year}.${monthStr}.${monthLastDay}`,
                applied: {
                  title: `${month}월 적용 혜택`,
                  basisLabel: `${isCurrentMonthRule ? month : prev.month}월 인정 실적`,
                  amount: isCurrentMonthRule ? (hasCurrPerf ? currPerf : 0) : hasPrevPerf ? prevPerf : 0
                },
                ...monthlyActual,
                currentAmount: hasCurrPerf ? currPerf : 0,
                tiers: ruleTiers
              };
            })
          : !cond || (cond.performancePeriod === 'unknown' && !isNoPerformanceCondition(cond, false))
            ? []
            : tiers.length === 0 || cond.performancePeriod === 'none' || isNoPerformanceCondition(cond, false)
              ? [
                  {
                    id: `${card.id}-none`,
                    title: `${month}월 이용 금액`,
                    isNoCondition: true,
                    ...monthlyActual,
                    currentAmount: hasCurrPerf ? currPerf : 0,
                    tiers: []
                  }
                ]
              : [
                  {
                    id: `${card.id}-monthly`,
                    title: `${month}월 월간 실적`,
                    periodCaption: `${year}.${String(month).padStart(2, '0')}.01~${year}.${String(month).padStart(2, '0')}.${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`,
                    applied: {
                      title: `${month}월 적용 혜택`,
                      basisLabel: `${prev.month}월 인정 실적`,
                      amount: hasPrevPerf ? prevPerf : 0
                    },
                    ...monthlyActual,
                    currentAmount: hasCurrPerf ? currPerf : 0,
                    tiers
                  }
                ];

        return {
          id: card.id,
          name: card.name,
          issuer: card.issuer,
          lastFour: card.lastFour,
          plateColor: card.plateColor,
          plateOrientation: card.plateOrientation,
          plateLabel: card.plateLabel,
          cardType: card.cardType,
          ownerMemberId: card.ownerMemberId,
          needsReview: hasIncompleteCardConditions(cond, card.cardType, definedRules.length > 0) || Boolean(feeRule && !annualCycleStart),
          ...(cond?.sourceUrl && /^https?:\/\//i.test(cond.sourceUrl) ? { officialUrl: cond.sourceUrl } : {}),
          benefitDescription: cond?.benefitDescription?.trim() || null,
          currentPerformance: hasCurrPerf ? currPerf : 0,
          previousPerformance: hasPrevPerf ? prevPerf : 0,
          bills,
          merchantBenefits,
          performanceItems,
          rules,
          tiers
        };
      });

      return {
        year,
        month,
        hasMonthBudgets,
        activeCategoryCount: categoryRows.length,
        createdMonths,
        initialCarryover,
        categories: categoryItems,
        incomeByMemberId,
        previousMonthIncomeByMemberId,
        previousMonthExpenseByCategoryAndMember,
        dailyCumulativeCurrent,
        dailyCumulativePrevious,
        dailyCumulativeCurrentByMemberId,
        dailyCumulativePreviousByMemberId,
        plannedSpent,
        expenseCount,
        expenseCountByMemberId,
        expenseStructure,
        referenceDay,
        accountPayments,
        cards: cardsResult,
        onboarding: {
          checkedSteps: ledgerRows[0]?.onboardingCheckedSteps ?? ['members'],
          dismissedAt: ledgerRows[0]?.onboardingDismissedAt ? ledgerRows[0].onboardingDismissedAt.toISOString() : null
        }
      };
    } finally {
      key.fill(0);
    }
  }

  async updateMonthlyBudgets(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: UpdateMonthlyBudgetsInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 예산을 수정할 수 있습니다.');
      const now = new Date();
      return await this.db.orm.transaction(async (tx) => {
        const { id: monthId, firstMonthChanged } = await this.months.prepareMonth(tx, { ledgerId, key, nameVersion, now }, input);

        const existing = await tx
          .select({ id: monthlyBudgets.id, categoryId: monthlyBudgets.categoryId, version: monthlyBudgets.version })
          .from(monthlyBudgets)
          .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, monthId)));
        const existingMap = new Map(existing.map((e) => [e.categoryId, e]));

        for (const item of input.budgets) {
          const target = existingMap.get(item.categoryId);
          const budgetId = target?.id ?? randomUUID();
          const budgetCipher = this.crypto.encrypt(key, String(item.amount), `ledger:${ledgerId}:monthly_budgets:${budgetId}:budget:${nameVersion}`, nameVersion);
          if (target) {
            await tx
              .update(monthlyBudgets)
              .set({
                budgetCipher,
                version: target.version + BigInt(1),
                updatedAt: now
              })
              .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.id, target.id)));
          } else {
            await tx.insert(monthlyBudgets).values({
              id: budgetId,
              ledgerId,
              monthId,
              categoryId: item.categoryId,
              budgetCipher,
              version: BigInt(1),
              createdAt: now,
              updatedAt: now
            });
          }
        }
        return { ok: true, firstMonthChanged };
      });
    } finally {
      key.fill(0);
    }
  }

  async updateInitialCarryovers(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: UpdateInitialCarryoversInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 시작 이월금을 수정할 수 있습니다.');

      return await this.db.orm.transaction(async (tx) => {
        await tx.select({ id: ledgers.id }).from(ledgers).where(eq(ledgers.id, ledgerId)).for('no key update');
        const [firstMonth] = await tx
          .select({ id: ledgerMonths.id, month: ledgerMonths.month })
          .from(ledgerMonths)
          .where(eq(ledgerMonths.ledgerId, ledgerId))
          .orderBy(asc(ledgerMonths.month))
          .limit(1);
        if (firstMonth?.id !== input.monthId) throw new ConflictException('장부 시작월이 바뀌었어요. 최신 시작월을 확인해 주세요.');

        const categoryIds = input.carryovers.map(({ categoryId }) => categoryId);
        const activeCategories = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(and(eq(categories.ledgerId, ledgerId), eq(categories.status, 'active'), inArray(categories.id, categoryIds)))
          .for('share');
        if (activeCategories.length !== categoryIds.length) throw new ConflictException('분류가 변경됐어요. 최신 분류를 확인해 주세요.');

        const savedRows = await tx
          .select()
          .from(ledgerInitialCarryovers)
          .where(and(eq(ledgerInitialCarryovers.ledgerId, ledgerId), eq(ledgerInitialCarryovers.monthId, input.monthId), inArray(ledgerInitialCarryovers.categoryId, categoryIds)));
        const savedByCategory = new Map(savedRows.map((row) => [row.categoryId, row]));

        if (firstMonth.month < getKstDateParts().monthDate) {
          const firstMonthBudgets = await tx
            .select({ categoryId: monthlyBudgets.categoryId })
            .from(monthlyBudgets)
            .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, firstMonth.id)));
          if (firstMonthBudgets.length > 0) {
            const allowedIds = new Set([...firstMonthBudgets.map((row) => row.categoryId), ...savedByCategory.keys()]);
            if (categoryIds.some((id) => !allowedIds.has(id))) {
              throw new ConflictException('첫 달 예산에 포함되지 않은 분류예요. 최신 분류를 확인해 주세요.');
            }
          }
        }
        for (const { categoryId, amount, previousAmount } of input.carryovers) {
          const saved = savedByCategory.get(categoryId);
          const id = saved?.id ?? randomUUID();
          const aad = `ledger:${ledgerId}:monthly_budgets:${id}:initial_carry`;
          const currentAmount = saved ? Number(this.crypto.decrypt(key, saved.amountCipher, `${aad}:${this.crypto.keyVersion(saved.amountCipher)}`)) : null;
          if (currentAmount === amount) continue;
          if (currentAmount !== previousAmount) throw new ConflictException('시작 이월금이 변경됐어요. 최신 금액을 확인해 주세요.');

          const amountCipher = this.crypto.encrypt(key, String(amount), `${aad}:${nameVersion}`, nameVersion);
          await tx
            .insert(ledgerInitialCarryovers)
            .values({ id, ledgerId, monthId: input.monthId, categoryId, amountCipher })
            .onConflictDoUpdate({ target: ledgerInitialCarryovers.id, set: { amountCipher } });
        }
        return { ok: true };
      });
    } finally {
      key.fill(0);
    }
  }
}
