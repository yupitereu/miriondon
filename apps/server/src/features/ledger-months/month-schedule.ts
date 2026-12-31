import { createHmac, randomUUID } from 'node:crypto';

import { ConflictException } from '@nestjs/common';
import { INCOME_TYPE_CODES, INCOME_TYPE_LABELS, type CardDiscountPerformanceRule } from '@repo/domain';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

import type { CryptoService } from '../../infra/crypto/crypto.service';
import type { DatabaseService } from '../../infra/database/database.service';
import { expenseOccurrences, expenses, expenseSplits, incomeDetails, incomeItems, incomes, recurringIncomeItems, recurringRules } from '../../infra/database/schema';
import { computeRoundPerformanceAmount, resolvePaymentMethod } from '../expenses/expense-payment';
import { adjustBusinessDay, type HolidayAdjustment } from '../settlement/business-day';

import { shiftMonth } from './month-date';

type Tx = Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0];
type Rule = typeof recurringRules.$inferSelect;

export const scheduledDate = (month: string, day: number, offset = 0) => {
  const { year, month: number } = shiftMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7)), -offset);
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return `${year}-${String(number).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
};

export const planMonth = async (tx: Tx, ledgerId: string, month: string, previous: boolean, key: Buffer) => {
  const occurrences = await tx
    .select({ id: expenseOccurrences.id, rule: expenseOccurrences.sourceRuleId, installment: expenseOccurrences.installmentNo })
    .from(expenseOccurrences)
    .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.budgetMonth, month), isNull(expenseOccurrences.deletedAt)));
  const installmentCount = occurrences.filter((row) => row.installment !== null).length;
  const rules: Rule[] = [];
  if (!previous) {
    const existing = await tx
      .select({ rule: incomes.sourceRuleId })
      .from(incomes)
      .where(and(eq(incomes.ledgerId, ledgerId), eq(incomes.budgetMonth, month), isNull(incomes.deletedAt)));
    const used = new Set([...existing, ...occurrences].map((row) => row.rule));
    const active = await tx
      .select()
      .from(recurringRules)
      .where(and(eq(recurringRules.ledgerId, ledgerId), eq(recurringRules.status, 'active')))
      .orderBy(asc(recurringRules.id));
    for (const rule of active) {
      if (used.has(rule.id)) continue;
      rules.push(rule);
    }
  }
  const incomeCount = rules.filter((rule) => rule.kind === 'income').length;
  const previewToken = createHmac('sha256', key)
    .update(JSON.stringify([ledgerId, month, previous, installmentCount, rules.map((rule) => [rule.id, String(rule.version)])]))
    .digest('hex');
  return { rules, preview: { previous, incomeCount, expenseCount: rules.length - incomeCount, installmentCount, previewToken } };
};

export const insertMonthSchedule = async (tx: Tx, crypto: CryptoService, key: Buffer, nameVersion: number, ledgerId: string, month: string, now: Date, rules: Rule[]) => {
  const incomeIds = rules.filter((rule) => rule.kind === 'income').map((rule) => rule.id);
  const items = incomeIds.length
    ? await tx
        .select()
        .from(recurringIncomeItems)
        .where(and(eq(recurringIncomeItems.ledgerId, ledgerId), inArray(recurringIncomeItems.ruleId, incomeIds)))
        .orderBy(asc(recurringIncomeItems.sortOrder))
    : [];
  const aad = (table: string, id: string, field: string) => `ledger:${ledgerId}:${table}:${id}:${field}:${nameVersion}`;
  const writer = (table: string, id: string) => (field: string, value: string) => crypto.encrypt(key, value, aad(table, id, field), nameVersion);
  const incomeRows: (typeof incomes.$inferInsert)[] = [];
  const incomeItemRows: (typeof incomeItems.$inferInsert)[] = [];
  const incomeDetailRows: (typeof incomeDetails.$inferInsert)[] = [];
  const expenseRows: (typeof expenses.$inferInsert)[] = [];
  const occurrenceRows: (typeof expenseOccurrences.$inferInsert)[] = [];
  const splitRows: (typeof expenseSplits.$inferInsert)[] = [];
  for (const rule of rules) {
    const read = (field: string, value: Buffer | null) => (value === null ? null : crypto.decrypt(key, value, aad('recurring_rules', rule.id, field)));
    const title = read('title', rule.titleCipher)!;
    const payer = read('payer', rule.payerCipher);
    const base = { ledgerId, createdAt: now, updatedAt: now, version: BigInt(1) };
    const source = { sourceRuleId: rule.id, generation: 1, budgetMonth: month };
    if (rule.kind === 'income') {
      if (!rule.assetId || !rule.incomeType) throw new ConflictException('고정 수입의 계좌와 종류를 확인해 주세요.');
      const incomeId = randomUUID();
      const enc = writer('incomes', incomeId);
      const rawPaymentDate = scheduledDate(month, rule.dayOfMonth, rule.incomeMonthOffset ?? 0);
      const paymentDate = adjustBusinessDay(rawPaymentDate, (rule.holidayAdjustment as HolidayAdjustment | undefined) ?? 'none');
      const details = JSON.parse(read('income_details', rule.incomeDetailsCipher) ?? '{}') as Record<string, string>;
      const { attributionMonthRule, employment, relatedAssetId, ...facts } = details;
      const incomeType = INCOME_TYPE_CODES.find((code) => code === rule.incomeType || INCOME_TYPE_LABELS[code] === rule.incomeType) ?? 'other_receipt';
      incomeRows.push({
        ...base,
        ...source,
        id: incomeId,
        ownerMemberId: rule.ownerMemberId,
        assetId: rule.assetId,
        incomeType,
        titleCipher: enc('title', title || payer || rule.incomeType),
        payerCipher: payer ? enc('payer', payer) : null,
        paymentDate,
        attributionMonth: scheduledDate(paymentDate, 1, attributionMonthRule === 'previous' ? 1 : 0),
        status: 'pending'
      });
      const lines = items
        .filter((item) => item.ruleId === rule.id)
        .map((item) => {
          const id = randomUUID();
          const copy = (field: string, value: Buffer | null) => (value === null ? null : writer('income_items', id)(field, crypto.decrypt(key, value, aad('recurring_income_items', item.id, field))));
          return {
            id,
            ledgerId,
            incomeId,
            itemType: item.itemType,
            labelCipher: copy('label', item.labelCipher)!,
            amountCipher: copy('amount', item.amountCipher),
            taxClassCipher: copy('tax_class', item.taxClassCipher),
            templateCode: item.templateCode,
            sortOrder: item.sortOrder
          };
        });
      incomeItemRows.push(...lines);
      if (employment || relatedAssetId || Object.keys(facts).length) {
        const id = randomUUID();
        const detail = writer('income_details', id);
        incomeDetailRows.push({
          ledgerId,
          id,
          incomeId,
          relatedAssetId: relatedAssetId || null,
          employmentTypeCipher: employment ? detail('employment_type', employment) : null,
          attributedFactsCipher: detail('attributed_facts', JSON.stringify(facts)),
          detailsVersion: 1
        });
      }
      continue;
    }
    if (!rule.categoryId || !rule.expenseAmountCipher) throw new ConflictException('고정 지출의 분류와 금액을 확인해 주세요.');
    const method = await resolvePaymentMethod(tx, ledgerId, rule.cardId, rule.assetId);
    const expenseId = randomUUID(),
      occurrenceId = randomUUID(),
      splitId = randomUUID();
    const enc = writer('expenses', expenseId),
      occ = writer('expense_occurrences', occurrenceId),
      split = writer('expense_splits', splitId);
    const rawTransactionDate = scheduledDate(month, rule.dayOfMonth);
    const transactionDate = adjustBusinessDay(rawTransactionDate, (rule.holidayAdjustment as HolidayAdjustment | undefined) ?? 'none');
    const approved = Number(read('expense_amount', rule.expenseAmountCipher));
    const discount = method.kind === 'card' ? Number(read('discount_amount', rule.discountAmountCipher)) : 0;
    const payable = approved - discount;
    if (!Number.isSafeInteger(approved) || !Number.isSafeInteger(discount) || discount < 0 || payable < 0) throw new ConflictException('고정 지출의 금액과 할인을 확인해 주세요.');
    const points = method.kind === 'card' ? read('card_points', rule.cardPointsCipher) : null;
    const tax = read('expense_details', rule.expenseDetailsCipher);
    const discountPerformanceRule = method.kind === 'card' && discount > 0 ? ((rule.discountPerformanceRule as CardDiscountPerformanceRule | null) ?? null) : null;
    const perf =
      method.kind === 'card'
        ? computeRoundPerformanceAmount({
            includeInCardPerformance: method.hasPerformanceCondition && (rule.performanceIncluded ?? true),
            performanceRuleConfirmed: method.performanceRuleConfirmed,
            discountPerformanceRule,
            installmentRule: method.installmentRule,
            isInstallment: false,
            installmentNo: 1,
            installmentCount: 1,
            installmentPrincipal: payable,
            approvedAmount: approved,
            discountAmount: discount,
            payableAmount: payable
          })
        : null;
    expenseRows.push({
      ...base,
      id: expenseId,
      cardId: method.cardId,
      assetId: method.assetId,
      ownerMemberId: method.ownerMemberId,
      userMemberId: rule.userMemberId ?? rule.ownerMemberId,
      transactionDate,
      merchantCipher: enc('merchant', payer || title || '고정 지출'),
      memoCipher: payer && title && payer !== title ? enc('memo', title) : null,
      approvedAmountCipher: enc('approved_amount', String(approved)),
      discountAmountCipher: enc('discount_amount', String(discount)),
      discountPerformanceRule,
      sourceKind: 'recurring',
      conditionId: method.kind === 'card' ? method.conditionId : null,
      cardPointsCipher: null
    });
    const fundingAssetId = method.kind === 'asset' ? (rule.fundingAssetId ?? method.defaultFundingAssetId) : method.defaultFundingAssetId;
    const transfer = fundingAssetId !== method.paymentAssetId;
    occurrenceRows.push({
      ...base,
      ...source,
      id: occurrenceId,
      expenseId,
      scheduledOn: transactionDate,
      status: transfer ? 'needs_preparation' : 'pending',
      fundingAssetId,
      paymentAssetId: method.paymentAssetId,
      principalCipher: occ('principal', String(payable)),
      feeCipher: occ('fee', '0'),
      payableCipher: occ('payable', String(payable)),
      performanceState: perf?.performanceState ?? null,
      performanceAmountCipher: perf?.performanceAmount == null ? null : occ('performance_amount', String(perf.performanceAmount)),
      cardPointsCipher: points ? occ('card_points', points) : null
    });
    splitRows.push({
      id: splitId,
      ledgerId,
      occurrenceId,
      categoryId: rule.categoryId,
      grossCipher: split('gross', String(approved)),
      discountCipher: split('discount', String(discount)),
      feeCipher: split('fee', '0'),
      sortOrder: 0,
      allocationOrder: 0,
      taxFactsCipher: tax ? split('tax_facts', tax) : null,
      receivableShareCipher: split('receivable_share', '0')
    });
  }

  if (incomeRows.length) await tx.insert(incomes).values(incomeRows);
  if (incomeItemRows.length) await tx.insert(incomeItems).values(incomeItemRows);
  if (incomeDetailRows.length) await tx.insert(incomeDetails).values(incomeDetailRows);
  if (expenseRows.length) await tx.insert(expenses).values(expenseRows);
  if (occurrenceRows.length) await tx.insert(expenseOccurrences).values(occurrenceRows);
  if (splitRows.length) await tx.insert(expenseSplits).values(splitRows);
};
