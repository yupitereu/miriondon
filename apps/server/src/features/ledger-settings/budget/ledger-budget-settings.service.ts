import { createHmac, randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { getKstDateParts, INCOME_TYPE_CODES, INCOME_TYPE_LABELS, normalizeIncomeItemTaxClasses, type IncomeTypeCode } from '@repo/domain';
import { and, asc, desc, eq, gt, gte, inArray, isNull, ne } from 'drizzle-orm';

import { CryptoService } from '../../../infra/crypto/crypto.service';
import { DatabaseService } from '../../../infra/database/database.service';
import {
  annualCategoryTotals,
  assetEvents,
  assets,
  cards,
  categories,
  categoryBudgetRevisions,
  expenseOccurrences,
  expenseSplits,
  incomeDetails,
  incomeItems,
  incomes,
  installments,
  ledgerInitialCarryovers,
  ledgerMembers,
  ledgerMonths,
  monthlyBudgets,
  monthlyCategoryTotals,
  operations,
  recurringIncomeItems,
  recurringRuleRevisions,
  recurringRules
} from '../../../infra/database/schema';
import type { AuthenticatedRequest } from '../../auth/session.guard';
import { SettlementTotalsService } from '../../settlement/settlement-totals.service';
import { LedgerAccessService } from '../access/ledger-access.service';

import type {
  DisableCategoryInput,
  EditableCategoryInput,
  EditableRuleInput,
  NewCategoryInput,
  NewRuleInput,
  RecurringIncomeItemInput,
  ReorderCategoriesInput,
  SaveDefaultBudgetsInput
} from './ledger-budget.dto';

type YearMonth = { year: number; month: number };

const DEPOSIT_ACCOUNT_SUBTYPES = new Set(['bank_account', 'foreign_currency_account']);

const INCOME_CODE_BY_KIND: Record<string, IncomeTypeCode> = Object.fromEntries(INCOME_TYPE_CODES.map((code) => [INCOME_TYPE_LABELS[code], code]));

const pad2 = (value: number) => String(value).padStart(2, '0');
const parseMonthDate = (monthDate: string): YearMonth => ({
  year: Number(monthDate.slice(0, 4)),
  month: Number(monthDate.slice(5, 7))
});
const formatMonthDate = ({ year, month }: YearMonth): string => `${year}-${pad2(month)}-01`;
const addMonths = ({ year, month }: YearMonth, delta: number): YearMonth => {
  const total = year * 12 + (month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
};
const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();
@Injectable()
export class LedgerBudgetSettingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService,
    private readonly settlementTotals: SettlementTotalsService
  ) {}

  /** 이미 편성한 월별 금액은 보존하고 생성된 당월 이후 장부의 빈 분류만 채운다. */
  private async fillMissingBudgets(
    tx: Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0],
    ledgerId: string,
    categoryId: string,
    amount: string,
    key: Buffer,
    nameVersion: number,
    now: Date
  ) {
    const months = await tx
      .select({ id: ledgerMonths.id })
      .from(ledgerMonths)
      .where(and(eq(ledgerMonths.ledgerId, ledgerId), gte(ledgerMonths.month, getKstDateParts(now).monthDate)));
    if (!months.length) return;
    await tx
      .insert(monthlyBudgets)
      .values(
        months.map(({ id: monthId }) => {
          const id = randomUUID();
          return {
            id,
            ledgerId,
            monthId,
            categoryId,
            budgetCipher: this.crypto.encrypt(key, amount, `ledger:${ledgerId}:monthly_budgets:${id}:budget:${nameVersion}`, nameVersion),
            version: BigInt(1),
            createdAt: now,
            updatedAt: now
          };
        })
      )
      .onConflictDoNothing({ target: [monthlyBudgets.ledgerId, monthlyBudgets.monthId, monthlyBudgets.categoryId] });
  }

  /** 기존 카테고리 및 기본 예산을 수정하고 당월 기준 리비전을 누적한다. */
  async updateCategory(auth: AuthenticatedRequest['authenticated'], ledgerId: string, categoryId: string, input: EditableCategoryInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);

    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 분류와 예산을 수정할 수 있습니다.');

      const [category] = await this.db.orm
        .select()
        .from(categories)
        .where(and(eq(categories.ledgerId, ledgerId), eq(categories.id, categoryId)))
        .limit(1);
      if (!category) throw new NotFoundException('분류를 찾을 수 없습니다.');

      const budgetCipher = this.crypto.encrypt(key, input.defaultBudget, `ledger:${ledgerId}:categories:${categoryId}:default_budget:${nameVersion}`, nameVersion);
      const now = new Date();
      const effectiveMonth = getKstDateParts(now).monthDate;

      await this.db.orm.transaction(async (tx) => {
        await tx
          .update(categories)
          .set({
            name: input.name,
            categoryType: input.type,
            sortOrder: input.order,
            status: input.status,
            color: input.color ?? category.color,
            iconKey: input.iconKey ?? category.iconKey,
            defaultBudgetCipher: budgetCipher,
            updatedAt: now
          })
          .where(and(eq(categories.ledgerId, ledgerId), eq(categories.id, categoryId)));

        const previous = await tx
          .select({ revision: categoryBudgetRevisions.revision })
          .from(categoryBudgetRevisions)
          .where(and(eq(categoryBudgetRevisions.ledgerId, ledgerId), eq(categoryBudgetRevisions.categoryId, categoryId), eq(categoryBudgetRevisions.effectiveMonth, effectiveMonth)))
          .orderBy(desc(categoryBudgetRevisions.revision))
          .limit(1);

        await tx.insert(categoryBudgetRevisions).values({
          id: randomUUID(),
          ledgerId,
          categoryId,
          effectiveMonth,
          status: input.status,
          defaultBudgetCipher: budgetCipher,
          createdAt: now,
          revision: (previous[0]?.revision ?? BigInt(0)) + BigInt(1)
        });
        if (input.status === 'active') await this.fillMissingBudgets(tx, ledgerId, categoryId, input.defaultBudget, key, nameVersion, now);
      });

      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  /** 새 소비·저축 카테고리를 마지막 정렬 순서로 생성하고 초기 리비전을 기록한다. */
  async createCategory(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: NewCategoryInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);

    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 분류를 추가할 수 있습니다.');

      const id = randomUUID();
      const now = new Date();
      const effectiveMonth = getKstDateParts(now).monthDate;
      const defaultBudgetCipher = this.crypto.encrypt(key, input.defaultBudget, `ledger:${ledgerId}:categories:${id}:default_budget:${nameVersion}`, nameVersion);

      await this.db.orm.transaction(async (tx) => {
        const current = await tx.select({ sortOrder: categories.sortOrder }).from(categories).where(eq(categories.ledgerId, ledgerId));
        const order = current.reduce((maximum, item) => Math.max(maximum, item.sortOrder), -1) + 1;

        await tx.insert(categories).values({
          id,
          ledgerId,
          name: input.name,
          categoryType: input.type,
          sortOrder: order,
          status: 'active',
          color: input.color,
          iconKey: input.iconKey,
          defaultBudgetCipher,
          createdAt: now,
          updatedAt: now
        });

        await tx.insert(categoryBudgetRevisions).values({
          id: randomUUID(),
          ledgerId,
          categoryId: id,
          effectiveMonth,
          status: 'active',
          defaultBudgetCipher,
          createdAt: now,
          revision: BigInt(1)
        });
        await this.fillMissingBudgets(tx, ledgerId, id, input.defaultBudget, key, nameVersion, now);
      });

      return { ok: true, id };
    } finally {
      key.fill(0);
    }
  }

  /** 활성 분류들의 기본 예산을 일괄 저장하고 리비전을 기록한다. */
  async saveDefaultBudgets(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: SaveDefaultBudgetsInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 기본 예산을 저장할 수 있습니다.');

      const now = new Date();
      const effectiveMonth = getKstDateParts(now).monthDate;

      await this.db.orm.transaction(async (tx) => {
        const existingRows = await tx
          .select({ id: categories.id, status: categories.status })
          .from(categories)
          .where(
            and(
              eq(categories.ledgerId, ledgerId),
              inArray(
                categories.id,
                input.budgets.map((item) => item.categoryId)
              )
            )
          );
        const statusById = new Map(existingRows.map((row) => [row.id, row.status]));

        for (const item of input.budgets) {
          const status = statusById.get(item.categoryId);
          if (!status) throw new NotFoundException('일부 분류를 찾을 수 없습니다.');

          const budgetCipher = this.crypto.encrypt(key, item.defaultBudget, `ledger:${ledgerId}:categories:${item.categoryId}:default_budget:${nameVersion}`, nameVersion);
          await tx
            .update(categories)
            .set({ defaultBudgetCipher: budgetCipher, updatedAt: now })
            .where(and(eq(categories.ledgerId, ledgerId), eq(categories.id, item.categoryId)));

          const previous = await tx
            .select({ revision: categoryBudgetRevisions.revision })
            .from(categoryBudgetRevisions)
            .where(and(eq(categoryBudgetRevisions.ledgerId, ledgerId), eq(categoryBudgetRevisions.categoryId, item.categoryId), eq(categoryBudgetRevisions.effectiveMonth, effectiveMonth)))
            .orderBy(desc(categoryBudgetRevisions.revision))
            .limit(1);

          await tx.insert(categoryBudgetRevisions).values({
            id: randomUUID(),
            ledgerId,
            categoryId: item.categoryId,
            effectiveMonth,
            status,
            defaultBudgetCipher: budgetCipher,
            createdAt: now,
            revision: (previous[0]?.revision ?? BigInt(0)) + BigInt(1)
          });
        }
      });

      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  /** 분류 표시 순서를 일괄 변경한다. */
  async reorderCategories(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: ReorderCategoriesInput, secret: string) {
    const { row: access, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 분류 순서를 변경할 수 있습니다.');

      const now = new Date();
      await this.db.orm.transaction(async (tx) => {
        const allCategories = await tx.select({ id: categories.id }).from(categories).where(eq(categories.ledgerId, ledgerId)).orderBy(categories.sortOrder);
        const existingIds = new Set(allCategories.map((item) => item.id));
        const orderedIds = [...input.categoryIds.filter((id) => existingIds.has(id))];
        const seen = new Set(orderedIds);
        for (const item of allCategories) {
          if (!seen.has(item.id)) orderedIds.push(item.id);
        }

        for (let index = 0; index < orderedIds.length; index += 1) {
          await tx
            .update(categories)
            .set({ sortOrder: index, updatedAt: now })
            .where(and(eq(categories.ledgerId, ledgerId), eq(categories.id, orderedIds[index]!)));
        }
      });

      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  /** 사용 이력이 없는 분류를 영구 삭제한다. */
  async deleteCategory(auth: AuthenticatedRequest['authenticated'], ledgerId: string, categoryId: string, secret: string) {
    const { row: access, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 분류를 삭제할 수 있습니다.');

      await this.db.orm.transaction(async (tx) => {
        const [category] = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(and(eq(categories.ledgerId, ledgerId), eq(categories.id, categoryId)))
          .limit(1);
        if (!category) throw new NotFoundException('분류를 찾을 수 없습니다.');

        const linkedRules = await tx
          .select({ id: recurringRules.id, status: recurringRules.status })
          .from(recurringRules)
          .where(and(eq(recurringRules.ledgerId, ledgerId), eq(recurringRules.categoryId, categoryId)));
        if (linkedRules.some((rule) => rule.status !== 'deleted')) {
          throw new ConflictException('고정 지출에 연결된 분류는 삭제할 수 없습니다.');
        }
        if (linkedRules.length > 0) {
          throw new ConflictException('삭제된 고정 지출 이력이 남아 있는 분류는 삭제할 수 없어요. 비활성화를 이용해 주세요.');
        }

        const linkedSplits = await tx
          .select({ id: expenseSplits.id, deletedAt: expenseOccurrences.deletedAt })
          .from(expenseSplits)
          .innerJoin(expenseOccurrences, and(eq(expenseOccurrences.ledgerId, expenseSplits.ledgerId), eq(expenseOccurrences.id, expenseSplits.occurrenceId)))
          .where(and(eq(expenseSplits.ledgerId, ledgerId), eq(expenseSplits.categoryId, categoryId)));
        if (linkedSplits.some((split) => split.deletedAt === null)) {
          throw new ConflictException('거래 내역이 있는 분류는 삭제할 수 없습니다.');
        }
        if (linkedSplits.length > 0) {
          throw new ConflictException('삭제된 거래 이력이 남아 있는 분류는 삭제할 수 없어요. 비활성화를 이용해 주세요.');
        }

        const [initialCarryover] = await tx
          .select({ id: ledgerInitialCarryovers.id })
          .from(ledgerInitialCarryovers)
          .where(and(eq(ledgerInitialCarryovers.ledgerId, ledgerId), eq(ledgerInitialCarryovers.categoryId, categoryId)))
          .limit(1);
        if (initialCarryover) throw new ConflictException('시작 이월금이 기록된 분류는 삭제할 수 없습니다.');

        await tx.delete(monthlyCategoryTotals).where(and(eq(monthlyCategoryTotals.ledgerId, ledgerId), eq(monthlyCategoryTotals.categoryId, categoryId)));
        await tx.delete(annualCategoryTotals).where(and(eq(annualCategoryTotals.ledgerId, ledgerId), eq(annualCategoryTotals.categoryId, categoryId)));
        await tx.delete(monthlyBudgets).where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.categoryId, categoryId)));
        await tx.delete(categoryBudgetRevisions).where(and(eq(categoryBudgetRevisions.ledgerId, ledgerId), eq(categoryBudgetRevisions.categoryId, categoryId)));
        await tx.delete(categories).where(and(eq(categories.ledgerId, ledgerId), eq(categories.id, categoryId)));
      });

      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  /** 사용 중인 분류를 비활성화하고 당월 잔여금을 다른 활성 분류로 이관한다. */
  async disableCategory(auth: AuthenticatedRequest['authenticated'], ledgerId: string, categoryId: string, input: DisableCategoryInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 분류를 비활성화할 수 있습니다.');

      const now = new Date();
      const currentMonthIso = getKstDateParts(now).monthDate;

      await this.db.orm.transaction(async (tx) => {
        const [category] = await tx
          .select()
          .from(categories)
          .where(and(eq(categories.ledgerId, ledgerId), eq(categories.id, categoryId)))
          .limit(1);
        if (!category) throw new NotFoundException('분류를 찾을 수 없습니다.');

        const [linkedRule] = await tx
          .select({ id: recurringRules.id })
          .from(recurringRules)
          .where(and(eq(recurringRules.ledgerId, ledgerId), eq(recurringRules.categoryId, categoryId), ne(recurringRules.status, 'deleted')))
          .limit(1);
        if (linkedRule) throw new ConflictException('고정 지출에 연결된 분류는 비활성화할 수 없습니다.');

        const [futureSplit] = await tx
          .select({ id: expenseSplits.id })
          .from(expenseSplits)
          .innerJoin(expenseOccurrences, and(eq(expenseOccurrences.ledgerId, expenseSplits.ledgerId), eq(expenseOccurrences.id, expenseSplits.occurrenceId)))
          .where(and(eq(expenseSplits.ledgerId, ledgerId), eq(expenseSplits.categoryId, categoryId), isNull(expenseOccurrences.deletedAt), gt(expenseOccurrences.budgetMonth, currentMonthIso)))
          .limit(1);
        if (futureSplit) throw new ConflictException('미래 월 예정 거래가 있는 분류는 비활성화할 수 없습니다.');

        const [activeInstallmentSplit] = await tx
          .select({ id: expenseSplits.id })
          .from(expenseSplits)
          .innerJoin(expenseOccurrences, and(eq(expenseOccurrences.ledgerId, expenseSplits.ledgerId), eq(expenseOccurrences.id, expenseSplits.occurrenceId)))
          .innerJoin(installments, and(eq(installments.ledgerId, expenseOccurrences.ledgerId), eq(installments.expenseId, expenseOccurrences.expenseId)))
          .where(and(eq(expenseSplits.ledgerId, ledgerId), eq(expenseSplits.categoryId, categoryId), isNull(expenseOccurrences.deletedAt), eq(installments.status, 'active')))
          .limit(1);
        if (activeInstallmentSplit) throw new ConflictException('진행 중인 할부 거래가 있는 분류는 비활성화할 수 없습니다.');

        const activeTargets = await tx
          .select({ id: categories.id, defaultBudgetCipher: categories.defaultBudgetCipher })
          .from(categories)
          .where(and(eq(categories.ledgerId, ledgerId), eq(categories.status, 'active'), ne(categories.id, categoryId)));
        if (activeTargets.length === 0) throw new BadRequestException('다른 활성 분류가 최소 1개 필요합니다.');

        const [currentMonthRow] = await tx
          .select({ id: ledgerMonths.id })
          .from(ledgerMonths)
          .where(and(eq(ledgerMonths.ledgerId, ledgerId), eq(ledgerMonths.month, currentMonthIso)))
          .limit(1);

        const currentSplits = await tx
          .select({
            id: expenseSplits.id,
            grossCipher: expenseSplits.grossCipher,
            discountCipher: expenseSplits.discountCipher,
            feeCipher: expenseSplits.feeCipher
          })
          .from(expenseSplits)
          .innerJoin(expenseOccurrences, and(eq(expenseOccurrences.ledgerId, expenseSplits.ledgerId), eq(expenseOccurrences.id, expenseSplits.occurrenceId)))
          .where(and(eq(expenseSplits.ledgerId, ledgerId), eq(expenseSplits.categoryId, categoryId), isNull(expenseOccurrences.deletedAt), eq(expenseOccurrences.budgetMonth, currentMonthIso)));

        let currentMonthSpent = 0;
        for (const split of currentSplits) {
          const gross = Number(this.crypto.decrypt(key, split.grossCipher, `ledger:${ledgerId}:expense_splits:${split.id}:gross:${nameVersion}`));
          const discount = Number(this.crypto.decrypt(key, split.discountCipher, `ledger:${ledgerId}:expense_splits:${split.id}:discount:${nameVersion}`));
          const fee = Number(this.crypto.decrypt(key, split.feeCipher, `ledger:${ledgerId}:expense_splits:${split.id}:fee:${nameVersion}`));
          currentMonthSpent += Math.max(0, gross - discount + fee);
        }

        let sourceBudgetRow: { id: string; budgetCipher: Buffer; version: bigint } | undefined;
        if (currentMonthRow) {
          [sourceBudgetRow] = await tx
            .select({ id: monthlyBudgets.id, budgetCipher: monthlyBudgets.budgetCipher, version: monthlyBudgets.version })
            .from(monthlyBudgets)
            .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, currentMonthRow.id), eq(monthlyBudgets.categoryId, categoryId)))
            .limit(1);
        }
        const sourceDefaultBudget = Number(this.crypto.decrypt(key, category.defaultBudgetCipher, `ledger:${ledgerId}:categories:${categoryId}:default_budget:${nameVersion}`));
        const sourceCurrentBudget = sourceBudgetRow
          ? Number(this.crypto.decrypt(key, sourceBudgetRow.budgetCipher, `ledger:${ledgerId}:monthly_budgets:${sourceBudgetRow.id}:budget:${nameVersion}`))
          : sourceDefaultBudget;
        const remaining = sourceCurrentBudget - currentMonthSpent;

        if (remaining !== 0) {
          const targetId = input.transferToCategoryId;
          const targetCategory = targetId ? activeTargets.find((item) => item.id === targetId) : undefined;
          if (!targetCategory) throw new BadRequestException('잔여금을 정산할 대상 분류를 선택해 주세요.');

          if (currentMonthRow) {
            const [targetBudgetRow] = await tx
              .select({ id: monthlyBudgets.id, budgetCipher: monthlyBudgets.budgetCipher, version: monthlyBudgets.version })
              .from(monthlyBudgets)
              .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, currentMonthRow.id), eq(monthlyBudgets.categoryId, targetCategory.id)))
              .limit(1);

            const nextSourceBudget = Math.max(0, sourceCurrentBudget - remaining);
            if (sourceBudgetRow) {
              await tx
                .update(monthlyBudgets)
                .set({
                  budgetCipher: this.crypto.encrypt(key, String(nextSourceBudget), `ledger:${ledgerId}:monthly_budgets:${sourceBudgetRow.id}:budget:${nameVersion}`, nameVersion),
                  version: sourceBudgetRow.version + BigInt(1),
                  updatedAt: now
                })
                .where(eq(monthlyBudgets.id, sourceBudgetRow.id));
            }

            const targetDefaultBudget = Number(this.crypto.decrypt(key, targetCategory.defaultBudgetCipher, `ledger:${ledgerId}:categories:${targetCategory.id}:default_budget:${nameVersion}`));
            const targetCurrentBudget = targetBudgetRow
              ? Number(this.crypto.decrypt(key, targetBudgetRow.budgetCipher, `ledger:${ledgerId}:monthly_budgets:${targetBudgetRow.id}:budget:${nameVersion}`))
              : targetDefaultBudget;
            const nextTargetBudget = Math.max(0, targetCurrentBudget + remaining);

            if (targetBudgetRow) {
              await tx
                .update(monthlyBudgets)
                .set({
                  budgetCipher: this.crypto.encrypt(key, String(nextTargetBudget), `ledger:${ledgerId}:monthly_budgets:${targetBudgetRow.id}:budget:${nameVersion}`, nameVersion),
                  version: targetBudgetRow.version + BigInt(1),
                  updatedAt: now
                })
                .where(eq(monthlyBudgets.id, targetBudgetRow.id));
            } else {
              const newRowId = randomUUID();
              await tx.insert(monthlyBudgets).values({
                id: newRowId,
                ledgerId,
                monthId: currentMonthRow.id,
                categoryId: targetCategory.id,
                budgetCipher: this.crypto.encrypt(key, String(nextTargetBudget), `ledger:${ledgerId}:monthly_budgets:${newRowId}:budget:${nameVersion}`, nameVersion),
                version: BigInt(1),
                createdAt: now,
                updatedAt: now
              });
            }
          }
        }

        const zeroCipher = this.crypto.encrypt(key, '0', `ledger:${ledgerId}:categories:${categoryId}:default_budget:${nameVersion}`, nameVersion);
        await tx
          .update(categories)
          .set({ status: 'inactive', defaultBudgetCipher: zeroCipher, updatedAt: now })
          .where(and(eq(categories.ledgerId, ledgerId), eq(categories.id, categoryId)));

        const previous = await tx
          .select({ revision: categoryBudgetRevisions.revision })
          .from(categoryBudgetRevisions)
          .where(and(eq(categoryBudgetRevisions.ledgerId, ledgerId), eq(categoryBudgetRevisions.categoryId, categoryId), eq(categoryBudgetRevisions.effectiveMonth, currentMonthIso)))
          .orderBy(desc(categoryBudgetRevisions.revision))
          .limit(1);

        await tx.insert(categoryBudgetRevisions).values({
          id: randomUUID(),
          ledgerId,
          categoryId,
          effectiveMonth: currentMonthIso,
          status: 'inactive',
          defaultBudgetCipher: zeroCipher,
          createdAt: now,
          revision: (previous[0]?.revision ?? BigInt(0)) + BigInt(1)
        });
      });

      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  /** 고정 수입 규칙의 지급·공제 항목 목록을 전달된 배열로 전체 교체한다. */
  private async replaceIncomeItems(
    tx: Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0],
    key: Buffer,
    nameVersion: number,
    ledgerId: string,
    ruleId: string,
    items: RecurringIncomeItemInput[] | undefined
  ) {
    if (!items) return;

    await tx.delete(recurringIncomeItems).where(and(eq(recurringIncomeItems.ledgerId, ledgerId), eq(recurringIncomeItems.ruleId, ruleId)));
    if (!items.length) return;

    await tx.insert(recurringIncomeItems).values(
      items.map((item, sortOrder) => {
        const itemId = randomUUID();
        const encItem = (field: string, value: string | null) =>
          value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:recurring_income_items:${itemId}:${field}:${nameVersion}`, nameVersion);

        return {
          id: itemId,
          ledgerId,
          ruleId,
          itemType: item.itemType,
          labelCipher: encItem('label', item.label)!,
          amountCipher: encItem('amount', item.amount),
          taxClassCipher: encItem('tax_class', item.taxClass ?? null),
          templateCode: item.templateCode ?? null,
          sortOrder
        };
      })
    );
  }

  /** 고정 수입 규칙의 입금 계좌 및 지급·공제 항목 유효성을 검증한다. */
  private async validateIncomeRuleInput(ledgerId: string, assetId: string | null, items: RecurringIncomeItemInput[] | undefined, existingAssetId?: string | null) {
    if (!assetId) {
      throw new BadRequestException('입금 계좌를 선택해 주세요.');
    }
    const [assetRow] = await this.db.orm
      .select({ id: assets.id, subtype: assets.subtype, status: assets.status })
      .from(assets)
      .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, assetId), ne(assets.status, 'deleted')))
      .limit(1);
    if (!assetRow || !DEPOSIT_ACCOUNT_SUBTYPES.has(assetRow.subtype) || (assetRow.status !== 'active' && assetRow.id !== existingAssetId)) {
      throw new BadRequestException('유효한 입금 계좌를 선택해 주세요.');
    }

    const rows = items ?? [];
    const paymentSum = rows.filter((item) => item.itemType === 'payment').reduce((sum, item) => sum + (item.amount !== null ? Number(item.amount) : 0), 0);
    const deductionSum = rows.filter((item) => item.itemType === 'deduction').reduce((sum, item) => sum + (item.amount !== null ? Number(item.amount) : 0), 0);

    if (paymentSum <= 0 || !Number.isSafeInteger(paymentSum) || !Number.isSafeInteger(deductionSum) || paymentSum < deductionSum) {
      throw new BadRequestException('지급 금액과 공제 금액을 확인해 주세요.');
    }
  }

  /** 고정 지출 규칙의 결제 카드 또는 결제 계좌가 유효한지 확인한다. */
  private async validateExpenseRulePaymentMethod(
    ledgerId: string,
    assetId: string | null,
    cardId: string | null,
    fundingAssetId: string | null,
    existingAssetId?: string | null,
    existingCardId?: string | null
  ) {
    if (fundingAssetId && (!assetId || fundingAssetId === assetId)) throw new BadRequestException('결제 계좌와 다른 송금 계좌를 선택해 주세요.');
    if (Boolean(assetId) === Boolean(cardId)) {
      throw new BadRequestException('결제 수단을 하나 선택해 주세요.');
    }

    if (assetId) {
      const [assetRow] = await this.db.orm
        .select({ id: assets.id, subtype: assets.subtype, status: assets.status })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, assetId), ne(assets.status, 'deleted')))
        .limit(1);
      if (!assetRow || !['bank_account', 'cash'].includes(assetRow.subtype) || (assetRow.status !== 'active' && assetRow.id !== existingAssetId)) {
        throw new BadRequestException('사용 가능한 결제 계좌 또는 현금을 선택해 주세요.');
      }
      if (fundingAssetId) {
        const [source] = await this.db.orm
          .select({ id: assets.id })
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, fundingAssetId), eq(assets.status, 'active'), eq(assets.subtype, 'bank_account')))
          .limit(1);
        if (!source || assetRow.subtype !== 'bank_account') throw new BadRequestException('사용 가능한 송금 계좌를 선택해 주세요.');
      }
      return;
    }

    if (cardId) {
      const [cardRow] = await this.db.orm
        .select({ id: cards.id, status: cards.status })
        .from(cards)
        .where(and(eq(cards.ledgerId, ledgerId), eq(cards.id, cardId), ne(cards.status, 'deleted')))
        .limit(1);
      if (!cardRow || (cardRow.status !== 'active' && cardRow.id !== existingCardId)) {
        throw new BadRequestException('사용 가능한 카드를 선택해 주세요.');
      }
    }
  }

  /** 고정 지출 규칙에 활성 상태인 같은 가계부 분류가 지정됐는지 확인한다. */
  private async validateExpenseRuleCategory(ledgerId: string, categoryId: string | null, existingCategoryId?: string | null) {
    if (!categoryId) {
      throw new BadRequestException('지출 분류를 선택해 주세요.');
    }
    const [categoryRow] = await this.db.orm
      .select({ id: categories.id, status: categories.status })
      .from(categories)
      .where(and(eq(categories.ledgerId, ledgerId), eq(categories.id, categoryId)))
      .limit(1);
    if (!categoryRow || (categoryRow.status !== 'active' && categoryRow.id !== existingCategoryId)) {
      throw new BadRequestException('사용 가능한 지출 분류를 선택해 주세요.');
    }
  }

  /** 고정 거래의 적용 시작월은 이미 생성된 장부 월로 제한한다. */
  private async assertLedgerMonthExists(ledgerId: string, month: string) {
    const monthDate = `${month.slice(0, 7)}-01`;
    const [ledgerMonth] = await this.db.orm
      .select({ month: ledgerMonths.month })
      .from(ledgerMonths)
      .where(and(eq(ledgerMonths.ledgerId, ledgerId), eq(ledgerMonths.month, monthDate)))
      .limit(1);
    if (!ledgerMonth) throw new BadRequestException('적용 시작월은 장부가 생성된 월만 선택해 주세요.');
  }

  /** 기존 고정 수입·지출 규칙을 낙관적 잠금으로 수정하고 스냅샷 리비전을 남긴다. */
  async updateRecurringRule(auth: AuthenticatedRequest['authenticated'], ledgerId: string, ruleId: string, input: EditableRuleInput, secret: string) {
    const { key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);

    try {
      const [rule] = await this.db.orm
        .select()
        .from(recurringRules)
        .where(and(eq(recurringRules.ledgerId, ledgerId), eq(recurringRules.id, ruleId), ne(recurringRules.status, 'deleted')))
        .limit(1);
      if (!rule) throw new NotFoundException('고정 거래를 찾을 수 없습니다.');
      if (BigInt(input.version) !== rule.version) throw new ConflictException('고정 거래가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
      if (input.status !== 'deleted') await this.assertLedgerMonthExists(ledgerId, input.startMonth);
      const incomeType = rule.kind === 'income' ? (input.incomeType ?? rule.incomeType) : null;
      if (rule.kind === 'income' && !incomeType) throw new ConflictException('고정 수입 분류를 선택해 주세요.');
      const items = input.items && normalizeIncomeItemTaxClasses(incomeType, input.items);
      if (rule.kind === 'income' && input.status !== 'deleted') {
        await this.validateIncomeRuleInput(ledgerId, input.assetId, items, rule.assetId);
      }
      const fundingAssetId =
        rule.kind === 'expense' && input.status !== 'deleted' ? (input.fundingAssetId === undefined && rule.assetId === input.assetId ? rule.fundingAssetId : (input.fundingAssetId ?? null)) : null;
      if (rule.kind === 'expense' && input.status !== 'deleted') {
        await this.validateExpenseRulePaymentMethod(ledgerId, input.assetId, input.cardId, fundingAssetId, rule.assetId, rule.cardId);
        await this.validateExpenseRuleCategory(ledgerId, input.categoryId, rule.categoryId);
      }

      const enc = (value: string | null, field: string) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:recurring_rules:${ruleId}:${field}:${nameVersion}`, nameVersion);
      const now = new Date();
      const effectiveMonth = getKstDateParts(now).monthDate;
      const revisionId = randomUUID();
      const snapshot = { ...input, fundingAssetId, items, version: (rule.version + BigInt(1)).toString() };
      const snapshotCipher = this.crypto.encrypt(key, JSON.stringify(snapshot), `ledger:${ledgerId}:recurring_rule_revisions:${revisionId}:snapshot:${nameVersion}`, nameVersion);

      await this.db.orm.transaction(async (tx) => {
        const [updated] = await tx
          .update(recurringRules)
          .set({
            titleCipher: enc(input.title, 'title')!,
            payerCipher: enc(input.payer, 'payer'),
            expenseAmountCipher: rule.kind === 'expense' ? enc(input.amount, 'expense_amount') : null,
            ownerMemberId: input.ownerMemberId,
            userMemberId: input.personId,
            cardId: input.cardId,
            assetId: input.assetId,
            fundingAssetId,
            categoryId: input.categoryId,
            incomeType,
            startMonth: `${input.startMonth.slice(0, 7)}-01`,
            dayOfMonth: input.day,
            incomeMonthOffset: rule.kind === 'income' ? input.monthOffset : null,
            status: input.status,
            incomeDetailsCipher:
              rule.kind === 'income' ? (input.incomeDetails === undefined ? rule.incomeDetailsCipher : input.incomeDetails ? enc(JSON.stringify(input.incomeDetails), 'income_details') : null) : null,
            discountAmountCipher:
              rule.kind === 'expense' ? (input.discountAmount === undefined ? rule.discountAmountCipher : input.discountAmount ? enc(input.discountAmount, 'discount_amount') : null) : null,
            cardPointsCipher: rule.kind === 'expense' ? (input.cardPoints === undefined ? rule.cardPointsCipher : input.cardPoints ? enc(input.cardPoints, 'card_points') : null) : null,
            performanceIncluded: rule.kind === 'expense' ? (input.cardId ? (input.performanceIncluded ?? rule.performanceIncluded ?? true) : null) : null,
            discountPerformanceRule:
              rule.kind === 'expense'
                ? (() => {
                    const nextPerfIncluded = input.cardId ? (input.performanceIncluded ?? rule.performanceIncluded ?? true) : false;
                    const nextDiscount =
                      input.discountAmount === undefined
                        ? rule.discountAmountCipher
                          ? Number(this.crypto.decrypt(key, rule.discountAmountCipher, `ledger:${ledgerId}:recurring_rules:${ruleId}:discount_amount:${nameVersion}`)) || 0
                          : 0
                        : Number(input.discountAmount ?? '0') || 0;
                    if (!input.cardId || !nextPerfIncluded || nextDiscount <= 0) return null;
                    return input.discountPerformanceRule === undefined ? rule.discountPerformanceRule : input.discountPerformanceRule;
                  })()
                : null,
            expenseDetailsCipher:
              rule.kind === 'expense'
                ? input.expenseDetails === undefined
                  ? rule.expenseDetailsCipher
                  : input.expenseDetails
                    ? enc(JSON.stringify(input.expenseDetails), 'expense_details')
                    : null
                : null,
            updatedAt: now,
            version: rule.version + BigInt(1)
          })
          .where(and(eq(recurringRules.ledgerId, ledgerId), eq(recurringRules.id, ruleId), eq(recurringRules.version, rule.version)))
          .returning({ id: recurringRules.id });
        if (!updated) throw new ConflictException('고정 거래가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');

        const previous = await tx
          .select({ revision: recurringRuleRevisions.revision })
          .from(recurringRuleRevisions)
          .where(and(eq(recurringRuleRevisions.ledgerId, ledgerId), eq(recurringRuleRevisions.ruleId, ruleId), eq(recurringRuleRevisions.effectiveMonth, effectiveMonth)))
          .orderBy(desc(recurringRuleRevisions.revision))
          .limit(1);

        await tx.insert(recurringRuleRevisions).values({
          id: revisionId,
          ledgerId,
          ruleId,
          effectiveMonth,
          status: input.status,
          snapshotCipher,
          createdAt: now,
          revision: (previous[0]?.revision ?? BigInt(0)) + BigInt(1)
        });

        if (rule.kind === 'income' && input.status !== 'deleted') {
          await this.replaceIncomeItems(tx, key, nameVersion, ledgerId, ruleId, items);
        }
      });

      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  /** 새 고정 수입·지출 규칙을 생성하고 초기 스냅샷 리비전을 기록한다. */
  async createRecurringRule(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: NewRuleInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);

    try {
      const [owner] = await this.db.orm
        .select({ id: ledgerMembers.id })
        .from(ledgerMembers)
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, input.ownerMemberId), isNull(ledgerMembers.hiddenAt)))
        .limit(1);
      if (!owner) throw new NotFoundException('소유자를 찾을 수 없습니다.');
      await this.assertLedgerMonthExists(ledgerId, input.startMonth);
      if (input.kind === 'income' && !input.incomeType) throw new ConflictException('고정 수입 유형을 선택해 주세요.');
      const incomeTypeCode: IncomeTypeCode =
        INCOME_CODE_BY_KIND[input.incomeType ?? ''] ?? (INCOME_TYPE_CODES.includes(input.incomeType as IncomeTypeCode) ? (input.incomeType as IncomeTypeCode) : 'other_receipt');
      const items = input.kind === 'income' && input.items ? normalizeIncomeItemTaxClasses(incomeTypeCode, input.items) : input.items;
      if (input.kind === 'income') {
        await this.validateIncomeRuleInput(ledgerId, input.assetId, items);
      }
      if (input.kind === 'expense') {
        await this.validateExpenseRulePaymentMethod(ledgerId, input.assetId, input.cardId, input.fundingAssetId ?? null);
        await this.validateExpenseRuleCategory(ledgerId, input.categoryId);
      }

      const id = randomUUID();
      const revisionId = randomUUID();
      const now = new Date();
      const startMonthDate = `${input.startMonth.slice(0, 7)}-01`;
      const enc = (field: string, value: string | null) => (value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:recurring_rules:${id}:${field}:${nameVersion}`, nameVersion));
      const { reflectAccountBalance: _reflectAccountBalance, balanceAccountVersion: _balanceAccountVersion, ...ruleInput } = input;
      const snapshot = { ...ruleInput, items, status: 'active', version: '1' };
      const effectiveMonth = getKstDateParts(now).monthDate;

      let targetMonthsForIncome: string[] = [];
      let todayKstIso = '';
      if (input.kind === 'income' && input.applyToExistingMonths) {
        if (!input.assetId) {
          throw new BadRequestException('입금 계좌를 선택해 주세요.');
        }
        const monthRows = await this.db.orm
          .select({ month: ledgerMonths.month })
          .from(ledgerMonths)
          .where(and(eq(ledgerMonths.ledgerId, ledgerId), gte(ledgerMonths.month, startMonthDate)))
          .orderBy(asc(ledgerMonths.month));

        if (!monthRows.length) {
          const startYm = parseMonthDate(startMonthDate);
          throw new BadRequestException(`결산에서 ${startYm.year}년 ${startYm.month}월 장부를 먼저 생성해 주세요.`);
        }

        const kst = getKstDateParts(now);
        todayKstIso = kst.iso;
        const createdSet = new Set(monthRows.map((row) => row.month));
        const latestCreated = monthRows.at(-1)!.month;
        const checkEnd = kst.monthDate > latestCreated ? kst.monthDate : latestCreated;
        const missingLabels: string[] = [];
        let cursor = parseMonthDate(startMonthDate);
        while (formatMonthDate(cursor) <= checkEnd) {
          const cursorDate = formatMonthDate(cursor);
          if (!createdSet.has(cursorDate)) {
            missingLabels.push(`${cursor.year}년 ${cursor.month}월`);
          }
          cursor = addMonths(cursor, 1);
        }

        if (missingLabels.length > 0) {
          const summary = missingLabels.length <= 3 ? missingLabels.join(', ') : `${missingLabels[0]} 외 ${missingLabels.length - 1}개월`;
          throw new BadRequestException(`결산에서 ${summary} 장부를 먼저 생성해 주세요.`);
        }

        targetMonthsForIncome = monthRows.map((row) => row.month);
      }

      const monthlyNetAmount =
        input.kind === 'income' ? (items ?? []).reduce((sum, item) => sum + BigInt(item.amount ?? '0') * (item.itemType === 'payment' ? BigInt(1) : -BigInt(1)), BigInt(0)) : BigInt(0);
      const receivedMonthCount = targetMonthsForIncome.filter((budgetMonthDate) => {
        const budgetYm = parseMonthDate(budgetMonthDate);
        const paymentYm = addMonths(budgetYm, -input.monthOffset);
        const actualDay = Math.min(input.day, daysInMonth(paymentYm.year, paymentYm.month));
        const paymentDate = `${paymentYm.year}-${pad2(paymentYm.month)}-${pad2(actualDay)}`;
        return paymentDate <= todayKstIso;
      }).length;
      const balanceDelta = monthlyNetAmount * BigInt(receivedMonthCount);
      if (input.reflectAccountBalance && (balanceDelta <= BigInt(0) || !input.assetId)) {
        throw new BadRequestException('계좌 잔액에 반영할 입금 완료 수입이 없습니다.');
      }

      const adjustedAccount = await this.db.orm.transaction(async (tx) => {
        await tx.insert(recurringRules).values({
          id,
          ledgerId,
          kind: input.kind,
          ownerMemberId: input.ownerMemberId,
          userMemberId: input.personId,
          cardId: input.cardId,
          assetId: input.assetId,
          fundingAssetId: input.kind === 'expense' ? (input.fundingAssetId ?? null) : null,
          categoryId: input.categoryId,
          startMonth: startMonthDate,
          dayOfMonth: input.day,
          incomeMonthOffset: input.kind === 'income' ? input.monthOffset : null,
          titleCipher: enc('title', input.title)!,
          payerCipher: enc('payer', input.payer),
          expenseAmountCipher: input.kind === 'expense' ? enc('expense_amount', input.amount) : null,
          status: 'active',
          version: BigInt(1),
          createdAt: now,
          updatedAt: now,
          incomeType: input.kind === 'income' ? input.incomeType : null,
          incomeDetailsCipher: input.kind === 'income' && input.incomeDetails ? enc('income_details', JSON.stringify(input.incomeDetails)) : null,
          discountAmountCipher: input.kind === 'expense' && input.discountAmount ? enc('discount_amount', input.discountAmount) : null,
          cardPointsCipher: input.kind === 'expense' && input.cardPoints ? enc('card_points', input.cardPoints) : null,
          performanceIncluded: input.kind === 'expense' && input.cardId ? (input.performanceIncluded ?? true) : null,
          discountPerformanceRule:
            input.kind === 'expense' && input.cardId && (input.performanceIncluded ?? true) && Number(input.discountAmount ?? '0') > 0 ? (input.discountPerformanceRule ?? null) : null,
          expenseDetailsCipher: input.kind === 'expense' && input.expenseDetails ? enc('expense_details', JSON.stringify(input.expenseDetails)) : null
        });

        await tx.insert(recurringRuleRevisions).values({
          id: revisionId,
          ledgerId,
          ruleId: id,
          effectiveMonth,
          status: 'active',
          snapshotCipher: this.crypto.encrypt(key, JSON.stringify(snapshot), `ledger:${ledgerId}:recurring_rule_revisions:${revisionId}:snapshot:${nameVersion}`, nameVersion),
          createdAt: now,
          revision: BigInt(1)
        });

        if (input.kind === 'income') {
          await this.replaceIncomeItems(tx, key, nameVersion, ledgerId, id, items);

          if (targetMonthsForIncome.length > 0 && input.assetId && input.incomeType) {
            const attributionRule = input.incomeDetails?.attributionMonthRule === 'previous' ? 'previous' : 'current';
            const cleanedFactsEntries = Object.entries(input.incomeDetails ?? {}).filter(
              ([fieldKey, value]) => fieldKey !== 'attributionMonthRule' && fieldKey !== 'employment' && fieldKey !== 'relatedAssetId' && value !== undefined && value !== '' && value !== null
            );
            const employment = input.incomeDetails?.employment ?? null;
            const relatedAssetId = input.incomeDetails?.relatedAssetId ?? null;
            const hasDetails = Boolean(employment || relatedAssetId || cleanedFactsEntries.length > 0);
            const factsJson = JSON.stringify(Object.fromEntries(cleanedFactsEntries));
            const titleText = input.title.trim() || input.payer?.trim() || input.incomeType;
            const payerText = input.payer?.trim() ? input.payer.trim() : null;

            for (const budgetMonthDate of targetMonthsForIncome) {
              const budgetYm = parseMonthDate(budgetMonthDate);
              const paymentYm = addMonths(budgetYm, -input.monthOffset);
              const actualDay = Math.min(input.day, daysInMonth(paymentYm.year, paymentYm.month));
              const paymentDate = `${paymentYm.year}-${pad2(paymentYm.month)}-${pad2(actualDay)}`;
              const status = paymentDate <= todayKstIso ? 'received' : 'pending';
              const attributionYm = attributionRule === 'previous' ? addMonths(paymentYm, -1) : paymentYm;
              const attributionMonthDate = formatMonthDate(attributionYm);
              const incomeId = randomUUID();
              const encIncome = (field: string, value: string | null) =>
                value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:incomes:${incomeId}:${field}:${nameVersion}`, nameVersion);

              await tx.insert(incomes).values({
                id: incomeId,
                ledgerId,
                ownerMemberId: input.ownerMemberId,
                assetId: input.assetId,
                incomeType: incomeTypeCode,
                titleCipher: encIncome('title', titleText)!,
                payerCipher: encIncome('payer', payerText),
                paymentDate,
                budgetMonth: budgetMonthDate,
                attributionMonth: attributionMonthDate,
                status,
                sourceRuleId: id,
                generation: 1,
                version: BigInt(1),
                createdAt: now,
                updatedAt: now,
                deletedAt: null
              });

              if (items?.length) {
                await tx.insert(incomeItems).values(
                  items.map((item, sortOrder) => {
                    const itemId = randomUUID();
                    const encItem = (field: string, value: string | null) =>
                      value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:income_items:${itemId}:${field}:${nameVersion}`, nameVersion);
                    return {
                      id: itemId,
                      ledgerId,
                      incomeId,
                      itemType: item.itemType,
                      labelCipher: encItem('label', item.label.trim())!,
                      amountCipher: encItem('amount', item.amount),
                      taxClassCipher: encItem('tax_class', item.taxClass ?? null),
                      templateCode: item.templateCode ?? null,
                      sortOrder
                    };
                  })
                );
              }

              if (hasDetails) {
                const detailId = randomUUID();
                const encDetail = (field: string, value: string | null) =>
                  value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:income_details:${detailId}:${field}:${nameVersion}`, nameVersion);
                await tx.insert(incomeDetails).values({
                  id: detailId,
                  ledgerId,
                  incomeId,
                  relatedAssetId,
                  employmentTypeCipher: encDetail('employment_type', employment),
                  attributedFactsCipher: encDetail('attributed_facts', factsJson)!,
                  detailsVersion: 1
                });
              }
            }

            await this.settlementTotals.markIncomeMonthsDirty(tx, ledgerId, targetMonthsForIncome);
          }
        }

        if (input.reflectAccountBalance && input.assetId) {
          const [asset] = await tx
            .select()
            .from(assets)
            .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, input.assetId), ne(assets.status, 'deleted')))
            .limit(1);
          if (!asset || asset.subtype !== 'bank_account' || asset.valuationMode !== 'manual') throw new BadRequestException('선택한 계좌의 잔액에 수입을 반영할 수 없습니다.');
          if (asset.version.toString() !== input.balanceAccountVersion) throw new ConflictException('입금 계좌 잔액이 변경되었어요. 다시 불러온 뒤 확인해 주세요.');

          const beforeBalance = asset.balanceCipher ? this.crypto.decrypt(key, asset.balanceCipher, `ledger:${ledgerId}:assets:${asset.id}:balance:${nameVersion}`) : '0';
          const nextBalance = BigInt(beforeBalance ?? '0') + balanceDelta;
          const [updatedAsset] = await tx
            .update(assets)
            .set({
              balanceCipher: this.crypto.encrypt(key, nextBalance.toString(), `ledger:${ledgerId}:assets:${asset.id}:balance:${nameVersion}`, nameVersion),
              version: asset.version + BigInt(1),
              updatedAt: now
            })
            .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, asset.id), eq(assets.version, asset.version), ne(assets.status, 'deleted')))
            .returning({ id: assets.id, version: assets.version });
          if (!updatedAsset) throw new ConflictException('입금 계좌 잔액이 변경되었어요. 다시 불러온 뒤 저장해 주세요.');

          const operationId = randomUUID();
          await tx.insert(operations).values({
            id: operationId,
            ledgerId,
            actorMemberId: access.memberId,
            operationType: 'income_received',
            idempotencyKey: randomUUID(),
            requestHash: createHmac('sha256', key).update(JSON.stringify(input)).digest(),
            requestHashKeyVersion: nameVersion,
            createdAt: now,
            completedAt: now,
            resultExpiresAt: new Date(now.getTime() + 7 * 86400000)
          });
          const eventId = randomUUID();
          await tx.insert(assetEvents).values({
            id: eventId,
            ledgerId,
            assetId: asset.id,
            operationId,
            kind: 'income_status_change',
            valueKind: 'balance',
            effectRole: 'destination',
            beforeCipher: this.crypto.encrypt(key, beforeBalance ?? '0', `ledger:${ledgerId}:asset_events:${eventId}:before:${nameVersion}`, nameVersion),
            afterCipher: this.crypto.encrypt(key, nextBalance.toString(), `ledger:${ledgerId}:asset_events:${eventId}:after:${nameVersion}`, nameVersion),
            deltaCipher: this.crypto.encrypt(key, balanceDelta.toString(), `ledger:${ledgerId}:asset_events:${eventId}:delta:${nameVersion}`, nameVersion),
            actorMemberId: access.memberId,
            occurredAt: now
          });
          return { id: updatedAsset.id, balance: nextBalance.toString(), version: updatedAsset.version.toString() };
        }
        return undefined;
      });

      return { ok: true, id, ...(adjustedAccount ? { adjustedAccount } : {}) };
    } finally {
      key.fill(0);
    }
  }
}
