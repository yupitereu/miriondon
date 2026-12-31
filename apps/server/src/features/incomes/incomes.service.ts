import { createHmac, randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { getKstDateParts, getKstYearMonth, normalizeIncomeItemTaxClasses, type IncomeTypeCode } from '@repo/domain';
import { and, asc, desc, eq, inArray, isNull, ne } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assetEvents,
  assets,
  auditEvents,
  categories,
  incomeDetails,
  incomeItems,
  incomes,
  incomeTransitions,
  ledgerMembers,
  ledgerMonths,
  ledgers,
  monthlyBudgets,
  operations,
  recurringRules
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { SettlementTotalsService } from '../settlement/settlement-totals.service';

import type {
  AffectedMonthIncomeSummaryDto,
  CreateIncomeInput,
  DeleteIncomeQueryInput,
  IncomeAdjustedAccountDto,
  IncomeDeleteResponseDto,
  IncomeDepositAccountDto,
  IncomeDetailsDto,
  IncomeDetailsInput,
  IncomeItemDto,
  IncomeItemInput,
  IncomeMemberDto,
  IncomeMemberTaxProfileDto,
  IncomeMutationResponseDto,
  IncomeRecordDto,
  IncomeRelatedAssetDto,
  IncomesMonthlyResponseDto,
  IncomesQueryInput,
  UpdateIncomeInput
} from './incomes.dto';

const DEPOSIT_ACCOUNT_SUBTYPES = new Set(['bank_account', 'foreign_currency_account']);

export const assertReceivedIncomeDateIsNotFuture = (paymentDate: string, status: 'pending' | 'received'): void => {
  if (status !== 'received') return;

  const todayIso = getKstDateParts().iso;
  if (paymentDate > todayIso) throw new BadRequestException('미래 입금일은 입금 예정으로만 등록할 수 있습니다.');
};

const toMonthDate = (yearMonth: string): string => `${yearMonth}-01`;
const fromMonthDate = (monthDate: string): string => monthDate.slice(0, 7);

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

type DbTransaction = Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0];

@Injectable()
export class IncomesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService,
    private readonly settlementTotals: SettlementTotalsService
  ) {}

  async getMonthlyIncomes(auth: AuthenticatedRequest['authenticated'], ledgerId: string, query: IncomesQueryInput, secret: string): Promise<IncomesMonthlyResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const kstNow = getKstYearMonth();
      const year = query.year ?? kstNow.year;
      const month = query.month ?? kstNow.month;
      const targetMonthDate = `${year}-${String(month).padStart(2, '0')}-01`;

      const decrypt = (cipher: Buffer | null | undefined, table: string, rowId: string, field: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`) : null;

      const [[ledgerRow], memberRows, assetRows, incomeRows, targetMonthRows] = await Promise.all([
        this.db.orm.select({ taxRecordingEnabled: ledgers.taxRecordingEnabled }).from(ledgers).where(eq(ledgers.id, ledgerId)).limit(1),
        this.db.orm
          .select({
            id: ledgerMembers.id,
            status: ledgerMembers.status,
            hiddenAt: ledgerMembers.hiddenAt,
            taxProfileCipher: ledgerMembers.taxProfileCipher
          })
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), isNull(ledgerMembers.hiddenAt)))
          .orderBy(asc(ledgerMembers.createdAt)),
        this.db.orm
          .select({ id: assets.id, nameCipher: assets.nameCipher, ownerMemberId: assets.ownerMemberId, kind: assets.kind, subtype: assets.subtype, status: assets.status })
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false)))
          .orderBy(asc(assets.sortOrder), asc(assets.createdAt)),
        this.db.orm
          .select()
          .from(incomes)
          .where(and(eq(incomes.ledgerId, ledgerId), eq(incomes.budgetMonth, targetMonthDate), isNull(incomes.deletedAt)))
          .orderBy(desc(incomes.paymentDate), desc(incomes.createdAt)),
        this.db.orm
          .select({ id: ledgerMonths.id })
          .from(ledgerMonths)
          .where(and(eq(ledgerMonths.ledgerId, ledgerId), eq(ledgerMonths.month, targetMonthDate)))
          .limit(1)
      ]);
      const targetMonthRow = targetMonthRows[0];

      const referencedAssetIds = new Set(incomeRows.map((row) => row.assetId));

      const members: IncomeMemberDto[] = memberRows.map((row) => {
        const rawTaxProfile = parseJsonSafe<{
          taxStatus?: string;
          isWorker?: boolean;
          isBusiness?: boolean;
          isFreelancer?: boolean;
          businesses?: IncomeMemberTaxProfileDto['businesses'];
        }>(decrypt(row.taxProfileCipher, 'ledger_members', row.id, 'tax_profile'));
        const businesses = Array.isArray(rawTaxProfile?.businesses) ? rawTaxProfile.businesses : [];
        const hasActiveBusiness = businesses.some((business) => business.active);
        const isWorker = rawTaxProfile?.taxStatus === '근로자' || (rawTaxProfile?.taxStatus === '근로자의 부양가족' && !hasActiveBusiness) || Boolean(rawTaxProfile?.isWorker);
        const isBusiness = hasActiveBusiness || Boolean(rawTaxProfile?.isBusiness);
        const isFreelancer = Boolean(rawTaxProfile?.isFreelancer);
        return {
          id: row.id,
          taxProfile: rawTaxProfile
            ? {
                isWorker,
                isBusiness,
                isFreelancer,
                businesses
              }
            : null
        };
      });

      const depositAccounts: IncomeDepositAccountDto[] = assetRows
        .filter((row) => (DEPOSIT_ACCOUNT_SUBTYPES.has(row.subtype) && row.status === 'active') || referencedAssetIds.has(row.id))
        .map((row) => ({
          id: row.id,
          name: decrypt(row.nameCipher, 'assets', row.id, 'name') ?? '',
          ownerMemberId: row.ownerMemberId,
          kind: row.kind,
          subtype: row.subtype,
          status: row.status
        }));

      const incomeIds = incomeRows.map((row) => row.id);
      const [itemRows, detailRows, monthlyBudgetRows] = await Promise.all([
        incomeIds.length
          ? this.db.orm
              .select()
              .from(incomeItems)
              .where(and(eq(incomeItems.ledgerId, ledgerId), inArray(incomeItems.incomeId, incomeIds)))
              .orderBy(asc(incomeItems.sortOrder))
          : [],
        incomeIds.length
          ? this.db.orm
              .select()
              .from(incomeDetails)
              .where(and(eq(incomeDetails.ledgerId, ledgerId), inArray(incomeDetails.incomeId, incomeIds)))
          : [],
        targetMonthRow
          ? this.db.orm
              .select({ id: monthlyBudgets.id, budgetCipher: monthlyBudgets.budgetCipher })
              .from(monthlyBudgets)
              .innerJoin(categories, and(eq(categories.ledgerId, monthlyBudgets.ledgerId), eq(categories.id, monthlyBudgets.categoryId), eq(categories.status, 'active')))
              .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, targetMonthRow.id)))
          : []
      ]);
      const monthlyBudgetTotal = monthlyBudgetRows.reduce((sum, row) => sum + parseIntAmount(decrypt(row.budgetCipher, 'monthly_budgets', row.id, 'budget')), 0);

      const itemsByIncomeId = new Map<string, { payments: IncomeItemDto[]; deductions: IncomeItemDto[] }>();
      for (const item of itemRows) {
        const mapped: IncomeItemDto = {
          id: item.id,
          itemType: item.itemType as 'payment' | 'deduction',
          label: decrypt(item.labelCipher, 'income_items', item.id, 'label') ?? '',
          amount: decrypt(item.amountCipher, 'income_items', item.id, 'amount'),
          taxClass: (decrypt(item.taxClassCipher, 'income_items', item.id, 'tax_class') as 'taxable' | 'non_taxable' | null) ?? null,
          templateCode: item.templateCode
        };
        const bucket = itemsByIncomeId.get(item.incomeId) ?? { payments: [], deductions: [] };
        if (mapped.itemType === 'payment') bucket.payments.push(mapped);
        else bucket.deductions.push(mapped);
        itemsByIncomeId.set(item.incomeId, bucket);
      }

      const detailsByIncomeId = new Map<string, IncomeDetailsDto>();
      const referencedRelatedAssetIds = new Set<string>();
      for (const detail of detailRows) {
        if (detail.relatedAssetId) referencedRelatedAssetIds.add(detail.relatedAssetId);
        const facts = parseJsonSafe<IncomeDetailsDto>(decrypt(detail.attributedFactsCipher, 'income_details', detail.id, 'attributed_facts')) ?? {};
        const employmentType = decrypt(detail.employmentTypeCipher, 'income_details', detail.id, 'employment_type');
        detailsByIncomeId.set(detail.incomeId, {
          ...facts,
          ...(detail.relatedAssetId ? { relatedAssetId: detail.relatedAssetId } : {}),
          ...(employmentType === '상용근로' || employmentType === '일용근로' ? { employment: employmentType } : {})
        });
      }

      const relatedAssets: IncomeRelatedAssetDto[] = assetRows
        .filter((row) => (row.kind !== 'liability' && row.status === 'active') || referencedRelatedAssetIds.has(row.id))
        .map((row) => ({
          id: row.id,
          name: decrypt(row.nameCipher, 'assets', row.id, 'name') ?? '',
          ownerMemberId: row.ownerMemberId,
          kind: row.kind,
          subtype: row.subtype,
          status: row.status
        }));

      const mappedIncomes: IncomeRecordDto[] = incomeRows.map((row) => {
        const items = itemsByIncomeId.get(row.id) ?? { payments: [], deductions: [] };
        return {
          id: row.id,
          ownerMemberId: row.ownerMemberId,
          assetId: row.assetId,
          incomeType: row.incomeType as IncomeTypeCode,
          title: decrypt(row.titleCipher, 'incomes', row.id, 'title') ?? '',
          payer: decrypt(row.payerCipher, 'incomes', row.id, 'payer'),
          paymentDate: row.paymentDate,
          budgetMonth: fromMonthDate(row.budgetMonth),
          attributionMonth: fromMonthDate(row.attributionMonth),
          status: row.status as 'pending' | 'received',
          recurring: row.sourceRuleId !== null,
          sourceRuleId: row.sourceRuleId,
          version: row.version.toString(),
          payments: items.payments,
          deductions: items.deductions,
          details: detailsByIncomeId.get(row.id) ?? null
        };
      });

      return {
        ledgerId,
        year,
        month,
        role: access.role as 'owner' | 'admin' | 'member',
        myMemberId: access.memberId,
        taxRecordingEnabled: Boolean(ledgerRow?.taxRecordingEnabled),
        members,
        depositAccounts,
        relatedAssets,
        incomes: mappedIncomes,
        monthlyBudgetTotal
      };
    } finally {
      key.fill(0);
    }
  }

  async createIncome(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: CreateIncomeInput, secret: string): Promise<IncomeMutationResponseDto> {
    assertReceivedIncomeDateIsNotFuture(input.paymentDate, input.status);

    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const items = normalizeIncomeItemTaxClasses(input.incomeType, input.items);
      this.validateIncomeItems(items);
      await this.assertValidReferences(ledgerId, input.ownerMemberId, input.assetId, undefined, input.details?.relatedAssetId ?? null);

      if (input.sourceRuleId) {
        const [rule] = await this.db.orm
          .select({ ownerMemberId: recurringRules.ownerMemberId, assetId: recurringRules.assetId, status: recurringRules.status, kind: recurringRules.kind })
          .from(recurringRules)
          .where(and(eq(recurringRules.ledgerId, ledgerId), eq(recurringRules.id, input.sourceRuleId)))
          .limit(1);
        if (
          !rule ||
          rule.kind !== 'income' ||
          rule.status !== 'active' ||
          rule.ownerMemberId !== input.ownerMemberId ||
          rule.assetId !== input.assetId
        ) {
          throw new ConflictException('고정 수입 설정이 변경되었어요. 목록을 새로고침해 주세요.');
        }
      }

      const incomeId = randomUUID();
      const now = new Date();
      const budgetMonthDate = toMonthDate(input.budgetMonth);
      const attributionMonthDate = toMonthDate(input.attributionMonth);
      const enc = (table: string, rowId: string, field: string, value: string | null) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      const result = await this.db.orm.transaction(async (tx) => {
        await tx.insert(incomes).values({
          id: incomeId,
          ledgerId,
          ownerMemberId: input.ownerMemberId,
          assetId: input.assetId,
          incomeType: input.incomeType,
          titleCipher: enc('incomes', incomeId, 'title', input.title.trim())!,
          payerCipher: enc('incomes', incomeId, 'payer', input.payer?.trim() ? input.payer.trim() : null),
          paymentDate: input.paymentDate,
          budgetMonth: budgetMonthDate,
          attributionMonth: attributionMonthDate,
          status: input.status,
          sourceRuleId: input.sourceRuleId ?? null,
          generation: null,
          version: BigInt(1),
          createdAt: now,
          updatedAt: now,
          deletedAt: null
        });

        await this.replaceIncomeItems(tx, key, nameVersion, ledgerId, incomeId, items);
        await this.upsertIncomeDetails(tx, key, nameVersion, ledgerId, incomeId, input.details);
        await this.settlementTotals.markIncomeMonthsDirty(tx, ledgerId, [budgetMonthDate]);

        let adjustedAccount: IncomeAdjustedAccountDto | undefined;
        let operationId: string | null = null;
        if (input.reflectAccountBalance) {
          operationId = randomUUID();
          const requestHash = createHmac('sha256', key).update(JSON.stringify(input)).digest();
          await tx.insert(operations).values({
            id: operationId,
            ledgerId,
            actorMemberId: access.memberId,
            operationType: 'income_received',
            idempotencyKey: randomUUID(),
            requestHash,
            requestHashKeyVersion: 1,
            createdAt: now,
            completedAt: now,
            resultExpiresAt: new Date(now.getTime() + 7 * 86400000)
          });
          const netAmount = items.reduce((total, item) => total + BigInt(parseIntAmount(item.amount)) * (item.itemType === 'payment' ? BigInt(1) : -BigInt(1)), BigInt(0));
          adjustedAccount = await this.applyAccountBalanceDelta(
            tx,
            key,
            nameVersion,
            ledgerId,
            access.memberId,
            access.role,
            input.assetId,
            netAmount,
            input.balanceAccountVersion ?? '0',
            operationId,
            now
          );
        }

        const auditId = randomUUID();
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: access.memberId,
          operationId,
          entityType: 'income',
          entityId: incomeId,
          action: 'created',
          afterCipher: enc('audit_events', auditId, 'after', JSON.stringify({ ...input, items, id: incomeId })),
          occurredAt: now,
          actorKind: 'member'
        });

        const affectedMonths = await this.computeAffectedMonthTotals(tx, key, nameVersion, ledgerId, [budgetMonthDate]);
        return { affectedMonths, adjustedAccount };
      });

      return { ok: true, id: incomeId, version: '1', ...result };
    } finally {
      key.fill(0);
    }
  }

  async updateIncome(auth: AuthenticatedRequest['authenticated'], ledgerId: string, incomeId: string, input: UpdateIncomeInput, secret: string): Promise<IncomeMutationResponseDto> {
    assertReceivedIncomeDateIsNotFuture(input.paymentDate, input.status);

    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const items = normalizeIncomeItemTaxClasses(input.incomeType, input.items);
      this.validateIncomeItems(items);

      const [existing] = await this.db.orm
        .select()
        .from(incomes)
        .where(and(eq(incomes.ledgerId, ledgerId), eq(incomes.id, incomeId), isNull(incomes.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundException('수입 내역을 찾을 수 없습니다.');
      if (BigInt(input.version) !== existing.version) {
        throw new ConflictException('수입 내역이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
      }

      await this.assertValidReferences(ledgerId, input.ownerMemberId, input.assetId, existing.assetId, input.details?.relatedAssetId ?? null);

      const now = new Date();
      const nextVersion = existing.version + BigInt(1);
      const nextBudgetMonthDate = toMonthDate(input.budgetMonth);
      const nextAttributionMonthDate = toMonthDate(input.attributionMonth);
      const enc = (table: string, rowId: string, field: string, value: string | null) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      const result = await this.db.orm.transaction(async (tx) => {
        const [updated] = await tx
          .update(incomes)
          .set({
            ownerMemberId: input.ownerMemberId,
            assetId: input.assetId,
            incomeType: input.incomeType,
            titleCipher: enc('incomes', incomeId, 'title', input.title.trim())!,
            payerCipher: enc('incomes', incomeId, 'payer', input.payer?.trim() ? input.payer.trim() : null),
            paymentDate: input.paymentDate,
            budgetMonth: nextBudgetMonthDate,
            attributionMonth: nextAttributionMonthDate,
            status: input.status,
            version: nextVersion,
            updatedAt: now
          })
          .where(and(eq(incomes.ledgerId, ledgerId), eq(incomes.id, incomeId), eq(incomes.version, existing.version), isNull(incomes.deletedAt)))
          .returning({ id: incomes.id });

        if (!updated) {
          throw new ConflictException('수입 내역이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
        }

        const previousItems = await tx
          .select({ id: incomeItems.id, itemType: incomeItems.itemType, amountCipher: incomeItems.amountCipher })
          .from(incomeItems)
          .where(and(eq(incomeItems.ledgerId, ledgerId), eq(incomeItems.incomeId, incomeId)));
        const previousNetAmount = previousItems.reduce((total, item) => {
          const amount = item.amountCipher ? this.crypto.decrypt(key, item.amountCipher, `ledger:${ledgerId}:income_items:${item.id}:amount:${nameVersion}`) : null;
          return total + BigInt(parseIntAmount(amount)) * (item.itemType === 'payment' ? BigInt(1) : -BigInt(1));
        }, BigInt(0));
        const nextNetAmount = items.reduce((total, item) => total + BigInt(parseIntAmount(item.amount)) * (item.itemType === 'payment' ? BigInt(1) : -BigInt(1)), BigInt(0));

        await this.replaceIncomeItems(tx, key, nameVersion, ledgerId, incomeId, items);
        await this.upsertIncomeDetails(tx, key, nameVersion, ledgerId, incomeId, input.details);

        let operationId: string | null = null;
        const statusChanged = existing.status !== input.status;
        const receivedAccountChanged = existing.status === 'received' && input.status === 'received' && existing.assetId !== input.assetId;
        const receivedAmountChanged = existing.status === 'received' && input.status === 'received' && existing.assetId === input.assetId && previousNetAmount !== nextNetAmount;
        if (statusChanged || (input.reflectAccountBalance && (receivedAmountChanged || receivedAccountChanged))) {
          operationId = randomUUID();
          const requestHash = createHmac('sha256', key).update(JSON.stringify(input)).digest();
          await tx.insert(operations).values({
            id: operationId,
            ledgerId,
            actorMemberId: access.memberId,
            operationType: statusChanged ? 'income_status_change' : 'income_balance_adjustment',
            idempotencyKey: randomUUID(),
            requestHash,
            requestHashKeyVersion: 1,
            createdAt: now,
            completedAt: now,
            resultExpiresAt: new Date(now.getTime() + 7 * 86400000)
          });
          if (statusChanged) {
            await tx.insert(incomeTransitions).values({
              id: randomUUID(),
              ledgerId,
              incomeId,
              operationId,
              fromStatus: existing.status,
              toStatus: input.status,
              createdAt: now
            });
          }
        }

        let adjustedAccount: IncomeAdjustedAccountDto | undefined;
        if (input.reflectAccountBalance && operationId && (statusChanged || receivedAmountChanged || receivedAccountChanged)) {
          if (receivedAccountChanged) {
            await this.applyAccountBalanceDelta(
              tx,
              key,
              nameVersion,
              ledgerId,
              access.memberId,
              access.role,
              existing.assetId,
              -previousNetAmount,
              input.previousBalanceAccountVersion ?? '0',
              operationId,
              now
            );
            adjustedAccount = await this.applyAccountBalanceDelta(
              tx,
              key,
              nameVersion,
              ledgerId,
              access.memberId,
              access.role,
              input.assetId,
              nextNetAmount,
              input.balanceAccountVersion ?? '0',
              operationId,
              now
            );
          } else {
            const addingReceivedIncome = statusChanged && input.status === 'received';
            const targetAssetId = statusChanged ? (addingReceivedIncome ? input.assetId : existing.assetId) : existing.assetId;
            const balanceDelta = statusChanged ? (addingReceivedIncome ? nextNetAmount : -previousNetAmount) : nextNetAmount - previousNetAmount;
            adjustedAccount = await this.applyAccountBalanceDelta(
              tx,
              key,
              nameVersion,
              ledgerId,
              access.memberId,
              access.role,
              targetAssetId,
              balanceDelta,
              input.balanceAccountVersion ?? '0',
              operationId,
              now
            );
          }
        }

        const auditId = randomUUID();
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: access.memberId,
          operationId,
          entityType: 'income',
          entityId: incomeId,
          action: 'updated',
          beforeCipher: enc(
            'audit_events',
            auditId,
            'before',
            JSON.stringify({
              status: existing.status,
              budgetMonth: existing.budgetMonth,
              incomeType: existing.incomeType,
              version: existing.version.toString()
            })
          ),
          afterCipher: enc('audit_events', auditId, 'after', JSON.stringify({ ...input, items, version: nextVersion.toString() })),
          occurredAt: now,
          actorKind: 'member'
        });

        const monthDates = existing.budgetMonth === nextBudgetMonthDate ? [nextBudgetMonthDate] : [existing.budgetMonth, nextBudgetMonthDate];
        await this.settlementTotals.markIncomeMonthsDirty(tx, ledgerId, monthDates);
        const affectedMonths = await this.computeAffectedMonthTotals(tx, key, nameVersion, ledgerId, monthDates);
        return { affectedMonths, adjustedAccount };
      });

      return { ok: true, id: incomeId, version: nextVersion.toString(), ...result };
    } finally {
      key.fill(0);
    }
  }

  async deleteIncome(auth: AuthenticatedRequest['authenticated'], ledgerId: string, incomeId: string, input: DeleteIncomeQueryInput, secret: string): Promise<IncomeDeleteResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const [existing] = await this.db.orm
        .select()
        .from(incomes)
        .where(and(eq(incomes.ledgerId, ledgerId), eq(incomes.id, incomeId), isNull(incomes.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundException('수입 내역을 찾을 수 없습니다.');
      if (input.version !== undefined && BigInt(input.version) !== existing.version) {
        throw new ConflictException('수입 내역이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
      }
      if (input.reflectAccountBalance && existing.status !== 'received') {
        throw new BadRequestException('입금 완료된 수입만 계좌 잔액에서 차감할 수 있습니다.');
      }

      const now = new Date();
      const nextVersion = existing.version + BigInt(1);
      const enc = (table: string, rowId: string, field: string, value: string) => this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`, nameVersion);

      const result = await this.db.orm.transaction(async (tx) => {
        const [deleted] = await tx
          .update(incomes)
          .set({
            deletedAt: now,
            updatedAt: now,
            version: nextVersion
          })
          .where(and(eq(incomes.ledgerId, ledgerId), eq(incomes.id, incomeId), eq(incomes.version, existing.version), isNull(incomes.deletedAt)))
          .returning({ id: incomes.id });

        if (!deleted) {
          throw new ConflictException('수입 내역이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
        }

        let adjustedAccount: IncomeAdjustedAccountDto | undefined;
        let operationId: string | null = null;
        if (input.reflectAccountBalance) {
          const previousItems = await tx
            .select({ id: incomeItems.id, itemType: incomeItems.itemType, amountCipher: incomeItems.amountCipher })
            .from(incomeItems)
            .where(and(eq(incomeItems.ledgerId, ledgerId), eq(incomeItems.incomeId, incomeId)));
          const netAmount = previousItems.reduce((total, item) => {
            const amount = item.amountCipher ? this.crypto.decrypt(key, item.amountCipher, `ledger:${ledgerId}:income_items:${item.id}:amount:${nameVersion}`) : null;
            return total + BigInt(parseIntAmount(amount)) * (item.itemType === 'payment' ? BigInt(1) : -BigInt(1));
          }, BigInt(0));

          operationId = randomUUID();
          const requestHash = createHmac('sha256', key)
            .update(JSON.stringify({ incomeId, version: input.version, reflectAccountBalance: true }))
            .digest();
          await tx.insert(operations).values({
            id: operationId,
            ledgerId,
            actorMemberId: access.memberId,
            operationType: 'income_deleted',
            idempotencyKey: randomUUID(),
            requestHash,
            requestHashKeyVersion: 1,
            createdAt: now,
            completedAt: now,
            resultExpiresAt: new Date(now.getTime() + 7 * 86400000)
          });
          adjustedAccount = await this.applyAccountBalanceDelta(
            tx,
            key,
            nameVersion,
            ledgerId,
            access.memberId,
            access.role,
            existing.assetId,
            -netAmount,
            input.balanceAccountVersion ?? '0',
            operationId,
            now
          );
        }

        const auditId = randomUUID();
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: access.memberId,
          entityType: 'income',
          entityId: incomeId,
          action: 'deleted',
          beforeCipher: enc('audit_events', auditId, 'before', JSON.stringify({ id: incomeId, budgetMonth: existing.budgetMonth, status: existing.status })),
          operationId,
          afterCipher: enc('audit_events', auditId, 'after', JSON.stringify({ id: incomeId, deleted: true, reflectAccountBalance: Boolean(adjustedAccount) })),
          occurredAt: now,
          actorKind: 'member'
        });

        await this.settlementTotals.markIncomeMonthsDirty(tx, ledgerId, [existing.budgetMonth]);
        const affectedMonths = await this.computeAffectedMonthTotals(tx, key, nameVersion, ledgerId, [existing.budgetMonth]);
        return { affectedMonths, adjustedAccount };
      });

      return { ok: true, ...result };
    } finally {
      key.fill(0);
    }
  }

  private validateIncomeItems(items: IncomeItemInput[]) {
    const hasPositivePayment = items.some((item) => item.itemType === 'payment' && item.amount !== null && Number(item.amount) > 0);
    if (!hasPositivePayment) {
      throw new BadRequestException('지급 항목에 1원 이상의 금액을 입력해 주세요.');
    }
    const paymentSum = items.filter((item) => item.itemType === 'payment').reduce((sum, item) => sum + parseIntAmount(item.amount), 0);
    const deductionSum = items.filter((item) => item.itemType === 'deduction').reduce((sum, item) => sum + parseIntAmount(item.amount), 0);
    if (paymentSum <= 0 || paymentSum < deductionSum) throw new BadRequestException('지급 합계와 공제 합계를 확인해 주세요.');
    if (!Number.isSafeInteger(paymentSum) || !Number.isSafeInteger(deductionSum) || !Number.isSafeInteger(paymentSum - deductionSum)) {
      throw new BadRequestException('금액 합계가 허용 범위를 벗어났습니다.');
    }
  }

  private async assertValidReferences(ledgerId: string, ownerMemberId: string, assetId: string, existingAssetId?: string, relatedAssetId?: string | null) {
    const [[memberRow], [assetRow], [relatedAssetRow]] = await Promise.all([
      this.db.orm
        .select({ id: ledgerMembers.id })
        .from(ledgerMembers)
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, ownerMemberId), isNull(ledgerMembers.hiddenAt)))
        .limit(1),
      this.db.orm
        .select({ id: assets.id, subtype: assets.subtype, status: assets.status })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, assetId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false)))
        .limit(1),
      relatedAssetId
        ? this.db.orm
            .select({ id: assets.id })
            .from(assets)
            .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, relatedAssetId), ne(assets.status, 'deleted'), eq(assets.isPrivate, false)))
            .limit(1)
        : Promise.resolve([])
    ]);

    if (!memberRow) throw new BadRequestException('귀속 구성원을 확인할 수 없습니다.');
    if (!assetRow || !DEPOSIT_ACCOUNT_SUBTYPES.has(assetRow.subtype) || (assetRow.status !== 'active' && assetRow.id !== existingAssetId)) {
      throw new BadRequestException('입금 계좌를 확인할 수 없습니다.');
    }
    if (relatedAssetId && !relatedAssetRow) {
      throw new BadRequestException('관련 자산을 확인할 수 없습니다.');
    }
  }

  private async replaceIncomeItems(tx: DbTransaction, key: Buffer, nameVersion: number, ledgerId: string, incomeId: string, items: IncomeItemInput[]) {
    await tx.delete(incomeItems).where(and(eq(incomeItems.ledgerId, ledgerId), eq(incomeItems.incomeId, incomeId)));
    if (!items.length) return;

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

  private async upsertIncomeDetails(tx: DbTransaction, key: Buffer, nameVersion: number, ledgerId: string, incomeId: string, details: IncomeDetailsInput | undefined) {
    const normalized = this.normalizeDetails(details);
    const [existing] = await tx
      .select({ id: incomeDetails.id })
      .from(incomeDetails)
      .where(and(eq(incomeDetails.ledgerId, ledgerId), eq(incomeDetails.incomeId, incomeId)))
      .limit(1);

    if (!normalized) {
      if (existing) {
        await tx.delete(incomeDetails).where(and(eq(incomeDetails.ledgerId, ledgerId), eq(incomeDetails.id, existing.id)));
      }
      return;
    }

    const detailId = existing?.id ?? randomUUID();
    const { employment, relatedAssetId, ...facts } = normalized;
    const encDetail = (field: string, value: string | null) =>
      value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:income_details:${detailId}:${field}:${nameVersion}`, nameVersion);

    if (existing) {
      await tx
        .update(incomeDetails)
        .set({
          relatedAssetId: relatedAssetId ?? null,
          employmentTypeCipher: encDetail('employment_type', employment ?? null),
          attributedFactsCipher: encDetail('attributed_facts', JSON.stringify(facts))!,
          detailsVersion: 1
        })
        .where(and(eq(incomeDetails.ledgerId, ledgerId), eq(incomeDetails.id, detailId)));
    } else {
      await tx.insert(incomeDetails).values({
        id: detailId,
        ledgerId,
        incomeId,
        relatedAssetId: relatedAssetId ?? null,
        employmentTypeCipher: encDetail('employment_type', employment ?? null),
        attributedFactsCipher: encDetail('attributed_facts', JSON.stringify(facts))!,
        detailsVersion: 1
      });
    }
  }

  private normalizeDetails(details: IncomeDetailsInput | undefined): IncomeDetailsInput | null {
    if (!details) return null;
    const cleanedEntries = Object.entries(details).filter(([, value]) => value !== undefined && value !== '' && value !== null);
    if (!cleanedEntries.length) return null;
    return Object.fromEntries(cleanedEntries) as IncomeDetailsInput;
  }

  private async applyAccountBalanceDelta(
    tx: DbTransaction,
    key: Buffer,
    nameVersion: number,
    ledgerId: string,
    actorMemberId: string,
    actorRole: string | null,
    assetId: string,
    balanceDelta: bigint,
    balanceAccountVersion: string,
    operationId: string,
    now: Date
  ): Promise<IncomeAdjustedAccountDto> {
    const [asset] = await tx
      .select()
      .from(assets)
      .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, assetId), ne(assets.status, 'deleted')))
      .limit(1);

    if (!asset || asset.subtype !== 'bank_account' || asset.valuationMode !== 'manual') {
      throw new BadRequestException('선택한 계좌의 잔액에 수입을 반영할 수 없습니다.');
    }
    if (BigInt(balanceAccountVersion) !== asset.version) {
      throw new ConflictException('입금 계좌 잔액이 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
    }

    const previousBalance = asset.balanceCipher ? this.crypto.decrypt(key, asset.balanceCipher, `ledger:${ledgerId}:assets:${asset.id}:balance:${nameVersion}`) : '0';
    const nextBalance = BigInt(previousBalance ?? '0') + balanceDelta;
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
      throw new ConflictException('입금 계좌 잔액이 변경되었어요. 다시 불러온 뒤 저장해 주세요.');
    }

    const assetEventId = randomUUID();
    await tx.insert(assetEvents).values({
      id: assetEventId,
      ledgerId,
      assetId: asset.id,
      operationId,
      kind: 'income_status_change',
      valueKind: 'balance',
      effectRole: balanceDelta >= BigInt(0) ? 'destination' : 'source',
      beforeCipher: this.crypto.encrypt(key, previousBalance ?? '0', `ledger:${ledgerId}:asset_events:${assetEventId}:before:${nameVersion}`, nameVersion),
      afterCipher: this.crypto.encrypt(key, nextBalance.toString(), `ledger:${ledgerId}:asset_events:${assetEventId}:after:${nameVersion}`, nameVersion),
      deltaCipher: this.crypto.encrypt(key, balanceDelta.toString(), `ledger:${ledgerId}:asset_events:${assetEventId}:delta:${nameVersion}`, nameVersion),
      actorMemberId,
      occurredAt: now
    });

    return { id: updatedAsset.id, balance: nextBalance.toString(), version: updatedAsset.version.toString() };
  }

  private async computeAffectedMonthTotals(tx: DbTransaction, key: Buffer, nameVersion: number, ledgerId: string, monthDates: string[]): Promise<AffectedMonthIncomeSummaryDto[]> {
    const uniqueMonths = Array.from(new Set(monthDates));
    if (!uniqueMonths.length) return [];

    const monthIncomeRows = await tx
      .select({ id: incomes.id, budgetMonth: incomes.budgetMonth })
      .from(incomes)
      .where(and(eq(incomes.ledgerId, ledgerId), inArray(incomes.budgetMonth, uniqueMonths), isNull(incomes.deletedAt)));

    const incomeIds = monthIncomeRows.map((row) => row.id);
    const itemRows = incomeIds.length
      ? await tx
          .select({ incomeId: incomeItems.incomeId, id: incomeItems.id, itemType: incomeItems.itemType, amountCipher: incomeItems.amountCipher })
          .from(incomeItems)
          .where(and(eq(incomeItems.ledgerId, ledgerId), inArray(incomeItems.incomeId, incomeIds)))
      : [];

    const netByIncomeId = new Map<string, number>();
    for (const item of itemRows) {
      const amount = parseIntAmount(item.amountCipher ? this.crypto.decrypt(key, item.amountCipher, `ledger:${ledgerId}:income_items:${item.id}:amount:${nameVersion}`) : null);
      const current = netByIncomeId.get(item.incomeId) ?? 0;
      netByIncomeId.set(item.incomeId, current + (item.itemType === 'payment' ? amount : -amount));
    }

    return uniqueMonths.map((monthDate) => {
      const netTotal = monthIncomeRows.filter((row) => row.budgetMonth === monthDate).reduce((sum, row) => sum + (netByIncomeId.get(row.id) ?? 0), 0);
      return { month: fromMonthDate(monthDate), netTotal };
    });
  }
}
