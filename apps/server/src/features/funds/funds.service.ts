import { createHmac, randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { getKstDateParts, getKstYearMonth } from '@repo/domain';
import type { ExpensePaymentStatusCode } from '@repo/domain';
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, ne, or } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { aggregateBalanceReflections } from '../../infra/database/balance-reflections';
import { getCardBillingCycles } from '../../infra/database/card-billing-cycles';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assetEvents,
  assets,
  auditEvents,
  cards,
  cardIssuerBillingCycles,
  incomes,
  incomeItems,
  incomeTransitions,
  expenseOccurrences,
  expenses,
  fundAdjustmentAllocations,
  fundAdjustments,
  fundTransitions,
  installments,
  operations
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { shiftMonth } from '../ledger-months/month-date';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { cycleKey, resolveCardBilling } from '../settlement/card-billing.calculator';
import { SettlementTotalsService } from '../settlement/settlement-totals.service';

import { groupConfirmations, resolveConfirmation } from './confirmations.calculator';
import type {
  ConfirmTransactionsInput,
  FundCardBillDto,
  FundConfirmationsDto,
  FundsCardBillsResponseDto,
  FundAccountMetaDto,
  FundAdjustedAccountDto,
  FundAdjustmentResponseDto,
  FundAdjustmentSummaryDto,
  FundBalanceReflectionInput,
  FundsMonthlyResponseDto,
  FundsQueryInput,
  FundSourceAccountDto,
  FundTransactionItemDto,
  FundTransitionResponseDto,
  SaveFundAdjustmentInput,
  TransitionFundStatusInput
} from './funds.dto';

const PAYMENT_ACCOUNT_SUBTYPES = new Set(['bank_account', 'cash']);
const SOURCE_ACCOUNT_SUBTYPES = new Set(['bank_account', 'cash', 'savings']);

type DbTransaction = Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0];

const parseIntAmount = (raw: string | null | undefined): number => {
  if (!raw) return 0;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : 0;
};

const parseAdjustmentMemo = (raw: string | null): string => {
  if (!raw) return '';

  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value === 'object' && value !== null && 'memo' in value && typeof value.memo === 'string') {
      return value.memo;
    }
  } catch {
    return '';
  }

  return '';
};

const parseAdjustmentDetails = (raw: string | null): { sourceAssetId: string | null; memo: string } => {
  if (!raw) return { sourceAssetId: null, memo: '' };
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return { sourceAssetId: null, memo: '' };
    return {
      sourceAssetId: 'sourceAssetId' in value && typeof value.sourceAssetId === 'string' ? value.sourceAssetId : null,
      memo: 'memo' in value && typeof value.memo === 'string' ? value.memo : ''
    };
  } catch {
    return { sourceAssetId: null, memo: '' };
  }
};

@Injectable()
export class FundsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService,
    private readonly settlementTotals: SettlementTotalsService
  ) {}

  async getFunds(auth: AuthenticatedRequest['authenticated'], ledgerId: string, query: FundsQueryInput, secret: string): Promise<FundsMonthlyResponseDto> {
    const { key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const kstNow = getKstYearMonth();
      const year = query.year ?? kstNow.year;
      const month = query.month ?? kstNow.month;
      const targetMonthDate = `${year}-${String(month).padStart(2, '0')}-01`;

      const decrypt = (cipher: Buffer | null | undefined, table: string, rowId: string, field: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`) : null;

      const [occurrenceJoinRows, cardRows, assetRows, adjustmentRows, allocationRows] = await Promise.all([
        this.db.orm
          .select({ occurrence: expenseOccurrences, expense: expenses })
          .from(expenseOccurrences)
          .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
          .where(
            and(
              eq(expenseOccurrences.ledgerId, ledgerId),
              isNull(expenseOccurrences.deletedAt),
              isNull(expenses.deletedAt),
              or(
                and(inArray(expenseOccurrences.status, ['needs_preparation', 'pending']), lte(expenseOccurrences.budgetMonth, targetMonthDate)),
                and(eq(expenseOccurrences.status, 'paid'), eq(expenseOccurrences.budgetMonth, targetMonthDate))
              )
            )
          )
          .orderBy(desc(expenseOccurrences.budgetMonth), desc(expenses.transactionDate), desc(expenseOccurrences.createdAt)),
        this.db.orm
          .select()
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted')))
          .orderBy(asc(cards.sortOrder), asc(cards.createdAt)),
        this.db.orm
          .select({
            id: assets.id,
            nameCipher: assets.nameCipher,
            kind: assets.kind,
            subtype: assets.subtype,
            currency: assets.currency,
            valuationMode: assets.valuationMode,
            balanceCipher: assets.balanceCipher,
            status: assets.status,
            version: assets.version
          })
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false)))
          .orderBy(asc(assets.sortOrder), asc(assets.createdAt)),
        this.db.orm.select().from(fundAdjustments).where(eq(fundAdjustments.ledgerId, ledgerId)),
        this.db.orm.select().from(fundAdjustmentAllocations).where(eq(fundAdjustmentAllocations.ledgerId, ledgerId))
      ]);

      const paymentAssetIds = Array.from(
        new Set([
          ...assetRows.filter((asset) => PAYMENT_ACCOUNT_SUBTYPES.has(asset.subtype)).map((asset) => asset.id),
          ...cardRows.map((card) => card.paymentAssetId),
          ...occurrenceJoinRows.map(({ occurrence }) => occurrence.paymentAssetId)
        ])
      );
      const latestAdjustmentEvents = paymentAssetIds.length
        ? await this.db.orm
            .select({ id: auditEvents.id, entityId: auditEvents.entityId, afterCipher: auditEvents.afterCipher })
            .from(auditEvents)
            .where(and(eq(auditEvents.ledgerId, ledgerId), eq(auditEvents.entityType, 'fund_adjustment'), eq(auditEvents.action, 'adjusted'), inArray(auditEvents.entityId, paymentAssetIds)))
            .orderBy(auditEvents.entityId, desc(auditEvents.occurredAt))
        : [];
      const adjustmentMemoByAssetId = new Map<string, string>();
      const adjustmentMemoByPair = new Map<string, string>();
      for (const event of latestAdjustmentEvents) {
        const details = parseAdjustmentDetails(decrypt(event.afterCipher, 'audit_events', event.id, 'after'));
        if (!adjustmentMemoByAssetId.has(event.entityId)) adjustmentMemoByAssetId.set(event.entityId, details.memo);
        const pairKey = `${event.entityId}:${details.sourceAssetId ?? ''}`;
        if (!adjustmentMemoByPair.has(pairKey)) adjustmentMemoByPair.set(pairKey, details.memo);
      }

      const expenseIds = Array.from(new Set(occurrenceJoinRows.map((row) => row.expense.id)));
      const installmentRows = expenseIds.length
        ? await this.db.orm
            .select({ expenseId: installments.expenseId, totalCount: installments.totalCount })
            .from(installments)
            .where(and(eq(installments.ledgerId, ledgerId), inArray(installments.expenseId, expenseIds)))
        : [];
      const installmentByExpenseId = new Map(installmentRows.map((row) => [row.expenseId, row]));

      const cardById = new Map<string, { displayName: string; paymentAssetId: string; fundingAssetId: string; status: string }>();
      for (const card of cardRows) {
        const displayName = decrypt(card.displayNameCipher, 'cards', card.id, 'display_name') ?? '카드';
        cardById.set(card.id, {
          displayName,
          paymentAssetId: card.paymentAssetId,
          fundingAssetId: card.fundingAssetId,
          status: card.status
        });
      }

      const assetNameById = new Map<string, string>();
      for (const asset of assetRows) {
        assetNameById.set(asset.id, decrypt(asset.nameCipher, 'assets', asset.id, 'name') ?? '자산');
      }

      const adjustmentAssetById = new Map<string, string>();
      const adjustmentSourceById = new Map<string, string | null>();
      const netAdjustmentByAssetId = new Map<string, number>();
      const netAdjustmentByPair = new Map<string, number>();
      for (const adj of adjustmentRows) {
        adjustmentAssetById.set(adj.id, adj.assetId);
        adjustmentSourceById.set(adj.id, adj.sourceAssetId);
        const amount = parseIntAmount(decrypt(adj.amountCipher, 'fund_adjustments', adj.id, 'amount'));
        netAdjustmentByAssetId.set(adj.assetId, (netAdjustmentByAssetId.get(adj.assetId) ?? 0) + amount);
        const pairKey = `${adj.assetId}:${adj.sourceAssetId ?? ''}`;
        netAdjustmentByPair.set(pairKey, (netAdjustmentByPair.get(pairKey) ?? 0) + amount);
      }
      for (const alloc of allocationRows) {
        const assetId = adjustmentAssetById.get(alloc.adjustmentId);
        if (!assetId) continue;
        const sourceAssetId = adjustmentSourceById.get(alloc.adjustmentId) ?? null;
        const amount = parseIntAmount(decrypt(alloc.amountCipher, 'fund_adjustment_allocations', alloc.id, 'amount'));
        netAdjustmentByAssetId.set(assetId, (netAdjustmentByAssetId.get(assetId) ?? 0) - amount);
        const pairKey = `${assetId}:${sourceAssetId ?? ''}`;
        netAdjustmentByPair.set(pairKey, (netAdjustmentByPair.get(pairKey) ?? 0) - amount);
      }
      const adjustments: FundAdjustmentSummaryDto[] = Array.from(netAdjustmentByPair, ([pairKey, amount]) => {
        const separatorIndex = pairKey.indexOf(':');
        const assetId = pairKey.slice(0, separatorIndex);
        const sourceAssetId = pairKey.slice(separatorIndex + 1) || null;
        return { assetId, sourceAssetId, amount: String(amount), memo: adjustmentMemoByPair.get(pairKey) ?? '' };
      }).filter((adjustment) => Number(adjustment.amount) !== 0);

      const referencedPaymentAssetIds = new Set<string>();
      const items: FundTransactionItemDto[] = occurrenceJoinRows.map(({ occurrence, expense }) => {
        referencedPaymentAssetIds.add(occurrence.paymentAssetId);

        const cardInfo = expense.cardId ? cardById.get(expense.cardId) : undefined;
        const paymentMethod = expense.cardId ? (cardInfo?.displayName ?? assetNameById.get(occurrence.paymentAssetId) ?? '카드') : (assetNameById.get(occurrence.paymentAssetId) ?? '계좌');
        const inst = installmentByExpenseId.get(expense.id);
        const installmentLabel = occurrence.installmentNo !== null && inst ? `${occurrence.installmentNo}/${inst.totalCount}회차` : undefined;
        const fundingAssetId = expense.cardId ? (occurrence.fundingAssetId ?? cardInfo?.fundingAssetId ?? null) : (occurrence.fundingAssetId ?? null);

        return {
          id: occurrence.id,
          expenseId: expense.id,
          version: occurrence.version.toString(),
          yearMonth: `${occurrence.budgetMonth.slice(0, 4)}.${occurrence.budgetMonth.slice(5, 7)}`,
          dateLabel: `${expense.transactionDate.slice(5, 7)}.${expense.transactionDate.slice(8, 10)}`,
          transactionDate: expense.transactionDate,
          merchant: decrypt(expense.merchantCipher, 'expenses', expense.id, 'merchant') ?? '지출',
          ...(installmentLabel ? { installmentLabel } : {}),
          memo: decrypt(expense.memoCipher, 'expenses', expense.id, 'memo') ?? '',
          paymentMethod,
          cardId: expense.cardId,
          paymentAssetId: occurrence.paymentAssetId,
          fundingAssetId,
          amount: decrypt(occurrence.payableCipher, 'expense_occurrences', occurrence.id, 'payable') ?? '0',
          status: occurrence.status as ExpensePaymentStatusCode
        };
      });

      const accounts: FundAccountMetaDto[] = [];
      const sourceAccounts: FundSourceAccountDto[] = [];

      for (const asset of assetRows) {
        const name = assetNameById.get(asset.id) ?? '자산';
        const isCash = asset.subtype === 'cash';
        const balance = decrypt(asset.balanceCipher, 'assets', asset.id, 'balance') ?? '0';
        const version = asset.version.toString();

        if (PAYMENT_ACCOUNT_SUBTYPES.has(asset.subtype) || referencedPaymentAssetIds.has(asset.id)) {
          accounts.push({
            id: asset.id,
            name,
            isCash,
            balance,
            version,
            adjustment: String(netAdjustmentByAssetId.get(asset.id) ?? 0),
            adjustmentMemo: adjustmentMemoByAssetId.get(asset.id) ?? ''
          });
        }

        if (SOURCE_ACCOUNT_SUBTYPES.has(asset.subtype) && asset.valuationMode === 'manual' && (asset.currency === null || asset.currency === 'KRW')) {
          sourceAccounts.push({
            id: asset.id,
            name,
            kind: asset.kind,
            subtype: asset.subtype,
            isCash,
            balance,
            version
          });
        }
      }

      const methodOptionSet = new Set<string>();
      for (const card of cardRows) {
        if (card.status === 'active') {
          const info = cardById.get(card.id);
          if (info) methodOptionSet.add(info.displayName);
        }
      }
      for (const asset of assetRows) {
        if (asset.status === 'active' && PAYMENT_ACCOUNT_SUBTYPES.has(asset.subtype)) {
          const name = assetNameById.get(asset.id);
          if (name) methodOptionSet.add(name);
        }
      }
      for (const item of items) {
        methodOptionSet.add(item.paymentMethod);
      }

      return {
        year,
        month,
        items,
        accounts,
        sourceAccounts,
        adjustments,
        paymentMethodOptions: Array.from(methodOptionSet)
      };
    } finally {
      key.fill(0);
    }
  }

  async saveAdjustment(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: SaveFundAdjustmentInput, secret: string): Promise<FundAdjustmentResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const nextAmount = BigInt(input.amount);
      const now = new Date();
      const decrypt = (cipher: Buffer | null | undefined, table: string, rowId: string, field: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`) : null;
      const enc = (table: string, rowId: string, field: string, value: string | null) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      await this.db.orm.transaction(async (tx) => {
        const [asset] = await tx
          .select({ id: assets.id })
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, input.assetId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false)))
          .limit(1);

        if (!asset) {
          throw new NotFoundException('결제 계좌를 찾을 수 없습니다.');
        }

        if (input.sourceAssetId) {
          const [sourceAsset] = await tx
            .select({ id: assets.id })
            .from(assets)
            .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, input.sourceAssetId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false)))
            .limit(1);
          if (!sourceAsset) throw new NotFoundException('송금 계좌를 찾을 수 없습니다.');
        }

        const sourceAssetId = input.sourceAssetId ?? null;
        const currentAdjustment = await this.computeAssetNetAdjustment(tx, key, nameVersion, ledgerId, input.assetId, sourceAssetId);
        const delta = nextAmount - BigInt(currentAdjustment);
        const latestAdjustmentEvents = await tx
          .select({ id: auditEvents.id, afterCipher: auditEvents.afterCipher })
          .from(auditEvents)
          .where(and(eq(auditEvents.ledgerId, ledgerId), eq(auditEvents.entityType, 'fund_adjustment'), eq(auditEvents.entityId, input.assetId), eq(auditEvents.action, 'adjusted')))
          .orderBy(desc(auditEvents.occurredAt));
        const latestAdjustmentEvent = latestAdjustmentEvents.find((event) => {
          const details = parseAdjustmentDetails(decrypt(event.afterCipher, 'audit_events', event.id, 'after'));
          return details.sourceAssetId === sourceAssetId;
        });
        const currentMemo = latestAdjustmentEvent ? parseAdjustmentMemo(decrypt(latestAdjustmentEvent.afterCipher, 'audit_events', latestAdjustmentEvent.id, 'after')) : '';
        const nextMemo = input.memo?.trim() ?? currentMemo;

        if (delta !== BigInt(0) || nextMemo !== currentMemo) {
          const operationId = await this.createOperation(tx, key, ledgerId, access.memberId, 'fund_adjustment_save', input, now);
          if (delta !== BigInt(0)) {
            const adjustmentId = randomUUID();
            await tx.insert(fundAdjustments).values({
              id: adjustmentId,
              ledgerId,
              operationId,
              assetId: input.assetId,
              sourceAssetId,
              occurrenceId: null,
              transitionId: null,
              amountCipher: enc('fund_adjustments', adjustmentId, 'amount', delta.toString())!,
              reversesId: null,
              createdAt: now
            });
          }

          const auditId = randomUUID();
          await tx.insert(auditEvents).values({
            id: auditId,
            ledgerId,
            actorMemberId: access.memberId,
            operationId,
            entityType: 'fund_adjustment',
            entityId: input.assetId,
            action: 'adjusted',
            beforeCipher: enc('audit_events', auditId, 'before', JSON.stringify({ adjustment: String(currentAdjustment) })),
            afterCipher: enc('audit_events', auditId, 'after', JSON.stringify({ adjustment: nextAmount.toString(), sourceAssetId, memo: nextMemo })),
            occurredAt: now,
            actorKind: 'member'
          });
        }
      });

      return { ok: true, assetId: input.assetId, sourceAssetId: input.sourceAssetId ?? null, adjustment: nextAmount.toString() };
    } finally {
      key.fill(0);
    }
  }

  /** 선택한 월에 출금되는 신용카드별 결제대금과 포함 거래를 조회한다. */
  async getCardBills(auth: AuthenticatedRequest['authenticated'], ledgerId: string, query: FundsQueryInput, secret: string): Promise<FundsCardBillsResponseDto> {
    const { key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const kstNow = getKstYearMonth();
      const year = query.year ?? kstNow.year;
      const month = query.month ?? kstNow.month;
      const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
      const startMonth = shiftMonth(year, month, -3);
      const endMonth = shiftMonth(year, month, 1);
      const windowStart = `${startMonth.year}-${String(startMonth.month).padStart(2, '0')}-01`;
      const windowEnd = `${endMonth.year}-${String(endMonth.month).padStart(2, '0')}-01`;

      const decrypt = (cipher: Buffer | null | undefined, table: string, rowId: string, field: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`) : null;

      const [cardRows, cycles, rows] = await Promise.all([
        this.db.orm
          .select({ id: cards.id, day: cards.paymentDay, name: cards.displayNameCipher, issuer: cards.issuerCipher, ownerMemberId: cards.ownerMemberId })
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), eq(cards.cardType, 'credit'), ne(cards.status, 'deleted'))),
        getCardBillingCycles(this.db),
        this.db.orm
          .select({
            id: expenseOccurrences.id,
            status: expenseOccurrences.status,
            scheduledOn: expenseOccurrences.scheduledOn,
            amount: expenseOccurrences.payableCipher,
            installmentNo: expenseOccurrences.installmentNo,
            budgetMonth: expenseOccurrences.budgetMonth,
            transactionDate: expenses.transactionDate,
            expenseId: expenses.id,
            userMemberId: expenses.userMemberId,
            merchant: expenses.merchantCipher,
            cardId: expenses.cardId
          })
          .from(expenseOccurrences)
          .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
          .where(
            and(
              eq(expenseOccurrences.ledgerId, ledgerId),
              isNull(expenseOccurrences.deletedAt),
              isNull(expenses.deletedAt),
              isNotNull(expenses.cardId),
              gte(expenseOccurrences.budgetMonth, windowStart),
              lte(expenseOccurrences.budgetMonth, windowEnd)
            )
          )
      ]);

      const byCycle = new Map(cycles.map((c) => [cycleKey(c.issuer, c.paymentDay), c]));
      const byCard = new Map(
        cardRows.map((c) => [
          c.id,
          {
            name: decrypt(c.name, 'cards', c.id, 'display_name') ?? '카드',
            day: c.day,
            ownerMemberId: c.ownerMemberId,
            cycle: byCycle.get(cycleKey(decrypt(c.issuer, 'cards', c.id, 'issuer') ?? '', c.day ?? 0))
          }
        ])
      );

      const billsByKey = new Map<string, FundCardBillDto>();
      for (const row of rows) {
        if (!row.cardId) continue;
        const card = byCard.get(row.cardId);
        if (!card) continue;
        const bill = card.day ? resolveCardBilling(row, card.day, card.cycle) : undefined;
        const withdrawalDate = bill ? bill.withdrawalIso : (row.scheduledOn ?? row.transactionDate);
        if (!withdrawalDate.startsWith(`${monthPrefix}-`)) continue;

        const amount = Number(decrypt(row.amount, 'expense_occurrences', row.id, 'payable') ?? '0') || 0;
        if (amount <= 0) continue;

        const billKey = `${withdrawalDate}:${row.cardId}`;
        const existing = billsByKey.get(billKey) ?? {
          cardId: row.cardId,
          cardName: card.name,
          ownerMemberId: card.ownerMemberId,
          withdrawalDate,
          usagePeriod: bill?.usagePeriod ?? '',
          totalAmount: 0,
          paidCount: 0,
          pendingCount: 0,
          items: []
        };
        const status = row.status as 'needs_preparation' | 'pending' | 'paid';
        existing.totalAmount += amount;
        if (status === 'paid') existing.paidCount += 1;
        else existing.pendingCount += 1;
        existing.items.push({
          id: row.id,
          merchant: decrypt(row.merchant, 'expenses', row.expenseId, 'merchant') ?? '지출',
          transactionDate: row.transactionDate,
          amount,
          status,
          installmentNo: row.installmentNo,
          userMemberId: row.userMemberId
        });
        billsByKey.set(billKey, existing);
      }

      const bills = Array.from(billsByKey.values())
        .map((bill) => ({
          ...bill,
          items: bill.items.sort((a, b) => b.transactionDate.localeCompare(a.transactionDate))
        }))
        .sort((a, b) => a.withdrawalDate.localeCompare(b.withdrawalDate) || b.totalAmount - a.totalAmount);

      return { year, month, bills };
    } finally {
      key.fill(0);
    }
  }

  /** 조회와 완료 시 같은 예정일·청구 기준으로 확인 대상을 계산한다. */
  private async loadConfirmations(ledgerId: string, key: Buffer, nameVersion: number, tx?: DbTransaction) {
    const db = tx ?? this.db.orm;
    const today = getKstDateParts().iso;
    const decrypt = (cipher: Buffer, table: string, id: string, field: string) => this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${id}:${field}:${nameVersion}`);
    const [deposits, charges] = await Promise.all([
      db
        .select({
          id: incomes.id,
          version: incomes.version,
          accountId: incomes.assetId,
          date: incomes.paymentDate,
          title: incomes.titleCipher,
          itemId: incomeItems.id,
          type: incomeItems.itemType,
          amount: incomeItems.amountCipher
        })
        .from(incomes)
        .innerJoin(incomeItems, and(eq(incomeItems.ledgerId, incomes.ledgerId), eq(incomeItems.incomeId, incomes.id)))
        .where(and(eq(incomes.ledgerId, ledgerId), eq(incomes.status, 'pending'), isNull(incomes.deletedAt), lt(incomes.paymentDate, today))),
      db
        .select({
          id: expenseOccurrences.id,
          version: expenseOccurrences.version,
          accountId: expenseOccurrences.paymentAssetId,
          status: expenseOccurrences.status,
          scheduledOn: expenseOccurrences.scheduledOn,
          amount: expenseOccurrences.payableCipher,
          installmentNo: expenseOccurrences.installmentNo,
          budgetMonth: expenseOccurrences.budgetMonth,
          transactionDate: expenses.transactionDate,
          expenseId: expenses.id,
          userMemberId: expenses.userMemberId,
          merchant: expenses.merchantCipher,
          description: expenses.descriptionCipher,
          memo: expenses.memoCipher,
          cardId: expenses.cardId
        })
        .from(expenseOccurrences)
        .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
        .where(
          and(
            eq(expenseOccurrences.ledgerId, ledgerId),
            isNull(expenseOccurrences.deletedAt),
            isNull(expenses.deletedAt),
            inArray(expenseOccurrences.status, ['pending', 'needs_preparation']),
            lt(expenses.transactionDate, today)
          )
        )
    ]);
    const net = new Map<string, bigint>();
    for (const row of deposits) {
      const amount = row.amount ? BigInt(decrypt(row.amount, 'income_items', row.itemId, 'amount')) : BigInt(0);
      net.set(row.id, (net.get(row.id) ?? BigInt(0)) + (row.type === 'payment' ? amount : -amount));
    }
    const entries: Parameters<typeof groupConfirmations>[0] = [];
    for (const row of deposits) {
      if (!net.has(row.id) || !row.date) continue;
      entries.push({
        id: row.id,
        version: String(row.version),
        kind: 'income',
        status: 'pending',
        accountId: row.accountId,
        date: row.date,
        title: decrypt(row.title, 'incomes', row.id, 'title'),
        amount: String(net.get(row.id))
      });
      net.delete(row.id);
    }
    const cardIds = [...new Set(charges.flatMap((row) => (row.cardId ? [row.cardId] : [])))];
    const [cardRows, cycles] = cardIds.length
      ? await Promise.all([
          db
            .select({ id: cards.id, day: cards.paymentDay, name: cards.displayNameCipher, issuer: cards.issuerCipher, ownerMemberId: cards.ownerMemberId })
            .from(cards)
            .where(and(eq(cards.ledgerId, ledgerId), inArray(cards.id, cardIds), eq(cards.cardType, 'credit'))),
          tx ? tx.select().from(cardIssuerBillingCycles) : getCardBillingCycles(this.db)
        ])
      : [[], []];
    const byCycle = new Map(cycles.map((c) => [cycleKey(c.issuer, c.paymentDay), c]));
    const byCard = new Map(
      cardRows.map((c) => [
        c.id,
        { name: decrypt(c.name, 'cards', c.id, 'display_name'), day: c.day, ownerMemberId: c.ownerMemberId, cycle: byCycle.get(cycleKey(decrypt(c.issuer, 'cards', c.id, 'issuer'), c.day ?? 0)) }
      ])
    );
    for (const row of charges) {
      const card = row.cardId ? byCard.get(row.cardId) : undefined;
      const bill = card?.day ? resolveCardBilling(row, card.day, card.cycle) : undefined;
      const date = bill ? bill.withdrawalMonth.slice(0, 5) + bill.withdrawalDate.replace('.', '-') : (row.scheduledOn ?? row.transactionDate);
      if (date >= today) continue;
      const merchant = decrypt(row.merchant, 'expenses', row.expenseId, 'merchant');
      const description = row.description ? decrypt(row.description, 'expenses', row.expenseId, 'description').trim() : '';
      const memoText = row.memo ? decrypt(row.memo, 'expenses', row.expenseId, 'memo').trim() : '';
      const memo = [description, memoText].filter(Boolean).join(' · ');
      entries.push({
        id: row.id,
        version: String(row.version),
        kind: 'expense',
        status: row.status,
        accountId: row.accountId,
        date,
        cardId: card ? (row.cardId ?? undefined) : undefined,
        ownerMemberId: card ? card.ownerMemberId : undefined,
        title: card ? card.name + ' 결제대금' : merchant,
        detailTitle: merchant,
        transactionDate: row.transactionDate,
        installmentNo: row.installmentNo,
        memo: memo || null,
        userMemberId: row.userMemberId,
        amount: decrypt(row.amount, 'expense_occurrences', row.id, 'payable')
      });
    }
    return groupConfirmations(entries, today, key);
  }

  /** 미확인 거래와 잔액 반영이 가능한 계좌만 반환한다. */
  async getConfirmations(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string): Promise<FundConfirmationsDto> {
    const { key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const items = (await this.loadConfirmations(ledgerId, key, nameVersion)).map((group) => group.item);
      const ids = [...new Set(items.map((item) => item.accountId))];
      const rows = ids.length
        ? await this.db.orm
            .select({ id: assets.id, name: assets.nameCipher, kind: assets.kind, subtype: assets.subtype, balance: assets.balanceCipher, version: assets.version })
            .from(assets)
            .where(
              and(
                eq(assets.ledgerId, ledgerId),
                inArray(assets.id, ids),
                ne(assets.status, 'deleted'),
                eq(assets.isPrivate, false),
                eq(assets.valuationMode, 'manual'),
                inArray(assets.subtype, [...SOURCE_ACCOUNT_SUBTYPES]),
                or(isNull(assets.currency), eq(assets.currency, 'KRW'))
              )
            )
        : [];
      return {
        items,
        accounts: rows.map((a) => ({
          ...a,
          isCash: a.subtype === 'cash',
          version: String(a.version),
          name: this.crypto.decrypt(key, a.name, `ledger:${ledgerId}:assets:${a.id}:name:${nameVersion}`),
          balance: a.balance ? this.crypto.decrypt(key, a.balance, `ledger:${ledgerId}:assets:${a.id}:balance:${nameVersion}`) : '0'
        }))
      };
    } finally {
      key.fill(0);
    }
  }

  async transitionStatus(
    auth: AuthenticatedRequest['authenticated'],
    ledgerId: string,
    request: TransitionFundStatusInput | ConfirmTransactionsInput,
    secret: string
  ): Promise<FundTransitionResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const now = new Date();
      const enc = (table: string, rowId: string, field: string, value: string | null) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      const result = await this.db.orm.transaction(async (tx) => {
        const { input, deposits } = 'tokens' in request ? resolveConfirmation(await this.loadConfirmations(ledgerId, key, nameVersion, tx), request) : { input: request, deposits: [] };
        const requestedIds = input.items.map((item) => item.occurrenceId);
        const uniqueIds = Array.from(new Set(requestedIds));
        if (uniqueIds.length !== requestedIds.length) {
          throw new BadRequestException('중복된 거래가 포함되어 있습니다.');
        }

        const joinRows = await tx
          .select({ occurrence: expenseOccurrences, expense: expenses })
          .from(expenseOccurrences)
          .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
          .where(and(eq(expenseOccurrences.ledgerId, ledgerId), inArray(expenseOccurrences.id, uniqueIds), isNull(expenseOccurrences.deletedAt), isNull(expenses.deletedAt)));

        const rowById = new Map(joinRows.map((row) => [row.occurrence.id, row]));
        for (const reqItem of input.items) {
          const found = rowById.get(reqItem.occurrenceId);
          if (!found) {
            throw new NotFoundException('선택한 지출 내역을 찾을 수 없습니다.');
          }
          if (found.occurrence.version.toString() !== reqItem.version) {
            throw new ConflictException('다른 곳에서 지출 내역이 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
          }
        }

        const changedRows = input.items.map((reqItem) => rowById.get(reqItem.occurrenceId)!).filter((row) => row.occurrence.status !== input.targetStatus);
        if (input.targetStatus === 'paid') {
          const todayIso = getKstDateParts(now).iso;
          if (changedRows.some((row) => row.expense.transactionDate > todayIso)) {
            throw new BadRequestException('미래 거래일은 납부 완료로 변경할 수 없습니다.');
          }
        }
        const reflections = input.balanceReflections ?? [];
        const adjustmentReflections = input.adjustmentReflections ?? [];

        if (changedRows.length !== input.items.length && (reflections.length || adjustmentReflections.length)) {
          throw new ConflictException('이미 변경된 거래가 있어요. 다시 불러온 뒤 확인해 주세요.');
        }
        if (changedRows.length === 0 && !deposits.length) {
          return { updatedIds: [] as string[], adjustedAccounts: [] as FundAdjustedAccountDto[] };
        }

        const operationId = await this.createOperation(tx, key, ledgerId, access.memberId, 'fund_status_transition', request, now);
        const cardIds = Array.from(new Set(changedRows.map((row) => row.expense.cardId).filter((id): id is string => Boolean(id))));

        const cardRows = cardIds.length
          ? await tx
              .select()
              .from(cards)
              .where(and(eq(cards.ledgerId, ledgerId), inArray(cards.id, cardIds)))
          : [];

        const cardById = new Map(cardRows.map((card) => [card.id, card]));

        const updatedIds: string[] = [];
        const affectedMonths = new Set<string>();

        for (const { occurrence, expense } of changedRows) {
          const nextVersion = occurrence.version + BigInt(1);
          const [updated] = await tx
            .update(expenseOccurrences)
            .set({
              status: input.targetStatus,
              version: nextVersion,
              updatedAt: now
            })
            .where(and(eq(expenseOccurrences.ledgerId, ledgerId), eq(expenseOccurrences.id, occurrence.id), eq(expenseOccurrences.version, occurrence.version), isNull(expenseOccurrences.deletedAt)))
            .returning({ id: expenseOccurrences.id });

          if (!updated) {
            throw new ConflictException('다른 곳에서 지출 내역이 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
          }

          const card = expense.cardId ? cardById.get(expense.cardId) : undefined;
          const fundingAssetId = expense.cardId ? (occurrence.fundingAssetId ?? card?.fundingAssetId ?? null) : (occurrence.fundingAssetId ?? null);
          const payable = this.crypto.decrypt(key, occurrence.payableCipher, `ledger:${ledgerId}:expense_occurrences:${occurrence.id}:payable:${nameVersion}`) ?? '0';

          // 회차 버전 갱신에 성공한 요청만 직전 전환을 되돌릴 수 있다.
          const reversing = occurrence.status === 'paid' || input.targetStatus === 'needs_preparation';
          const [previous] = reversing
            ? await tx
                .select({ id: fundTransitions.id, toStatus: fundTransitions.toStatus })
                .from(fundTransitions)
                .where(and(eq(fundTransitions.ledgerId, ledgerId), eq(fundTransitions.occurrenceId, occurrence.id)))
                .orderBy(desc(fundTransitions.createdAt))
                .limit(1)
            : [];
          const transitionId = randomUUID();
          await tx.insert(fundTransitions).values({
            id: transitionId,
            ledgerId,
            operationId,
            occurrenceId: occurrence.id,
            fromStatus: occurrence.status,
            toStatus: input.targetStatus,
            appliedAmountCipher: enc('fund_transitions', transitionId, 'applied_amount', payable)!,
            sourceAssetId: fundingAssetId,
            paymentAssetId: occurrence.paymentAssetId,
            reversesId: previous?.toStatus === occurrence.status ? previous.id : null,
            createdAt: now
          });

          updatedIds.push(occurrence.id);
          affectedMonths.add(occurrence.budgetMonth);
        }

        const incomeMonths = new Set<string>();
        for (const deposit of deposits) {
          const [updated] = await tx
            .update(incomes)
            .set({ status: 'received', updatedAt: now, version: BigInt(deposit.version) + BigInt(1) })
            .where(and(eq(incomes.ledgerId, ledgerId), eq(incomes.id, deposit.id), eq(incomes.version, BigInt(deposit.version)), eq(incomes.status, 'pending'), isNull(incomes.deletedAt)))
            .returning({ month: incomes.budgetMonth });
          if (!updated) throw new ConflictException('수입 내역이 변경되었어요. 다시 확인해 주세요.');
          await tx.insert(incomeTransitions).values({ id: randomUUID(), ledgerId, incomeId: deposit.id, operationId, fromStatus: 'pending', toStatus: 'received', createdAt: now });
          incomeMonths.add(updated.month);
        }
        if (incomeMonths.size) await this.settlementTotals.markIncomeMonthsDirty(tx, ledgerId, [...incomeMonths]);
        for (const adjRef of adjustmentReflections) {
          const delta = BigInt(adjRef.delta);
          if (delta === BigInt(0)) continue;

          const [asset] = await tx
            .select({ id: assets.id })
            .from(assets)
            .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, adjRef.assetId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false)))
            .limit(1);
          if (!asset) throw new NotFoundException('조정 금액을 반영할 계좌를 찾을 수 없습니다.');

          if (adjRef.sourceAssetId) {
            const [sourceAsset] = await tx
              .select({ id: assets.id })
              .from(assets)
              .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, adjRef.sourceAssetId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false)))
              .limit(1);
            if (!sourceAsset) throw new NotFoundException('반환 계좌를 찾을 수 없습니다.');
            if (sourceAsset.id === asset.id) throw new BadRequestException('반환 계좌와 결제 계좌는 달라야 합니다.');
          }

          const adjId = randomUUID();
          await tx.insert(fundAdjustments).values({
            id: adjId,
            ledgerId,
            operationId,
            assetId: asset.id,
            sourceAssetId: adjRef.sourceAssetId ?? null,
            occurrenceId: null,
            transitionId: null,
            amountCipher: enc('fund_adjustments', adjId, 'amount', delta.toString())!,
            reversesId: null,
            createdAt: now
          });
        }

        const adjustedAccounts = await this.applyBalanceReflections(tx, key, nameVersion, ledgerId, access.memberId, access.role, reflections, operationId, now);

        if (updatedIds.length > 0) {
          const auditId = randomUUID();
          await tx.insert(auditEvents).values({
            id: auditId,
            ledgerId,
            actorMemberId: access.memberId,
            operationId,
            entityType: 'fund_transition',
            entityId: updatedIds[0]!,
            action: 'transitioned',
            beforeCipher: null,
            afterCipher: enc('audit_events', auditId, 'after', JSON.stringify({ targetStatus: input.targetStatus, count: updatedIds.length, occurrenceIds: updatedIds })),
            occurredAt: now,
            actorKind: 'member'
          });
        }

        if (affectedMonths.size > 0) {
          await this.settlementTotals.markExpenseMonthsDirty(tx, ledgerId, Array.from(affectedMonths));
        }

        return { updatedIds: [...updatedIds, ...deposits.map((row) => row.id)], adjustedAccounts };
      });

      return { ok: true, ...result };
    } finally {
      key.fill(0);
    }
  }

  private async computeAssetNetAdjustment(tx: DbTransaction, key: Buffer, nameVersion: number, ledgerId: string, assetId: string, sourceAssetId: string | null): Promise<number> {
    const assetAdjRows = await tx
      .select()
      .from(fundAdjustments)
      .where(
        and(
          eq(fundAdjustments.ledgerId, ledgerId),
          eq(fundAdjustments.assetId, assetId),
          sourceAssetId === null ? isNull(fundAdjustments.sourceAssetId) : eq(fundAdjustments.sourceAssetId, sourceAssetId)
        )
      );

    if (assetAdjRows.length === 0) return 0;

    const adjIds = assetAdjRows.map((row) => row.id);
    const allocRows = await tx
      .select()
      .from(fundAdjustmentAllocations)
      .where(and(eq(fundAdjustmentAllocations.ledgerId, ledgerId), inArray(fundAdjustmentAllocations.adjustmentId, adjIds)));

    let total = 0;
    for (const adj of assetAdjRows) {
      total += parseIntAmount(this.crypto.decrypt(key, adj.amountCipher, `ledger:${ledgerId}:fund_adjustments:${adj.id}:amount:${nameVersion}`));
    }
    for (const alloc of allocRows) {
      total -= parseIntAmount(this.crypto.decrypt(key, alloc.amountCipher, `ledger:${ledgerId}:fund_adjustment_allocations:${alloc.id}:amount:${nameVersion}`));
    }
    return total;
  }

  private async createOperation(tx: DbTransaction, key: Buffer, ledgerId: string, actorMemberId: string, operationType: string, payload: unknown, now: Date): Promise<string> {
    const operationId = randomUUID();
    const requestHash = createHmac('sha256', key).update(JSON.stringify(payload)).digest();
    await tx.insert(operations).values({
      id: operationId,
      ledgerId,
      actorMemberId,
      operationType,
      idempotencyKey: randomUUID(),
      requestHash,
      requestHashKeyVersion: 1,
      createdAt: now,
      completedAt: now,
      resultExpiresAt: new Date(now.getTime() + 7 * 86400000)
    });
    return operationId;
  }

  private async applyBalanceReflections(
    tx: DbTransaction,
    key: Buffer,
    nameVersion: number,
    ledgerId: string,
    actorMemberId: string,
    actorRole: string | null,
    reflections: readonly FundBalanceReflectionInput[],
    operationId: string,
    now: Date
  ): Promise<FundAdjustedAccountDto[]> {
    if (!reflections.length) return [];

    const adjusted: FundAdjustedAccountDto[] = [];
    for (const { accountId, accountVersion, netDelta } of aggregateBalanceReflections(reflections)) {
      const [asset] = await tx
        .select()
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, accountId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false)))
        .limit(1);

      if (!asset || !SOURCE_ACCOUNT_SUBTYPES.has(asset.subtype) || asset.valuationMode !== 'manual' || (asset.currency && asset.currency !== 'KRW')) {
        throw new BadRequestException('선택한 계좌의 잔액을 반영할 수 없습니다.');
      }
      if (accountVersion !== asset.version) {
        throw new ConflictException('계좌 잔액이 다른 곳에서 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
      }

      const previousBalance = asset.balanceCipher ? this.crypto.decrypt(key, asset.balanceCipher, `ledger:${ledgerId}:assets:${asset.id}:balance:${nameVersion}`) : '0';
      const nextBalance = BigInt(previousBalance ?? '0') + netDelta;

      const [updatedAsset] = await tx
        .update(assets)
        .set({
          balanceCipher: this.crypto.encrypt(key, nextBalance.toString(), `ledger:${ledgerId}:assets:${asset.id}:balance:${nameVersion}`, nameVersion),
          version: asset.version + BigInt(1),
          updatedAt: now
        })
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, asset.id), eq(assets.version, asset.version), ne(assets.status, 'deleted')))
        .returning({ id: assets.id, version: assets.version });

      if (!updatedAsset) {
        throw new ConflictException('계좌 잔액이 다른 곳에서 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
      }

      const assetEventId = randomUUID();
      await tx.insert(assetEvents).values({
        id: assetEventId,
        ledgerId,
        assetId: asset.id,
        operationId,
        kind: 'fund_status_transition',
        valueKind: 'balance',
        effectRole: netDelta >= BigInt(0) ? 'destination' : 'source',
        beforeCipher: this.crypto.encrypt(key, previousBalance ?? '0', `ledger:${ledgerId}:asset_events:${assetEventId}:before:${nameVersion}`, nameVersion),
        afterCipher: this.crypto.encrypt(key, nextBalance.toString(), `ledger:${ledgerId}:asset_events:${assetEventId}:after:${nameVersion}`, nameVersion),
        deltaCipher: this.crypto.encrypt(key, netDelta.toString(), `ledger:${ledgerId}:asset_events:${assetEventId}:delta:${nameVersion}`, nameVersion),
        actorMemberId,
        occurredAt: now
      });

      adjusted.push({ id: updatedAsset.id, balance: nextBalance.toString(), version: updatedAsset.version.toString() });
    }

    return adjusted;
  }
}
