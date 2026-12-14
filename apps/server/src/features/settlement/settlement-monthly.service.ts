import { randomUUID } from 'node:crypto';

import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { CARD_RULE_PERIODS } from '@repo/domain';
import { and, asc, eq, gte, inArray, isNull, lte, ne } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assets,
  cardConditions,
  cardConditionTiers,
  cardIssuerBillingCycles,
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
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';

import { quarterAmount, quarterWindow, type QuarterPerformanceEntry } from './card-quarter.calculator';
import { allocateOccurrenceCategoryExpenses } from './expense-allocation';
import { SettlementTotalsService } from './settlement-totals.service';
import type { CreateMonthInput, LedgerMonthKeysDto, MonthlyQueryInput, MonthlySettlementResponseDto, UpdateInitialCarryoversInput, UpdateMonthlyBudgetsInput } from './settlement.dto';

type DbTransaction = Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0];

const getSeoulToday = () => {
  const formatted = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const [y, m, d] = formatted.split('-').map((part) => Number.parseInt(part, 10));
  return { year: y || 2026, month: m || 1, day: d || 1 };
};

const toMonthDate = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}-01`;
const toYearMonthDot = (year: number, month: number) => `${year}.${String(month).padStart(2, '0')}`;

const shiftMonth = (year: number, month: number, delta: number) => {
  const date = new Date(year, month - 1 + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
};

const parseIntAmount = (raw: string | null | undefined) => {
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) ? parsed : 0;
};

const formatBillingUsagePeriod = (billYear: number, billMonth: number, cycle: { startMonthOffset: number; startDay: number; endMonthOffset: number; endDay: number } | undefined) => {
  if (!cycle) return '';
  const startTarget = shiftMonth(billYear, billMonth, cycle.startMonthOffset);
  const startLastDay = new Date(startTarget.year, startTarget.month, 0).getDate();
  const sDay = Math.min(cycle.startDay, startLastDay);

  const endTarget = shiftMonth(billYear, billMonth, cycle.endMonthOffset);
  const endLastDay = new Date(endTarget.year, endTarget.month, 0).getDate();
  const eDay = cycle.endDay === 0 ? endLastDay : Math.min(cycle.endDay, endLastDay);

  return `${String(startTarget.month).padStart(2, '0')}.${String(sDay).padStart(2, '0')}–${String(endTarget.month).padStart(2, '0')}.${String(eDay).padStart(2, '0')}`;
};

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
    private readonly totals: SettlementTotalsService
  ) {}

  /** 월 선택에 필요한 생성월만 반환해 화면 간 단일 캐시로 공유한다. */
  async getLedgerMonthKeys(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string): Promise<LedgerMonthKeysDto> {
    const { key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const rows = await this.db.orm.select({ month: ledgerMonths.month }).from(ledgerMonths).where(eq(ledgerMonths.ledgerId, ledgerId)).orderBy(asc(ledgerMonths.month));
      return { createdMonthKeys: rows.map(({ month }) => month.slice(0, 7)) };
    } finally {
      key.fill(0);
    }
  }

  async getMonthly(auth: AuthenticatedRequest['authenticated'], ledgerId: string, query: MonthlyQueryInput, secret: string): Promise<MonthlySettlementResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const seoulToday = getSeoulToday();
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
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted')))
          .orderBy(asc(assets.sortOrder), asc(assets.createdAt)),
        this.db.orm
          .select()
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), eq(cards.status, 'active')))
          .orderBy(asc(cards.sortOrder), asc(cards.createdAt))
      ]);

      const createdMonths = yearMonthRows
        .filter((row) => row.month.slice(0, 4) === String(year))
        .map((row) => Number.parseInt(row.month.slice(5, 7), 10))
        .filter((m) => m >= 1 && m <= 12);
      const targetMonthRow = yearMonthRows.find((row) => row.month === targetMonthDate);
      const { carry: carryOverByCategory, initialCarryovers } = await this.totals.readCarryOver(ledgerId, year, month, key, nameVersion);
      const initialCarryover =
        access.role !== 'member' && targetMonthRow && targetMonthRow.id === initialCarryovers.monthId
          ? { monthId: targetMonthRow.id, categories: categoryRows.map(({ id, name }) => ({ id, name, amount: initialCarryovers.amounts.get(id) ?? null })) }
          : null;
      const targetMonthSource = targetMonthRow ? [targetMonthRow] : [];
      await this.totals.ensureMonthlyTotals(ledgerId, targetMonthSource, key, nameVersion);
      const targetMonthTotals = await this.totals.readMonthlyTotals(ledgerId, targetMonthSource, key);

      // 1. Budgets & carryOver
      const budgetRows = targetMonthRow
        ? await this.db.orm
            .select()
            .from(monthlyBudgets)
            .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, targetMonthRow.id)))
        : [];

      const isMonthCreated = budgetRows.length > 0;
      const hasMonthBudgets = categoryRows.length > 0;

      // 2. Expenses & occurrences across year (up to targetMonth) + previous month (for cross-year Jan comparison)
      const previousQuarter = quarterWindow(year, month, -1);
      const expenseStartDate = previousQuarter.start < yearStartDate ? previousQuarter.start : yearStartDate;
      const occurrenceRows = await this.db.orm
        .select({
          occurrenceId: expenseOccurrences.id,
          expenseId: expenseOccurrences.expenseId,
          budgetMonth: expenseOccurrences.budgetMonth,
          scheduledOn: expenseOccurrences.scheduledOn,
          status: expenseOccurrences.status,
          paymentAssetId: expenseOccurrences.paymentAssetId,
          payableCipher: expenseOccurrences.payableCipher,
          performanceState: expenseOccurrences.performanceState,
          performanceAmountCipher: expenseOccurrences.performanceAmountCipher,
          cardId: expenses.cardId,
          ownerMemberId: expenses.ownerMemberId,
          transactionDate: expenses.transactionDate
        })
        .from(expenseOccurrences)
        .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
        .where(
          and(
            eq(expenseOccurrences.ledgerId, ledgerId),
            isNull(expenseOccurrences.deletedAt),
            isNull(expenses.deletedAt),
            gte(expenseOccurrences.budgetMonth, expenseStartDate),
            lte(expenseOccurrences.budgetMonth, nextMonthDate)
          )
        );

      const occurrenceIds = occurrenceRows.map((o) => o.occurrenceId);
      const [splitRows, receivableRows] = occurrenceIds.length
        ? await Promise.all([
            this.db.orm
              .select()
              .from(expenseSplits)
              .where(and(eq(expenseSplits.ledgerId, ledgerId), inArray(expenseSplits.occurrenceId, occurrenceIds))),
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
      for (const split of splitRows) {
        const gross = parseIntAmount(decrypt(split.grossCipher, 'expense_splits', split.id, 'gross'));
        const discount = parseIntAmount(decrypt(split.discountCipher, 'expense_splits', split.id, 'discount'));
        const fee = parseIntAmount(decrypt(split.feeCipher, 'expense_splits', split.id, 'fee'));
        const net = gross - discount + fee;
        const list = splitsByOccurrenceId.get(split.occurrenceId) ?? [];
        list.push({ categoryId: split.categoryId, amount: net });
        splitsByOccurrenceId.set(split.occurrenceId, list);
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
      const currDailyTotals = new Array<number>(currMonthDays).fill(0);
      const prevDailyTotals = new Array<number>(prevMonthDays).fill(0);

      for (const occ of occurrenceRows) {
        const splits = splitsByOccurrenceId.get(occ.occurrenceId) ?? [];
        const occDate = occ.scheduledOn ?? occ.transactionDate;
        const occDay = Number.parseInt(occDate.slice(8, 10), 10);

        if (occ.budgetMonth === targetMonthDate) {
          for (const split of splits) {
            if (occDay >= 1 && occDay <= currMonthDays) {
              currDailyTotals[occDay - 1] = (currDailyTotals[occDay - 1] ?? 0) + split.amount;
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
            if (occDay >= 1 && occDay <= prevMonthDays) {
              prevDailyTotals[occDay - 1] = (prevDailyTotals[occDay - 1] ?? 0) + split.amount;
            }
          }
        }
      }

      const categoryItems = categoryRows
        .filter((c) => !isMonthCreated || targetBudgetByCategory.has(c.id) || (initialCarryovers.amounts.has(c.id) && carryOverByCategory.has(c.id)))
        .map((c) => {
          const fallbackDefaultBudget = parseIntAmount(decrypt(c.defaultBudgetCipher, 'categories', c.id, 'default_budget'));
          return {
            id: c.id,
            name: c.name,
            nature: c.categoryType === 'saving_investment' ? ('saving' as const) : ('consumption' as const),
            budget: isMonthCreated ? (targetBudgetByCategory.get(c.id) ?? 0) : fallbackDefaultBudget,
            defaultBudget: fallbackDefaultBudget,
            carryOver: carryOverByCategory.get(c.id) ?? 0,
            spent: targetSpentByCategory.get(c.id) ?? 0,
            spentByMemberId: targetSpentByCategoryAndMember.get(c.id) ?? {}
          };
        });

      const isCurrentSeoulMonth = year === seoulToday.year && month === seoulToday.month;
      const referenceDay = isCurrentSeoulMonth ? Math.min(seoulToday.day, currMonthDays) : currMonthDays;

      const buildCumulative = (daily: number[], maxDay: number) => {
        let running = 0;
        const points: Array<{ day: number; amount: number }> = [];
        for (let d = 1; d <= maxDay; d += 1) {
          running += daily[d - 1] ?? 0;
          points.push({ day: d, amount: running });
        }
        return points;
      };

      const hasAnyCurrExpense = currDailyTotals.some((v) => v !== 0);
      const hasAnyPrevExpense = prevDailyTotals.some((v) => v !== 0);
      const dailyCumulativeCurrent = hasAnyCurrExpense ? buildCumulative(currDailyTotals, referenceDay) : [];
      const dailyCumulativePrevious = hasAnyPrevExpense ? buildCumulative(prevDailyTotals, prevMonthDays) : [];

      // 3. Income totals (target month + previous month); detailed records come from the shared incomes API.
      const incomeTotals = await this.totals.ensureMonthlyIncomeTotals(ledgerId, [targetMonthDate, prevMonthDate], key, nameVersion);
      const incomeTotalsByMonth = new Map(incomeTotals.map((item) => [item.month, item.byMemberId]));
      const incomeByMemberId = incomeTotalsByMonth.get(targetMonthDate) ?? {};
      const previousMonthIncomeByMemberId = Object.fromEntries(Object.entries(incomeTotalsByMonth.get(prevMonthDate) ?? {}).map(([memberId, total]) => [memberId, total.net]));

      // 4. Account scheduled payments (needs_preparation / pending in target month)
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
        cardRows.map((c) => [
          c.id,
          {
            id: c.id,
            name: decrypt(c.displayNameCipher, 'cards', c.id, 'display_name') ?? '',
            issuer: decrypt(c.issuerCipher, 'cards', c.id, 'issuer') ?? '',
            lastFour: decrypt(c.lastFourCipher, 'cards', c.id, 'last_four') ?? '',
            cardType: c.cardType === 'debit' ? ('debit' as const) : ('credit' as const),
            ownerMemberId: c.ownerMemberId,
            paymentDay: c.paymentDay,
            conditionId: c.conditionId
          }
        ])
      );

      const accountEntriesMap = new Map<string, Array<{ id: string; name: string; amount: number; date: string; kind: 'card' | 'transfer' }>>();
      for (const occ of occurrenceRows) {
        if (occ.budgetMonth !== targetMonthDate) continue;
        if (occ.status !== 'needs_preparation' && occ.status !== 'pending') continue;
        const payable = parseIntAmount(decrypt(occ.payableCipher, 'expense_occurrences', occ.occurrenceId, 'payable'));
        if (payable <= 0) continue;
        const card = occ.cardId ? cardMetaById.get(occ.cardId) : undefined;
        const entryDate = occ.scheduledOn ? `${occ.scheduledOn.slice(5, 7)}.${occ.scheduledOn.slice(8, 10)}` : `${String(month).padStart(2, '0')}.${String(card?.paymentDay ?? 25).padStart(2, '0')}`;
        const list = accountEntriesMap.get(occ.paymentAssetId) ?? [];
        list.push({
          id: occ.occurrenceId,
          name: card ? card.name : '자동이체',
          amount: payable,
          date: entryDate,
          kind: card ? 'card' : 'transfer'
        });
        accountEntriesMap.set(occ.paymentAssetId, list);
      }

      const accountPayments = Array.from(accountEntriesMap.entries()).map(([accountId, entries]) => {
        const asset = assetById.get(accountId);
        const totalDue = entries.reduce((sum, entry) => sum + entry.amount, 0);
        return {
          accountId,
          accountName: asset?.name ?? '결제 계좌 미지정',
          ownerMemberId: asset?.ownerMemberId ?? '',
          totalDue,
          entries
        };
      });

      // 5. Cards performance & bills
      const conditionIds = Array.from(new Set(cardRows.map((c) => c.conditionId)));
      const [conditionRows, perfRuleRows, tierRows, billingCycleRows] = await Promise.all([
        conditionIds.length ? this.db.orm.select().from(cardConditions).where(inArray(cardConditions.id, conditionIds)) : Promise.resolve([]),
        conditionIds.length
          ? this.db.orm.select().from(cardPerformanceRules).where(inArray(cardPerformanceRules.conditionId, conditionIds)).orderBy(asc(cardPerformanceRules.sortOrder))
          : Promise.resolve([]),
        conditionIds.length ? this.db.orm.select().from(cardConditionTiers).where(inArray(cardConditionTiers.conditionId, conditionIds)).orderBy(asc(cardConditionTiers.rank)) : Promise.resolve([]),
        cardRows.length ? this.db.orm.select().from(cardIssuerBillingCycles) : Promise.resolve([])
      ]);
      const billingCycleByKey = new Map(billingCycleRows.map((row) => [`${row.issuer}:${row.paymentDay}`, row]));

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

      const cardsResult = Array.from(cardMetaById.values()).map((card) => {
        const cond = conditionById.get(card.conditionId);
        const tiers = tiersByConditionId.get(card.conditionId) ?? [];

        let currPerf = 0;
        let hasCurrPerf = false;
        let prevPerf = 0;
        let hasPrevPerf = false;
        const quarterEntries: QuarterPerformanceEntry[] = [];

        const billsMap = new Map<string, number>();
        for (const occ of occurrenceRows) {
          if (occ.cardId !== card.id) continue;
          const payable = parseIntAmount(decrypt(occ.payableCipher, 'expense_occurrences', occ.occurrenceId, 'payable'));
          const perfAmount = occ.performanceAmountCipher ? parseIntAmount(decrypt(occ.performanceAmountCipher, 'expense_occurrences', occ.occurrenceId, 'performance_amount')) : payable;
          const quarterRaw = decrypt(occ.performanceAmountCipher, 'expense_occurrences', occ.occurrenceId, 'performance_amount');
          const quarterNumber = quarterRaw !== null && /^-?\d+$/.test(quarterRaw) ? Number(quarterRaw) : null;
          quarterEntries.push({ month: occ.budgetMonth, state: occ.performanceState, amount: quarterNumber !== null && Number.isSafeInteger(quarterNumber) ? quarterNumber : null });

          if (occ.budgetMonth === targetMonthDate) {
            billsMap.set(toYearMonthDot(year, month), (billsMap.get(toYearMonthDot(year, month)) ?? 0) + payable);
            if (occ.performanceState !== 'excluded') {
              currPerf += perfAmount;
              hasCurrPerf = true;
            }
          } else if (occ.budgetMonth === prevMonthDate) {
            if (occ.performanceState !== 'excluded') {
              prevPerf += perfAmount;
              hasPrevPerf = true;
            }
          } else if (occ.budgetMonth === nextMonthDate) {
            billsMap.set(toYearMonthDot(next.year, next.month), (billsMap.get(toYearMonthDot(next.year, next.month)) ?? 0) + payable);
          }
        }

        const bills = Array.from(billsMap.entries()).map(([monthKey, amount]) => {
          const [yStr, mStr] = monthKey.split('.');
          const billYear = Number.parseInt(yStr ?? String(year), 10);
          const billMonth = Number.parseInt(mStr ?? String(month), 10);
          const payDayNum = card.paymentDay ?? 25;
          const payDay = String(payDayNum).padStart(2, '0');
          const cycle = card.cardType === 'credit' ? billingCycleByKey.get(`${card.issuer}:${payDayNum}`) : undefined;
          return {
            monthKey,
            amount,
            date: `${mStr}.${payDay}`,
            usagePeriod: formatBillingUsagePeriod(billYear, billMonth, cycle)
          };
        });

        const definedRules = perfRulesByConditionId.get(card.conditionId) ?? [];
        const rules = definedRules.length
          ? definedRules.map((rule) => {
              const ruleTiers = tiersByRuleId.get(rule.id) ?? tiers;
              if (rule.periodUnit === 'quarter' && rule.anchorType === 'calendar_quarter') {
                const currentQuarter = quarterWindow(year, month);
                const currentAmount = quarterAmount(quarterEntries, currentQuarter.start, targetMonthDate);
                const previousAmount = quarterAmount(quarterEntries, previousQuarter.start, previousQuarter.end);
                return {
                  id: rule.id,
                  title: rule.name,
                  periodCaption: `${currentQuarter.caption} · ${year}.${String(month).padStart(2, '0')}까지`,
                  ...(rule.periodOffset === -1 ? { applied: { title: `${month}월 적용 혜택`, basisLabel: `직전 분기 ${previousQuarter.caption}`, amount: previousAmount } } : {}),
                  currentAmount,
                  tiers: tiersByRuleId.get(rule.id) ?? []
                };
              }
              const isRuleNoCondition = rule.periodType === 'none' || ruleTiers.length === 0;
              if (isRuleNoCondition) {
                return {
                  id: rule.id,
                  title: `${month}월 이용 금액`,
                  isNoCondition: true,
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
                    currentAmount: hasCurrPerf ? currPerf : 0,
                    tiers
                  }
                ];

        return {
          id: card.id,
          name: card.name,
          issuer: card.issuer,
          lastFour: card.lastFour,
          cardType: card.cardType,
          ownerMemberId: card.ownerMemberId,
          needsReview: hasIncompleteCardConditions(cond, card.cardType, definedRules.length > 0),
          ...(cond?.sourceUrl && /^https?:\/\//i.test(cond.sourceUrl) ? { officialUrl: cond.sourceUrl } : {}),
          benefitDescription: cond?.benefitDescription?.trim() || null,
          currentPerformance: hasCurrPerf ? currPerf : 0,
          previousPerformance: hasPrevPerf ? prevPerf : 0,
          bills,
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

  async createMonth(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: CreateMonthInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 월별 예산을 생성할 수 있습니다.');
      const monthDate = toMonthDate(input.year, input.month);
      const now = new Date();

      return await this.db.orm.transaction(async (tx) => {
        const { id: monthId, firstMonthChanged } = await this.ensureMonth(tx, ledgerId, monthDate, now);

        const existingBudgets = await tx
          .select({ categoryId: monthlyBudgets.categoryId })
          .from(monthlyBudgets)
          .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, monthId)));

        const existingSet = new Set(existingBudgets.map((b) => b.categoryId));

        const budgetTemplates: Array<{ categoryId: string; amount: string }> = [];
        if (firstMonthChanged) {
          const next = shiftMonth(input.year, input.month, 1);
          const nextMonthDate = toMonthDate(next.year, next.month);
          const [nextMonthRow] = await tx
            .select({ id: ledgerMonths.id })
            .from(ledgerMonths)
            .where(and(eq(ledgerMonths.ledgerId, ledgerId), eq(ledgerMonths.month, nextMonthDate)))
            .limit(1);
          if (!nextMonthRow) throw new ConflictException('이전 월을 만들려면 바로 다음 월이 먼저 생성되어야 해요.');

          const nextMonthBudgets = await tx
            .select({ id: monthlyBudgets.id, categoryId: monthlyBudgets.categoryId, budgetCipher: monthlyBudgets.budgetCipher })
            .from(monthlyBudgets)
            .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, nextMonthRow.id)));
          for (const budget of nextMonthBudgets) {
            budgetTemplates.push({
              categoryId: budget.categoryId,
              amount: this.crypto.decrypt(key, budget.budgetCipher, `ledger:${ledgerId}:monthly_budgets:${budget.id}:budget:${nameVersion}`)
            });
          }
        } else {
          const activeCategories = await tx
            .select({ id: categories.id, defaultBudgetCipher: categories.defaultBudgetCipher })
            .from(categories)
            .where(and(eq(categories.ledgerId, ledgerId), eq(categories.status, 'active')));
          for (const category of activeCategories) {
            budgetTemplates.push({
              categoryId: category.id,
              amount: this.crypto.decrypt(key, category.defaultBudgetCipher, `ledger:${ledgerId}:categories:${category.id}:default_budget:${nameVersion}`)
            });
          }
        }

        for (const template of budgetTemplates) {
          if (existingSet.has(template.categoryId)) continue;
          const budgetId = randomUUID();
          const budgetCipher = this.crypto.encrypt(key, template.amount, `ledger:${ledgerId}:monthly_budgets:${budgetId}:budget:${nameVersion}`, nameVersion);
          await tx.insert(monthlyBudgets).values({
            id: budgetId,
            ledgerId,
            monthId,
            categoryId: template.categoryId,
            budgetCipher,
            version: BigInt(1),
            createdAt: now,
            updatedAt: now
          });
        }
        return { ok: true, firstMonthChanged };
      });
    } finally {
      key.fill(0);
    }
  }

  async updateMonthlyBudgets(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: UpdateMonthlyBudgetsInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 예산을 수정할 수 있습니다.');
      const monthDate = toMonthDate(input.year, input.month);
      const now = new Date();

      return await this.db.orm.transaction(async (tx) => {
        const { id: monthId, firstMonthChanged } = await this.ensureMonth(tx, ledgerId, monthDate, now);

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
        const [firstMonth] = await tx.select({ id: ledgerMonths.id }).from(ledgerMonths).where(eq(ledgerMonths.ledgerId, ledgerId)).orderBy(asc(ledgerMonths.month)).limit(1);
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

  private async ensureMonth(tx: DbTransaction, ledgerId: string, month: string, now: Date) {
    // 같은 가계부의 월 생성 요청을 직렬화해 기존 시작월과 비교한다.
    await tx.select({ id: ledgers.id }).from(ledgers).where(eq(ledgers.id, ledgerId)).for('no key update');
    const [existing] = await tx
      .select({ id: ledgerMonths.id })
      .from(ledgerMonths)
      .where(and(eq(ledgerMonths.ledgerId, ledgerId), eq(ledgerMonths.month, month)))
      .limit(1);
    if (existing) return { id: existing.id, firstMonthChanged: false };

    const current = getSeoulToday();
    const latest = shiftMonth(current.year, current.month, 2);
    if (month > toMonthDate(latest.year, latest.month)) throw new ConflictException('미래 가계부는 이번 달부터 두 달 후까지만 만들 수 있어요.');

    const [firstMonth] = await tx.select({ month: ledgerMonths.month }).from(ledgerMonths).where(eq(ledgerMonths.ledgerId, ledgerId)).orderBy(asc(ledgerMonths.month)).limit(1);
    const year = Number(month.slice(0, 4));
    const monthNumber = Number(month.slice(5, 7));
    const previousMonth = shiftMonth(year, monthNumber, -1);
    const nextMonth = shiftMonth(year, monthNumber, 1);
    const adjacentMonths = await tx
      .select({ id: ledgerMonths.id })
      .from(ledgerMonths)
      .where(and(eq(ledgerMonths.ledgerId, ledgerId), inArray(ledgerMonths.month, [toMonthDate(previousMonth.year, previousMonth.month), toMonthDate(nextMonth.year, nextMonth.month)])))
      .limit(1);
    if (firstMonth && adjacentMonths.length === 0) throw new ConflictException('가계부 월은 기존 월에 이어서 한 달씩 만들 수 있어요.');

    const id = randomUUID();
    await tx.insert(ledgerMonths).values({
      id,
      ledgerId,
      month,
      budgetState: 'ready',
      scheduledState: 'pending',
      generation: 1,
      createdAt: now,
      updatedAt: now,
      totalsVersion: BigInt(0)
    });
    return { id, firstMonthChanged: Boolean(firstMonth && month < firstMonth.month) };
  }
}
