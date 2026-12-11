import { Injectable } from '@nestjs/common';
import { asc, and, eq, inArray, ne } from 'drizzle-orm';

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
  ledgerInvitations,
  ledgerMembers,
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
      const [memberRows, assetRows, cardRows, categoryRows, ruleRows, billingCycleRows] = await Promise.all([
        this.db.orm
          .select({
            id: ledgerMembers.id,
            nameCipher: ledgerMembers.displayNameCipher,
            emailCipher: ledgerMembers.emailCipher,
            avatarCipher: ledgerMembers.avatarCipher,
            role: ledgerMembers.role,
            status: ledgerMembers.status,
            userId: ledgerMembers.userId,
            taxProfileCipher: ledgerMembers.taxProfileCipher,
            hiddenAt: ledgerMembers.hiddenAt
          })
          .from(ledgerMembers)
          .where(eq(ledgerMembers.ledgerId, ledgerId)),
        this.db.orm
          .select()
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted'))),
        this.db.orm
          .select()
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted'))),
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
          .orderBy(asc(cardIssuerBillingCycles.issuer), asc(cardIssuerBillingCycles.paymentDay))
      ]);
      const invitationRows = await this.db.orm.select().from(ledgerInvitations).where(eq(ledgerInvitations.ledgerId, ledgerId));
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
          return member.status === 'active' || (member.status === 'inactive' && !member.hiddenAt && (invitationStatus === 'pending' || invitationStatus === 'expired'));
        })
        .map((member) => {
          const invitation = invitationsByMemberId.get(member.id);
          const pending = member.status === 'inactive';
          const invitationExpired = Boolean(pending && (invitation?.status === 'expired' || (invitation?.expiresAt && invitation.expiresAt <= new Date())));
          const role = pending ? invitation?.invitedRole : member.role;
          const avatar =
            !pending && member.avatarCipher ? (JSON.parse(decrypt(member.avatarCipher, 'ledger_members', member.id, 'avatar') ?? '{}') as { avatarColor?: string; avatarSrc?: string | null }) : null;
          return {
            id: member.id,
            name: decrypt(member.nameCipher, 'ledger_members', member.id, 'display_name') ?? '',
            email: pending
              ? !invitationExpired && invitation?.emailCipher
                ? (decrypt(invitation.emailCipher, 'ledger_invitations', invitation.id, 'email') ?? '')
                : ''
              : (decrypt(member.emailCipher, 'ledger_members', member.id, 'email') ?? ''),
            ...(avatar?.avatarColor ? { avatarColor: avatar.avatarColor } : {}),
            ...(avatar && 'avatarSrc' in avatar ? { avatarSrc: avatar.avatarSrc ?? null } : {}),
            role: role === 'owner' ? '소유자' : role === 'admin' ? '관리자' : '구성원',
            pending,
            ...(invitationExpired ? { invitationExpired: true } : {}),
            ...(member.taxProfileCipher ? { taxProfile: JSON.parse(decrypt(member.taxProfileCipher, 'ledger_members', member.id, 'tax_profile') ?? '{}') } : {})
          };
        });
      const outsiders = memberRows
        .filter((member) => {
          const invitationStatus = invitationsByMemberId.get(member.id)?.status;
          return member.status === 'inactive' && !member.hiddenAt && invitationStatus !== 'pending' && invitationStatus !== 'expired';
        })
        .map((member) => {
          const avatar = member.avatarCipher ? (JSON.parse(decrypt(member.avatarCipher, 'ledger_members', member.id, 'avatar') ?? '{}') as { avatarColor?: string }) : null;
          return {
            id: member.id,
            name: decrypt(member.nameCipher, 'ledger_members', member.id, 'display_name') ?? '',
            ...(avatar?.avatarColor ? { avatarColor: avatar.avatarColor } : {}),
            ...(member.taxProfileCipher ? { taxProfile: JSON.parse(decrypt(member.taxProfileCipher, 'ledger_members', member.id, 'tax_profile') ?? '{}') } : {})
          };
        });
      const assetValues = assetRows.map((asset) => ({
        id: asset.id,
        name: decrypt(asset.nameCipher, 'assets', asset.id, 'name') ?? '',
        institution: decrypt(asset.institutionCipher, 'assets', asset.id, 'institution') ?? '',
        kind: asset.kind,
        subtype: asset.subtype,
        ownerMemberId: asset.ownerMemberId,
        inactive: asset.status === 'inactive',
        balance: decrypt(asset.balanceCipher, 'assets', asset.id, 'balance'),
        quantity: decrypt(asset.quantityCipher, 'assets', asset.id, 'quantity'),
        quantityUnit: asset.quantityUnit,
        currency: asset.currency,
        memo: decrypt(asset.noteCipher, 'assets', asset.id, 'note') ?? '',
        version: asset.version.toString(),
        updatedAt: asset.updatedAt.toISOString()
      }));
      const conditionIds = Array.from(new Set(cardRows.map((card) => card.conditionId)));
      const [conditionRows, performanceRuleRows, performanceTierRows] = await Promise.all([
        conditionIds.length ? this.db.orm.select().from(cardConditions).where(inArray(cardConditions.id, conditionIds)) : [],
        conditionIds.length ? this.db.orm.select().from(cardPerformanceRules).where(inArray(cardPerformanceRules.conditionId, conditionIds)).orderBy(asc(cardPerformanceRules.sortOrder)) : [],
        conditionIds.length ? this.db.orm.select().from(cardConditionTiers).where(inArray(cardConditionTiers.conditionId, conditionIds)).orderBy(asc(cardConditionTiers.rank)) : []
      ]);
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
          paymentDay: card.paymentDay,
          cardType: card.cardType,
          conditionId: card.conditionId,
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
          version: card.version.toString()
        };
      });
      const categoryValues = categoryRows.map((category) => ({
        id: category.id,
        name: category.name,
        type: category.categoryType,
        order: category.sortOrder,
        status: category.status,
        defaultBudget: decrypt(category.defaultBudgetCipher, 'categories', category.id, 'default_budget')
      }));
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
        return {
          id: rule.id,
          kind: rule.kind,
          title: decrypt(rule.titleCipher, 'recurring_rules', rule.id, 'title') ?? '',
          payer: decrypt(rule.payerCipher, 'recurring_rules', rule.id, 'payer'),
          amount: decrypt(rule.amountCipher, 'recurring_rules', rule.id, 'amount'),
          discountAmount: decrypt(rule.discountAmountCipher, 'recurring_rules', rule.id, 'discount_amount'),
          cardPoints: decrypt(rule.cardPointsCipher, 'recurring_rules', rule.id, 'card_points'),
          performanceIncluded: rule.performanceIncluded ?? null,
          ownerMemberId: rule.ownerMemberId,
          personId: rule.userMemberId,
          cardId: rule.cardId,
          assetId: rule.assetId,
          categoryId: rule.categoryId,
          startMonth: rule.startMonth.slice(0, 7),
          day: rule.dayOfMonth,
          monthOffset: rule.monthOffset,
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
          createdAt: row.createdAt.toISOString()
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
