import { randomUUID } from 'node:crypto';

import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, isNull, ne } from 'drizzle-orm';

import { CryptoService } from '../../../infra/crypto/crypto.service';
import { DatabaseService } from '../../../infra/database/database.service';
import { categories, categoryBudgetRevisions, ledgerMembers, recurringIncomeItems, recurringRuleRevisions, recurringRules } from '../../../infra/database/schema';
import type { AuthenticatedRequest } from '../../auth/session.guard';
import { LedgerAccessService } from '../access/ledger-access.service';

import type { EditableCategoryInput, EditableRuleInput, NewCategoryInput, NewRuleInput, RecurringIncomeItemInput } from './ledger-budget.dto';

@Injectable()
export class LedgerBudgetSettingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService
  ) {}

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
      const effectiveMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;

      await this.db.orm.transaction(async (tx) => {
        await tx
          .update(categories)
          .set({ name: input.name, categoryType: input.type, sortOrder: input.order, status: input.status, defaultBudgetCipher: budgetCipher, updatedAt: now })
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
      const effectiveMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
      const defaultBudgetCipher = this.crypto.encrypt(key, input.defaultBudget, `ledger:${ledgerId}:categories:${id}:default_budget:${nameVersion}`, nameVersion);

      await this.db.orm.transaction(async (tx) => {
        const current = await tx.select({ sortOrder: categories.sortOrder }).from(categories).where(eq(categories.ledgerId, ledgerId));
        const order = current.reduce((maximum, item) => Math.max(maximum, item.sortOrder), -1) + 1;

        await tx.insert(categories).values({ id, ledgerId, name: input.name, categoryType: input.type, sortOrder: order, status: 'active', defaultBudgetCipher, createdAt: now, updatedAt: now });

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
      });

      return { ok: true, id };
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

      const enc = (value: string | null, field: string) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:recurring_rules:${ruleId}:${field}:${nameVersion}`, nameVersion);
      const now = new Date();
      const effectiveMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
      const revisionId = randomUUID();
      const snapshot = { ...input, version: (rule.version + BigInt(1)).toString() };
      const snapshotCipher = this.crypto.encrypt(key, JSON.stringify(snapshot), `ledger:${ledgerId}:recurring_rule_revisions:${revisionId}:snapshot:${nameVersion}`, nameVersion);

      await this.db.orm.transaction(async (tx) => {
        const [updated] = await tx
          .update(recurringRules)
          .set({
            titleCipher: enc(input.title, 'title')!,
            payerCipher: enc(input.payer, 'payer'),
            amountCipher: enc(input.amount, 'amount'),
            ownerMemberId: input.ownerMemberId,
            userMemberId: input.personId,
            cardId: input.cardId,
            assetId: input.assetId,
            categoryId: input.categoryId,
            startMonth: `${input.startMonth.slice(0, 7)}-01`,
            dayOfMonth: input.day,
            monthOffset: input.monthOffset,
            status: input.status,
            incomeDetailsCipher:
              rule.kind === 'income' ? (input.incomeDetails === undefined ? rule.incomeDetailsCipher : input.incomeDetails ? enc(JSON.stringify(input.incomeDetails), 'income_details') : null) : null,
            discountAmountCipher:
              rule.kind === 'expense' ? (input.discountAmount === undefined ? rule.discountAmountCipher : input.discountAmount ? enc(input.discountAmount, 'discount_amount') : null) : null,
            cardPointsCipher: rule.kind === 'expense' ? (input.cardPoints === undefined ? rule.cardPointsCipher : input.cardPoints ? enc(input.cardPoints, 'card_points') : null) : null,
            performanceIncluded: rule.kind === 'expense' ? (input.cardId ? (input.performanceIncluded ?? rule.performanceIncluded ?? true) : null) : null,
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
          await this.replaceIncomeItems(tx, key, nameVersion, ledgerId, ruleId, input.items);
        }
      });

      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  /** 새 고정 수입·지출 규칙을 생성하고 초기 스냅샷 리비전을 기록한다. */
  async createRecurringRule(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: NewRuleInput, secret: string) {
    const { key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);

    try {
      const [owner] = await this.db.orm
        .select({ id: ledgerMembers.id })
        .from(ledgerMembers)
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, input.ownerMemberId), isNull(ledgerMembers.hiddenAt)))
        .limit(1);
      if (!owner) throw new NotFoundException('소유자를 찾을 수 없습니다.');
      if (input.kind === 'income' && !input.incomeType) throw new ConflictException('고정 수입 유형을 선택해 주세요.');

      const id = randomUUID();
      const revisionId = randomUUID();
      const now = new Date();
      const enc = (field: string, value: string | null) => (value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:recurring_rules:${id}:${field}:${nameVersion}`, nameVersion));
      const snapshot = { ...input, status: 'active', version: '1' };
      const effectiveMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;

      await this.db.orm.transaction(async (tx) => {
        await tx.insert(recurringRules).values({
          id,
          ledgerId,
          kind: input.kind,
          ownerMemberId: input.ownerMemberId,
          userMemberId: input.personId,
          cardId: input.cardId,
          assetId: input.assetId,
          categoryId: input.categoryId,
          startMonth: `${input.startMonth.slice(0, 7)}-01`,
          dayOfMonth: input.day,
          monthOffset: input.monthOffset,
          titleCipher: enc('title', input.title)!,
          payerCipher: enc('payer', input.payer),
          amountCipher: enc('amount', input.amount),
          status: 'active',
          version: BigInt(1),
          createdAt: now,
          updatedAt: now,
          incomeType: input.kind === 'income' ? input.incomeType : null,
          incomeDetailsCipher: input.kind === 'income' && input.incomeDetails ? enc('income_details', JSON.stringify(input.incomeDetails)) : null,
          discountAmountCipher: input.kind === 'expense' && input.discountAmount ? enc('discount_amount', input.discountAmount) : null,
          cardPointsCipher: input.kind === 'expense' && input.cardPoints ? enc('card_points', input.cardPoints) : null,
          performanceIncluded: input.kind === 'expense' && input.cardId ? (input.performanceIncluded ?? true) : null,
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
          await this.replaceIncomeItems(tx, key, nameVersion, ledgerId, id, input.items);
        }
      });

      return { ok: true, id };
    } finally {
      key.fill(0);
    }
  }
}
