import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { and, asc, eq, gte, inArray, isNull, lte, lt, sql } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  annualCategoryTotals,
  categories,
  expenseOccurrences,
  expenseSplits,
  expenses,
  incomes,
  incomeItems,
  ledgerInitialCarryovers,
  ledgerMonths,
  monthlyBudgets,
  monthlyCategoryTotals,
  monthlyIncomeTotals,
  receivables
} from '../../infra/database/schema';

import { allocateOccurrenceCategoryExpenses, type OccurrenceCategorySplit } from './expense-allocation';

type DbTransaction = Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0];
type MonthlySource = { id: string; month: string; totalsVersion: bigint };
type CategoryTotal = { categoryId: string; budget: number; expense: number; expenseByMemberId: Record<string, number> };
type AnnualCategoryTotal = CategoryTotal;
type Structure = { fixedSpent: number; variableSpent: number; installmentSpent: number };
type ExpenseBucket = { categoryId: string; expense: number; expenseByMemberId: Record<string, number>; structure: Record<string, Structure> };
type IncomeMemberTotal = { payments: number; deductions: number; net: number; paymentCount: number; deductionCount: number };
type MonthlyIncomeTotal = { month: string; byMemberId: Record<string, IncomeMemberTotal> };

// 월별 배분 또는 연간 합산 규칙을 바꾸면 올려 두 캐시를 자동 재생성한다.
const CATEGORY_TOTALS_CALCULATION_VERSION = 2;
// 월별 지급·공제 합산 규칙을 바꾸면 올려 수입 캐시를 자동 재생성한다.
const MONTHLY_INCOME_TOTALS_CALCULATION_VERSION = 1;

const parseAmount = (value: string | null | undefined) => {
  if (!value) return 0;
  const amount = Number.parseInt(value, 10);
  return Number.isSafeInteger(amount) ? amount : 0;
};

/** 월별 원본 세대를 확인해 분류 집계를 재생성하고, 연간 합계 캐시를 갱신한다. */
@Injectable()
export class SettlementTotalsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService
  ) {}

  /** 수입 원본 변경 시 해당 예산 반영월의 월별 수입 합계 캐시 세대를 증가시킨다. */
  async markIncomeMonthsDirty(tx: DbTransaction, ledgerId: string, budgetMonths: readonly string[]): Promise<void> {
    const uniqueMonths = Array.from(new Set(budgetMonths)).sort();
    if (!uniqueMonths.length) return;

    const now = new Date();
    await tx
      .insert(monthlyIncomeTotals)
      .values(
        uniqueMonths.map((budgetMonth) => ({
          id: randomUUID(),
          ledgerId,
          budgetMonth,
          totalsCipher: null,
          sourceVersion: BigInt(1),
          calculatedVersion: BigInt(0),
          calculationVersion: 0,
          updatedAt: now
        }))
      )
      .onConflictDoUpdate({
        target: [monthlyIncomeTotals.ledgerId, monthlyIncomeTotals.budgetMonth],
        set: {
          sourceVersion: sql`${monthlyIncomeTotals.sourceVersion} + 1`,
          updatedAt: now
        }
      });
  }

  /** 지출 원본 변경 시 해당 예산 반영월의 월별 분류 합계 캐시 세대를 증가시킨다. */
  async markExpenseMonthsDirty(tx: DbTransaction, ledgerId: string, budgetMonths: readonly string[]): Promise<void> {
    const uniqueMonths = Array.from(new Set(budgetMonths)).sort();
    if (!uniqueMonths.length) return;

    await tx
      .update(ledgerMonths)
      .set({
        totalsVersion: sql`${ledgerMonths.totalsVersion} + 1`
      })
      .where(and(eq(ledgerMonths.ledgerId, ledgerId), inArray(ledgerMonths.month, uniqueMonths)));
  }

  /** 지정한 월의 원본이 바뀌었을 때만 월별 분류 합계를 다시 만든다. */
  async ensureMonthlyTotals(ledgerId: string, months: MonthlySource[], key: Buffer, keyVersion: number) {
    if (!months.length) return [];
    const monthIds = months.map((month) => month.id);
    const currentRows = await this.db.orm
      .select({ row: monthlyCategoryTotals, totalsVersion: ledgerMonths.totalsVersion })
      .from(monthlyCategoryTotals)
      .innerJoin(ledgerMonths, and(eq(ledgerMonths.ledgerId, monthlyCategoryTotals.ledgerId), eq(ledgerMonths.id, monthlyCategoryTotals.monthId)))
      .where(and(eq(monthlyCategoryTotals.ledgerId, ledgerId), inArray(monthlyCategoryTotals.monthId, monthIds)));
    const current = new Map<string, boolean>();
    for (const { row, totalsVersion } of currentRows) {
      if (current.get(row.monthId) !== false) current.set(row.monthId, this.isCategoryCurrent(row, totalsVersion, keyVersion));
    }

    // 검증한 행을 그대로 반환하고, 변경된 월만 잠금 안에서 재검증·교체한다.
    const rows = currentRows.flatMap(({ row }) => (current.get(row.monthId) ? [row] : []));
    for (const id of monthIds) {
      if (!current.get(id)) rows.push(...(await this.refreshMonth(ledgerId, id, key, keyVersion)));
    }
    return rows;
  }

  /** 월별 구성원별 수입 합계를 원본 세대에 맞춰 재생성한다. */
  async ensureMonthlyIncomeTotals(ledgerId: string, months: string[], key: Buffer, keyVersion: number): Promise<MonthlyIncomeTotal[]> {
    const uniqueMonths = Array.from(new Set(months)).sort();
    if (!uniqueMonths.length) return [];

    // 최신 캐시를 미리 읽어 월마다 반복되는 트랜잭션 잠금을 피한다.
    const caches = await this.db.orm
      .select()
      .from(monthlyIncomeTotals)
      .where(and(eq(monthlyIncomeTotals.ledgerId, ledgerId), inArray(monthlyIncomeTotals.budgetMonth, uniqueMonths)));
    return this.resolveIncomeTotals(ledgerId, uniqueMonths, caches, key, keyVersion);
  }

  /** 이미 읽은 연간 수입 원본의 월과 삭제 등으로 무효화된 월을 한 번에 검증한다. */
  async ensureMonthlyIncomeTotalsForYear(ledgerId: string, year: number, incomeRows: { budgetMonth: string }[], key: Buffer, keyVersion: number): Promise<MonthlyIncomeTotal[]> {
    const caches = await this.db.orm
      .select()
      .from(monthlyIncomeTotals)
      .where(and(eq(monthlyIncomeTotals.ledgerId, ledgerId), gte(monthlyIncomeTotals.budgetMonth, `${year}-01-01`), lte(monthlyIncomeTotals.budgetMonth, `${year}-12-01`)));
    const months = Array.from(new Set([...incomeRows, ...caches].map((row) => row.budgetMonth))).sort();
    return this.resolveIncomeTotals(ledgerId, months, caches, key, keyVersion);
  }

  private async resolveIncomeTotals(ledgerId: string, uniqueMonths: string[], caches: (typeof monthlyIncomeTotals.$inferSelect)[], key: Buffer, keyVersion: number) {
    const cacheByMonth = new Map(caches.map((cache) => [cache.budgetMonth, cache]));
    const totals: MonthlyIncomeTotal[] = [];
    for (const month of uniqueMonths) {
      const cache = cacheByMonth.get(month);
      const cached = cache && this.decodeIncomeCache(cache, ledgerId, key, keyVersion);
      totals.push(cached ?? (await this.refreshIncomeMonth(ledgerId, month, key, keyVersion)));
    }
    return totals;
  }

  /** 월별 집계를 기준으로 연도별 분류 합계를 갱신한다. */
  async ensureAnnualTotals(ledgerId: string, year: number, months: MonthlySource[], key: Buffer, keyVersion: number) {
    const monthlyRows = await this.ensureMonthlyTotals(ledgerId, months, key, keyVersion);
    const versions = new Map(monthlyRows.map((row) => [row.monthId, row.sourceVersion]));
    const sourceVersion = months.reduce((total, month) => total + (versions.get(month.id) ?? month.totalsVersion), BigInt(0));
    const existing = await this.db.orm
      .select()
      .from(annualCategoryTotals)
      .where(and(eq(annualCategoryTotals.ledgerId, ledgerId), eq(annualCategoryTotals.year, year)));
    const cached = this.decodeAnnualTotals(existing, sourceVersion, key, keyVersion);
    if (cached) return cached;

    const categoryRows = await this.db.orm.select({ id: categories.id }).from(categories).where(eq(categories.ledgerId, ledgerId));
    const totals = new Map<string, CategoryTotal>(categoryRows.map((category) => [category.id, { categoryId: category.id, budget: 0, expense: 0, expenseByMemberId: {} }]));
    for (const row of monthlyRows) {
      const total = totals.get(row.categoryId) ?? { categoryId: row.categoryId, budget: 0, expense: 0, expenseByMemberId: {} };
      total.budget += parseAmount(this.decrypt(key, row.budgetCipher, ledgerId, 'monthly_category_totals', row.id, 'budget'));
      total.expense += parseAmount(this.decrypt(key, row.expenseCipher, ledgerId, 'monthly_category_totals', row.id, 'expense'));
      this.mergeMemberAmounts(total.expenseByMemberId, this.parseMemberAmounts(this.decrypt(key, row.expenseByMemberCipher, ledgerId, 'monthly_category_totals', row.id, 'expense_by_member')));
      totals.set(row.categoryId, total);
    }

    const now = new Date();
    await this.db.orm.transaction(async (tx) => {
      await tx.delete(annualCategoryTotals).where(and(eq(annualCategoryTotals.ledgerId, ledgerId), eq(annualCategoryTotals.year, year)));
      const rows = Array.from(totals.values()).map((total) => {
        const id = randomUUID();
        return {
          id,
          ledgerId,
          year,
          categoryId: total.categoryId,
          budgetCipher: this.encrypt(key, String(total.budget), ledgerId, 'annual_category_totals', id, 'budget', keyVersion),
          expenseCipher: this.encrypt(key, String(total.expense), ledgerId, 'annual_category_totals', id, 'expense', keyVersion),
          expenseByMemberCipher: this.encrypt(key, JSON.stringify(total.expenseByMemberId), ledgerId, 'annual_category_totals', id, 'expense_by_member', keyVersion),
          sourceVersion,
          calculationVersion: CATEGORY_TOTALS_CALCULATION_VERSION,
          updatedAt: now
        };
      });
      if (rows.length) await tx.insert(annualCategoryTotals).values(rows);
    });

    return Array.from(totals.values(), (total) => ({
      ...total,
      budget: parseAmount(String(total.budget)),
      expense: parseAmount(String(total.expense)),
      expenseByMemberId: Object.fromEntries(Object.entries(total.expenseByMemberId).filter(([, value]) => Number.isSafeInteger(value)))
    }));
  }

  /** 지정한 월들의 분류별 월 예산·지출·구성원별 지출 합계를 읽는다. */
  async readMonthlyTotals(ledgerId: string, months: MonthlySource[], key: Buffer, keyVersion: number) {
    const rows = await this.ensureMonthlyTotals(ledgerId, months, key, keyVersion);
    return rows.map((row) => ({
      monthId: row.monthId,
      categoryId: row.categoryId,
      budget: parseAmount(this.decrypt(key, row.budgetCipher, ledgerId, 'monthly_category_totals', row.id, 'budget')),
      expense: parseAmount(this.decrypt(key, row.expenseCipher, ledgerId, 'monthly_category_totals', row.id, 'expense')),
      expenseByMemberId: this.parseMemberAmounts(this.decrypt(key, row.expenseByMemberCipher, ledgerId, 'monthly_category_totals', row.id, 'expense_by_member'))
    }));
  }

  async readInitialCarryovers(ledgerId: string, key: Buffer) {
    const [firstMonth] = await this.db.orm
      .select({ id: ledgerMonths.id, month: ledgerMonths.month })
      .from(ledgerMonths)
      .where(eq(ledgerMonths.ledgerId, ledgerId))
      .orderBy(asc(ledgerMonths.month))
      .limit(1);
    if (!firstMonth) return { monthId: null, month: null, amounts: new Map<string, number>() };

    const rows = await this.db.orm
      .select({ id: ledgerInitialCarryovers.id, categoryId: ledgerInitialCarryovers.categoryId, amountCipher: ledgerInitialCarryovers.amountCipher })
      .from(ledgerInitialCarryovers)
      .where(and(eq(ledgerInitialCarryovers.ledgerId, ledgerId), eq(ledgerInitialCarryovers.monthId, firstMonth.id)));
    // 이월금 암호문의 인증 문자열은 예산 테이블에서 분리한 뒤에도 유지한다.
    const amounts = new Map(rows.map((row) => [row.categoryId, parseAmount(this.decrypt(key, row.amountCipher, ledgerId, 'monthly_budgets', row.id, 'initial_carry'))]));
    return { monthId: firstMonth.id, month: firstMonth.month, amounts };
  }

  /** 과거 연도 합계와 당해 연도 이전 월 합계로 현재 이월금을 계산한다. */
  async readCarryOver(ledgerId: string, targetYear: number, targetMonth: number, key: Buffer, keyVersion: number) {
    const targetMonthDate = `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`;
    const allPriorMonths = await this.db.orm
      .select({ id: ledgerMonths.id, month: ledgerMonths.month, totalsVersion: ledgerMonths.totalsVersion })
      .from(ledgerMonths)
      .where(and(eq(ledgerMonths.ledgerId, ledgerId), lt(ledgerMonths.month, targetMonthDate)))
      .orderBy(asc(ledgerMonths.month));
    const priorYears = new Map<number, MonthlySource[]>();
    for (const month of allPriorMonths) {
      const year = Number.parseInt(month.month.slice(0, 4), 10);
      if (year >= targetYear) continue;
      const rows = priorYears.get(year) ?? [];
      rows.push(month);
      priorYears.set(year, rows);
    }

    // 이전 연도는 월별 원본 세대 합과 연간 캐시를 한 번에 비교한다. 변경된 연도만 월별 집계를 점검한다.
    const years = Array.from(priorYears.keys());
    const annualRows = years.length
      ? await this.db.orm
          .select()
          .from(annualCategoryTotals)
          .where(and(eq(annualCategoryTotals.ledgerId, ledgerId), inArray(annualCategoryTotals.year, years)))
      : [];
    const byYear = new Map<number, typeof annualRows>();
    for (const row of annualRows) {
      const group = byYear.get(row.year) ?? [];
      group.push(row);
      byYear.set(row.year, group);
    }
    const carry = new Map<string, number>();
    for (const [year, months] of Array.from(priorYears.entries())) {
      const sourceVersion = months.reduce((sum, month) => sum + month.totalsVersion, BigInt(0));
      const totals = this.decodeAnnualTotals(byYear.get(year) ?? [], sourceVersion, key, keyVersion) ?? (await this.ensureAnnualTotals(ledgerId, year, months, key, keyVersion));
      for (const total of totals) carry.set(total.categoryId, (carry.get(total.categoryId) ?? 0) + total.budget - total.expense);
    }

    const targetYearMonths = allPriorMonths.filter((month) => Number.parseInt(month.month.slice(0, 4), 10) === targetYear);
    const currentYearTotals = await this.readMonthlyTotals(ledgerId, targetYearMonths, key, keyVersion);
    for (const total of currentYearTotals) carry.set(total.categoryId, (carry.get(total.categoryId) ?? 0) + total.budget - total.expense);

    const initialCarryovers = await this.readInitialCarryovers(ledgerId, key);
    if (initialCarryovers.month && initialCarryovers.month <= targetMonthDate) {
      initialCarryovers.amounts.forEach((amount, categoryId) => carry.set(categoryId, (carry.get(categoryId) ?? 0) + amount));
    }

    return { carry, initialCarryovers };
  }

  /** 이미 생성된 월은 캐시에서 읽고, 월 생성 전 등록된 거래만 별도로 배분한다. */
  async readAnnualExpenses(ledgerId: string, year: number, months: MonthlySource[], key: Buffer, keyVersion: number, includeStructure: boolean) {
    const dates = new Map(months.map((month) => [month.id, month.month]));
    const prepared = new Set(dates.values());
    const missing = Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}-01`).filter((date) => !prepared.has(date));
    const [rows, unprepared] = await Promise.all([this.ensureMonthlyTotals(ledgerId, months, key, keyVersion), this.readExpenseBuckets(this.db.orm, ledgerId, missing, key)]);
    const items: { month: number; categoryId: string; ownerMemberId: string; amount: number }[] = [];
    const structure: Structure & { byMemberId: Record<string, Structure> } = { fixedSpent: 0, variableSpent: 0, installmentSpent: 0, byMemberId: {} };
    const add = (date: string, categoryId: string, amounts: Record<string, number>, members: Record<string, Structure>) => {
      const month = Number(date.slice(5, 7));
      for (const [ownerMemberId, amount] of Object.entries(amounts)) {
        items.push({ month, categoryId, ownerMemberId, amount });
        if (!includeStructure) continue;
        const parts = members[ownerMemberId];
        const bucket = (structure.byMemberId[ownerMemberId] ??= { fixedSpent: 0, variableSpent: 0, installmentSpent: 0 });
        for (const field of ['fixedSpent', 'variableSpent', 'installmentSpent'] as const) {
          if (!parts || !Number.isSafeInteger(parts[field])) throw new Error('Invalid expense structure');
          structure[field] += parts[field];
          bucket[field] += parts[field];
        }
      }
    };
    for (const row of rows) {
      const date = dates.get(row.monthId);
      if (!date) continue;
      const amounts = this.parseMemberAmounts(this.decrypt(key, row.expenseByMemberCipher, ledgerId, 'monthly_category_totals', row.id, 'expense_by_member'));
      if (!Object.keys(amounts).length) continue;
      const members = includeStructure ? JSON.parse(this.decrypt(key, row.expenseStructureCipher, ledgerId, 'monthly_category_totals', row.id, 'expense_structure') ?? '{}') : {};
      add(date, row.categoryId, amounts, members);
    }
    for (const [date, buckets] of Array.from(unprepared)) for (const bucket of Array.from(buckets.values())) add(date, bucket.categoryId, bucket.expenseByMemberId, bucket.structure);
    items.sort((a, b) => a.month - b.month || a.categoryId.localeCompare(b.categoryId) || a.ownerMemberId.localeCompare(b.ownerMemberId));
    return { items, structure };
  }

  /** 회수액을 배분한 같은 금액으로 구성원별 지출과 고정·변동·할부 구조를 만든다. */
  private async readExpenseBuckets(tx: DbTransaction | DatabaseService['orm'], ledgerId: string, months: string[], key: Buffer) {
    const result = new Map<string, Map<string, ExpenseBucket>>();
    if (!months.length) return result;
    const occurrenceRows = await tx
      .select({
        id: expenseOccurrences.id,
        month: expenseOccurrences.budgetMonth,
        sourceKind: expenses.sourceKind,
        installmentNo: expenseOccurrences.installmentNo,
        ownerMemberId: expenses.ownerMemberId
      })
      .from(expenseOccurrences)
      .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
      .where(and(eq(expenseOccurrences.ledgerId, ledgerId), inArray(expenseOccurrences.budgetMonth, months), isNull(expenseOccurrences.deletedAt), isNull(expenses.deletedAt)));
    const occurrenceIds = occurrenceRows.map((row) => row.id);
    const [splitRows, receivableRows] = occurrenceIds.length
      ? await Promise.all([
          tx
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
          tx
            .select({ id: receivables.id, occurrenceId: receivables.occurrenceId, targetCipher: receivables.targetCipher })
            .from(receivables)
            .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, occurrenceIds), eq(receivables.state, 'active')))
        ])
      : [[], []];
    const byOccurrence = new Map(occurrenceRows.map((row) => [row.id, row]));
    const splitsByOccurrence = new Map<string, OccurrenceCategorySplit[]>();
    for (const split of splitRows) {
      const amount =
        parseAmount(this.decrypt(key, split.grossCipher, ledgerId, 'expense_splits', split.id, 'gross')) -
        parseAmount(this.decrypt(key, split.discountCipher, ledgerId, 'expense_splits', split.id, 'discount')) +
        parseAmount(this.decrypt(key, split.feeCipher, ledgerId, 'expense_splits', split.id, 'fee'));
      const list = splitsByOccurrence.get(split.occurrenceId) ?? [];
      list.push({ categoryId: split.categoryId, amount });
      splitsByOccurrence.set(split.occurrenceId, list);
    }
    const receivableTargetByOccurrence = new Map<string, number>();
    for (const rec of receivableRows) {
      const target = parseAmount(this.decrypt(key, rec.targetCipher, ledgerId, 'receivables', rec.id, 'target'));
      receivableTargetByOccurrence.set(rec.occurrenceId, (receivableTargetByOccurrence.get(rec.occurrenceId) ?? 0) + target);
    }

    for (const [id, splits] of Array.from(splitsByOccurrence)) {
      const occurrence = byOccurrence.get(id);
      if (!occurrence) continue;
      const { month, ownerMemberId } = occurrence;
      const buckets = result.get(month) ?? new Map<string, ExpenseBucket>();
      result.set(month, buckets);
      for (const { categoryId, amount } of allocateOccurrenceCategoryExpenses(splits, receivableTargetByOccurrence.get(id) ?? 0)) {
        const bucket: ExpenseBucket = buckets.get(categoryId) ?? { categoryId, expense: 0, expenseByMemberId: {}, structure: {} };
        bucket.expense += amount;
        bucket.expenseByMemberId[ownerMemberId] = (bucket.expenseByMemberId[ownerMemberId] ?? 0) + amount;
        const parts = (bucket.structure[ownerMemberId] ??= { fixedSpent: 0, variableSpent: 0, installmentSpent: 0 });
        if (occurrence.sourceKind === 'recurring') parts.fixedSpent += amount;
        else {
          parts.variableSpent += amount;
          if (occurrence.installmentNo !== null) parts.installmentSpent += amount;
        }
        buckets.set(categoryId, bucket);
      }
    }
    return result;
  }

  private async refreshMonth(ledgerId: string, monthId: string, key: Buffer, keyVersion: number) {
    return this.db.orm.transaction(async (tx) => {
      const [month] = await tx
        .select({ id: ledgerMonths.id, month: ledgerMonths.month, totalsVersion: ledgerMonths.totalsVersion })
        .from(ledgerMonths)
        .where(and(eq(ledgerMonths.ledgerId, ledgerId), eq(ledgerMonths.id, monthId)))
        .for('update')
        .limit(1);
      if (!month) return [];

      const existing = await tx
        .select()
        .from(monthlyCategoryTotals)
        .where(and(eq(monthlyCategoryTotals.ledgerId, ledgerId), eq(monthlyCategoryTotals.monthId, monthId)));
      if (existing.length && existing.every((row) => this.isCategoryCurrent(row, month.totalsVersion, keyVersion))) return existing;

      const [categoryRows, budgetRows, occurrenceRows] = await Promise.all([
        tx.select({ id: categories.id }).from(categories).where(eq(categories.ledgerId, ledgerId)),
        tx
          .select({ id: monthlyBudgets.id, categoryId: monthlyBudgets.categoryId, budgetCipher: monthlyBudgets.budgetCipher })
          .from(monthlyBudgets)
          .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, monthId))),
        this.readExpenseBuckets(tx, ledgerId, [month.month], key)
      ]);
      const totals = new Map<string, CategoryTotal>(categoryRows.map((category) => [category.id, { categoryId: category.id, budget: 0, expense: 0, expenseByMemberId: {} }]));
      for (const budget of budgetRows) {
        const total = totals.get(budget.categoryId);
        if (total) total.budget += parseAmount(this.decrypt(key, budget.budgetCipher, ledgerId, 'monthly_budgets', budget.id, 'budget'));
      }
      const buckets = occurrenceRows.get(month.month);
      for (const total of Array.from(totals.values())) {
        const bucket = buckets?.get(total.categoryId);
        if (bucket) {
          total.expense = bucket.expense;
          total.expenseByMemberId = bucket.expenseByMemberId;
        }
      }

      const now = new Date();
      await tx.delete(monthlyCategoryTotals).where(and(eq(monthlyCategoryTotals.ledgerId, ledgerId), eq(monthlyCategoryTotals.monthId, monthId)));
      const rows = Array.from(totals.values()).map((total) => {
        const id = randomUUID();
        return {
          id,
          ledgerId,
          monthId,
          categoryId: total.categoryId,
          budgetCipher: this.encrypt(key, String(total.budget), ledgerId, 'monthly_category_totals', id, 'budget', keyVersion),
          expenseCipher: this.encrypt(key, String(total.expense), ledgerId, 'monthly_category_totals', id, 'expense', keyVersion),
          expenseByMemberCipher: this.encrypt(key, JSON.stringify(total.expenseByMemberId), ledgerId, 'monthly_category_totals', id, 'expense_by_member', keyVersion),
          expenseStructureCipher: this.encrypt(key, JSON.stringify(buckets?.get(total.categoryId)?.structure ?? {}), ledgerId, 'monthly_category_totals', id, 'expense_structure', keyVersion),
          sourceVersion: month.totalsVersion,
          calculationVersion: CATEGORY_TOTALS_CALCULATION_VERSION,
          updatedAt: now
        };
      });
      if (rows.length) await tx.insert(monthlyCategoryTotals).values(rows);
      return rows;
    });
  }

  private async refreshIncomeMonth(ledgerId: string, month: string, key: Buffer, keyVersion: number): Promise<MonthlyIncomeTotal> {
    return this.db.orm.transaction(async (tx) => {
      await tx
        .insert(monthlyIncomeTotals)
        .values({ id: randomUUID(), ledgerId, budgetMonth: month, totalsCipher: null, sourceVersion: BigInt(0), calculatedVersion: BigInt(0), calculationVersion: 0, updatedAt: new Date() })
        .onConflictDoNothing({ target: [monthlyIncomeTotals.ledgerId, monthlyIncomeTotals.budgetMonth] });

      const [cache] = await tx
        .select()
        .from(monthlyIncomeTotals)
        .where(and(eq(monthlyIncomeTotals.ledgerId, ledgerId), eq(monthlyIncomeTotals.budgetMonth, month)))
        .for('update')
        .limit(1);
      if (!cache) return { month, byMemberId: {} };

      const cached = this.decodeIncomeCache(cache, ledgerId, key, keyVersion);
      if (cached) return cached;

      const incomeRows = await tx
        .select({ id: incomes.id, ownerMemberId: incomes.ownerMemberId })
        .from(incomes)
        .where(and(eq(incomes.ledgerId, ledgerId), eq(incomes.budgetMonth, month), isNull(incomes.deletedAt)));
      const incomeIds = incomeRows.map((income) => income.id);
      const itemRows = incomeIds.length
        ? await tx
            .select({ id: incomeItems.id, incomeId: incomeItems.incomeId, itemType: incomeItems.itemType, amountCipher: incomeItems.amountCipher })
            .from(incomeItems)
            .where(and(eq(incomeItems.ledgerId, ledgerId), inArray(incomeItems.incomeId, incomeIds)))
        : [];
      const ownerByIncomeId = new Map(incomeRows.map((income) => [income.id, income.ownerMemberId]));
      const byMemberId: Record<string, IncomeMemberTotal> = {};
      for (const item of itemRows) {
        const ownerMemberId = ownerByIncomeId.get(item.incomeId);
        if (!ownerMemberId) continue;
        const total = (byMemberId[ownerMemberId] ??= { payments: 0, deductions: 0, net: 0, paymentCount: 0, deductionCount: 0 });
        const amount = item.amountCipher ? parseAmount(this.crypto.decrypt(key, item.amountCipher, `ledger:${ledgerId}:income_items:${item.id}:amount:${keyVersion}`)) : 0;
        if (item.itemType === 'deduction') {
          total.deductions += amount;
          total.deductionCount += 1;
        } else {
          total.payments += amount;
          total.paymentCount += 1;
        }
        total.net = total.payments - total.deductions;
      }

      await tx
        .update(monthlyIncomeTotals)
        .set({
          totalsCipher: this.encrypt(key, JSON.stringify(byMemberId), ledgerId, 'monthly_income_totals', cache.id, 'totals', keyVersion),
          calculatedVersion: cache.sourceVersion,
          calculationVersion: MONTHLY_INCOME_TOTALS_CALCULATION_VERSION,
          updatedAt: new Date()
        })
        .where(and(eq(monthlyIncomeTotals.ledgerId, ledgerId), eq(monthlyIncomeTotals.id, cache.id)));
      return { month, byMemberId };
    });
  }

  private isCategoryCurrent(
    row: Pick<typeof monthlyCategoryTotals.$inferSelect, 'sourceVersion' | 'calculationVersion' | 'budgetCipher' | 'expenseCipher' | 'expenseByMemberCipher'> & {
      expenseStructureCipher?: Buffer | null;
    },
    sourceVersion: bigint,
    keyVersion: number
  ) {
    try {
      return (
        row.sourceVersion === sourceVersion &&
        row.calculationVersion === CATEGORY_TOTALS_CALCULATION_VERSION &&
        (row.expenseStructureCipher === undefined || (row.expenseStructureCipher !== null && this.crypto.keyVersion(row.expenseStructureCipher) === keyVersion)) &&
        this.crypto.keyVersion(row.budgetCipher) === keyVersion &&
        this.crypto.keyVersion(row.expenseCipher) === keyVersion &&
        this.crypto.keyVersion(row.expenseByMemberCipher) === keyVersion
      );
    } catch {
      return false;
    }
  }

  private decodeIncomeCache(cache: typeof monthlyIncomeTotals.$inferSelect, ledgerId: string, key: Buffer, keyVersion: number): MonthlyIncomeTotal | null {
    try {
      if (
        !cache.totalsCipher ||
        cache.sourceVersion !== cache.calculatedVersion ||
        cache.calculationVersion !== MONTHLY_INCOME_TOTALS_CALCULATION_VERSION ||
        this.crypto.keyVersion(cache.totalsCipher) !== keyVersion
      )
        return null;
      return { month: cache.budgetMonth, byMemberId: this.parseIncomeTotals(this.decrypt(key, cache.totalsCipher, ledgerId, 'monthly_income_totals', cache.id, 'totals')) };
    } catch {
      // 손상된 캐시는 잠금 후 재검증하고 원본에서 복구한다.
      return null;
    }
  }

  private decodeAnnualTotals(rows: (typeof annualCategoryTotals.$inferSelect)[], sourceVersion: bigint, key: Buffer, keyVersion: number): AnnualCategoryTotal[] | null {
    if (!rows.length) return null;
    try {
      const totals: AnnualCategoryTotal[] = [];
      for (const row of rows) {
        if (!this.isCategoryCurrent(row, sourceVersion, keyVersion)) return null;
        totals.push({
          categoryId: row.categoryId,
          budget: parseAmount(this.decrypt(key, row.budgetCipher, row.ledgerId, 'annual_category_totals', row.id, 'budget')),
          expense: parseAmount(this.decrypt(key, row.expenseCipher, row.ledgerId, 'annual_category_totals', row.id, 'expense')),
          expenseByMemberId: this.parseMemberAmounts(this.decrypt(key, row.expenseByMemberCipher, row.ledgerId, 'annual_category_totals', row.id, 'expense_by_member'))
        });
      }
      return totals;
    } catch {
      return null;
    }
  }

  private decrypt(key: Buffer, value: Buffer | null, ledgerId: string, table: string, id: string, column: string) {
    return value ? this.crypto.decrypt(key, value, `ledger:${ledgerId}:${table}:${id}:${column}:${this.crypto.keyVersion(value)}`) : null;
  }

  private encrypt(key: Buffer, value: string, ledgerId: string, table: string, id: string, column: string, keyVersion: number) {
    return this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${id}:${column}:${keyVersion}`, keyVersion);
  }

  private parseMemberAmounts(value: string | null): Record<string, number> {
    if (!value) return {};
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isSafeInteger(entry[1])));
  }

  private parseIncomeTotals(value: string | null): Record<string, IncomeMemberTotal> {
    if (!value) return {};
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid monthly income totals payload');
    return Object.fromEntries(
      Object.entries(parsed).map(([memberId, raw]) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid monthly income member totals');
        const total = raw as Record<string, unknown>;
        const fields = ['payments', 'deductions', 'net', 'paymentCount', 'deductionCount'] as const;
        if (!fields.every((field) => typeof total[field] === 'number' && Number.isSafeInteger(total[field]))) throw new Error('Invalid monthly income amount');
        if ((total.paymentCount as number) < 0 || (total.deductionCount as number) < 0) throw new Error('Invalid monthly income item count');
        return [
          memberId,
          {
            payments: total.payments as number,
            deductions: total.deductions as number,
            net: total.net as number,
            paymentCount: total.paymentCount as number,
            deductionCount: total.deductionCount as number
          }
        ];
      })
    );
  }

  private mergeMemberAmounts(target: Record<string, number>, source: Record<string, number>) {
    for (const [memberId, amount] of Object.entries(source)) target[memberId] = (target[memberId] ?? 0) + amount;
  }
}
