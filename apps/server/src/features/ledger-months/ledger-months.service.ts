import { randomUUID } from 'node:crypto';
import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { getKstDateParts } from '@repo/domain';
import { and, asc, eq, inArray } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { categories, ledgerMonths, ledgers, monthlyBudgets } from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { SettlementTotalsService } from '../settlement/settlement-totals.service';

import type { CreateMonthInput, LedgerMonthKeysDto } from './ledger-months.dto';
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

    for (const template of budgetTemplates) {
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
