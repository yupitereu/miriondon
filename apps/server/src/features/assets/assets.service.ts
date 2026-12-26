import { randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { metalForSubtype, metalValue, getKstDateParts, supportsAssetPrincipal, ASSET_KIND_VALUES, ASSET_SUBTYPE_VALUES, METAL_UNIT_VALUES } from '@repo/domain';
import { and, asc, desc, eq, inArray, isNull, lt, ne, or } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assetEvents,
  assets,
  cardIssuerBillingCycles,
  cards,
  categories,
  expenseOccurrences,
  expenses,
  fundAdjustmentAllocations,
  fundAdjustments,
  incomeItems,
  incomes,
  ledgerMonths,
  ledgers,
  marketPrices,
  monthlyBudgets,
  receivableReceipts,
  receivables
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';
import { cycleKey, resolveCardBilling } from '../settlement/card-billing.calculator';
import { SettlementTotalsService } from '../settlement/settlement-totals.service';

import type {
  AssetExpectedFlowDto,
  AssetMarketQuoteDto,
  AssetOverviewItemDto,
  AssetReceivablePersonSummaryDto,
  AssetStateDto,
  AssetsOverviewResponseDto,
  GoldReferenceRateDto,
  UpdateAssetBalanceInput,
  UpdateAssetBalanceResponseDto
} from './assets.dto';

const FX_SUBTYPES = new Set(['foreign_currency_account', 'foreign_cash']);

const toSafeInt = (value: string | null | undefined): number => {
  const num = Number(value ?? '0');
  return Number.isFinite(num) ? Math.trunc(num) : 0;
};

const toSafeNumber = (value: string | null | undefined): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

const formatMonthDayLabel = (isoDate: string | null | undefined): string => {
  if (!isoDate) return '예정일 미정';
  const parts = isoDate.split('-');
  if (parts.length < 3) return isoDate;
  return `${Number(parts[1])}.${Number(parts[2])}`;
};

const toRoParticle = (word: string): string => {
  const trimmed = word.trim();
  const code = trimmed.charCodeAt(trimmed.length - 1);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    return jong === 0 || jong === 8 ? '로' : '으로';
  }
  return '로';
};

@Injectable()
export class AssetsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService,
    private readonly settlementTotals: SettlementTotalsService
  ) {}

  async getAssetsOverview(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string): Promise<AssetsOverviewResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const decrypt = (cipher: Buffer | null | undefined, table: string, rowId: string, field: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${rowId}:${field}:${nameVersion}`) : null;

      const { year: currentMonthYear, month: currentMonthNumber, monthDate: currentMonthIso } = getKstDateParts();
      const nextMonthIso = new Date(Date.UTC(currentMonthYear, currentMonthNumber, 1)).toISOString().slice(0, 10);

      const [
        [ledgerRow],
        assetRows,
        exchangeRateRows,
        metalRows,
        pendingIncomeRows,
        pendingExpenseRows,
        receivableRows,
        receiptRows,
        activeCategoryRows,
        [currentMonthRow],
        adjustmentRows,
        adjustmentAllocationRows,
        cardRows,
        billingCycleRows
      ] = await Promise.all([
        this.db.orm.select({ nameCipher: ledgers.nameCipher }).from(ledgers).where(eq(ledgers.id, ledgerId)).limit(1),
        this.db.orm
          .select()
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), eq(assets.status, 'active'), or(eq(assets.isPrivate, false), eq(assets.ownerMemberId, access.memberId))))
          .orderBy(asc(assets.sortOrder), asc(assets.createdAt)),
        this.db.orm
          .select()
          .from(marketPrices)
          .where(and(eq(marketPrices.priceKind, 'exchange_rate'), eq(marketPrices.quoteCurrency, 'KRW')))
          .orderBy(desc(marketPrices.quotedAt), desc(marketPrices.fetchedAt), desc(marketPrices.id)),
        this.db.orm
          .selectDistinctOn([marketPrices.priceKind])
          .from(marketPrices)
          .where(and(inArray(marketPrices.priceKind, ['gold', 'silver']), eq(marketPrices.quoteCurrency, 'KRW'), eq(marketPrices.baseUnit, 'g')))
          .orderBy(marketPrices.priceKind, desc(marketPrices.quotedAt), desc(marketPrices.fetchedAt), desc(marketPrices.id)),
        this.db.orm
          .select({
            id: incomes.id,
            assetId: incomes.assetId,
            titleCipher: incomes.titleCipher,
            paymentDate: incomes.paymentDate
          })
          .from(incomes)
          .where(and(eq(incomes.ledgerId, ledgerId), isNull(incomes.deletedAt), eq(incomes.status, 'pending'), or(isNull(incomes.paymentDate), lt(incomes.paymentDate, nextMonthIso)))),
        this.db.orm
          .select({
            occurrenceId: expenseOccurrences.id,
            expenseId: expenseOccurrences.expenseId,
            status: expenseOccurrences.status,
            scheduledOn: expenseOccurrences.scheduledOn,
            budgetMonth: expenseOccurrences.budgetMonth,
            installmentNo: expenseOccurrences.installmentNo,
            fundingAssetId: expenseOccurrences.fundingAssetId,
            paymentAssetId: expenseOccurrences.paymentAssetId,
            payableCipher: expenseOccurrences.payableCipher,
            cardId: expenses.cardId,
            transactionDate: expenses.transactionDate,
            merchantCipher: expenses.merchantCipher,
            memoCipher: expenses.memoCipher
          })
          .from(expenseOccurrences)
          .innerJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
          .where(
            and(
              eq(expenseOccurrences.ledgerId, ledgerId),
              isNull(expenseOccurrences.deletedAt),
              isNull(expenses.deletedAt),
              inArray(expenseOccurrences.status, ['needs_preparation', 'pending']),
              or(isNull(expenseOccurrences.scheduledOn), lt(expenseOccurrences.scheduledOn, nextMonthIso))
            )
          ),
        this.db.orm
          .select({
            receivable: receivables,
            expenseId: expenses.id,
            merchantCipher: expenses.merchantCipher,
            memoCipher: expenses.memoCipher,
            transactionDate: expenses.transactionDate
          })
          .from(receivables)
          .leftJoin(expenseOccurrences, and(eq(expenseOccurrences.ledgerId, receivables.ledgerId), eq(expenseOccurrences.id, receivables.occurrenceId)))
          .leftJoin(expenses, and(eq(expenses.ledgerId, expenseOccurrences.ledgerId), eq(expenses.id, expenseOccurrences.expenseId)))
          .where(and(eq(receivables.ledgerId, ledgerId), eq(receivables.state, 'active'), or(isNull(expenseOccurrences.budgetMonth), lt(expenseOccurrences.budgetMonth, nextMonthIso)))),
        this.db.orm.select().from(receivableReceipts).where(eq(receivableReceipts.ledgerId, ledgerId)),
        this.db.orm
          .select({ id: categories.id, defaultBudgetCipher: categories.defaultBudgetCipher })
          .from(categories)
          .where(and(eq(categories.ledgerId, ledgerId), eq(categories.status, 'active'))),
        this.db.orm
          .select({ id: ledgerMonths.id, totalsVersion: ledgerMonths.totalsVersion })
          .from(ledgerMonths)
          .where(and(eq(ledgerMonths.ledgerId, ledgerId), eq(ledgerMonths.month, currentMonthIso)))
          .limit(1),
        this.db.orm.select().from(fundAdjustments).where(eq(fundAdjustments.ledgerId, ledgerId)),
        this.db.orm.select().from(fundAdjustmentAllocations).where(eq(fundAdjustmentAllocations.ledgerId, ledgerId)),
        this.db.orm
          .select({
            id: cards.id,
            cardType: cards.cardType,
            paymentDay: cards.paymentDay,
            issuerCipher: cards.issuerCipher,
            displayNameCipher: cards.displayNameCipher
          })
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted'))),
        this.db.orm.select().from(cardIssuerBillingCycles)
      ]);

      const pendingIncomeIds = pendingIncomeRows.map((row) => row.id);
      const [pendingIncomeItemRows, monthlyBudgetRows] = await Promise.all([
        pendingIncomeIds.length
          ? this.db.orm
              .select({ id: incomeItems.id, incomeId: incomeItems.incomeId, itemType: incomeItems.itemType, amountCipher: incomeItems.amountCipher })
              .from(incomeItems)
              .where(and(eq(incomeItems.ledgerId, ledgerId), inArray(incomeItems.incomeId, pendingIncomeIds)))
          : Promise.resolve([]),
        currentMonthRow
          ? this.db.orm
              .select({ categoryId: monthlyBudgets.categoryId, id: monthlyBudgets.id, budgetCipher: monthlyBudgets.budgetCipher })
              .from(monthlyBudgets)
              .where(and(eq(monthlyBudgets.ledgerId, ledgerId), eq(monthlyBudgets.monthId, currentMonthRow.id)))
          : Promise.resolve([])
      ]);

      const currentMonthSources = currentMonthRow ? [{ id: currentMonthRow.id, month: currentMonthIso, totalsVersion: currentMonthRow.totalsVersion }] : [];
      const [{ carry: currentMonthCarryOverByCategory }, currentMonthTotals] = await Promise.all([
        this.settlementTotals.readCarryOver(ledgerId, currentMonthYear, currentMonthNumber, key, nameVersion),
        (async () => {
          await this.settlementTotals.ensureMonthlyTotals(ledgerId, currentMonthSources, key, nameVersion);
          return this.settlementTotals.readMonthlyTotals(ledgerId, currentMonthSources, key);
        })()
      ]);

      const ledgerName = decrypt(ledgerRow?.nameCipher, 'ledgers', ledgerId, 'name') ?? '가계부';

      // Build latest exchange rates map (currency code -> per 1 unit rate)
      const fxRateByCurrency = new Map<string, { ratePerUnit: number; provider: string; quotedAt: string }>();
      for (const row of exchangeRateRows) {
        const isPer100 = row.baseUnit.endsWith('(100)');
        const code = isPer100 ? row.baseUnit.slice(0, -5) : row.baseUnit;
        if (fxRateByCurrency.has(code)) continue;
        const parsed = toSafeNumber(row.price);
        if (parsed === null) continue;
        fxRateByCurrency.set(code, {
          ratePerUnit: isPer100 ? parsed / 100 : parsed,
          provider: row.provider,
          quotedAt: row.quotedAt.toISOString()
        });
      }

      // 단가를 원 단위로 먼저 반올림하면 kg 보유액의 오차가 커지므로 최종 평가액만 반올림한다.
      const referenceRate = (metal: 'gold' | 'silver'): GoldReferenceRateDto | null => {
        const price = metalRows.find((row) => row.priceKind === metal);
        const rate = price ? toSafeNumber(price.price) : null;
        return price && rate !== null
          ? {
              gramPrice: price.price,
              ratePerGram: Number(metalValue(price.price, 'g')),
              ratePerDon: Number(metalValue(price.price, '돈')),
              provider: price.provider,
              quotedAt: price.quotedAt.toISOString()
            }
          : null;
      };
      const goldReferenceRate = referenceRate('gold');
      const silverReferenceRate = referenceRate('silver');

      // Expected flows per asset (sort by actual ISO date so year boundaries order correctly)
      const flowsByAssetId = new Map<string, Array<{ flow: AssetExpectedFlowDto; sortDate: string | null }>>();
      const pushFlow = (assetId: string, flow: AssetExpectedFlowDto, sortDate: string | null = null) => {
        const list = flowsByAssetId.get(assetId) ?? [];
        list.push({ flow, sortDate });
        flowsByAssetId.set(assetId, list);
      };

      // 1. Planned incomes (pending)
      const incomeItemsByIncomeId = new Map<string, number>();
      for (const item of pendingIncomeItemRows) {
        const amount = toSafeInt(decrypt(item.amountCipher, 'income_items', item.id, 'amount'));
        const signed = item.itemType === 'deduction' ? -amount : amount;
        incomeItemsByIncomeId.set(item.incomeId, (incomeItemsByIncomeId.get(item.incomeId) ?? 0) + signed);
      }
      for (const inc of pendingIncomeRows) {
        const net = Math.max(0, incomeItemsByIncomeId.get(inc.id) ?? 0);
        if (net === 0) continue;
        const title = decrypt(inc.titleCipher, 'incomes', inc.id, 'title') ?? '입금 예정';
        pushFlow(
          inc.assetId,
          {
            id: `inc-${inc.id}`,
            direction: 'inflow',
            kind: 'planned-income',
            label: title,
            subLabel: `${formatMonthDayLabel(inc.paymentDate)} 입금 예정`,
            ...(inc.paymentDate ? { dueDate: inc.paymentDate } : {}),
            amount: net
          },
          inc.paymentDate
        );
      }

      const cardById = new Map(
        cardRows.map((row) => [
          row.id,
          {
            cardType: row.cardType,
            paymentDay: row.paymentDay,
            issuer: decrypt(row.issuerCipher, 'cards', row.id, 'issuer') ?? '',
            displayName: decrypt(row.displayNameCipher, 'cards', row.id, 'display_name') ?? '카드'
          }
        ])
      );
      const billingCycleByKey = new Map(billingCycleRows.map((row) => [cycleKey(row.issuer, row.paymentDay), row]));
      const assetNameById = new Map(assetRows.map((row) => [row.id, decrypt(row.nameCipher, 'assets', row.id, 'name') ?? '계좌']));
      for (const occ of pendingExpenseRows) {
        const payable = Math.max(0, toSafeInt(decrypt(occ.payableCipher, 'expense_occurrences', occ.occurrenceId, 'payable')));
        if (payable === 0) continue;
        const merchant = decrypt(occ.merchantCipher, 'expenses', occ.expenseId, 'merchant') ?? '납부 예정 지출';
        const memo = decrypt(occ.memoCipher, 'expenses', occ.expenseId, 'memo')?.trim();
        const card = occ.cardId ? cardById.get(occ.cardId) : undefined;
        const billing =
          card?.cardType === 'credit' && card.paymentDay
            ? resolveCardBilling(
                { transactionDate: occ.transactionDate, installmentNo: occ.installmentNo, budgetMonth: occ.budgetMonth },
                card.paymentDay,
                billingCycleByKey.get(cycleKey(card.issuer, card.paymentDay))
              )
            : undefined;
        const dueDate = billing?.withdrawalIso ?? occ.scheduledOn;
        const date = billing?.withdrawalDate ?? formatMonthDayLabel(occ.scheduledOn);
        const cardMeta = billing && card && occ.cardId ? { cardId: occ.cardId, cardName: card.displayName } : {};
        const common = {
          kind: 'fund-reserve' as const,
          label: memo && memo !== merchant ? `${merchant} · ${memo}` : merchant,
          amount: payable,
          ...(dueDate ? { dueDate } : {}),
          ...cardMeta
        };
        // 준비금 이체는 양쪽 계좌에 함께 표시하고, 실제 납부는 결제 계좌에서 한 번만 차감한다.
        if (occ.status === 'needs_preparation' && occ.fundingAssetId && occ.fundingAssetId !== occ.paymentAssetId) {
          const paymentAssetName = assetNameById.get(occ.paymentAssetId) ?? '결제 계좌';
          pushFlow(
            occ.fundingAssetId,
            {
              ...common,
              id: `transfer-out-${occ.occurrenceId}`,
              transferAccountId: occ.paymentAssetId,
              direction: 'outflow',
              subLabel: `${paymentAssetName}${toRoParticle(paymentAssetName)} 송금 · ${date} 납부`
            },
            dueDate
          );
          pushFlow(
            occ.paymentAssetId,
            {
              ...common,
              id: `transfer-in-${occ.occurrenceId}`,
              transferAccountId: occ.fundingAssetId,
              direction: 'inflow',
              subLabel: `${assetNameById.get(occ.fundingAssetId) ?? '송금 계좌'}에서 입금 · ${date} 납부`
            },
            dueDate
          );
        }
        pushFlow(
          occ.paymentAssetId,
          {
            ...common,
            id: `occ-${occ.occurrenceId}`,
            direction: 'outflow',
            subLabel: `${date} 납부`
          },
          dueDate
        );
      }

      // 2-2. Fund adjustments
      const allocatedByAdjId = new Map<string, number>();
      for (const alloc of adjustmentAllocationRows) {
        const amt = toSafeInt(decrypt(alloc.amountCipher, 'fund_adjustment_allocations', alloc.id, 'amount'));
        allocatedByAdjId.set(alloc.adjustmentId, (allocatedByAdjId.get(alloc.adjustmentId) ?? 0) + amt);
      }
      const netAdjByPair = new Map<string, { sourceAssetId: string | null; assetId: string; netAdj: number }>();
      for (const adj of adjustmentRows) {
        const amt = toSafeInt(decrypt(adj.amountCipher, 'fund_adjustments', adj.id, 'amount'));
        const remaining = amt - (allocatedByAdjId.get(adj.id) ?? 0);
        if (remaining === 0) continue;
        const pairKey = `${adj.sourceAssetId ?? ''}:${adj.assetId}`;
        const existing = netAdjByPair.get(pairKey);
        if (existing) {
          existing.netAdj += remaining;
        } else {
          netAdjByPair.set(pairKey, { sourceAssetId: adj.sourceAssetId ?? null, assetId: adj.assetId, netAdj: remaining });
        }
      }
      for (const [pairKey, { sourceAssetId, assetId, netAdj }] of netAdjByPair.entries()) {
        if (netAdj === 0) continue;
        const sourceName = sourceAssetId ? (assetNameById.get(sourceAssetId) ?? '송금 계좌') : null;
        const destName = assetNameById.get(assetId) ?? '결제 계좌';
        const absAmt = Math.abs(netAdj);
        if (netAdj < 0) {
          if (sourceAssetId) {
            pushFlow(sourceAssetId, {
              id: `adj-src-${pairKey}`,
              transferAccountId: assetId,
              direction: 'inflow',
              kind: 'fund-reserve',
              label: `${destName} 납부 조정`,
              subLabel: '미리 옮겨둔 금액 차감',
              amount: absAmt
            });
          }
          pushFlow(assetId, {
            id: `adj-dst-${pairKey}`,
            transferAccountId: sourceAssetId ?? undefined,
            direction: 'outflow',
            kind: 'fund-reserve',
            label: sourceName ? `${sourceName} 납부 조정` : '납부 조정',
            subLabel: '미리 옮겨둔 금액 반영',
            amount: absAmt
          });
        } else {
          if (sourceAssetId) {
            pushFlow(sourceAssetId, {
              id: `adj-src-${pairKey}`,
              transferAccountId: assetId,
              direction: 'outflow',
              kind: 'fund-reserve',
              label: `${destName} 납부 조정`,
              subLabel: '추가 송금 필요 금액',
              amount: absAmt
            });
          }
          pushFlow(assetId, {
            id: `adj-dst-${pairKey}`,
            transferAccountId: sourceAssetId ?? undefined,
            direction: 'inflow',
            kind: 'fund-reserve',
            label: sourceName ? `${sourceName} 납부 조정` : '납부 조정',
            subLabel: '추가 입금 예정 금액',
            amount: absAmt
          });
        }
      }

      // 3. Active receivables & per-person summary
      const receivedByReceivableId = new Map<string, number>();
      for (const r of receiptRows) {
        const amt = toSafeInt(decrypt(r.amountCipher, 'receivable_receipts', r.id, 'amount'));
        const delta = r.entryKind === 'correction' ? -amt : amt;
        receivedByReceivableId.set(r.receivableId, (receivedByReceivableId.get(r.receivableId) ?? 0) + delta);
      }

      const personReceivableMap = new Map<string, AssetReceivablePersonSummaryDto>();
      let totalUncollected = 0;
      for (const { receivable: rec, expenseId, merchantCipher, memoCipher, transactionDate } of receivableRows) {
        const target = toSafeInt(decrypt(rec.targetCipher, 'receivables', rec.id, 'target'));
        const received = receivedByReceivableId.get(rec.id) ?? 0;
        const remaining = Math.max(0, target - received);
        if (remaining === 0) continue;

        totalUncollected += remaining;
        const personMemberId = rec.counterpartyMemberId;
        const personName = personMemberId ? null : (decrypt(rec.counterpartyNameCipher, 'receivables', rec.id, 'counterparty_name') ?? '외부인');
        const personKey = personMemberId ? `member:${personMemberId}` : `name:${personName}`;
        const existingPerson = personReceivableMap.get(personKey);
        if (existingPerson) {
          existingPerson.amount += remaining;
          existingPerson.count += 1;
        } else {
          personReceivableMap.set(personKey, {
            key: personKey,
            personName,
            personMemberId,
            amount: remaining,
            count: 1
          });
        }

        if (rec.sourceAssetId) {
          const merchant = expenseId ? decrypt(merchantCipher, 'expenses', expenseId, 'merchant')?.trim() : null;
          const memo = expenseId ? decrypt(memoCipher, 'expenses', expenseId, 'memo')?.trim() : null;
          const label = merchant ? (memo && memo !== merchant ? `${merchant} · ${memo}` : merchant) : '1/N 정산';
          const subParts = [personName, transactionDate ? `${formatMonthDayLabel(transactionDate)} 거래` : null, '1/N 정산'].filter(Boolean);
          pushFlow(rec.sourceAssetId, {
            id: `rec-${rec.id}`,
            direction: 'inflow',
            kind: 'receivable',
            label,
            subLabel: subParts.join(' · '),
            ...(personMemberId ? { counterpartyMemberId: personMemberId } : {}),
            amount: remaining
          });
        }
      }

      // 자산 현황의 비교 기준도 월별 결산과 동일하게 예산·이월금·지출을 합산한다.
      const currentMonthBudgetMap = new Map<string, number>();
      for (const b of monthlyBudgetRows) {
        currentMonthBudgetMap.set(b.categoryId, toSafeInt(decrypt(b.budgetCipher, 'monthly_budgets', b.id, 'budget')));
      }
      const totalCurrentMonthBudget = activeCategoryRows.reduce((sum, cat) => {
        const fallback = toSafeInt(decrypt(cat.defaultBudgetCipher, 'categories', cat.id, 'default_budget'));
        return sum + (monthlyBudgetRows.length > 0 ? (currentMonthBudgetMap.get(cat.id) ?? 0) : fallback);
      }, 0);
      const currentMonthTotalsByCategory = new Map(currentMonthTotals.map((total) => [total.categoryId, total]));
      const totalCurrentMonthCarryOver = activeCategoryRows.reduce((sum, cat) => sum + (currentMonthCarryOverByCategory.get(cat.id) ?? 0), 0);
      const totalCurrentMonthSpent = activeCategoryRows.reduce((sum, cat) => sum + (currentMonthTotalsByCategory.get(cat.id)?.expense ?? 0), 0);
      const livingBudgetBaseline = totalCurrentMonthBudget + totalCurrentMonthCarryOver - totalCurrentMonthSpent;

      // Map asset rows
      const mappedAssets: AssetOverviewItemDto[] = assetRows.map((row) => {
        const name = assetNameById.get(row.id) ?? '자산';
        const rawInstitution = decrypt(row.institutionCipher, 'assets', row.id, 'institution')?.trim() || null;
        const memo = decrypt(row.noteCipher, 'assets', row.id, 'note');
        const rawCounterparty = (row.counterpartyMemberId ? null : decrypt(row.counterpartyNameCipher, 'assets', row.id, 'counterparty_name'))?.trim() || null;
        const isCounterpartyKind = row.kind === 'receivable_deposit' || row.kind === 'liability';
        const counterparty = rawCounterparty ?? (isCounterpartyKind ? rawInstitution : null);
        const institution = isCounterpartyKind ? null : rawInstitution;

        const isFx = FX_SUBTYPES.has(row.subtype) || (row.currency !== null && row.currency !== 'KRW' && row.quantityCipher !== null);
        const metal = metalForSubtype(row.subtype);
        const isMarketQuoted = row.valuationMode === 'market' && (isFx || metal);

        let marketQuote: AssetMarketQuoteDto | null = null;
        let currentValuation: number | null = null;

        if (isMarketQuoted) {
          const rawQuantity = decrypt(row.quantityCipher, 'assets', row.id, 'quantity') ?? '0';
          const quantity = toSafeNumber(rawQuantity) ?? 0;
          if (metal) {
            const rate = metal === 'silver' ? silverReferenceRate : goldReferenceRate;
            const unitLabel = row.quantityUnit ?? '돈';
            const ratePerUnit = rate ? Number(metalValue(rate.gramPrice, unitLabel)) : null;
            marketQuote = {
              assetKind: metal,
              unitLabel,
              quantity,
              ratePerUnit,
              rateSource: rate?.provider ?? null,
              rateUpdatedAt: rate?.quotedAt ?? null
            };
            currentValuation = rate ? Number(metalValue(rate.gramPrice, unitLabel, rawQuantity)) : null;
          } else {
            const currencyCode = row.currency ?? row.quantityUnit ?? 'USD';
            const fx = fxRateByCurrency.get(currencyCode);
            const ratePerUnit = fx ? fx.ratePerUnit : null;
            marketQuote = {
              assetKind: 'fx',
              unitLabel: currencyCode,
              quantity,
              ratePerUnit,
              rateSource: fx?.provider ?? null,
              rateUpdatedAt: fx?.quotedAt ?? null
            };
            currentValuation = ratePerUnit !== null ? Math.round(quantity * ratePerUnit) : null;
          }
        } else {
          const rawBalance = decrypt(row.balanceCipher, 'assets', row.id, 'balance');
          currentValuation = rawBalance !== null ? toSafeInt(rawBalance) : 0;
        }

        const rawPrincipal = decrypt(row.principalCipher, 'assets', row.id, 'principal');
        const principal = rawPrincipal !== null ? toSafeInt(rawPrincipal) : null;

        return {
          id: row.id,
          name,
          institution,
          kind: row.kind as (typeof ASSET_KIND_VALUES)[number],
          subtype: row.subtype as (typeof ASSET_SUBTYPE_VALUES)[number],
          currency: row.currency,
          ownerMemberId: row.ownerMemberId,
          isPrivate: row.isPrivate,
          canEdit: true,
          currentValuation,
          principal,
          memo,
          counterparty,
          counterpartyMemberId: row.counterpartyMemberId,
          marketQuote,
          expectedFlows: [...(flowsByAssetId.get(row.id) ?? [])]
            .sort((a, b) => {
              if (a.sortDate && b.sortDate) return a.sortDate.localeCompare(b.sortDate);
              if (a.sortDate) return -1;
              if (b.sortDate) return 1;
              return 0;
            })
            .map((entry) => entry.flow),
          sortOrder: row.sortOrder,
          version: row.version.toString(),
          updatedAt: row.updatedAt.toISOString()
        };
      });

      return {
        ledgerId,
        ledgerName,
        role: access.role as 'owner' | 'admin' | 'member',
        myMemberId: access.memberId,
        assets: mappedAssets,
        livingBudgetBaseline,
        receivablesByPerson: Array.from(personReceivableMap.values()).sort((a, b) => b.amount - a.amount),
        totalUncollected,
        goldReferenceRate,
        silverReferenceRate
      };
    } finally {
      key.fill(0);
    }
  }

  /** 시세·거래 예정 내역을 조회하지 않고 가계부의 활성·사용 중지 자산 상태를 반환한다. */
  async getAssetStates(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string): Promise<AssetStateDto[]> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const rows = await this.db.orm
        .select({
          id: assets.id,
          balanceCipher: assets.balanceCipher,
          principalCipher: assets.principalCipher,
          quantityCipher: assets.quantityCipher,
          quantityUnit: assets.quantityUnit,
          valuationMode: assets.valuationMode,
          version: assets.version
        })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted'), or(eq(assets.isPrivate, false), eq(assets.ownerMemberId, access.memberId))));

      return rows.map((asset) => {
        const decrypt = (cipher: Buffer | null, field: string) => (cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:assets:${asset.id}:${field}:${nameVersion}`) : null);
        return {
          id: asset.id,
          balance: asset.valuationMode === 'manual' ? (decrypt(asset.balanceCipher, 'balance') ?? '0') : null,
          principal: decrypt(asset.principalCipher, 'principal'),
          quantity: decrypt(asset.quantityCipher, 'quantity'),
          quantityUnit: asset.quantityUnit,
          version: asset.version.toString()
        };
      });
    } finally {
      key.fill(0);
    }
  }

  /** 잔액·보유량을 변경한 이력과 확정된 자산 상태를 같은 버전으로 유지한다. */
  async updateAssetBalance(auth: AuthenticatedRequest['authenticated'], ledgerId: string, assetId: string, input: UpdateAssetBalanceInput, secret: string): Promise<UpdateAssetBalanceResponseDto> {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const [asset] = await this.db.orm
        .select()
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, assetId), ne(assets.status, 'deleted')))
        .limit(1);
      if (!asset || (asset.isPrivate && asset.ownerMemberId !== access.memberId)) throw new NotFoundException('자산을 찾을 수 없습니다.');
      if (BigInt(input.version) !== asset.version) {
        throw new ConflictException('자산 정보가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
      }

      const now = new Date();
      const nextVersion = asset.version + BigInt(1);
      const versionFilter = and(eq(assets.ledgerId, ledgerId), eq(assets.id, assetId), eq(assets.version, asset.version), ne(assets.status, 'deleted'));

      if (input.principal !== undefined && input.principal !== null && !supportsAssetPrincipal(asset.kind, asset.subtype)) {
        throw new BadRequestException('이 자산 유형에는 투자 원금을 입력할 수 없습니다.');
      }

      const existingPrincipal = asset.principalCipher ? this.crypto.decrypt(key, asset.principalCipher, `ledger:${ledgerId}:assets:${assetId}:principal:${nameVersion}`) : null;
      const nextPrincipal = input.principal === undefined ? existingPrincipal : input.principal;
      const nextPrincipalCipher =
        input.principal === undefined
          ? asset.principalCipher
          : input.principal === null
            ? null
            : this.crypto.encrypt(key, input.principal, `ledger:${ledgerId}:assets:${assetId}:principal:${nameVersion}`, nameVersion);

      if (asset.valuationMode === 'market') {
        if (input.quantity === undefined && input.principal === undefined) {
          throw new BadRequestException('보유 수량 또는 투자 원금을 입력해 주세요.');
        }
        const beforeQuantity = this.crypto.decrypt(key, asset.quantityCipher ?? Buffer.alloc(0), `ledger:${ledgerId}:assets:${assetId}:quantity:${nameVersion}`) ?? '0';
        const nextUnit = metalForSubtype(asset.subtype) ? (input.quantityUnit ?? asset.quantityUnit ?? '돈') : asset.quantityUnit;
        if (metalForSubtype(asset.subtype) && nextUnit && !METAL_UNIT_VALUES.includes(nextUnit as (typeof METAL_UNIT_VALUES)[number])) {
          throw new BadRequestException('지원하지 않는 귀금속 단위입니다.');
        }

        await this.db.orm.transaction(async (tx) => {
          const [updated] = await tx
            .update(assets)
            .set({
              ...(input.quantity !== undefined
                ? {
                    quantityCipher: this.crypto.encrypt(key, input.quantity, `ledger:${ledgerId}:assets:${assetId}:quantity:${nameVersion}`, nameVersion),
                    quantityUnit: nextUnit
                  }
                : {}),
              ...(input.principal !== undefined ? { principalCipher: nextPrincipalCipher } : {}),
              version: nextVersion,
              updatedAt: now
            })
            .where(versionFilter)
            .returning({ id: assets.id });
          if (!updated) throw new ConflictException('자산 정보가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');

          if (input.quantity !== undefined) {
            const eventId = randomUUID();
            await tx.insert(assetEvents).values({
              id: eventId,
              ledgerId,
              assetId,
              kind: 'manual_adjustment',
              valueKind: 'quantity',
              effectRole: 'single',
              beforeCipher: this.crypto.encrypt(key, beforeQuantity, `ledger:${ledgerId}:asset_events:${eventId}:before:${nameVersion}`, nameVersion),
              afterCipher: this.crypto.encrypt(key, input.quantity, `ledger:${ledgerId}:asset_events:${eventId}:after:${nameVersion}`, nameVersion),
              actorMemberId: access.memberId,
              occurredAt: now
            });
          }
        });
        return {
          ok: true,
          id: assetId,
          balance: null,
          principal: nextPrincipal,
          quantity: input.quantity ?? beforeQuantity,
          quantityUnit: nextUnit,
          version: nextVersion.toString(),
          updatedAt: now.toISOString()
        };
      } else {
        if (input.balance === undefined && input.principal === undefined) {
          throw new BadRequestException('잔액 또는 투자 원금을 입력해 주세요.');
        }
        const beforeBalance = asset.balanceCipher ? this.crypto.decrypt(key, asset.balanceCipher, `ledger:${ledgerId}:assets:${assetId}:balance:${nameVersion}`) : '0';

        await this.db.orm.transaction(async (tx) => {
          const [updated] = await tx
            .update(assets)
            .set({
              ...(input.balance !== undefined ? { balanceCipher: this.crypto.encrypt(key, input.balance, `ledger:${ledgerId}:assets:${assetId}:balance:${nameVersion}`, nameVersion) } : {}),
              ...(input.principal !== undefined ? { principalCipher: nextPrincipalCipher } : {}),
              version: nextVersion,
              updatedAt: now
            })
            .where(versionFilter)
            .returning({ id: assets.id });
          if (!updated) throw new ConflictException('자산 정보가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');

          if (input.balance !== undefined) {
            const delta = BigInt(input.balance) - BigInt(beforeBalance);
            const eventId = randomUUID();
            await tx.insert(assetEvents).values({
              id: eventId,
              ledgerId,
              assetId,
              kind: 'manual_adjustment',
              valueKind: 'balance',
              effectRole: 'single',
              beforeCipher: this.crypto.encrypt(key, beforeBalance, `ledger:${ledgerId}:asset_events:${eventId}:before:${nameVersion}`, nameVersion),
              afterCipher: this.crypto.encrypt(key, input.balance, `ledger:${ledgerId}:asset_events:${eventId}:after:${nameVersion}`, nameVersion),
              deltaCipher: this.crypto.encrypt(key, delta.toString(), `ledger:${ledgerId}:asset_events:${eventId}:delta:${nameVersion}`, nameVersion),
              actorMemberId: access.memberId,
              occurredAt: now
            });
          }
        });
        return {
          ok: true,
          id: assetId,
          balance: input.balance ?? beforeBalance,
          principal: nextPrincipal,
          quantity: null,
          quantityUnit: asset.quantityUnit,
          version: nextVersion.toString(),
          updatedAt: now.toISOString()
        };
      }
    } finally {
      key.fill(0);
    }
  }
}
