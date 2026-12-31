import { randomUUID } from 'node:crypto';

import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { getKstDateParts } from '@repo/domain';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  categories,
  expenseOccurrences,
  expenses,
  incomes,
  ledgerInitialCarryovers,
  ledgerMonths,
  ledgers,
  monthlyBudgets,
  monthlyCategoryTotals,
  monthlyIncomeTotals
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { SettlementTotalsService } from '../settlement/settlement-totals.service';

import type { CreateMonthInput, LedgerMonthKeysDto, SettlementMonthDeleteDto, SettlementMonthDeletePreviewDto } from './ledger-months.dto';
import { shiftMonth, toMonthDate } from './month-date';
import { insertMonthSchedule, planMonth } from './month-schedule';

type MonthContext = { ledgerId: string; key: Buffer; nameVersion: number; now: Date };
type DbTransaction = Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0];

@Injectable()
export class LedgerMonthsService {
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

  async previewMonth(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: CreateMonthInput, secret: string) {
    const { row: access, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 월별 예산을 생성할 수 있습니다.');
      const month = toMonthDate(input.year, input.month);
      return await this.db.orm.transaction(
        async (tx) => {
          const state = await this.checkMonth(tx, ledgerId, month, new Date());
          if (state.existingId) throw new ConflictException('이미 생성된 장부예요.');
          const plan = await planMonth(tx, ledgerId, month, state.firstMonthChanged, key);
          return plan.preview;
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' }
      );
    } finally {
      key.fill(0);
    }
  }

  async createMonth(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: CreateMonthInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 월별 예산을 생성할 수 있습니다.');
      return await this.db.orm.transaction(async (tx) => {
        const { firstMonthChanged } = await this.prepareMonth(tx, { ledgerId, key, nameVersion, now: new Date() }, input);
        return { ok: true, firstMonthChanged };
      });
    } finally {
      key.fill(0);
    }
  }

  async previewDeleteMonth(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: { year: number; month: number }, secret: string): Promise<SettlementMonthDeletePreviewDto> {
    const { row: access, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 월별 장부를 삭제할 수 있습니다.');
      const monthDate = toMonthDate(input.year, input.month);
      return await this.db.orm.transaction(
        async (tx) => {
          await this.assertDeletableFutureMonth(tx, ledgerId, monthDate, new Date());
          const [occRows, incomeRows] = await Promise.all([
            tx
              .select({ installmentNo: expenseOccurrences.installmentNo, sourceRuleId: expenseOccurrences.sourceRuleId })
              .from(expenseOccurrences)
              .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.budgetMonth, monthDate), isNull(expenseOccurrences.deletedAt))),
            tx
              .select({ sourceRuleId: incomes.sourceRuleId })
              .from(incomes)
              .where(and(eq(incomes.ledgerId, ledgerId), eq(incomes.budgetMonth, monthDate), isNull(incomes.deletedAt)))
          ]);
          let manualExpenseCount = 0;
          let recurringExpenseCount = 0;
          let installmentCount = 0;
          for (const occ of occRows) {
            if (occ.installmentNo !== null) installmentCount += 1;
            else if (occ.sourceRuleId !== null) recurringExpenseCount += 1;
            else manualExpenseCount += 1;
          }
          let manualIncomeCount = 0;
          let recurringIncomeCount = 0;
          for (const inc of incomeRows) {
            if (inc.sourceRuleId !== null) recurringIncomeCount += 1;
            else manualIncomeCount += 1;
          }
          return { manualExpenseCount, manualIncomeCount, recurringExpenseCount, recurringIncomeCount, installmentCount };
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' }
      );
    } finally {
      key.fill(0);
    }
  }

  async deleteMonth(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: { year: number; month: number }, secret: string): Promise<SettlementMonthDeleteDto> {
    const { row: access, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 월별 장부를 삭제할 수 있습니다.');
      const monthDate = toMonthDate(input.year, input.month);
      const now = new Date();
      return await this.db.orm.transaction(async (tx) => {
        await tx.select({ id: ledgers.id }).from(ledgers).where(eq(ledgers.id, ledgerId)).for('no key update');
        const target = await this.assertDeletableFutureMonth(tx, ledgerId, monthDate, now);

        // 할부 회차(installmentNo IS NOT NULL)는 유지하고, 일반/고정 지출만 소프트 삭제한다.
        const removableOccurrences = await tx
          .select({ id: expenseOccurrences.id, expenseId: expenseOccurrences.expenseId })
          .from(expenseOccurrences)
          .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.budgetMonth, monthDate), isNull(expenseOccurrences.deletedAt), isNull(expenseOccurrences.installmentNo)));

        if (removableOccurrences.length > 0) {
          const occIds = removableOccurrences.map((row) => row.id);
          const expenseIds = [...new Set(removableOccurrences.map((row) => row.expenseId))];
          await tx
            .update(expenseOccurrences)
            .set({ deletedAt: now, updatedAt: now, version: sql`${expenseOccurrences.version} + 1` })
            .where(and(eq(expenseOccurrences.ledgerId, ledgerId), inArray(expenseOccurrences.id, occIds)));

          const remainingByExpense = await tx
            .select({ expenseId: expenseOccurrences.expenseId })
            .from(expenseOccurrences)
            .where(and(eq(expenseOccurrences.ledgerId, ledgerId), inArray(expenseOccurrences.expenseId, expenseIds), isNull(expenseOccurrences.deletedAt)));
          const keepExpenseIds = new Set(remainingByExpense.map((row) => row.expenseId));
          const deleteExpenseIds = expenseIds.filter((id) => !keepExpenseIds.has(id));
          if (deleteExpenseIds.length > 0) {
            await tx
              .update(expenses)
              .set({ deletedAt: now, updatedAt: now, version: sql`${expenses.version} + 1` })
              .where(and(eq(expenses.ledgerId, ledgerId), inArray(expenses.id, deleteExpenseIds), isNull(expenses.deletedAt)));
          }
        }

        // 해당 월의 모든 수입(자동 고정수입 + 직접 등록 수입)을 소프트 삭제한다.
        await tx
          .update(incomes)
          .set({ deletedAt: now, updatedAt: now, version: sql`${incomes.version} + 1` })
          .where(and(eq(incomes.ledgerId, ledgerId), eq(incomes.budgetMonth, monthDate), isNull(incomes.deletedAt)));

        // 월 장부 및 관련 예산·집계 레코드를 삭제한다.
        await tx.delete(monthlyBudgets).where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, target.id)));
        await tx.delete(ledgerInitialCarryovers).where(and(eq(ledgerInitialCarryovers.ledgerId, ledgerId), eq(ledgerInitialCarryovers.monthId, target.id)));
        await tx.delete(monthlyCategoryTotals).where(and(eq(monthlyCategoryTotals.ledgerId, ledgerId), eq(monthlyCategoryTotals.monthId, target.id)));
        await tx.delete(monthlyIncomeTotals).where(and(eq(monthlyIncomeTotals.ledgerId, ledgerId), eq(monthlyIncomeTotals.budgetMonth, monthDate)));
        await tx.delete(ledgerMonths).where(and(eq(ledgerMonths.ledgerId, ledgerId), eq(ledgerMonths.id, target.id)));

        return { ok: true };
      });
    } finally {
      key.fill(0);
    }
  }

  private async assertDeletableFutureMonth(tx: DbTransaction, ledgerId: string, monthDate: string, now: Date) {
    const current = getKstDateParts(now);
    const currentMonthDate = toMonthDate(current.year, current.month);
    if (monthDate <= currentMonthDate) throw new ConflictException('미래 월 장부만 삭제할 수 있어요.');

    const months = await tx.select({ id: ledgerMonths.id, month: ledgerMonths.month }).from(ledgerMonths).where(eq(ledgerMonths.ledgerId, ledgerId)).orderBy(desc(ledgerMonths.month)).limit(2);
    const latest = months[0];
    if (!latest || latest.month !== monthDate) throw new ConflictException('가장 마지막 미래 월 장부만 삭제할 수 있어요.');
    if (months.length < 2) throw new ConflictException('유일한 월 장부는 삭제할 수 없어요.');
    return latest;
  }

  /** 호출자가 소유한 트랜잭션과 가계부 키로 월·예산·예정 거래를 함께 준비한다. */
  async prepareMonth(tx: DbTransaction, { ledgerId, key, nameVersion, now }: MonthContext, input: CreateMonthInput) {
    const monthDate = toMonthDate(input.year, input.month);
    const result = await this.ensureMonth(tx, ledgerId, monthDate, now);
    if (!result.created) return result;
    const { id: monthId, firstMonthChanged } = result;
    await this.createSchedule(tx, ledgerId, monthDate, firstMonthChanged, key, nameVersion, now, input.previewToken);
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

    const budgetRows = budgetTemplates.map((template) => {
      const budgetId = randomUUID();
      const budgetCipher = this.crypto.encrypt(key, template.amount, `ledger:${ledgerId}:monthly_budgets:${budgetId}:budget:${nameVersion}`, nameVersion);
      return {
        id: budgetId,
        ledgerId,
        monthId,
        categoryId: template.categoryId,
        budgetCipher,
        version: BigInt(1),
        createdAt: now,
        updatedAt: now
      };
    });
    if (budgetRows.length) await tx.insert(monthlyBudgets).values(budgetRows);

    return result;
  }
  private async createSchedule(tx: DbTransaction, ledgerId: string, month: string, previous: boolean, key: Buffer, nameVersion: number, now: Date, previewToken?: string) {
    const { rules, preview } = await planMonth(tx, ledgerId, month, previous, key);
    if (previewToken && previewToken !== preview.previewToken) throw new ConflictException('생성 대상이 변경됐어요. 미리보기를 다시 확인해 주세요.');
    await insertMonthSchedule(tx, this.crypto, key, nameVersion, ledgerId, month, now, rules);
    if (preview.incomeCount) await this.totals.markIncomeMonthsDirty(tx, ledgerId, [month]);
    if (preview.expenseCount || preview.installmentCount) await this.totals.markExpenseMonthsDirty(tx, ledgerId, [month]);
  }

  private async ensureMonth(tx: DbTransaction, ledgerId: string, month: string, now: Date) {
    // 같은 가계부의 월 생성 요청을 직렬화해 기존 시작월과 비교한다.
    await tx.select({ id: ledgers.id }).from(ledgers).where(eq(ledgers.id, ledgerId)).for('no key update');
    const { existingId, firstMonthChanged } = await this.checkMonth(tx, ledgerId, month, now);
    if (existingId) return { id: existingId, firstMonthChanged: false, created: false };

    const id = randomUUID();
    await tx.insert(ledgerMonths).values({
      id,
      ledgerId,
      month,
      budgetState: 'ready',
      scheduledState: 'ready',
      generation: 1,
      createdAt: now,
      updatedAt: now,
      totalsVersion: BigInt(0)
    });
    return { id, created: true, firstMonthChanged };
  }

  /** 미리보기와 저장 모두 같은 월 범위와 연속성 규칙을 적용한다. */
  private async checkMonth(tx: DbTransaction, ledgerId: string, month: string, now: Date) {
    const [existing] = await tx
      .select({ id: ledgerMonths.id })
      .from(ledgerMonths)
      .where(and(eq(ledgerMonths.ledgerId, ledgerId), eq(ledgerMonths.month, month)))
      .limit(1);
    if (existing) return { existingId: existing.id, firstMonthChanged: false };

    const current = getKstDateParts(now);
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

    return { existingId: null, firstMonthChanged: Boolean(firstMonth && month < firstMonth.month) };
  }
}
