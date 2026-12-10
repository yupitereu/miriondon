import { Injectable } from '@nestjs/common';
import { INCOME_TYPE_LABELS } from '@repo/domain';
import { and, asc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { cards, categories, expenseOccurrences, expenseSplits, expenses, incomeItems, incomes, ledgerMembers, ledgerMonths, ledgers, monthlyBudgets } from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';

import type { AnnualQueryInput, AnnualSettlementExpenseItemDto, AnnualSettlementIncomeItemDto, AnnualSettlementResponseDto } from './settlement.dto';

const INCOME_TYPE_LABEL_BY_CODE: Record<string, string> = INCOME_TYPE_LABELS;

const getSeoulToday = () => {
  const formatted = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const [y, m] = formatted.split('-').map((part) => Number.parseInt(part, 10));
  return { year: y || 2026, month: m || 1 };
};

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
    private readonly access: LedgerAccessService
  ) {}

  /** 지정 연도의 예산·지출·수입·전년 비교 데이터와 가계부 시작 가이드 상태를 복호화·집계한다. */
  async getAnnual(auth: AuthenticatedRequest['authenticated'], ledgerId: string, query: AnnualQueryInput, secret: string): Promise<AnnualSettlementResponseDto> {
    const { key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const seoulToday = getSeoulToday();
      const year = query.year ?? seoulToday.year;
      const prevYear = year - 1;
      const yearStartDate = toMonthDate(year, 1);
      const yearEndDate = toMonthDate(year, 12);
      const prevYearStartDate = toMonthDate(prevYear, 1);

      const decrypt = (cipher: Buffer | null | undefined, table: string, rowId: string, column: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${rowId}:${column}:${nameVersion}`) : null;

      const [ledgerRows, memberRows, yearMonthRows, categoryRows, cardRows, occurrenceRows, incomeRows] = await Promise.all([
        this.db.orm.select({ onboardingCheckedSteps: ledgers.onboardingCheckedSteps, onboardingDismissedAt: ledgers.onboardingDismissedAt }).from(ledgers).where(eq(ledgers.id, ledgerId)),
        this.db.orm
          .select()
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.status, 'active'), isNull(ledgerMembers.hiddenAt)))
          .orderBy(asc(ledgerMembers.joinedAt)),
        this.db.orm
          .select()
          .from(ledgerMonths)
          .where(and(eq(ledgerMonths.ledgerId, ledgerId), gte(ledgerMonths.month, yearStartDate), lte(ledgerMonths.month, yearEndDate)))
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
            occurrenceId: expenseOccurrences.id,
            budgetMonth: expenseOccurrences.budgetMonth,
            ownerMemberId: expenses.ownerMemberId
          })
          .from(expenseOccurrences)
          .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
          .where(
            and(
              eq(expenseOccurrences.ledgerId, ledgerId),
              isNull(expenseOccurrences.deletedAt),
              isNull(expenses.deletedAt),
              gte(expenseOccurrences.budgetMonth, prevYearStartDate),
              lte(expenseOccurrences.budgetMonth, yearEndDate)
            )
          ),
        this.db.orm
          .select()
          .from(incomes)
          .where(and(eq(incomes.ledgerId, ledgerId), isNull(incomes.deletedAt), gte(incomes.budgetMonth, prevYearStartDate), lte(incomes.budgetMonth, yearEndDate)))
      ]);

      const members = memberRows.map((member) => ({
        id: member.id,
        name: decrypt(member.displayNameCipher, 'ledger_members', member.id, 'display_name') ?? '',
        role: member.role ?? 'member'
      }));

      const monthIds = yearMonthRows.map((row) => row.id);
      const monthNumberById = new Map(yearMonthRows.map((row) => [row.id, parseMonthNumber(row.month)]));
      const budgetRows = monthIds.length
        ? await this.db.orm
            .select()
            .from(monthlyBudgets)
            .where(and(eq(monthlyBudgets.ledgerId, ledgerId), inArray(monthlyBudgets.monthId, monthIds)))
        : [];

      const createdMonthSet = new Set<number>();
      for (const b of budgetRows) {
        const m = monthNumberById.get(b.monthId);
        if (m) createdMonthSet.add(m);
      }
      const createdMonths = Array.from(createdMonthSet).sort((a, b) => a - b);

      const budgets = budgetRows.flatMap((b) => {
        const m = monthNumberById.get(b.monthId);
        if (!m) return [];
        return [
          {
            month: m,
            categoryId: b.categoryId,
            amount: parseIntAmount(decrypt(b.budgetCipher, 'monthly_budgets', b.id, 'budget')),
            initialCarry: parseIntAmount(decrypt(b.initialCarryCipher, 'monthly_budgets', b.id, 'initial_carry'))
          }
        ];
      });

      const decryptedCategories = categoryRows.map((c) => ({
        id: c.id,
        name: c.name,
        nature: c.categoryType === 'saving_investment' ? ('saving' as const) : ('consumption' as const)
      }));

      // Aggregate expenses by (year, month, categoryId, ownerMemberId)
      const occurrenceIds = occurrenceRows.map((o) => o.occurrenceId);
      const splitRows = occurrenceIds.length
        ? await this.db.orm
            .select()
            .from(expenseSplits)
            .where(and(eq(expenseSplits.ledgerId, ledgerId), inArray(expenseSplits.occurrenceId, occurrenceIds)))
        : [];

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

      const currExpenseBuckets = new Map<string, AnnualSettlementExpenseItemDto>();
      const prevExpenseBuckets = new Map<string, AnnualSettlementExpenseItemDto>();
      for (const occ of occurrenceRows) {
        const occYear = Number.parseInt(occ.budgetMonth.slice(0, 4), 10);
        const occMonth = parseMonthNumber(occ.budgetMonth);
        const targetMap = occYear === year ? currExpenseBuckets : occYear === prevYear ? prevExpenseBuckets : null;
        if (!targetMap) continue;
        const splits = splitsByOccurrenceId.get(occ.occurrenceId) ?? [];
        for (const split of splits) {
          const bucketKey = `${occMonth}:${split.categoryId}:${occ.ownerMemberId}`;
          const existing = targetMap.get(bucketKey);
          if (existing) {
            existing.amount += split.amount;
          } else {
            targetMap.set(bucketKey, { month: occMonth, categoryId: split.categoryId, ownerMemberId: occ.ownerMemberId, amount: split.amount });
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
          status: row.status === 'received' ? 'received' : 'pending',
          payments: lines.payments,
          deductions: lines.deductions
        };
        if (incYear === year) currIncomes.push(dto);
        else if (incYear === prevYear) prevIncomes.push(dto);
      }

      // 대상 연도에 기록이 없으면 기준월(remainingAsOfMonth)을 null로 두어 연간 잔액을 '—'로 표시한다.
      const hasAnyYearActivity = createdMonths.length > 0 || currExpenseBuckets.size > 0 || currIncomes.length > 0;
      const remainingAsOfMonth = !hasAnyYearActivity ? null : year < seoulToday.year ? 12 : year === seoulToday.year ? seoulToday.month : null;

      return {
        year,
        remainingAsOfMonth,
        createdMonths,
        members,
        categories: decryptedCategories,
        budgets,
        expenses: Array.from(currExpenseBuckets.values()),
        incomes: currIncomes,
        previousYearExpenses: Array.from(prevExpenseBuckets.values()),
        previousYearIncomes: prevIncomes,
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
