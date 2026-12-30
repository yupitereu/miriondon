import { createHmac, randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CardDiscountPerformanceRule, ExpensePaymentStatusCode, ExpenseSourceKind, InstallmentKindCode } from '@repo/domain';
import { and, asc, eq, inArray, isNull, ne, or } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assetEvents,
  assets,
  auditEvents,
  cards,
  categories,
  expenseOccurrences,
  expenseSplits,
  expenses,
  installments,
  ledgerMembers,
  operations,
  receivableReceipts,
  receivables
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { decodePrepaidDetails } from '../expenses/expense-prepaid';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';

import type {
  BulkReceiveInput,
  BulkReceiveResponseDto,
  ReceivableAccountOptionDto,
  ReceivableAdjustedAccountDto,
  ReceivableBalanceReflectionInput,
  ReceivableEntryDto,
  ReceivableRecordDto,
  ReceivableRoundRecoveryDto,
  ReceivableRoundSplitDto,
  ReceivableRoundTaxFactsDto,
  ReceivablesResponseDto
} from './receivables.dto';

const SOURCE_ACCOUNT_SUBTYPES = new Set(['bank_account', 'cash', 'savings']);

type DbTransaction = Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0];

const parseIntAmount = (raw: string | null | undefined): number => {
  if (!raw) return 0;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : 0;
};

const parseJsonSafe = <T>(raw: string | null | undefined): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

@Injectable()
export class ReceivablesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService
  ) {}

  async getReceivables(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string): Promise<ReceivablesResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const decrypt = (cipher: Buffer | null | undefined, table: string, rowId: string, field: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`) : null;

      const [receivableJoinRows, categoryRows, cardRows, assetRows, memberRows] = await Promise.all([
        this.db.orm
          .select({ receivable: receivables, occurrence: expenseOccurrences, expense: expenses })
          .from(receivables)
          .innerJoin(expenseOccurrences, and(eq(expenseOccurrences.ledgerId, receivables.ledgerId), eq(expenseOccurrences.id, receivables.occurrenceId)))
          .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
          .where(and(eq(receivables.ledgerId, ledgerId), eq(receivables.state, 'active'), isNull(expenseOccurrences.deletedAt), isNull(expenses.deletedAt)))
          .orderBy(asc(receivables.createdAt)),
        this.db.orm.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.ledgerId, ledgerId)),
        this.db.orm
          .select({ id: cards.id, displayNameCipher: cards.displayNameCipher })
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted'))),
        this.db.orm
          .select()
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted'), or(eq(assets.isPrivate, false), eq(assets.ownerMemberId, access.memberId))))
          .orderBy(asc(assets.sortOrder), asc(assets.createdAt)),
        this.db.orm.select({ id: ledgerMembers.id, userId: ledgerMembers.userId }).from(ledgerMembers).where(eq(ledgerMembers.ledgerId, ledgerId))
      ]);

      const receivableIds = receivableJoinRows.map((row) => row.receivable.id);
      const occurrenceIds = Array.from(new Set(receivableJoinRows.map((row) => row.occurrence.id)));
      const expenseIds = Array.from(new Set(receivableJoinRows.map((row) => row.expense.id)));

      const [receiptRows, splitRows, installmentRows, allSiblingOccs] = await Promise.all([
        receivableIds.length
          ? this.db.orm
              .select()
              .from(receivableReceipts)
              .where(and(eq(receivableReceipts.ledgerId, ledgerId), inArray(receivableReceipts.receivableId, receivableIds)))
              .orderBy(asc(receivableReceipts.createdAt))
          : [],
        occurrenceIds.length
          ? this.db.orm
              .select()
              .from(expenseSplits)
              .where(and(eq(expenseSplits.ledgerId, ledgerId), inArray(expenseSplits.occurrenceId, occurrenceIds)))
              .orderBy(asc(expenseSplits.sortOrder))
          : [],
        expenseIds.length
          ? this.db.orm
              .select()
              .from(installments)
              .where(and(eq(installments.ledgerId, ledgerId), inArray(installments.expenseId, expenseIds)))
          : [],
        expenseIds.length
          ? this.db.orm
              .select({
                id: expenseOccurrences.id,
                expenseId: expenseOccurrences.expenseId,
                installmentNo: expenseOccurrences.installmentNo,
                status: expenseOccurrences.status,
                principalCipher: expenseOccurrences.principalCipher
              })
              .from(expenseOccurrences)
              .where(and(eq(expenseOccurrences.ledgerId, ledgerId), inArray(expenseOccurrences.expenseId, expenseIds), isNull(expenseOccurrences.deletedAt)))
          : []
      ]);

      const categoryNameById = new Map(categoryRows.map((row) => [row.id, row.name]));
      const cardNameById = new Map<string, string>();
      for (const card of cardRows) {
        cardNameById.set(card.id, decrypt(card.displayNameCipher, 'cards', card.id, 'display_name') ?? '카드');
      }
      const memberUserIdById = new Map(memberRows.map((row) => [row.id, row.userId]));

      const assetNameById = new Map<string, string>();
      const accounts: ReceivableAccountOptionDto[] = [];
      for (const asset of assetRows) {
        const name = decrypt(asset.nameCipher, 'assets', asset.id, 'name') ?? '계좌';
        assetNameById.set(asset.id, name);
        if (SOURCE_ACCOUNT_SUBTYPES.has(asset.subtype) && asset.valuationMode === 'manual' && (asset.currency === null || asset.currency === 'KRW')) {
          accounts.push({
            id: asset.id,
            name,
            ownerMemberId: asset.ownerMemberId,
            isCash: asset.subtype === 'cash',
            kind: asset.kind,
            subtype: asset.subtype,
            balance: decrypt(asset.balanceCipher, 'assets', asset.id, 'balance') ?? '0',
            version: asset.version.toString()
          });
        }
      }

      const receiptsByReceivableId = new Map<string, { receivedAmount: number; toAssetId: string | null; fromAssetId: string | null }>();
      for (const receipt of receiptRows) {
        const amount = parseIntAmount(decrypt(receipt.amountCipher, 'receivable_receipts', receipt.id, 'amount'));
        const prev = receiptsByReceivableId.get(receipt.receivableId) ?? { receivedAmount: 0, toAssetId: null, fromAssetId: null };
        receiptsByReceivableId.set(receipt.receivableId, {
          receivedAmount: prev.receivedAmount + amount,
          toAssetId: receipt.toAssetId ?? prev.toAssetId,
          fromAssetId: receipt.fromAssetId ?? prev.fromAssetId
        });
      }

      const splitsByOccurrenceId = new Map<string, ReceivableRoundSplitDto[]>();
      for (const split of splitRows) {
        const taxFacts = parseJsonSafe<ReceivableRoundTaxFactsDto>(decrypt(split.taxFactsCipher, 'expense_splits', split.id, 'tax_facts'));
        const bucket = splitsByOccurrenceId.get(split.occurrenceId) ?? [];
        bucket.push({
          id: split.id,
          categoryId: split.categoryId,
          grossAmount: decrypt(split.grossCipher, 'expense_splits', split.id, 'gross') ?? '0',
          discountAmount: decrypt(split.discountCipher, 'expense_splits', split.id, 'discount') ?? '0',
          feeAmount: decrypt(split.feeCipher, 'expense_splits', split.id, 'fee') ?? '0',
          receivableShare: decrypt(split.receivableShareCipher, 'expense_splits', split.id, 'receivable_share') ?? '0',
          taxFacts
        });
        splitsByOccurrenceId.set(split.occurrenceId, bucket);
      }

      const installmentByExpenseId = new Map(installmentRows.map((row) => [row.expenseId, row]));
      const siblingByExpenseId = new Map<string, Array<{ id: string; installmentNo: number | null; status: string; principal: number }>>();
      for (const sib of allSiblingOccs) {
        const principal = parseIntAmount(decrypt(sib.principalCipher, 'expense_occurrences', sib.id, 'principal'));
        const bucket = siblingByExpenseId.get(sib.expenseId) ?? [];
        bucket.push({ id: sib.id, installmentNo: sib.installmentNo, status: sib.status, principal });
        siblingByExpenseId.set(sib.expenseId, bucket);
      }

      const groupedByOccurrence = new Map<
        string,
        {
          occurrence: (typeof receivableJoinRows)[number]['occurrence'];
          expense: (typeof receivableJoinRows)[number]['expense'];
          entries: ReceivableEntryDto[];
          recoveries: ReceivableRoundRecoveryDto[];
        }
      >();

      for (const { receivable, occurrence, expense } of receivableJoinRows) {
        const receiptInfo = receiptsByReceivableId.get(receivable.id) ?? { receivedAmount: 0, toAssetId: null, fromAssetId: null };
        const counterpartyName = decrypt(receivable.counterpartyNameCipher, 'receivables', receivable.id, 'counterparty_name');
        const targetAmount = decrypt(receivable.targetCipher, 'receivables', receivable.id, 'target') ?? '0';
        const receivedAmount = String(Math.max(0, receiptInfo.receivedAmount));
        const depositAccountId = receiptInfo.toAssetId ?? receivable.sourceAssetId ?? null;
        const depositAccountName = depositAccountId ? (assetNameById.get(depositAccountId) ?? '입금 계좌') : '미지정';
        const sourceAccountId = receiptInfo.fromAssetId ?? null;
        const sourceAccountName = sourceAccountId ? (assetNameById.get(sourceAccountId) ?? null) : null;
        const memberUserId = receivable.counterpartyMemberId ? (memberUserIdById.get(receivable.counterpartyMemberId) ?? null) : null;
        const isMember = Boolean(receivable.counterpartyMemberId && memberUserId !== null);
        const isNonMember = !isMember;

        const entryDto: ReceivableEntryDto = {
          id: receivable.id,
          version: receivable.version.toString(),
          counterpartyMemberId: receivable.counterpartyMemberId,
          counterpartyName,
          isMember,
          isNonMember,
          targetAmount,
          receivedAmount,
          depositAccountId,
          depositAccountName,
          sourceAccountId,
          sourceAccountName
        };

        const recoveryDto: ReceivableRoundRecoveryDto = {
          id: receivable.id,
          counterpartyMemberId: receivable.counterpartyMemberId,
          counterpartyName,
          targetAmount,
          receivedAmount,
          depositAccountId,
          version: receivable.version.toString()
        };

        const existingGroup = groupedByOccurrence.get(occurrence.id);
        if (existingGroup) {
          existingGroup.entries.push(entryDto);
          existingGroup.recoveries.push(recoveryDto);
        } else {
          groupedByOccurrence.set(occurrence.id, {
            occurrence,
            expense,
            entries: [entryDto],
            recoveries: [recoveryDto]
          });
        }
      }

      const records: ReceivableRecordDto[] = Array.from(groupedByOccurrence.values()).map(({ occurrence, expense, entries, recoveries }) => {
        const splits = splitsByOccurrenceId.get(occurrence.id) ?? [];
        const uniqueCategoryNames = Array.from(new Set(splits.map((s) => categoryNameById.get(s.categoryId) ?? '기타')));
        const categoryLabel =
          uniqueCategoryNames.length === 0 ? '미분류' : uniqueCategoryNames.length === 1 ? uniqueCategoryNames[0]! : `${uniqueCategoryNames[0]!} 외 ${uniqueCategoryNames.length - 1}`;

        const merchant = decrypt(expense.merchantCipher, 'expenses', expense.id, 'merchant') ?? '지출';
        const memo = decrypt(expense.memoCipher, 'expenses', expense.id, 'memo');
        const approvedAmount = decrypt(expense.approvedAmountCipher, 'expenses', expense.id, 'approved_amount') ?? '0';
        const cardDiscount = decrypt(expense.discountAmountCipher, 'expenses', expense.id, 'discount_amount') ?? '0';
        const cardPoints =
          occurrence.cardPointsCipher != null
            ? decrypt(occurrence.cardPointsCipher, 'expense_occurrences', occurrence.id, 'card_points')
            : occurrence.installmentNo === null || occurrence.installmentNo === 1
              ? decrypt(expense.cardPointsCipher, 'expenses', expense.id, 'card_points')
              : null;
        const principal = decrypt(occurrence.principalCipher, 'expense_occurrences', occurrence.id, 'principal') ?? '0';
        const fee = decrypt(occurrence.feeCipher, 'expense_occurrences', occurrence.id, 'fee') ?? '0';
        const payable = decrypt(occurrence.payableCipher, 'expense_occurrences', occurrence.id, 'payable') ?? '0';

        const paymentMethod = expense.cardId ? (cardNameById.get(expense.cardId) ?? '카드') : expense.assetId ? (assetNameById.get(expense.assetId) ?? '계좌') : '결제 수단';
        const inst = installmentByExpenseId.get(expense.id);
        const siblings = siblingByExpenseId.get(expense.id) ?? [];
        const currentNo = occurrence.installmentNo;
        const lockedSiblings = siblings.filter((sib) => sib.id !== occurrence.id && sib.status !== 'needs_preparation');
        const fixedPrincipalSum =
          currentNo !== null
            ? siblings.filter((sib) => (sib.installmentNo ?? 0) < currentNo || (sib.id !== occurrence.id && sib.status !== 'needs_preparation')).reduce((sum, sib) => sum + sib.principal, 0)
            : 0;
        const remainingEditableCount =
          currentNo !== null && inst ? Math.max(1, siblings.filter((sib) => (sib.installmentNo ?? 0) >= currentNo && (sib.id === occurrence.id || sib.status === 'needs_preparation')).length) : 1;

        return {
          id: occurrence.id,
          expenseId: expense.id,
          version: occurrence.version.toString(),
          yearMonth: `${expense.transactionDate.slice(0, 4)}.${expense.transactionDate.slice(5, 7)}`,
          dateLabel: `${expense.transactionDate.slice(5, 7)}.${expense.transactionDate.slice(8, 10)}`,
          transactionDate: expense.transactionDate,
          merchant,
          memo: memo ?? '',
          categoryLabel,
          paymentMethod,
          paymentStatus: occurrence.status as ExpensePaymentStatusCode,
          actualAmount: payable,
          entries,
          occurrenceRecord: {
            id: occurrence.id,
            expenseId: expense.id,
            version: occurrence.version.toString(),
            expenseVersion: expense.version.toString(),
            transactionDate: expense.transactionDate,
            budgetMonth: occurrence.budgetMonth.slice(0, 7),
            scheduledOn: occurrence.scheduledOn,
            merchant,
            memo,
            approvedAmount,
            cardDiscount,
            discountPerformanceRule: expense.discountPerformanceRule as CardDiscountPerformanceRule | null,
            ...decodePrepaidDetails(decrypt(expense.prepaidDetailsCipher, 'expenses', expense.id, 'prepaid_details')),
            cardPoints,
            cardId: expense.cardId,
            assetId: expense.assetId,
            ownerMemberId: expense.ownerMemberId,
            userMemberId: expense.userMemberId,
            paymentAssetId: occurrence.paymentAssetId,
            fundingAssetId: occurrence.fundingAssetId,
            status: occurrence.status as ExpensePaymentStatusCode,
            sourceKind: expense.sourceKind as ExpenseSourceKind,
            sourceRuleId: occurrence.sourceRuleId,
            installmentNo: occurrence.installmentNo,
            installmentTotalCount: inst?.totalCount ?? null,
            installmentKind: (inst?.kind as InstallmentKindCode | undefined) ?? null,
            installmentInitialNo: inst?.initialNo ?? null,
            installmentPrincipal: principal,
            installmentFee: fee,
            payableAmount: payable,
            installmentFixedPrincipalSum: String(fixedPrincipalSum),
            installmentRemainingEditableCount: remainingEditableCount,
            hasLockedSiblingRounds: lockedSiblings.length > 0,
            performanceState: occurrence.performanceState,
            splits,
            recoveries
          }
        };
      });

      records.sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));

      return { records, accounts };
    } finally {
      key.fill(0);
    }
  }

  async bulkReceive(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: BulkReceiveInput, secret: string): Promise<BulkReceiveResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const requestedIds = input.items.map((item) => item.receivableId);
      const uniqueIds = Array.from(new Set(requestedIds));
      if (uniqueIds.length !== requestedIds.length) {
        throw new BadRequestException('중복된 정산 항목이 포함되어 있습니다.');
      }
      for (const item of input.items) {
        if (item.sourceAccountId && item.sourceAccountId === item.depositAccountId) {
          throw new BadRequestException('송금 계좌와 입금 계좌가 같아요. 서로 다른 계좌를 선택해 주세요.');
        }
      }

      const now = new Date();
      const enc = (table: string, rowId: string, field: string, value: string) => this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      const result = await this.db.orm.transaction(async (tx) => {
        const [recRows, receiptRows] = await Promise.all([
          tx
            .select()
            .from(receivables)
            .where(and(eq(receivables.ledgerId, ledgerId), inArray(receivables.id, uniqueIds), eq(receivables.state, 'active'))),
          tx
            .select()
            .from(receivableReceipts)
            .where(and(eq(receivableReceipts.ledgerId, ledgerId), inArray(receivableReceipts.receivableId, uniqueIds)))
        ]);

        const recById = new Map(recRows.map((row) => [row.id, row]));
        const receivedSumByRecId = new Map<string, number>();
        for (const receipt of receiptRows) {
          const amount = parseIntAmount(this.crypto.decrypt(key, receipt.amountCipher, `ledger:${ledgerId}:receivable_receipts:${receipt.id}:amount:${nameVersion}`));
          receivedSumByRecId.set(receipt.receivableId, (receivedSumByRecId.get(receipt.receivableId) ?? 0) + amount);
        }

        for (const reqItem of input.items) {
          const found = recById.get(reqItem.receivableId);
          if (!found) {
            throw new NotFoundException('정산 대상을 찾을 수 없습니다.');
          }
          if (found.version.toString() !== reqItem.version) {
            throw new ConflictException('다른 곳에서 정산 내역이 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
          }
        }

        const operationId = await this.createOperation(tx, key, ledgerId, access.memberId, 'receivable_bulk_receive', input, now);
        const updatedReceivableIds: string[] = [];

        for (const reqItem of input.items) {
          const rec = recById.get(reqItem.receivableId)!;
          const target = parseIntAmount(this.crypto.decrypt(key, rec.targetCipher, `ledger:${ledgerId}:receivables:${rec.id}:target:${nameVersion}`));
          const alreadyReceived = Math.max(0, receivedSumByRecId.get(rec.id) ?? 0);
          const remaining = Math.max(0, target - alreadyReceived);

          if (remaining > 0) {
            const receiptId = randomUUID();
            await tx.insert(receivableReceipts).values({
              id: receiptId,
              ledgerId,
              receivableId: rec.id,
              operationId,
              fromAssetId: reqItem.sourceAccountId ?? null,
              toAssetId: reqItem.depositAccountId,
              amountCipher: enc('receivable_receipts', receiptId, 'amount', String(remaining)),
              reversesId: null,
              createdAt: now,
              entryKind: 'receipt'
            });
          }

          const [updatedRec] = await tx
            .update(receivables)
            .set({
              sourceAssetId: reqItem.depositAccountId,
              externalSource: !reqItem.sourceAccountId,
              version: rec.version + BigInt(1),
              updatedAt: now
            })
            .where(and(eq(receivables.ledgerId, ledgerId), eq(receivables.id, rec.id), eq(receivables.version, rec.version)))
            .returning({ id: receivables.id });

          if (!updatedRec) {
            throw new ConflictException('다른 곳에서 정산 내역이 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
          }
          updatedReceivableIds.push(rec.id);
        }

        const adjustedAccounts =
          input.applyToBalance && input.balanceReflections?.length
            ? await this.applyBalanceReflections(tx, key, nameVersion, ledgerId, access.memberId, access.role, input.balanceReflections, operationId, now)
            : [];

        if (updatedReceivableIds.length > 0) {
          const auditId = randomUUID();
          await tx.insert(auditEvents).values({
            id: auditId,
            ledgerId,
            actorMemberId: access.memberId,
            operationId,
            entityType: 'receivable',
            entityId: updatedReceivableIds[0]!,
            action: 'bulk_received',
            beforeCipher: null,
            afterCipher: enc('audit_events', auditId, 'after', JSON.stringify({ updatedReceivableIds, applyToBalance: input.applyToBalance })),
            occurredAt: now,
            actorKind: 'member'
          });
        }

        return { updatedReceivableIds, adjustedAccounts };
      });

      return { ok: true, ...result };
    } finally {
      key.fill(0);
    }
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
    reflections: readonly ReceivableBalanceReflectionInput[],
    operationId: string,
    now: Date
  ): Promise<ReceivableAdjustedAccountDto[]> {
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

    const adjusted: ReceivableAdjustedAccountDto[] = [];
    for (const [accountId, { accountVersion, netDelta }] of Array.from(aggregated.entries())) {
      if (netDelta === BigInt(0)) continue;

      const [asset] = await tx
        .select()
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, accountId), ne(assets.status, 'deleted'), or(eq(assets.isPrivate, false), eq(assets.ownerMemberId, actorMemberId))))
        .limit(1);

      if (!asset || !SOURCE_ACCOUNT_SUBTYPES.has(asset.subtype) || asset.valuationMode !== 'manual') {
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
        kind: 'receivable_bulk_receive',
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
