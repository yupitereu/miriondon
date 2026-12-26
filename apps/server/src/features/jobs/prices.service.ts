import { isDeepStrictEqual } from 'node:util';

import { Injectable, Logger, ServiceUnavailableException, BadRequestException } from '@nestjs/common';
import { getKstDateParts } from '@repo/domain';
import { and, asc, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';

import { DatabaseService } from '../../infra/database/database.service';
import { marketPrices, priceSnapshots } from '../../infra/database/schema';

import { exchange, gold, silver, quoteKind, BankHoliday, QuoteError, snapshot, type ExchangeDiagnostics, type Snapshot } from './quotes';

// 원/g의 소수 단가도 기존 20% 경계에서 부동소수점 오차로 차단되지 않게 한다.
const exceedsPriceLimit = (current: string, previous: string) => {
  const [a, af = ''] = current.split('.');
  const [b, bf = ''] = previous.split('.');
  const scale = Math.max(af.length, bf.length);
  const next = BigInt(a + af.padEnd(scale, '0'));
  const before = BigInt(b + bf.padEnd(scale, '0'));
  return next * 5n < before * 4n || next * 5n > before * 6n;
};

@Injectable()
export class PricesService {
  private readonly logger = new Logger(PricesService.name);
  constructor(private readonly db: DatabaseService) {}
  private async save({ day, rows }: Snapshot, central: boolean) {
    return this.db.orm.transaction(async (tx) => {
      await tx.insert(priceSnapshots).values({ day }).onConflictDoNothing();
      const [current] = await tx.select().from(priceSnapshots).where(eq(priceSnapshots.day, day)).for('update');
      const prior = current?.payload ? snapshot.parse(current.payload).rows : [];
      const added = rows.filter((row) => {
        const existing = prior.find((r) => quoteKind(r) === quoteKind(row) && r.baseUnit === row.baseUnit);
        if (!central && existing && !isDeepStrictEqual(existing, row)) throw new BadRequestException();
        return !existing;
      });
      if (!added.length) {
        if (central && !prior.length) await tx.update(priceSnapshots).set({ devAt: null, locAt: null }).where(eq(priceSnapshots.day, day));
        return;
      }
      const payload = snapshot.parse({ day, rows: [...prior, ...added] });
      await tx.update(priceSnapshots).set({ payload, devAt: null, locAt: null }).where(eq(priceSnapshots.day, day));
      await tx.insert(marketPrices).values(
        added.map((r) => ({
          id: r.id,
          priceKind: quoteKind(r),
          baseUnit: r.baseUnit,
          quoteCurrency: 'KRW',
          price: r.price,
          provider: quoteKind(r) === 'silver' ? 'Gold API' : 'KB국민은행',
          priceType: quoteKind(r) === 'silver' ? '국제 은 시세' : quoteKind(r) === 'gold' ? '기준가격' : '매매기준율',
          quotedAt: new Date(r.quotedAt),
          fetchedAt: new Date(r.fetchedAt)
        }))
      );
    });
  }
  async receive(body: unknown) {
    const data = snapshot.safeParse(body);
    if (!data.success || !data.data.rows.length) throw new BadRequestException();
    await this.save(data.data, false);
    return { day: data.data.day, accepted: true };
  }
  async inspectExchange() {
    const day = getKstDateParts().iso;
    try {
      const rows = await exchange(day, (diagnostics: ExchangeDiagnostics) => {
        this.logger.log('KB 환율 원문 통화 코드 ' + JSON.stringify({ day, ...diagnostics }));
      });
      return { day, returnedCurrencies: rows.length };
    } catch (error) {
      const cause = error instanceof Error && 'cause' in error ? error.cause : undefined;
      const causeCode = cause && typeof cause === 'object' && 'code' in cause ? cause.code : undefined;
      this.logger.warn('KB 환율 원문 확인 실패 ' + JSON.stringify({ day, error: error instanceof Error ? error.name : 'unknown', causeCode }));
      throw error;
    }
  }
  async collect() {
    const day = getKstDateParts().iso;
    const [existing] = await this.db.orm.select().from(priceSnapshots).where(eq(priceSnapshots.day, day));
    const prior = existing?.payload ? snapshot.parse(existing.payload).rows : [];
    const missing = [
      { kind: 'exchange_rate', label: '환율', fetch: exchange },
      { kind: 'gold', label: '금', fetch: gold },
      { kind: 'silver', label: '은', fetch: silver }
    ].filter((source) => !prior.some((row) => quoteKind(row) === source.kind));
    const results = await Promise.allSettled(missing.map((source) => source.fetch(day)));
    const unpublished: string[] = [];
    const rows: Snapshot['rows'] = [];
    let failed = false;
    for (const [i, result] of results.entries()) {
      const label = missing[i]!.label;
      if (result.status === 'rejected' && result.reason instanceof BankHoliday) {
        unpublished.push(missing[i]!.kind);
        this.logger.log(label + ' ' + result.reason.message);
        continue;
      }
      if (result.status === 'rejected' || !result.value.length) {
        failed = true;
        const reason: unknown = result.status === 'rejected' ? result.reason : null;
        this.logger.warn(label + ' 조회 실패 ' + (reason instanceof QuoteError ? reason.message : reason instanceof Error ? reason.name : '고시 없음'));
        continue;
      }
      if (!snapshot.safeParse({ day, rows: result.value }).success) {
        failed = true;
        this.logger.warn(label + ' 날짜·단위·가격 검증 실패');
        continue;
      }
      for (const row of result.value) {
        const [last] = await this.db.orm
          .select({ price: marketPrices.price })
          .from(marketPrices)
          .where(and(eq(marketPrices.priceKind, quoteKind(row)), eq(marketPrices.baseUnit, row.baseUnit), eq(marketPrices.quoteCurrency, 'KRW')))
          .orderBy(desc(marketPrices.quotedAt))
          .limit(1);
        if (last && exceedsPriceLimit(row.price, last.price)) {
          failed = true;
          this.logger.warn(label + ' 시세 변동폭 초과 ' + row.baseUnit);
          continue;
        }
        rows.push(row);
      }
    }
    if (missing.length) await this.save({ day, rows }, true);
    const delivery = await this.deliver();
    if (failed) throw new ServiceUnavailableException('일부 시세 수집 실패');
    return unpublished.length ? { ...delivery, unpublished } : delivery;
  }
  private async deliver() {
    let failed = 0;
    await Promise.all(
      (['DEV', 'LOC'] as const).map(async (env) => {
        const field = env === 'DEV' ? 'devAt' : 'locAt';
        const pending = await this.db.orm
          .select()
          .from(priceSnapshots)
          .where(and(isNull(priceSnapshots[field]), isNotNull(priceSnapshots.payload), sql`jsonb_array_length(${priceSnapshots.payload}->'rows') > 0`))
          .orderBy(asc(priceSnapshots.day))
          .limit(5);
        for (const entry of pending) {
          try {
            const data = snapshot.parse(entry.payload);
            if (!data.rows.length) continue;
            const url = new URL(process.env['PRICE_' + env + '_URL'] ?? '');
            const token = process.env['PRICE_' + env + '_SECRET'];
            if (url.protocol !== 'https:' || !token || token.length < 32) throw new Error();
            const res = await fetch(url, {
              method: 'POST',
              redirect: 'error',
              signal: AbortSignal.timeout(8000),
              headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
              body: JSON.stringify(data)
            });
            if (!res.ok) throw new Error();
            const ack = (await res.json()) as { day: string; accepted: boolean };
            if (ack.day !== data.day || ack.accepted !== true) throw new Error();
            await this.db.orm
              .update(priceSnapshots)
              .set({ [field]: new Date() })
              .where(and(eq(priceSnapshots.day, entry.day), eq(priceSnapshots.payload, entry.payload)));
          } catch {
            failed++;
            this.logger.warn(env + ' 시세 전달 실패');
            break;
          }
        }
      })
    );
    if (failed) throw new ServiceUnavailableException('시세 전달 대기');
    return { ok: true };
  }
}
