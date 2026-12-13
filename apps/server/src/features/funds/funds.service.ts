import { createHmac, randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { ExpensePaymentStatusCode } from '@repo/domain';
import { and, asc, desc, eq, inArray, isNull, lte, ne, or } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assetEvents,
  assets,
  auditEvents,
  cards,
  expenseOccurrences,
  expenses,
  fundAdjustmentAllocations,
  fundAdjustments,
  fundTransitions,
  installments,
  operations
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { SettlementTotalsService } from '../settlement/settlement-totals.service';

import type {
  FundAccountMetaDto,
  FundAdjustedAccountDto,
  FundAdjustmentResponseDto,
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

const getKstCurrentYearMonth = (): { year: number; month: number } => {
  const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return {
    year: kstNow.getUTCFullYear(),
    month: kstNow.getUTCMonth() + 1
  };
};

const parseIntAmount = (raw: string | null | undefined): number => {
  if (!raw) return 0;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : 0;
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
      const kstNow = getKstCurrentYearMonth();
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
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted')))
          .orderBy(asc(assets.sortOrder), asc(assets.createdAt)),
        this.db.orm.select().from(fundAdjustments).where(eq(fundAdjustments.ledgerId, ledgerId)),
        this.db.orm.select().from(fundAdjustmentAllocations).where(eq(fundAdjustmentAllocations.ledgerId, ledgerId))
      ]);

      const expenseIds = Array.from(new Set(occurrenceJoinRows.map((row) => row.expense.id)));
      const installmentRows = expenseIds.length
        ? await this.db.orm
            .select({ expenseId: installments.expenseId, totalCount: installments.totalCount })
            .from(installments)
            .where(and(eq(installments.ledgerId, ledgerId), inArray(installments.expenseId, expenseIds)))
        : [];
      const installmentByExpenseId = new Map(installmentRows.map((row) => [row.expenseId, row]));

      const cardById = new Map<string, { displayName: string; paymentAssetId: string; fundingAssetId: string; status: string }>();
      const transferRequiredByPaymentAsset = new Set<string>();
      for (const card of cardRows) {
        const displayName = decrypt(card.displayNameCipher, 'cards', card.id, 'display_name') ?? '카드';
        cardById.set(card.id, {
          displayName,
          paymentAssetId: card.paymentAssetId,
          fundingAssetId: card.fundingAssetId,
          status: card.status
        });
        if (card.fundingAssetId !== card.paymentAssetId) {
          transferRequiredByPaymentAsset.add(card.paymentAssetId);
        }
      }

      const assetNameById = new Map<string, string>();
      for (const asset of assetRows) {
        assetNameById.set(asset.id, decrypt(asset.nameCipher, 'assets', asset.id, 'name') ?? '자산');
      }

      const adjustmentAssetById = new Map<string, string>();
      const netAdjustmentByAssetId = new Map<string, number>();
      for (const adj of adjustmentRows) {
        adjustmentAssetById.set(adj.id, adj.assetId);
        const amount = parseIntAmount(decrypt(adj.amountCipher, 'fund_adjustments', adj.id, 'amount'));
        netAdjustmentByAssetId.set(adj.assetId, (netAdjustmentByAssetId.get(adj.assetId) ?? 0) + amount);
      }
      for (const alloc of allocationRows) {
        const assetId = adjustmentAssetById.get(alloc.adjustmentId);
        if (!assetId) continue;
        const amount = parseIntAmount(decrypt(alloc.amountCipher, 'fund_adjustment_allocations', alloc.id, 'amount'));
        netAdjustmentByAssetId.set(assetId, (netAdjustmentByAssetId.get(assetId) ?? 0) - amount);
      }

      const referencedPaymentAssetIds = new Set<string>();
      const items: FundTransactionItemDto[] = occurrenceJoinRows.map(({ occurrence, expense }) => {
        referencedPaymentAssetIds.add(occurrence.paymentAssetId);
        if (occurrence.fundingAssetId && occurrence.fundingAssetId !== occurrence.paymentAssetId) {
          transferRequiredByPaymentAsset.add(occurrence.paymentAssetId);
        }

        const cardInfo = expense.cardId ? cardById.get(expense.cardId) : undefined;
        const paymentMethod = expense.cardId ? (cardInfo?.displayName ?? assetNameById.get(occurrence.paymentAssetId) ?? '카드') : (assetNameById.get(occurrence.paymentAssetId) ?? '계좌');
        const inst = installmentByExpenseId.get(expense.id);
        const installmentLabel = occurrence.installmentNo !== null && inst ? `${occurrence.installmentNo}/${inst.totalCount}회차` : undefined;
        const effectiveDate = occurrence.scheduledOn ?? expense.transactionDate;
        const fundingAssetId = expense.cardId ? (occurrence.fundingAssetId ?? cardInfo?.fundingAssetId ?? null) : (occurrence.fundingAssetId ?? null);

        return {
          id: occurrence.id,
          expenseId: expense.id,
          version: occurrence.version.toString(),
          yearMonth: `${occurrence.budgetMonth.slice(0, 4)}.${occurrence.budgetMonth.slice(5, 7)}`,
          dateLabel: `${effectiveDate.slice(5, 7)}.${effectiveDate.slice(8, 10)}`,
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
            sameAsLivingBudget: isCash ? true : !transferRequiredByPaymentAsset.has(asset.id),
            balance,
            version,
            adjustment: String(netAdjustmentByAssetId.get(asset.id) ?? 0)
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
      const enc = (table: string, rowId: string, field: string, value: string | null) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      await this.db.orm.transaction(async (tx) => {
        const [asset] = await tx
          .select({ id: assets.id })
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, input.assetId), ne(assets.status, 'deleted')))
          .limit(1);

        if (!asset) {
          throw new NotFoundException('결제 계좌를 찾을 수 없습니다.');
        }

        const currentAdjustment = await this.computeAssetNetAdjustment(tx, key, nameVersion, ledgerId, input.assetId);
        const delta = nextAmount - BigInt(currentAdjustment);

        if (delta !== BigInt(0)) {
          const operationId = await this.createOperation(tx, key, ledgerId, access.memberId, 'fund_adjustment_save', input, now);
          const adjustmentId = randomUUID();
          await tx.insert(fundAdjustments).values({
            id: adjustmentId,
            ledgerId,
            operationId,
            assetId: input.assetId,
            occurrenceId: null,
            transitionId: null,
            amountCipher: enc('fund_adjustments', adjustmentId, 'amount', delta.toString())!,
            reversesId: null,
            createdAt: now
          });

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
            afterCipher: enc('audit_events', auditId, 'after', JSON.stringify({ adjustment: nextAmount.toString(), memo: input.memo ?? '' })),
            occurredAt: now,
            actorKind: 'member'
          });
        }
      });

      return { ok: true, assetId: input.assetId, adjustment: nextAmount.toString() };
    } finally {
      key.fill(0);
    }
  }

  async transitionStatus(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: TransitionFundStatusInput, secret: string): Promise<FundTransitionResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const requestedIds = input.items.map((item) => item.occurrenceId);
      const uniqueIds = Array.from(new Set(requestedIds));
      if (uniqueIds.length !== requestedIds.length) {
        throw new BadRequestException('중복된 거래가 포함되어 있습니다.');
      }

      const now = new Date();
      const enc = (table: string, rowId: string, field: string, value: string | null) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      const result = await this.db.orm.transaction(async (tx) => {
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
        const reflections = input.balanceReflections ?? [];

        if (changedRows.length === 0 && reflections.length === 0) {
          return { updatedIds: [] as string[], adjustedAccounts: [] as FundAdjustedAccountDto[] };
        }

        const operationId = await this.createOperation(tx, key, ledgerId, access.memberId, 'fund_status_transition', input, now);
        const cardIds = Array.from(new Set(changedRows.map((row) => row.expense.cardId).filter((id): id is string => Boolean(id))));
        const paymentAssetIds = Array.from(new Set(changedRows.map((row) => row.occurrence.paymentAssetId)));

        const [cardRows, paymentAssetRows] = await Promise.all([
          cardIds.length
            ? tx
                .select()
                .from(cards)
                .where(and(eq(cards.ledgerId, ledgerId), inArray(cards.id, cardIds)))
            : [],
          paymentAssetIds.length
            ? tx
                .select({ id: assets.id, subtype: assets.subtype })
                .from(assets)
                .where(and(eq(assets.ledgerId, ledgerId), inArray(assets.id, paymentAssetIds)))
            : []
        ]);

        const cardById = new Map(cardRows.map((card) => [card.id, card]));
        const assetSubtypeById = new Map(paymentAssetRows.map((asset) => [asset.id, asset.subtype]));

        const updatedIds: string[] = [];
        const affectedMonths = new Set<string>();
        const prepareTotalByAssetId = new Map<string, number>();
        const transferRequiredAssets = new Set<string>();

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
            reversesId: null,
            createdAt: now
          });

          updatedIds.push(occurrence.id);
          affectedMonths.add(occurrence.budgetMonth);

          if (occurrence.status === 'needs_preparation' && input.targetStatus === 'pending') {
            const payAmount = parseIntAmount(payable);
            prepareTotalByAssetId.set(occurrence.paymentAssetId, (prepareTotalByAssetId.get(occurrence.paymentAssetId) ?? 0) + payAmount);
            const isCash = assetSubtypeById.get(occurrence.paymentAssetId) === 'cash';
            if (isCash || (card && card.fundingAssetId !== card.paymentAssetId) || (fundingAssetId && fundingAssetId !== occurrence.paymentAssetId)) {
              transferRequiredAssets.add(occurrence.paymentAssetId);
            }
          }
        }

        if (input.targetStatus === 'pending' && prepareTotalByAssetId.size > 0) {
          for (const [assetId, groupTotal] of Array.from(prepareTotalByAssetId.entries())) {
            if (!transferRequiredAssets.has(assetId)) continue;

            const assetAdjRows = await tx
              .select()
              .from(fundAdjustments)
              .where(and(eq(fundAdjustments.ledgerId, ledgerId), eq(fundAdjustments.assetId, assetId)))
              .orderBy(desc(fundAdjustments.createdAt));

            if (assetAdjRows.length === 0) continue;

            const adjIds = assetAdjRows.map((row) => row.id);
            const allocRows = await tx
              .select()
              .from(fundAdjustmentAllocations)
              .where(and(eq(fundAdjustmentAllocations.ledgerId, ledgerId), inArray(fundAdjustmentAllocations.adjustmentId, adjIds)));

            let netAdj = 0;
            for (const adj of assetAdjRows) {
              netAdj += parseIntAmount(this.crypto.decrypt(key, adj.amountCipher, `ledger:${ledgerId}:fund_adjustments:${adj.id}:amount:${nameVersion}`));
            }
            for (const alloc of allocRows) {
              netAdj -= parseIntAmount(this.crypto.decrypt(key, alloc.amountCipher, `ledger:${ledgerId}:fund_adjustment_allocations:${alloc.id}:amount:${nameVersion}`));
            }

            const consumed = netAdj < 0 ? -Math.min(groupTotal, -netAdj) : netAdj > 0 ? netAdj : 0;
            if (consumed !== 0) {
              const allocId = randomUUID();
              await tx.insert(fundAdjustmentAllocations).values({
                id: allocId,
                ledgerId,
                operationId,
                adjustmentId: assetAdjRows[0]!.id,
                amountCipher: enc('fund_adjustment_allocations', allocId, 'amount', String(consumed))!,
                reversesId: null,
                createdAt: now
              });
            }
          }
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

        return { updatedIds, adjustedAccounts };
      });

      return { ok: true, ...result };
    } finally {
      key.fill(0);
    }
  }

  private async computeAssetNetAdjustment(tx: DbTransaction, key: Buffer, nameVersion: number, ledgerId: string, assetId: string): Promise<number> {
    const assetAdjRows = await tx
      .select()
      .from(fundAdjustments)
      .where(and(eq(fundAdjustments.ledgerId, ledgerId), eq(fundAdjustments.assetId, assetId)));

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

    const aggregated = new Map<string, { accountVersion: bigint; netDelta: bigint }>();
    for (const reflection of reflections) {
      const parsedVersion = BigInt(reflection.accountVersion);
      const parsedDelta = BigInt(reflection.delta);
      const existing = aggregated.get(reflection.accountId);
      if (existing) {
        if (existing.accountVersion !== parsedVersion) {
          throw new ConflictException('계좌 잔액이 다른 곳에서 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
        }
        existing.netDelta += parsedDelta;
      } else {
        aggregated.set(reflection.accountId, { accountVersion: parsedVersion, netDelta: parsedDelta });
      }
    }

    const adjusted: FundAdjustedAccountDto[] = [];
    for (const [accountId, { accountVersion, netDelta }] of Array.from(aggregated.entries())) {
      if (netDelta === BigInt(0)) continue;

      const [asset] = await tx
        .select()
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, accountId), ne(assets.status, 'deleted')))
        .limit(1);

      if (!asset || !SOURCE_ACCOUNT_SUBTYPES.has(asset.subtype) || asset.valuationMode !== 'manual') {
        throw new BadRequestException('선택한 계좌의 잔액을 반영할 수 없습니다.');
      }
      if (actorRole !== 'owner' && actorRole !== 'admin' && asset.ownerMemberId !== actorMemberId) {
        throw new BadRequestException('본인 소유 계좌에만 잔액을 반영할 수 있습니다.');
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
