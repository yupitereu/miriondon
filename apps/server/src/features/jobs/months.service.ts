import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { getKstDateParts } from '@repo/domain';
import { and, asc, eq, exists, gt, isNull, notExists } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { ledgerKeys, ledgerMonths, ledgers } from '../../infra/database/schema';
import { LedgerMonthsService } from '../ledger-months/ledger-months.service';
import { toMonthDate } from '../ledger-months/month-date';

export function boundaryMonth(now: Date) {
  const current = getKstDateParts(now);
  const start = Date.parse(current.iso + 'T00:00:00+09:00');
  if (current.day === 1 && now.getTime() - start < 11 * 60000) return current;
  const ahead = getKstDateParts(new Date(now.getTime() + 600000));
  return ahead.day === 1 && ahead.yearMonth !== current.yearMonth ? ahead : null;
}
@Injectable()
export class MonthsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly months: LedgerMonthsService
  ) {}
  async run(replay?: string) {
    const now = new Date();
    const target = replay ? getKstDateParts(new Date(replay + '-01T00:00:00+09:00')) : boundaryMonth(now);
    if (!target) return { created: 0 };
    const day = toMonthDate(target.year, target.month);
    const orm = this.db.orm;
    const active = and(
      isNull(ledgers.deletedAt),
      exists(orm.select({ id: ledgerMonths.id }).from(ledgerMonths).where(eq(ledgerMonths.ledgerId, ledgers.id))),
      notExists(
        orm
          .select({ id: ledgerMonths.id })
          .from(ledgerMonths)
          .where(and(eq(ledgerMonths.ledgerId, ledgers.id), eq(ledgerMonths.month, day)))
      )
    );
    let created = 0,
      failed = 0;
    const batchSize = 100;
    let cursor: string | undefined;
    while (true) {
      const candidates = await orm
        .select({ id: ledgers.id, cipher: ledgers.nameCipher })
        .from(ledgers)
        .where(cursor ? and(active, gt(ledgers.id, cursor)) : active)
        .orderBy(asc(ledgers.id))
        .limit(batchSize);
      if (candidates.length === 0) break;
      cursor = candidates[candidates.length - 1]!.id;

      const worker = async (candidate: (typeof candidates)[number]) => {
        const ledgerId = candidate.id;
        try {
          const nameVersion = this.crypto.keyVersion(candidate.cipher);
          const [keyRecord] = await orm
            .select({ keyVersion: ledgerKeys.keyVersion, kmsKeyRef: ledgerKeys.kmsKeyRef, wrappedKey: ledgerKeys.wrappedKey })
            .from(ledgerKeys)
            .where(and(eq(ledgerKeys.ledgerId, ledgerId), eq(ledgerKeys.keyVersion, nameVersion), eq(ledgerKeys.status, 'active')));
          if (!keyRecord) throw new Error();
          const key = await this.crypto.unwrap(keyRecord.kmsKeyRef, keyRecord.wrappedKey, { kind: 'ledger', id: ledgerId });
          try {
            const done = await orm.transaction(async (tx) => {
              const [ledger] = await tx
                .select({ cipher: ledgers.nameCipher })
                .from(ledgers)
                .where(and(eq(ledgers.id, ledgerId), active))
                .for('update', { skipLocked: true });
              if (!ledger) return false;
              if (this.crypto.keyVersion(ledger.cipher) !== nameVersion) return false;
              const [currentKeyRecord] = await tx
                .select()
                .from(ledgerKeys)
                .where(and(eq(ledgerKeys.ledgerId, ledgerId), eq(ledgerKeys.keyVersion, nameVersion), eq(ledgerKeys.status, 'active')));
              if (!currentKeyRecord || currentKeyRecord.kmsKeyRef !== keyRecord.kmsKeyRef || !currentKeyRecord.wrappedKey.equals(keyRecord.wrappedKey)) return false;
              return (await this.months.prepareMonth(tx, { ledgerId, key, nameVersion, now }, target)).created;
            });
            if (done) created++;
          } finally {
            key.fill(0);
          }
        } catch {
          failed++;
        }
      };
      for (let offset = 0; offset < candidates.length; offset += 3) {
        await Promise.all(candidates.slice(offset, offset + 3).map(worker));
      }
    }
    const [left] = await orm.select({ id: ledgers.id }).from(ledgers).where(active).limit(1);
    if (failed || left) {
      Logger.warn({ day, created, failed }, MonthsService.name);
      throw new ServiceUnavailableException('미생성 가계부 있음');
    }
    return { created };
  }
}
