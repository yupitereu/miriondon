import { asc } from 'drizzle-orm';

import type { DatabaseService } from './database.service';
import { cardIssuerBillingCycles as cycles } from './schema';

const load = (db: DatabaseService) =>
  db.orm
    .select({
      issuer: cycles.issuer,
      paymentDay: cycles.paymentDay,
      startMonthOffset: cycles.startMonthOffset,
      startDay: cycles.startDay,
      endMonthOffset: cycles.endMonthOffset,
      endDay: cycles.endDay,
      isMonthEndAligned: cycles.isMonthEndAligned
    })
    .from(cycles)
    .orderBy(asc(cycles.issuer), asc(cycles.paymentDay))
    .execute();

const cache = new WeakMap<DatabaseService, { expiresAt: number; rows: ReturnType<typeof load> }>();

/** 공통 결제 주기만 DB별로 1분간 공유한다. 동시 요청은 같은 조회를 기다리고 실패 시 바로 재시도한다. */
export function getCardBillingCycles(db: DatabaseService) {
  const existing = cache.get(db);
  if (existing && existing.expiresAt > Date.now()) return existing.rows;
  const rows = load(db).catch((error: unknown) => {
    if (cache.get(db)?.rows === rows) cache.delete(db);
    throw error;
  });
  cache.set(db, { expiresAt: Date.now() + 60_000, rows });
  return rows;
}
