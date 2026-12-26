import { Injectable } from '@nestjs/common';
import { getKstDateParts, type CardDiscountPerformanceRule } from '@repo/domain';
import { asc, and, eq, gt, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assets,
  cardConditions,
  cardConditionTiers,
  cardIssuerBillingCycles,
  cardPerformanceRules,
  cardProducts,
  cards,
  categories,
  expenseOccurrences,
  expenses,
  expenseSplits,
  installments,
  ledgerInitialCarryovers,
  ledgerInvitations,
  ledgerMembers,
  ledgerMonths,
  monthlyBudgets,
  recurringIncomeItems,
  recurringRules
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';

import { LedgerAccessService } from './access/ledger-access.service';

@Injectable()
export class LedgerSettingsQueryService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService
  ) {}

  async get(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string) {
    const { row, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const [memberRows, assetRows, cardRows, categoryRows, ruleRows, billingCycleRows, monthRows] = await Promise.all([
        this.db.orm
          .select({
            id: ledgerMembers.id,
            role: ledgerMembers.role,
            status: ledgerMembers.status,
            taxProfileCipher: ledgerMembers.taxProfileCipher,
            hiddenAt: ledgerMembers.hiddenAt
          })
          .from(ledgerMembers)
          .where(eq(ledgerMembers.ledgerId, ledgerId))
          .orderBy(asc(ledgerMembers.sortOrder), asc(ledgerMembers.createdAt)),
        this.db.orm
          .select()
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted'), or(eq(assets.isPrivate, false), eq(assets.ownerMemberId, row.memberId))))
          .orderBy(asc(assets.sortOrder), asc(assets.createdAt)),
        this.db.orm
          .select()
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted')))
          .orderBy(asc(cards.sortOrder), asc(cards.createdAt)),
        this.db.orm.select().from(categories).where(eq(categories.ledgerId, ledgerId)).orderBy(categories.sortOrder),
        this.db.orm
          .select()
          .from(recurringRules)
          .where(and(eq(recurringRules.ledgerId, ledgerId), ne(recurringRules.status, 'deleted'))),
        this.db.orm
          .select({
            issuer: cardIssuerBillingCycles.issuer,
            paymentDay: cardIssuerBillingCycles.paymentDay,
            startMonthOffset: cardIssuerBillingCycles.startMonthOffset,
            startDay: cardIssuerBillingCycles.startDay,
            endMonthOffset: cardIssuerBillingCycles.endMonthOffset,
            endDay: cardIssuerBillingCycles.endDay,
            isMonthEndAligned: cardIssuerBillingCycles.isMonthEndAligned
          })
          .from(cardIssuerBillingCycles)
          .orderBy(asc(cardIssuerBillingCycles.issuer), asc(cardIssuerBillingCycles.paymentDay)),
        this.db.orm.select({ month: ledgerMonths.month }).from(ledgerMonths).where(eq(ledgerMonths.ledgerId, ledgerId)).orderBy(asc(ledgerMonths.month))
      ]);
      const invitationRows = await this.db.orm
        .select({
          memberId: ledgerInvitations.memberId,
          status: ledgerInvitations.status,
          createdAt: ledgerInvitations.createdAt,
          expiresAt: ledgerInvitations.expiresAt,
          invitedRole: ledgerInvitations.invitedRole
        })
        .from(ledgerInvitations)
        .where(eq(ledgerInvitations.ledgerId, ledgerId));
      const decrypt = (cipher: Buffer | null, table: string, id: string, field: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${id}:${field}:${nameVersion}`) : null;
      const invitationsByMemberId = new Map<string, (typeof invitationRows)[number]>();
      for (const invitation of invitationRows) {
        const current = invitationsByMemberId.get(invitation.memberId);
        if (!current || invitation.createdAt > current.createdAt) invitationsByMemberId.set(invitation.memberId, invitation);
      }
      const members = memberRows
        .filter((member) => {
          const invitationStatus = invitationsByMemberId.get(member.id)?.status;
          return member.status === 'joined' || (member.status === 'unjoined' && !member.hiddenAt && (invitationStatus === 'pending' || invitationStatus === 'expired'));
        })
        .map((member) => {
          const invitation = invitationsByMemberId.get(member.id);
          const pending = member.status === 'unjoined';
          const invitationExpired = Boolean(pending && (invitation?.status === 'expired' || (invitation?.expiresAt && invitation.expiresAt <= new Date())));
          const role = pending ? invitation?.invitedRole : member.role;
          return {
            id: member.id,
            role: role === 'owner' ? '소유자' : role === 'admin' ? '관리자' : '구성원',
            pending,
            ...(invitationExpired ? { invitationExpired: true } : {}),
            ...(member.taxProfileCipher ? { taxProfile: JSON.parse(decrypt(member.taxProfileCipher, 'ledger_members', member.id, 'tax_profile') ?? '{}') } : {})
          };
        });
      const outsiders = memberRows
        .filter((member) => {
          const invitationStatus = invitationsByMemberId.get(member.id)?.status;
          return member.status === 'unjoined' && !member.hiddenAt && invitationStatus !== 'pending' && invitationStatus !== 'expired';
        })
        .map((member) => ({
          id: member.id,
          ...(member.taxProfileCipher ? { taxProfile: JSON.parse(decrypt(member.taxProfileCipher, 'ledger_members', member.id, 'tax_profile') ?? '{}') } : {})
        }));
      const assetValues = assetRows.map((asset) => ({
        id: asset.id,
        name: decrypt(asset.nameCipher, 'assets', asset.id, 'name') ?? '',
        institution: decrypt(asset.institutionCipher, 'assets', asset.id, 'institution') ?? '',
        kind: asset.kind,
        subtype: asset.subtype,
        ownerMemberId: asset.ownerMemberId,
        inactive: asset.status === 'inactive',
        isPrivate: asset.isPrivate,
        sortOrder: asset.sortOrder,
        balance: decrypt(asset.balanceCipher, 'assets', asset.id, 'balance'),
        quantity: decrypt(asset.quantityCipher, 'assets', asset.id, 'quantity'),
        quantityUnit: asset.quantityUnit,
        currency: asset.currency,
        memo: decrypt(asset.noteCipher, 'assets', asset.id, 'note') ?? '',
        version: asset.version.toString(),
        updatedAt: asset.updatedAt.toISOString()
      }));
      const { year: currentYear, monthDate: currentMonthIso } = getKstDateParts();
      const conditionIds = Array.from(new Set(cardRows.map((card) => card.conditionId)));
      const [conditionRows, performanceRuleRows, performanceTierRows, futureInstallmentRows] = await Promise.all([
        conditionIds.length ? this.db.orm.select().from(cardConditions).where(inArray(cardConditions.id, conditionIds)) : [],
        conditionIds.length ? this.db.orm.select().from(cardPerformanceRules).where(inArray(cardPerformanceRules.conditionId, conditionIds)).orderBy(asc(cardPerformanceRules.sortOrder)) : [],
        conditionIds.length ? this.db.orm.select().from(cardConditionTiers).where(inArray(cardConditionTiers.conditionId, conditionIds)).orderBy(asc(cardConditionTiers.rank)) : [],
        cardRows.length
          ? this.db.orm
              .select({ cardId: expenses.cardId })
              .from(expenseOccurrences)
              .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
              .where(
                and(
                  eq(expenseOccurrences.ledgerId, ledgerId),
                  isNotNull(expenses.cardId),
                  isNull(expenses.deletedAt),
                  isNull(expenseOccurrences.deletedAt),
                  isNotNull(expenseOccurrences.installmentNo),
                  gt(expenseOccurrences.budgetMonth, currentMonthIso),
                  ne(expenseOccurrences.status, 'paid')
                )
              )
          : []
      ]);
      const futureInstallmentCountByCardId = new Map<string, number>();
      for (const row of futureInstallmentRows) {
        if (!row.cardId) continue;
        futureInstallmentCountByCardId.set(row.cardId, (futureInstallmentCountByCardId.get(row.cardId) ?? 0) + 1);
      }
      const conditionsById = new Map(conditionRows.map((condition) => [condition.id, condition]));
      const productIds = Array.from(new Set(conditionRows.flatMap((condition) => (condition.productId ? [condition.productId] : []))));
      const productRows = productIds.length
        ? await this.db.orm.select({ id: cardProducts.id, productName: cardProducts.productName }).from(cardProducts).where(inArray(cardProducts.id, productIds))
        : [];
      const productNameById = new Map(productRows.map((product) => [product.id, product.productName]));
      const cardValues = cardRows.map((card) => {
        const condition = conditionsById.get(card.conditionId);
        return {
          id: card.id,
          name: decrypt(card.displayNameCipher, 'cards', card.id, 'display_name') ?? '',
          productName: condition?.productId ? (productNameById.get(condition.productId) ?? null) : null,
          issuer: decrypt(card.issuerCipher, 'cards', card.id, 'issuer') ?? '',
          lastFour: decrypt(card.lastFourCipher, 'cards', card.id, 'last_four') ?? '',
          ownerMemberId: card.ownerMemberId,
          paymentAssetId: card.paymentAssetId,
          fundingAssetId: card.fundingAssetId,
          annualFeeMonth: card.annualFeeMonth,
          plateColor: card.plateColor ?? null,
          plateOrientation: card.plateOrientation === 'horizontal' ? ('horizontal' as const) : ('vertical' as const),
          plateLabel: card.plateLabelCipher ? decrypt(card.plateLabelCipher, 'cards', card.id, 'plate_label') : null,
          paymentDay: card.paymentDay,
          cardType: card.cardType,
          conditionId: card.conditionId,
          installmentRule: condition?.installmentRule ?? 'first_month_total',
          exclusionText: conditionsById.get(card.conditionId)?.exclusionText ?? null,
          performanceDescription: conditionsById.get(card.conditionId)?.performanceDescription ?? null,
          performanceRules: performanceRuleRows
            .filter((rule) => rule.conditionId === card.conditionId)
            .map((rule) => ({
              id: rule.id,
              name: rule.name,
              periodType: rule.periodType,
              periodUnit: rule.periodUnit,
              periodLength: rule.periodLength,
              anchorType: rule.anchorType,
              anchorMonth: rule.anchorMonth,
              periodOffset: rule.periodOffset,
              aggregationType: rule.aggregationType,
              tiers: performanceTierRows
                .filter((tier) => tier.performanceRuleId === rule.id)
                .map((tier) => ({ rank: tier.rank, threshold: tier.threshold?.toString() ?? null, benefitText: tier.benefitText }))
            })),
          benefitDescription: conditionsById.get(card.conditionId)?.benefitDescription ?? null,
          conditionSourceUrl: conditionsById.get(card.conditionId)?.sourceUrl ?? null,
          status: card.status,
          sortOrder: card.sortOrder,
          version: card.version.toString(),
          futureInstallmentCount: futureInstallmentCountByCardId.get(card.id) ?? 0
        };
      });
      const currentYearStartIso = `${currentYear}-01-01`;
      const lastYearStartIso = `${currentYear - 1}-01-01`;
      const lastYearEndIso = `${currentYear - 1}-12-01`;

      const [currentMonthRow] = await this.db.orm
        .select({ id: ledgerMonths.id })
        .from(ledgerMonths)
        .where(and(eq(ledgerMonths.ledgerId, ledgerId), eq(ledgerMonths.month, currentMonthIso)))
        .limit(1);

      const [monthlyBudgetRows, activeInstallmentRows, splitRows, initialCarryoverCategories] = await Promise.all([
        currentMonthRow
          ? this.db.orm
              .select({ id: monthlyBudgets.id, categoryId: monthlyBudgets.categoryId, budgetCipher: monthlyBudgets.budgetCipher })
              .from(monthlyBudgets)
              .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, currentMonthRow.id)))
          : Promise.resolve([]),
        this.db.orm
          .select({ expenseId: installments.expenseId })
          .from(installments)
          .where(and(eq(installments.ledgerId, ledgerId), eq(installments.status, 'active'))),
        this.db.orm
          .select({
            splitId: expenseSplits.id,
            categoryId: expenseSplits.categoryId,
            grossCipher: expenseSplits.grossCipher,
            discountCipher: expenseSplits.discountCipher,
            feeCipher: expenseSplits.feeCipher,
            budgetMonth: expenseOccurrences.budgetMonth,
            expenseId: expenseOccurrences.expenseId
          })
          .from(expenseSplits)
          .innerJoin(expenseOccurrences, and(eq(expenseOccurrences.ledgerId, expenseSplits.ledgerId), eq(expenseOccurrences.id, expenseSplits.occurrenceId)))
          .where(and(eq(expenseSplits.ledgerId, ledgerId), isNull(expenseOccurrences.deletedAt))),
        this.db.orm.selectDistinct({ categoryId: ledgerInitialCarryovers.categoryId }).from(ledgerInitialCarryovers).where(eq(ledgerInitialCarryovers.ledgerId, ledgerId))
      ]);

      const toSafeInt = (value: string | null | undefined) => {
        const numeric = Number(value ?? '0');
        return Number.isFinite(numeric) ? Math.trunc(numeric) : 0;
      };
      const activeInstallmentExpenseIds = new Set(activeInstallmentRows.map((item) => item.expenseId));
      const categoriesWithInitialCarryover = new Set(initialCarryoverCategories.map((item) => item.categoryId));
      const currentMonthBudgetByCategoryId = new Map<string, number>();
      for (const row of monthlyBudgetRows) {
        const decrypted = decrypt(row.budgetCipher, 'monthly_budgets', row.id, 'budget');
        if (decrypted !== null) currentMonthBudgetByCategoryId.set(row.categoryId, toSafeInt(decrypted));
      }

      const txStatsByCategoryId = new Map<
        string,
        {
          hasTransactions: boolean;
          hasFutureTransactions: boolean;
          hasActiveInstallments: boolean;
          currentMonthSpent: number;
          lastYearSpendByMonth: Map<string, number>;
          completedYearSpendByMonth: Map<string, number>;
        }
      >();

      for (const split of splitRows) {
        let stats = txStatsByCategoryId.get(split.categoryId);
        if (!stats) {
          stats = {
            hasTransactions: false,
            hasFutureTransactions: false,
            hasActiveInstallments: false,
            currentMonthSpent: 0,
            lastYearSpendByMonth: new Map(),
            completedYearSpendByMonth: new Map()
          };
          txStatsByCategoryId.set(split.categoryId, stats);
        }
        stats.hasTransactions = true;
        if (split.budgetMonth > currentMonthIso) stats.hasFutureTransactions = true;
        if (activeInstallmentExpenseIds.has(split.expenseId)) stats.hasActiveInstallments = true;

        const gross = toSafeInt(decrypt(split.grossCipher, 'expense_splits', split.splitId, 'gross'));
        const discount = toSafeInt(decrypt(split.discountCipher, 'expense_splits', split.splitId, 'discount'));
        const fee = toSafeInt(decrypt(split.feeCipher, 'expense_splits', split.splitId, 'fee'));
        const netAmount = Math.max(0, gross - discount + fee);

        if (split.budgetMonth === currentMonthIso) {
          stats.currentMonthSpent += netAmount;
        } else if (split.budgetMonth >= currentYearStartIso && split.budgetMonth < currentMonthIso) {
          stats.completedYearSpendByMonth.set(split.budgetMonth, (stats.completedYearSpendByMonth.get(split.budgetMonth) ?? 0) + netAmount);
        } else if (split.budgetMonth >= lastYearStartIso && split.budgetMonth <= lastYearEndIso) {
          stats.lastYearSpendByMonth.set(split.budgetMonth, (stats.lastYearSpendByMonth.get(split.budgetMonth) ?? 0) + netAmount);
        }
      }

      const categoryValues = categoryRows.map((category) => {
        const defaultBudgetStr = decrypt(category.defaultBudgetCipher, 'categories', category.id, 'default_budget');
        const stats = txStatsByCategoryId.get(category.id);
        const currentMonthBudget = currentMonthBudgetByCategoryId.get(category.id) ?? toSafeInt(defaultBudgetStr);
        const currentMonthSpent = stats?.currentMonthSpent ?? 0;
        const lastYearMonthsCount = stats?.lastYearSpendByMonth.size ?? 0;
        const lastYearTotal = stats ? Array.from(stats.lastYearSpendByMonth.values()).reduce((sum, val) => sum + val, 0) : 0;
        const completedMonthsCount = stats?.completedYearSpendByMonth.size ?? 0;
        const completedYearTotal = stats ? Array.from(stats.completedYearSpendByMonth.values()).reduce((sum, val) => sum + val, 0) : 0;
        return {
          id: category.id,
          name: category.name,
          type: category.categoryType,
          order: category.sortOrder,
          status: category.status,
          color: category.color,
          iconKey: category.iconKey,
          defaultBudget: defaultBudgetStr,
          hasTransactions: stats?.hasTransactions ?? false,
          hasInitialCarryover: categoriesWithInitialCarryover.has(category.id),
          hasFutureTransactions: stats?.hasFutureTransactions ?? false,
          hasActiveInstallments: stats?.hasActiveInstallments ?? false,
          lastYearMonthlyAverageSpend: lastYearMonthsCount > 0 ? Math.round(lastYearTotal / lastYearMonthsCount) : null,
          yearlyMonthlyAverageSpend: completedMonthsCount > 0 ? Math.round(completedYearTotal / completedMonthsCount) : null,
          currentMonthBudget,
          currentMonthSpent,
          currentMonthRemaining: currentMonthBudget - currentMonthSpent
        };
      });
      const ruleIds = ruleRows.map((rule) => rule.id);
      const incomeItemRows = ruleIds.length
        ? await this.db.orm
            .select()
            .from(recurringIncomeItems)
            .where(and(eq(recurringIncomeItems.ledgerId, ledgerId), inArray(recurringIncomeItems.ruleId, ruleIds)))
            .orderBy(asc(recurringIncomeItems.sortOrder))
        : [];
      const itemsByRuleId = new Map<
        string,
        Array<{ id: string; itemType: 'payment' | 'deduction'; label: string; amount: string | null; taxClass: string | null; templateCode: string | null; sortOrder: number }>
      >();
      for (const item of incomeItemRows) {
        const list = itemsByRuleId.get(item.ruleId) ?? [];
        list.push({
          id: item.id,
          itemType: item.itemType === 'deduction' ? 'deduction' : 'payment',
          label: decrypt(item.labelCipher, 'recurring_income_items', item.id, 'label') ?? '',
          amount: decrypt(item.amountCipher, 'recurring_income_items', item.id, 'amount'),
          taxClass: decrypt(item.taxClassCipher, 'recurring_income_items', item.id, 'tax_class'),
          templateCode: item.templateCode,
          sortOrder: item.sortOrder
        });
        itemsByRuleId.set(item.ruleId, list);
      }
      const ruleValues = ruleRows.map((rule) => {
        const rawDetails = decrypt(rule.incomeDetailsCipher, 'recurring_rules', rule.id, 'income_details');
        let incomeDetails: Record<string, unknown> | null = null;
        if (rawDetails) {
          try {
            incomeDetails = JSON.parse(rawDetails) as Record<string, unknown>;
          } catch {
            incomeDetails = null;
          }
        }
        const rawExpenseDetails = decrypt(rule.expenseDetailsCipher, 'recurring_rules', rule.id, 'expense_details');
        let expenseDetails: Record<string, unknown> | null = null;
        if (rawExpenseDetails) {
          try {
            expenseDetails = JSON.parse(rawExpenseDetails) as Record<string, unknown>;
          } catch {
            expenseDetails = null;
          }
        }
        const ruleItems = itemsByRuleId.get(rule.id) ?? [];
        let amount: string | null = null;
        if (rule.kind === 'income') {
          if (ruleItems.length > 0) {
            const net = ruleItems.reduce((sum, item) => {
              const value = item.amount !== null ? Number(item.amount) : 0;
              return sum + (item.itemType === 'payment' ? value : -value);
            }, 0);
            amount = String(Math.max(0, net));
          }
        } else if (rule.expenseAmountCipher) {
          try {
            amount = decrypt(rule.expenseAmountCipher, 'recurring_rules', rule.id, 'expense_amount');
          } catch {
            amount = decrypt(rule.expenseAmountCipher, 'recurring_rules', rule.id, 'amount');
          }
        }
        return {
          id: rule.id,
          kind: rule.kind,
          title: decrypt(rule.titleCipher, 'recurring_rules', rule.id, 'title') ?? '',
          payer: decrypt(rule.payerCipher, 'recurring_rules', rule.id, 'payer'),
          amount,
          discountAmount: decrypt(rule.discountAmountCipher, 'recurring_rules', rule.id, 'discount_amount'),
          cardPoints: decrypt(rule.cardPointsCipher, 'recurring_rules', rule.id, 'card_points'),
          performanceIncluded: rule.performanceIncluded ?? null,
          discountPerformanceRule: (rule.discountPerformanceRule as CardDiscountPerformanceRule | null) ?? null,
          ownerMemberId: rule.ownerMemberId,
          personId: rule.userMemberId,
          cardId: rule.cardId,
          assetId: rule.assetId,
          fundingAssetId: rule.fundingAssetId,
          categoryId: rule.categoryId,
          startMonth: rule.startMonth.slice(0, 7),
          day: rule.dayOfMonth,
          monthOffset: rule.incomeMonthOffset ?? 0,
          incomeType: rule.incomeType,
          incomeDetails,
          expenseDetails,
          status: rule.status,
          version: rule.version.toString(),
          items: itemsByRuleId.get(rule.id) ?? []
        };
      });
      const formatOffsetMonth = (offset: number) => (offset === -2 ? '전전월' : offset === -1 ? '전월' : '당월');
      const formatCycleDay = (day: number) => (day === 0 ? '말일' : `${day}일`);
      const cardPaymentDaysByIssuer: Record<string, number[]> = {};
      const cardDefaultPaymentDayByIssuer: Record<string, number> = {};
      const cardBillingPeriodsByIssuer: Record<string, Record<number, string>> = {};
      for (const cycle of billingCycleRows) {
        (cardPaymentDaysByIssuer[cycle.issuer] ??= []).push(cycle.paymentDay);
        (cardBillingPeriodsByIssuer[cycle.issuer] ??= {})[cycle.paymentDay] =
          cycle.startMonthOffset === cycle.endMonthOffset
            ? `${formatOffsetMonth(cycle.startMonthOffset)} ${formatCycleDay(cycle.startDay)}~${formatCycleDay(cycle.endDay)}`
            : `${formatOffsetMonth(cycle.startMonthOffset)} ${formatCycleDay(cycle.startDay)}~${formatOffsetMonth(cycle.endMonthOffset)} ${formatCycleDay(cycle.endDay)}`;
        if (cycle.isMonthEndAligned && cardDefaultPaymentDayByIssuer[cycle.issuer] === undefined) {
          cardDefaultPaymentDayByIssuer[cycle.issuer] = cycle.paymentDay;
        }
      }
      return {
        ledger: {
          id: row.ledgerId,
          memberId: row.memberId,
          name: this.crypto.decrypt(key, row.nameCipher, `ledger:${ledgerId}:ledgers:${ledgerId}:name:${nameVersion}`),
          icon: row.icon,
          taxEnabled: row.taxEnabled,
          role: row.role,
          version: row.version.toString(),
          createdAt: row.createdAt.toISOString(),
          firstMonth: monthRows[0]?.month.slice(0, 7) ?? null
        },
        members,
        outsiders,
        assets: assetValues,
        cards: cardValues,
        categories: categoryValues,
        recurringRules: ruleValues,
        cardPaymentDaysByIssuer,
        cardDefaultPaymentDayByIssuer,
        cardBillingPeriodsByIssuer
      };
    } finally {
      key.fill(0);
    }
  }
}
