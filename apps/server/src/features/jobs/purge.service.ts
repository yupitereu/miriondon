import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { and, asc, eq, isNull, lte, inArray } from 'drizzle-orm';

import { DatabaseService } from '../../infra/database/database.service';
import { commitDeletion, journalConfigured, stageDeletion } from '../../infra/database/deletion-journal';
import * as schema from '../../infra/database/schema';
import { RedisService } from '../../infra/redis/redis.service';

const { ledgers, deletionOutbox, trialUses, freeCreditEligibilityEvents } = schema;
// 자식부터 삭제한다. 새 FK가 추가되면 누락된 종속 행은 트랜잭션 전체를 차단한다.
const dependents = [
  schema.creditEvents,
  schema.aiUsageOperations,
  schema.paymentRefunds,
  schema.creditGrants,
  schema.paymentAttempts,
  schema.payments,
  schema.billingPeriods,
  schema.subscriptionChanges,
  schema.ledgerSubscriptions,
  schema.invitationDeliveryAttempts,
  schema.ledgerNotifications,
  schema.ledgerInvitations,
  schema.importMatches,
  schema.importJobs,
  schema.assetEventAllocations,
  schema.assetEvents,
  schema.assetTransfers,
  schema.receivableReceipts,
  schema.receivables,
  schema.fundAdjustmentAllocations,
  schema.fundAdjustments,
  schema.fundTransitions,
  schema.incomeTransitions,
  schema.installmentClosureItems,
  schema.installmentClosures,
  schema.expenseAdjustmentSplits,
  schema.expenseAdjustments,
  schema.installments,
  schema.expenseSplits,
  schema.expenseOccurrences,
  schema.expenses,
  schema.incomeDetails,
  schema.incomeItems,
  schema.incomes,
  schema.recurringIncomeItems,
  schema.recurringRuleRevisions,
  schema.recurringRules,
  schema.cardConditionAssignments,
  schema.cards,
  schema.monthlyCategoryTotals,
  schema.monthlyIncomeTotals,
  schema.annualCategoryTotals,
  schema.ledgerInitialCarryovers,
  schema.monthlyBudgets,
  schema.categoryBudgetRevisions,
  schema.categories,
  schema.ledgerMonths,
  schema.auditEvents,
  schema.operations,
  schema.assets,
  schema.ledgerMembers,
  schema.ledgerKeys
];
@Injectable()
export class PurgeService {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService
  ) {}
  async reconcile() {
    if (!journalConfigured()) throw new ServiceUnavailableException('독립 저장소 미설정');
    const pending = await this.db.orm
      .select()
      .from(deletionOutbox)
      .where(and(isNull(deletionOutbox.deliveredAt), inArray(deletionOutbox.eventKind, ['ledger_delete_requested', 'ledger_purged', 'recovery_revoked', 'account_withdrawal'])))
      .orderBy(asc(deletionOutbox.requestedAt))
      .limit(100);
    let failed = 0;
    for (const event of pending) {
      try {
        await commitDeletion(this.db, event);
      } catch {
        failed++;
      }
    }
    if (failed) throw new ServiceUnavailableException('삭제 사건 확인 필요');
    return { reconciled: pending.length };
  }
  async run() {
    const journalEnabled = journalConfigured();
    const targetEnvironment = process.env.LEDGER_PURGE_TARGET;
    const purgeEnabled = process.env.LEDGER_PURGE_ENABLED === 'true';

    if (journalEnabled && targetEnvironment !== 'prd') throw new ServiceUnavailableException('독립 삭제 저널은 PRD 전용');
    if (journalEnabled) await this.reconcile();
    if (!purgeEnabled) return { purged: 0 };
    if (!['prd', 'dev', 'loc'].includes(targetEnvironment ?? '')) throw new ServiceUnavailableException('삭제 작업 환경 설정 필요');
    if (targetEnvironment === 'prd' && !journalEnabled) throw new ServiceUnavailableException('PRD 삭제 사건 저장소 설정 필요');

    let failed = 0,
      purged = 0;

    const cutoff = new Date(Date.now() - 30 * 86400000);
    const due = await this.db.orm.select({ id: ledgers.id, at: ledgers.deletedAt }).from(ledgers).where(lte(ledgers.deletedAt, cutoff));
    for (const { id, at } of due) {
      if (!at) continue;
      try {
        const result = await this.db.orm.transaction(async (tx) => {
          const [row] = await tx
            .select({ id: ledgers.id })
            .from(ledgers)
            .where(and(eq(ledgers.id, id), eq(ledgers.deletedAt, at), lte(ledgers.deletedAt, cutoff)))
            .for('update', { skipLocked: true });
          if (!row) return null;
          await this.redis.clearLedgerKeys(id);
          await tx.update(freeCreditEligibilityEvents).set({ ledgerId: null, paymentId: null }).where(eq(freeCreditEligibilityEvents.ledgerId, id));
          for (const table of dependents) await tx.delete(table).where(eq(table.ledgerId, id));
          await tx.update(trialUses).set({ ledgerId: null }).where(eq(trialUses.ledgerId, id));
          await tx.delete(ledgers).where(eq(ledgers.id, id));
          // 운영 DB에서는 DB 커밋 전 삭제 사건을 저널에 먼저 기록한다.
          const event = journalEnabled ? await stageDeletion(tx, id, 'ledger_purged', new Date(), at) : undefined;
          return { event };
        });
        if (result) {
          if (result.event) await commitDeletion(this.db, result.event);
          purged++;
        }
      } catch {
        failed++;
      }
    }
    if (failed) throw new ServiceUnavailableException('삭제 사건 확인 필요');
    return { purged };
  }
}
