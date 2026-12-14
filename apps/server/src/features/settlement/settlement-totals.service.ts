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
type IncomeMemberTotal = { payments: number; deductions: number; net: number; paymentCount: number; deductionCount: number };
type MonthlyIncomeTotal = { month: string; byMemberId: Record<string, IncomeMemberTotal> };

// 월별 배분 또는 연간 합산 규칙을 바꾸면 올려 두 캐시를 자동 재생성한다.
const CATEGORY_TOTALS_CALCULATION_VERSION = 1;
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
    for (const budgetMonth of uniqueMonths) {
      await tx
        .insert(monthlyIncomeTotals)
        .values({
          id: randomUUID(),
          ledgerId,
          budgetMonth,
          totalsCipher: null,
          sourceVersion: BigInt(1),
          calculatedVersion: BigInt(0),
          calculationVersion: 0,
          updatedAt: now
        })
        .onConflictDoUpdate({
          target: [monthlyIncomeTotals.ledgerId, monthlyIncomeTotals.budgetMonth],
          set: {
            sourceVersion: sql`${monthlyIncomeTotals.sourceVersion} + 1`,
            updatedAt: now
          }
        });
    }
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
    for (const month of months) await this.refreshMonth(ledgerId, month.id, key, keyVersion);
  }

  /** 월별 구성원별 수입 합계를 원본 세대에 맞춰 재생성한다. */
  async ensureMonthlyIncomeTotals(ledgerId: string, months: string[], key: Buffer, keyVersion: number): Promise<MonthlyIncomeTotal[]> {
    const totals: MonthlyIncomeTotal[] = [];
    for (const month of Array.from(new Set(months)).sort()) {
      totals.push(await this.refreshIncomeMonth(ledgerId, month, key, keyVersion));
    }
    return totals;
  }

  /** 연도에 수입 원본 또는 무효화된 캐시가 있는 월만 조회·갱신한다. */
  async ensureMonthlyIncomeTotalsForYear(ledgerId: string, year: number, key: Buffer, keyVersion: number): Promise<MonthlyIncomeTotal[]> {
    const startMonth = `${year}-01-01`;
    const endMonth = `${year}-12-01`;
    const [incomeMonths, cacheMonths] = await Promise.all([
      this.db.orm
        .selectDistinct({ month: incomes.budgetMonth })
        .from(incomes)
        .where(and(eq(incomes.ledgerId, ledgerId), isNull(incomes.deletedAt), gte(incomes.budgetMonth, startMonth), lte(incomes.budgetMonth, endMonth))),
      this.db.orm
        .select({ month: monthlyIncomeTotals.budgetMonth })
        .from(monthlyIncomeTotals)
        .where(and(eq(monthlyIncomeTotals.ledgerId, ledgerId), gte(monthlyIncomeTotals.budgetMonth, startMonth), lte(monthlyIncomeTotals.budgetMonth, endMonth)))
    ]);
    return this.ensureMonthlyIncomeTotals(ledgerId, [...incomeMonths.map((row) => row.month), ...cacheMonths.map((row) => row.month)], key, keyVersion);
  }

  /** 월별 집계를 기준으로 연도별 분류 합계를 갱신한다. */
  async ensureAnnualTotals(ledgerId: string, year: number, months: MonthlySource[], key: Buffer, keyVersion: number) {
    await this.ensureMonthlyTotals(ledgerId, months, key, keyVersion);
    const refreshedMonths = months.length
      ? await this.db.orm
          .select({ totalsVersion: ledgerMonths.totalsVersion })
          .from(ledgerMonths)
          .where(
            and(
              eq(ledgerMonths.ledgerId, ledgerId),
              inArray(
                ledgerMonths.id,
                months.map((month) => month.id)
              )
            )
          )
      : [];
    const sourceVersion = refreshedMonths.reduce((total, month) => total + month.totalsVersion, BigInt(0));
    const existing = await this.db.orm
      .select({
        id: annualCategoryTotals.id,
        sourceVersion: annualCategoryTotals.sourceVersion,
        calculationVersion: annualCategoryTotals.calculationVersion,
        budgetCipher: annualCategoryTotals.budgetCipher,
        expenseCipher: annualCategoryTotals.expenseCipher,
        expenseByMemberCipher: annualCategoryTotals.expenseByMemberCipher
      })
      .from(annualCategoryTotals)
      .where(and(eq(annualCategoryTotals.ledgerId, ledgerId), eq(annualCategoryTotals.year, year)));
    const isCurrent =
      existing.length > 0 &&
      existing.every((row) => {
        if (row.sourceVersion !== sourceVersion || row.calculationVersion !== CATEGORY_TOTALS_CALCULATION_VERSION) return false;

        try {
          if (this.crypto.keyVersion(row.budgetCipher) !== keyVersion || this.crypto.keyVersion(row.expenseCipher) !== keyVersion || this.crypto.keyVersion(row.expenseByMemberCipher) !== keyVersion)
            return false;
          this.decrypt(key, row.budgetCipher, ledgerId, 'annual_category_totals', row.id, 'budget');
          this.decrypt(key, row.expenseCipher, ledgerId, 'annual_category_totals', row.id, 'expense');
          this.parseMemberAmounts(this.decrypt(key, row.expenseByMemberCipher, ledgerId, 'annual_category_totals', row.id, 'expense_by_member'));
          return true;
        } catch {
          return false;
        }
      });
    if (isCurrent) return this.readAnnualTotals(ledgerId, year, key);

    const monthIds = months.map((month) => month.id);
    const [categoryRows, monthlyRows] = await Promise.all([
      this.db.orm.select({ id: categories.id }).from(categories).where(eq(categories.ledgerId, ledgerId)),
      monthIds.length
        ? this.db.orm
            .select({
              id: monthlyCategoryTotals.id,
              categoryId: monthlyCategoryTotals.categoryId,
              budgetCipher: monthlyCategoryTotals.budgetCipher,
              expenseCipher: monthlyCategoryTotals.expenseCipher,
              expenseByMemberCipher: monthlyCategoryTotals.expenseByMemberCipher
            })
            .from(monthlyCategoryTotals)
            .where(and(eq(monthlyCategoryTotals.ledgerId, ledgerId), inArray(monthlyCategoryTotals.monthId, monthIds)))
        : Promise.resolve([])
    ]);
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
      for (const total of Array.from(totals.values())) {
        const id = randomUUID();
        await tx.insert(annualCategoryTotals).values({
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
        });
      }
    });

    return this.readAnnualTotals(ledgerId, year, key);
  }

  /** 지정한 월들의 분류별 월 예산·지출·구성원별 지출 합계를 읽는다. */
  async readMonthlyTotals(ledgerId: string, months: MonthlySource[], key: Buffer) {
    const monthIds = months.map((month) => month.id);
    if (monthIds.length === 0) return [] as Array<CategoryTotal & { monthId: string }>;
    const rows = await this.db.orm
      .select({
        id: monthlyCategoryTotals.id,
        monthId: monthlyCategoryTotals.monthId,
        categoryId: monthlyCategoryTotals.categoryId,
        budgetCipher: monthlyCategoryTotals.budgetCipher,
        expenseCipher: monthlyCategoryTotals.expenseCipher,
        expenseByMemberCipher: monthlyCategoryTotals.expenseByMemberCipher
      })
      .from(monthlyCategoryTotals)
      .where(and(eq(monthlyCategoryTotals.ledgerId, ledgerId), inArray(monthlyCategoryTotals.monthId, monthIds)));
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

    const carry = new Map<string, number>();
    for (const [year, months] of Array.from(priorYears.entries())) {
      const totals = await this.ensureAnnualTotals(ledgerId, year, months, key, keyVersion);
      for (const total of totals) carry.set(total.categoryId, (carry.get(total.categoryId) ?? 0) + total.budget - total.expense);
    }

    const targetYearMonths = allPriorMonths.filter((month) => Number.parseInt(month.month.slice(0, 4), 10) === targetYear);
    await this.ensureMonthlyTotals(ledgerId, targetYearMonths, key, keyVersion);
    const currentYearTotals = await this.readMonthlyTotals(ledgerId, targetYearMonths, key);
    for (const total of currentYearTotals) carry.set(total.categoryId, (carry.get(total.categoryId) ?? 0) + total.budget - total.expense);

    const initialCarryovers = await this.readInitialCarryovers(ledgerId, key);
    if (initialCarryovers.month && initialCarryovers.month <= targetMonthDate) {
      initialCarryovers.amounts.forEach((amount, categoryId) => carry.set(categoryId, (carry.get(categoryId) ?? 0) + amount));
    }

    return { carry, initialCarryovers };
  }

  private async refreshMonth(ledgerId: string, monthId: string, key: Buffer, keyVersion: number) {
    await this.db.orm.transaction(async (tx) => {
      const [month] = await tx
        .select({ id: ledgerMonths.id, month: ledgerMonths.month, totalsVersion: ledgerMonths.totalsVersion })
        .from(ledgerMonths)
        .where(and(eq(ledgerMonths.ledgerId, ledgerId), eq(ledgerMonths.id, monthId)))
        .for('update')
        .limit(1);
      if (!month) return;

      const existing = await tx
        .select({
          sourceVersion: monthlyCategoryTotals.sourceVersion,
          calculationVersion: monthlyCategoryTotals.calculationVersion,
          budgetCipher: monthlyCategoryTotals.budgetCipher,
          expenseCipher: monthlyCategoryTotals.expenseCipher,
          expenseByMemberCipher: monthlyCategoryTotals.expenseByMemberCipher
        })
        .from(monthlyCategoryTotals)
        .where(and(eq(monthlyCategoryTotals.ledgerId, ledgerId), eq(monthlyCategoryTotals.monthId, monthId)));
      if (
        existing.length > 0 &&
        existing.every(
          (row) =>
            row.sourceVersion === month.totalsVersion &&
            row.calculationVersion === CATEGORY_TOTALS_CALCULATION_VERSION &&
            this.crypto.keyVersion(row.budgetCipher) === keyVersion &&
            this.crypto.keyVersion(row.expenseCipher) === keyVersion &&
            this.crypto.keyVersion(row.expenseByMemberCipher) === keyVersion
        )
      )
        return;

      const [categoryRows, budgetRows, occurrenceRows] = await Promise.all([
        tx.select({ id: categories.id }).from(categories).where(eq(categories.ledgerId, ledgerId)),
        tx
          .select({ id: monthlyBudgets.id, categoryId: monthlyBudgets.categoryId, budgetCipher: monthlyBudgets.budgetCipher })
          .from(monthlyBudgets)
          .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, monthId))),
        tx
          .select({ id: expenseOccurrences.id, ownerMemberId: expenses.ownerMemberId })
          .from(expenseOccurrences)
          .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
          .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.budgetMonth, month.month), isNull(expenseOccurrences.deletedAt), isNull(expenses.deletedAt)))
      ]);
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
              .where(and(eq(expenseSplits.ledgerId, ledgerId), inArray(expenseSplits.occurrenceId, occurrenceIds))),
            tx
              .select({ id: receivables.id, occurrenceId: receivables.occurrenceId, targetCipher: receivables.targetCipher })
              .from(receivables)
              .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, occurrenceIds), eq(receivables.state, 'active')))
          ])
        : [[], []];
      const memberByOccurrence = new Map(occurrenceRows.map((row) => [row.id, row.ownerMemberId]));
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
      const totals = new Map<string, CategoryTotal>(categoryRows.map((category) => [category.id, { categoryId: category.id, budget: 0, expense: 0, expenseByMemberId: {} }]));
      for (const budget of budgetRows) {
        const total = totals.get(budget.categoryId);
        if (total) total.budget += parseAmount(this.decrypt(key, budget.budgetCipher, ledgerId, 'monthly_budgets', budget.id, 'budget'));
      }
      for (const [occurrenceId, splits] of splitsByOccurrence.entries()) {
        const memberId = memberByOccurrence.get(occurrenceId);
        const allocated = allocateOccurrenceCategoryExpenses(splits, receivableTargetByOccurrence.get(occurrenceId) ?? 0);
        for (const split of allocated) {
          const total = totals.get(split.categoryId) ?? { categoryId: split.categoryId, budget: 0, expense: 0, expenseByMemberId: {} };
          total.expense += split.amount;
          if (memberId) total.expenseByMemberId[memberId] = (total.expenseByMemberId[memberId] ?? 0) + split.amount;
          totals.set(split.categoryId, total);
        }
      }

      const now = new Date();
      await tx.delete(monthlyCategoryTotals).where(and(eq(monthlyCategoryTotals.ledgerId, ledgerId), eq(monthlyCategoryTotals.monthId, monthId)));
      for (const total of Array.from(totals.values())) {
        const id = randomUUID();
        await tx.insert(monthlyCategoryTotals).values({
          id,
          ledgerId,
          monthId,
          categoryId: total.categoryId,
          budgetCipher: this.encrypt(key, String(total.budget), ledgerId, 'monthly_category_totals', id, 'budget', keyVersion),
          expenseCipher: this.encrypt(key, String(total.expense), ledgerId, 'monthly_category_totals', id, 'expense', keyVersion),
          expenseByMemberCipher: this.encrypt(key, JSON.stringify(total.expenseByMemberId), ledgerId, 'monthly_category_totals', id, 'expense_by_member', keyVersion),
          sourceVersion: month.totalsVersion,
          calculationVersion: CATEGORY_TOTALS_CALCULATION_VERSION,
          updatedAt: now
        });
      }
    });
  }

  private async refreshIncomeMonth(ledgerId: string, month: string, key: Buffer, keyVersion: number): Promise<MonthlyIncomeTotal> {
    return this.db.orm.transaction(async (tx) => {
      await tx
        .insert(monthlyIncomeTotals)
        .values({ id: randomUUID(), ledgerId, budgetMonth: month, totalsCipher: null, sourceVersion: BigInt(0), calculatedVersion: BigInt(0), calculationVersion: 0, updatedAt: new Date() })
        .onConflictDoNothing({ target: [monthlyIncomeTotals.ledgerId, monthlyIncomeTotals.budgetMonth] });

      const [cache] = await tx
        .select({
          id: monthlyIncomeTotals.id,
          totalsCipher: monthlyIncomeTotals.totalsCipher,
          sourceVersion: monthlyIncomeTotals.sourceVersion,
          calculatedVersion: monthlyIncomeTotals.calculatedVersion,
          calculationVersion: monthlyIncomeTotals.calculationVersion
        })
        .from(monthlyIncomeTotals)
        .where(and(eq(monthlyIncomeTotals.ledgerId, ledgerId), eq(monthlyIncomeTotals.budgetMonth, month)))
        .for('update')
        .limit(1);
      if (!cache) return { month, byMemberId: {} };

      if (
        cache.totalsCipher &&
        cache.sourceVersion === cache.calculatedVersion &&
        cache.calculationVersion === MONTHLY_INCOME_TOTALS_CALCULATION_VERSION &&
        this.crypto.keyVersion(cache.totalsCipher) === keyVersion
      ) {
        try {
          return { month, byMemberId: this.parseIncomeTotals(this.decrypt(key, cache.totalsCipher, ledgerId, 'monthly_income_totals', cache.id, 'totals')) };
        } catch {
          // 손상되거나 현재 키로 복호화할 수 없는 캐시는 원본으로 다시 만든다.
        }
      }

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

  private async readAnnualTotals(ledgerId: string, year: number, key: Buffer): Promise<AnnualCategoryTotal[]> {
    const rows = await this.db.orm
      .select()
      .from(annualCategoryTotals)
      .where(and(eq(annualCategoryTotals.ledgerId, ledgerId), eq(annualCategoryTotals.year, year)));
    return rows.map((row) => ({
      categoryId: row.categoryId,
      budget: parseAmount(this.decrypt(key, row.budgetCipher, ledgerId, 'annual_category_totals', row.id, 'budget')),
      expense: parseAmount(this.decrypt(key, row.expenseCipher, ledgerId, 'annual_category_totals', row.id, 'expense')),
      expenseByMemberId: this.parseMemberAmounts(this.decrypt(key, row.expenseByMemberCipher, ledgerId, 'annual_category_totals', row.id, 'expense_by_member'))
    }));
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
