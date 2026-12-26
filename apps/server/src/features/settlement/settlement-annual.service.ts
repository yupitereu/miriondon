import { Injectable } from '@nestjs/common';
import { getKstDateParts, INCOME_TYPE_LABELS } from '@repo/domain';
import { and, asc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { cards, categories, expenseOccurrences, expenses, expenseSplits, incomeItems, incomes, ledgerMonths, ledgers, monthlyBudgets, receivables } from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';

import { allocateOccurrenceCategoryExpenses } from './expense-allocation';
import { SettlementTotalsService } from './settlement-totals.service';
import type { AnnualQueryInput, AnnualSettlementExpenseItemDto, AnnualSettlementIncomeItemDto, AnnualSettlementResponseDto, SettlementMonthlyIncomeTotalsDto } from './settlement.dto';

const INCOME_TYPE_LABEL_BY_CODE: Record<string, string> = INCOME_TYPE_LABELS;

const toMonthDate = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}-01`;
const parseMonthNumber = (dateStr: string) => Number.parseInt(dateStr.slice(5, 7), 10);
const parseIntAmount = (raw: string | null) => {
  if (!raw) return 0;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : 0;
};

@Injectable()
export class SettlementAnnualService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService,
    private readonly totals: SettlementTotalsService
  ) {}

  /** 지정 연도의 예산·지출·수입·전년 비교 데이터와 가계부 시작 가이드 상태를 복호화·집계한다. */
  async getAnnual(auth: AuthenticatedRequest['authenticated'], ledgerId: string, query: AnnualQueryInput, secret: string): Promise<AnnualSettlementResponseDto> {
    const { key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const seoulToday = getKstDateParts();
      const year = query.year ?? seoulToday.year;
      const prevYear = year - 1;
      const yearStartDate = toMonthDate(year, 1);
      const yearEndDate = toMonthDate(year, 12);
      const prevYearStartDate = toMonthDate(prevYear, 1);

      const decrypt = (cipher: Buffer | null | undefined, table: string, rowId: string, column: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${rowId}:${column}:${nameVersion}`) : null;

      const [ledgerRows, yearMonthRows, categoryRows, cardRows, incomeRows] = await Promise.all([
        this.db.orm.select({ onboardingCheckedSteps: ledgers.onboardingCheckedSteps, onboardingDismissedAt: ledgers.onboardingDismissedAt }).from(ledgers).where(eq(ledgers.id, ledgerId)),
        this.db.orm.select().from(ledgerMonths).where(eq(ledgerMonths.ledgerId, ledgerId)).orderBy(asc(ledgerMonths.month)),
        this.db.orm
          .select()
          .from(categories)
          .where(and(eq(categories.ledgerId, ledgerId), eq(categories.status, 'active')))
          .orderBy(asc(categories.sortOrder)),
        this.db.orm
          .select({ id: cards.id })
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), eq(cards.status, 'active')))
          .limit(1),
        this.db.orm
          .select()
          .from(incomes)
          .where(and(eq(incomes.ledgerId, ledgerId), isNull(incomes.deletedAt), gte(incomes.budgetMonth, prevYearStartDate), lte(incomes.budgetMonth, yearEndDate)))
      ]);

      const currentYearMonths = yearMonthRows.filter((row) => row.month >= yearStartDate && row.month <= yearEndDate);
      const previousYearMonths = yearMonthRows.filter((row) => row.month >= prevYearStartDate && row.month < yearStartDate);
      const availableYears = Array.from(new Set(yearMonthRows.map((row) => Number.parseInt(row.month.slice(0, 4), 10)))).sort((a, b) => a - b);
      const monthIds = currentYearMonths.map((row) => row.id);
      const currentMonthNumberById = new Map(currentYearMonths.map((row) => [row.id, parseMonthNumber(row.month)]));
      const budgetRows = monthIds.length
        ? await this.db.orm
            .select()
            .from(monthlyBudgets)
            .where(and(eq(monthlyBudgets.ledgerId, ledgerId), inArray(monthlyBudgets.monthId, monthIds)))
        : [];

      const createdMonthSet = new Set<number>();
      for (const b of budgetRows) {
        const m = currentMonthNumberById.get(b.monthId);
        if (m) createdMonthSet.add(m);
      }
      const initialCarryovers = await this.totals.readInitialCarryovers(ledgerId, key);
      const budgets = budgetRows.flatMap((b) => {
        const m = currentMonthNumberById.get(b.monthId);
        if (!m) return [];
        return [
          {
            month: m,
            categoryId: b.categoryId,
            amount: parseIntAmount(decrypt(b.budgetCipher, 'monthly_budgets', b.id, 'budget')),
            initialCarry: b.monthId === initialCarryovers.monthId ? (initialCarryovers.amounts.get(b.categoryId) ?? 0) : 0
          }
        ];
      });
      const firstMonth = initialCarryovers.monthId ? currentMonthNumberById.get(initialCarryovers.monthId) : undefined;
      if (firstMonth && initialCarryovers.amounts.size > 0) {
        createdMonthSet.add(firstMonth);
        const budgetedCategories = new Set(budgets.filter((item) => item.month === firstMonth).map((item) => item.categoryId));
        initialCarryovers.amounts.forEach((initialCarry, categoryId) => {
          if (!budgetedCategories.has(categoryId)) budgets.push({ month: firstMonth, categoryId, amount: 0, initialCarry });
        });
      }
      const createdMonths = Array.from(createdMonthSet).sort((a, b) => a - b);

      const decryptedCategories = categoryRows.map((c) => ({
        id: c.id,
        name: c.name,
        nature: c.categoryType === 'saving_investment' ? ('saving' as const) : ('consumption' as const),
        color: c.color,
        iconKey: c.iconKey
      }));

      const [annualTotals, previousYearTotals] = await Promise.all([
        this.totals.ensureAnnualTotals(ledgerId, year, currentYearMonths, key, nameVersion),
        this.totals.ensureAnnualTotals(ledgerId, prevYear, previousYearMonths, key, nameVersion)
      ]);
      const [currentIncomeTotals, previousIncomeTotals] = await Promise.all([
        this.totals.ensureMonthlyIncomeTotalsForYear(ledgerId, year, key, nameVersion),
        this.totals.ensureMonthlyIncomeTotalsForYear(ledgerId, prevYear, key, nameVersion)
      ]);
      const toMonthlyIncomeTotalsDto = (rows: typeof currentIncomeTotals): SettlementMonthlyIncomeTotalsDto[] =>
        rows.map((row) => ({ month: parseMonthNumber(row.month), byMemberId: row.byMemberId }));
      const [currentMonthTotals, previousMonthTotals] = await Promise.all([
        this.totals.readMonthlyTotals(ledgerId, currentYearMonths, key),
        this.totals.readMonthlyTotals(ledgerId, previousYearMonths, key)
      ]);
      const monthNumberById = new Map(yearMonthRows.map((row) => [row.id, parseMonthNumber(row.month)]));
      const toExpenseItems = (rows: typeof currentMonthTotals) =>
        rows.flatMap((row): AnnualSettlementExpenseItemDto[] => {
          const month = monthNumberById.get(row.monthId);
          if (!month) return [];
          return Object.entries(row.expenseByMemberId).map(([ownerMemberId, amount]) => ({ month, categoryId: row.categoryId, ownerMemberId, amount }));
        });
      const currentExpenses = toExpenseItems(currentMonthTotals);
      const previousYearExpenses = toExpenseItems(previousMonthTotals);

      // Compute fixed vs variable consumption expense breakdown for target year
      const consumptionCategoryIds = new Set(categoryRows.filter((c) => c.categoryType !== 'saving_investment').map((c) => c.id));
      const yearOccurrenceRows = await this.db.orm
        .select({
          occurrenceId: expenseOccurrences.id,
          installmentNo: expenseOccurrences.installmentNo,
          ownerMemberId: expenses.ownerMemberId,
          sourceKind: expenses.sourceKind
        })
        .from(expenseOccurrences)
        .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
        .where(
          and(
            eq(expenseOccurrences.ledgerId, ledgerId),
            isNull(expenseOccurrences.deletedAt),
            isNull(expenses.deletedAt),
            gte(expenseOccurrences.budgetMonth, yearStartDate),
            lte(expenseOccurrences.budgetMonth, yearEndDate)
          )
        );
      const yearOccurrenceIds = yearOccurrenceRows.map((row) => row.occurrenceId);
      const [yearSplitRows, yearReceivableRows] = yearOccurrenceIds.length
        ? await Promise.all([
            this.db.orm
              .select()
              .from(expenseSplits)
              .where(and(eq(expenseSplits.ledgerId, ledgerId), inArray(expenseSplits.occurrenceId, yearOccurrenceIds))),
            this.db.orm
              .select({ id: receivables.id, occurrenceId: receivables.occurrenceId, targetCipher: receivables.targetCipher })
              .from(receivables)
              .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.occurrenceId, yearOccurrenceIds), eq(receivables.state, 'active')))
          ])
        : [[], []];
      const receivableTargetByOcc = new Map<string, number>();
      for (const rec of yearReceivableRows) {
        const target = parseIntAmount(decrypt(rec.targetCipher, 'receivables', rec.id, 'target'));
        receivableTargetByOcc.set(rec.occurrenceId, (receivableTargetByOcc.get(rec.occurrenceId) ?? 0) + target);
      }
      const splitsByOcc = new Map<string, Array<{ categoryId: string; amount: number }>>();
      for (const split of yearSplitRows) {
        const net =
          parseIntAmount(decrypt(split.grossCipher, 'expense_splits', split.id, 'gross')) -
          parseIntAmount(decrypt(split.discountCipher, 'expense_splits', split.id, 'discount')) +
          parseIntAmount(decrypt(split.feeCipher, 'expense_splits', split.id, 'fee'));
        const list = splitsByOcc.get(split.occurrenceId) ?? [];
        list.push({ categoryId: split.categoryId, amount: net });
        splitsByOcc.set(split.occurrenceId, list);
      }
      const expenseStructure = {
        fixedSpent: 0,
        variableSpent: 0,
        installmentSpent: 0,
        byMemberId: {} as Record<string, { fixedSpent: number; variableSpent: number; installmentSpent: number }>
      };
      for (const occ of yearOccurrenceRows) {
        const allocated = allocateOccurrenceCategoryExpenses(splitsByOcc.get(occ.occurrenceId) ?? [], receivableTargetByOcc.get(occ.occurrenceId) ?? 0);
        for (const split of allocated) {
          if (!consumptionCategoryIds.has(split.categoryId)) continue;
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

      // Decrypt income items
      const incomeIds = incomeRows.map((i) => i.id);
      const incomeItemRows = incomeIds.length
        ? await this.db.orm
            .select()
            .from(incomeItems)
            .where(and(eq(incomeItems.ledgerId, ledgerId), inArray(incomeItems.incomeId, incomeIds)))
            .orderBy(asc(incomeItems.sortOrder))
        : [];

      const itemsByIncomeId = new Map<string, { payments: Array<{ name: string; amount: number }>; deductions: Array<{ name: string; amount: number }> }>();
      for (const item of incomeItemRows) {
        const label = decrypt(item.labelCipher, 'income_items', item.id, 'label') ?? '';
        const amount = parseIntAmount(decrypt(item.amountCipher, 'income_items', item.id, 'amount'));
        const bucket = itemsByIncomeId.get(item.incomeId) ?? { payments: [], deductions: [] };
        if (item.itemType === 'deduction') {
          bucket.deductions.push({ name: label, amount });
        } else {
          bucket.payments.push({ name: label, amount });
        }
        itemsByIncomeId.set(item.incomeId, bucket);
      }

      const currIncomes: AnnualSettlementIncomeItemDto[] = [];
      const prevIncomes: AnnualSettlementIncomeItemDto[] = [];
      for (const row of incomeRows) {
        const incYear = Number.parseInt(row.budgetMonth.slice(0, 4), 10);
        const incMonth = parseMonthNumber(row.budgetMonth);
        const lines = itemsByIncomeId.get(row.id) ?? { payments: [], deductions: [] };
        const dto: AnnualSettlementIncomeItemDto = {
          id: row.id,
          month: incMonth,
          ownerMemberId: row.ownerMemberId,
          kind: INCOME_TYPE_LABEL_BY_CODE[row.incomeType] ?? row.incomeType,
          payer: decrypt(row.payerCipher, 'incomes', row.id, 'payer')?.trim() || null,
          status: row.status === 'received' ? 'received' : 'pending',
          isFixed: row.sourceRuleId !== null,
          payments: lines.payments,
          deductions: lines.deductions
        };
        if (incYear === year) currIncomes.push(dto);
        else if (incYear === prevYear) prevIncomes.push(dto);
      }

      // 대상 연도에 기록이 없으면 기준월(remainingAsOfMonth)을 null로 두어 연간 잔액을 '—'로 표시한다.
      const hasAnyYearActivity = createdMonths.length > 0 || currentExpenses.length > 0 || currIncomes.length > 0;
      const remainingAsOfMonth = !hasAnyYearActivity ? null : year < seoulToday.year ? 12 : year === seoulToday.year ? seoulToday.month : null;

      const annualTotalsDto = annualTotals.map(({ categoryId, budget, expense, expenseByMemberId }) => ({ categoryId, budget, expense, expenseByMemberId }));
      const previousYearTotalsDto = previousYearTotals.map(({ categoryId, budget, expense, expenseByMemberId }) => ({ categoryId, budget, expense, expenseByMemberId }));

      return {
        year,
        availableYears,
        remainingAsOfMonth,
        createdMonths,
        categories: decryptedCategories,
        budgets,
        annualTotals: annualTotalsDto,
        previousYearTotals: previousYearTotalsDto,
        expenses: currentExpenses,
        expenseStructure,
        incomes: currIncomes,
        monthlyIncomeTotals: toMonthlyIncomeTotalsDto(currentIncomeTotals),
        previousYearExpenses,
        previousYearIncomes: prevIncomes,
        previousYearMonthlyIncomeTotals: toMonthlyIncomeTotalsDto(previousIncomeTotals),
        hasCards: cardRows.length > 0,
        hasMonthBudgets: categoryRows.length > 0,
        onboarding: {
          checkedSteps: ledgerRows[0]?.onboardingCheckedSteps ?? ['members'],
          dismissedAt: ledgerRows[0]?.onboardingDismissedAt ? ledgerRows[0].onboardingDismissedAt.toISOString() : null
        }
      };
    } finally {
      key.fill(0);
    }
  }
}
