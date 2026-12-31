import { Injectable } from '@nestjs/common';
import { getKstDateParts, INCOME_TYPE_LABELS } from '@repo/domain';
import { and, asc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { cards, categories, incomeItems, incomes, ledgerMonths, ledgers, monthlyBudgets } from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';

import { SettlementTotalsService } from './settlement-totals.service';
import type {
  AnnualQueryInput,
  AnnualSettlementCategoryTotalDto,
  AnnualSettlementIncomeItemDto,
  AnnualSettlementPreviousIncomeTotalDto,
  AnnualSettlementResponseDto,
  SettlementMonthlyIncomeTotalsDto
} from './settlement.dto';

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

      const [ledgerRows, yearMonthRows, categoryRows, cardRows, incomeRows, previousIncomeRows] = await Promise.all([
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
          .select({ id: cards.id })
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), eq(cards.status, 'active')))
          .limit(1),
        this.db.orm
          .select({
            id: incomes.id,
            budgetMonth: incomes.budgetMonth,
            ownerMemberId: incomes.ownerMemberId,
            incomeType: incomes.incomeType,
            payerCipher: incomes.payerCipher,
            status: incomes.status,
            sourceRuleId: incomes.sourceRuleId
          })
          .from(incomes)
          .where(and(eq(incomes.ledgerId, ledgerId), isNull(incomes.deletedAt), gte(incomes.budgetMonth, yearStartDate), lte(incomes.budgetMonth, yearEndDate))),
        this.db.orm
          .select({ id: incomes.id, budgetMonth: incomes.budgetMonth, ownerMemberId: incomes.ownerMemberId, incomeType: incomes.incomeType })
          .from(incomes)
          .where(and(eq(incomes.ledgerId, ledgerId), isNull(incomes.deletedAt), gte(incomes.budgetMonth, prevYearStartDate), lte(incomes.budgetMonth, toMonthDate(prevYear, 12))))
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

      const [{ items: currentExpenses, structure: expenseStructure }, { items: previousYearExpenses }, currentIncomeTotals, previousIncomeTotals] = await Promise.all([
        this.totals.readAnnualExpenses(ledgerId, year, currentYearMonths, key, nameVersion, true),
        this.totals.readAnnualExpenses(ledgerId, prevYear, previousYearMonths, key, nameVersion, false),
        this.totals.ensureMonthlyIncomeTotalsForYear(ledgerId, year, incomeRows, key, nameVersion),
        this.totals.ensureMonthlyIncomeTotalsForYear(ledgerId, prevYear, previousIncomeRows, key, nameVersion)
      ]);
      const toMonthlyIncomeTotalsDto = (rows: typeof currentIncomeTotals): SettlementMonthlyIncomeTotalsDto[] =>
        rows.map((row) => ({ month: parseMonthNumber(row.month), byMemberId: row.byMemberId }));
      // 월별 차트와 분류 합계가 동일한 배분 결과를 사용한다. 이월용 연간 캐시는 별도로 유지한다.
      const annualTotals = new Map<string, AnnualSettlementCategoryTotalDto>(categoryRows.map(({ id }) => [id, { categoryId: id, budget: 0, expense: 0, expenseByMemberId: {} }]));
      for (const entry of budgets) {
        const total = annualTotals.get(entry.categoryId);
        if (total) total.budget += entry.amount;
        else annualTotals.set(entry.categoryId, { categoryId: entry.categoryId, budget: entry.amount, expense: 0, expenseByMemberId: {} });
      }
      for (const { categoryId, ownerMemberId, amount } of currentExpenses) {
        const total: AnnualSettlementCategoryTotalDto = annualTotals.get(categoryId) ?? { categoryId, budget: 0, expense: 0, expenseByMemberId: {} };
        total.expense += amount;
        total.expenseByMemberId[ownerMemberId] = (total.expenseByMemberId[ownerMemberId] ?? 0) + amount;
        annualTotals.set(categoryId, total);
      }

      // Decrypt income items
      const incomeIds = incomeRows.map((i) => i.id);
      const incomeItemRows = incomeIds.length
        ? await this.db.orm
            .select({ id: incomeItems.id, incomeId: incomeItems.incomeId, itemType: incomeItems.itemType, labelCipher: incomeItems.labelCipher, amountCipher: incomeItems.amountCipher })
            .from(incomeItems)
            .where(and(eq(incomeItems.ledgerId, ledgerId), inArray(incomeItems.incomeId, incomeIds)))
            .orderBy(asc(incomeItems.sortOrder))
        : [];

      const previousIncomeIds = previousIncomeRows.map((income) => income.id);
      const previousIncomeItemRows = previousIncomeIds.length
        ? await this.db.orm
            .select({ id: incomeItems.id, incomeId: incomeItems.incomeId, itemType: incomeItems.itemType, amountCipher: incomeItems.amountCipher })
            .from(incomeItems)
            .where(and(eq(incomeItems.ledgerId, ledgerId), inArray(incomeItems.incomeId, previousIncomeIds)))
        : [];

      const previousIncomeNetById = new Map<string, number>();
      for (const item of previousIncomeItemRows) {
        const amount = parseIntAmount(decrypt(item.amountCipher, 'income_items', item.id, 'amount'));
        previousIncomeNetById.set(item.incomeId, (previousIncomeNetById.get(item.incomeId) ?? 0) + (item.itemType === 'deduction' ? -amount : amount));
      }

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
      const priorByKind = new Map<string, AnnualSettlementPreviousIncomeTotalDto>();
      for (const row of previousIncomeRows) {
        const month = parseMonthNumber(row.budgetMonth);
        const kind = INCOME_TYPE_LABEL_BY_CODE[row.incomeType] ?? row.incomeType;
        const groupKey = `${month}:${row.ownerMemberId}:${kind}`;
        const group = priorByKind.get(groupKey) ?? { month, kind, ownerMemberId: row.ownerMemberId, net: 0 };
        group.net += previousIncomeNetById.get(row.id) ?? 0;
        priorByKind.set(groupKey, group);
      }
      for (const row of incomeRows) {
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
        currIncomes.push(dto);
      }

      // 대상 연도에 기록이 없으면 기준월(remainingAsOfMonth)을 null로 두어 연간 잔액을 '—'로 표시한다.
      const hasAnyYearActivity = createdMonths.length > 0 || currentExpenses.length > 0 || currIncomes.length > 0;
      const remainingAsOfMonth = !hasAnyYearActivity ? null : year < seoulToday.year ? 12 : year === seoulToday.year ? seoulToday.month : null;

      if (hasAnyYearActivity && !availableYears.includes(year)) {
        availableYears.push(year);
        availableYears.sort((a, b) => a - b);
      }

      return {
        year,
        availableYears,
        remainingAsOfMonth,
        createdMonths,
        categories: decryptedCategories,
        budgets,
        annualTotals: Array.from(annualTotals.values()),
        expenses: currentExpenses,
        expenseStructure,
        incomes: currIncomes,
        monthlyIncomeTotals: toMonthlyIncomeTotalsDto(currentIncomeTotals),
        previousYearExpenses,
        previousYearIncomes: Array.from(priorByKind.values()),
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
