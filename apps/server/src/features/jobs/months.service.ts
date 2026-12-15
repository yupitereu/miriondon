import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { getKstDateParts } from '@repo/domain';
import { and, eq, exists, isNull, notExists, asc } from 'drizzle-orm';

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
    const list = await orm.select({ id: ledgers.id }).from(ledgers).where(active).orderBy(asc(ledgers.id));
    let created = 0,
      failed = 0,
      cursor = 0;
    const worker = async () => {
      while (cursor < list.length) {
        const ledgerId = list[cursor++]!.id;
        try {
          const done = await orm.transaction(async (tx) => {
            const [ledger] = await tx
              .select({ cipher: ledgers.nameCipher })
              .from(ledgers)
              .where(and(eq(ledgers.id, ledgerId), active))
              .for('update', { skipLocked: true });
            if (!ledger) return false;
            const nameVersion = this.crypto.keyVersion(ledger.cipher);
            const [record] = await tx
              .select()
              .from(ledgerKeys)
              .where(and(eq(ledgerKeys.ledgerId, ledgerId), eq(ledgerKeys.keyVersion, nameVersion), eq(ledgerKeys.status, 'active')));
            if (!record) throw new Error();
            const key = await this.crypto.unwrap(record.kmsKeyRef, record.wrappedKey, { kind: 'ledger', id: ledgerId });
            try {
              return (await this.months.prepareMonth(tx, { ledgerId, key, nameVersion, now }, target)).created;
            } finally {
              key.fill(0);
            }
          });
          if (done) created++;
        } catch {
          failed++;
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const [left] = await orm.select({ id: ledgers.id }).from(ledgers).where(active).limit(1);
    if (failed || left) {
      Logger.warn({ day, created, failed }, MonthsService.name);
      throw new ServiceUnavailableException('미생성 가계부 있음');
    }
    return { created };
  }
}
