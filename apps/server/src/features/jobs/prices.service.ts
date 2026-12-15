import { isDeepStrictEqual } from 'node:util';

import { Injectable, Logger, ServiceUnavailableException, BadRequestException } from '@nestjs/common';
import { getKstDateParts } from '@repo/domain';
import { and, asc, desc, eq, isNotNull, isNull } from 'drizzle-orm';

import { DatabaseService } from '../../infra/database/database.service';
import { marketPrices, priceSnapshots } from '../../infra/database/schema';

import { exchange, gold, snapshot, type Snapshot } from './quotes';

@Injectable()
export class PricesService {
  private readonly logger = new Logger(PricesService.name);
  constructor(private readonly db: DatabaseService) {}
  private async save({ day, rows }: Snapshot, central: boolean) {
    return this.db.orm.transaction(async (tx) => {
      if (central) {
        await tx.update(priceSnapshots).set({ payload: { day, rows } }).where(eq(priceSnapshots.day, day));
      } else {
        const [claimed] = await tx.insert(priceSnapshots).values({ day, payload: { day, rows } }).onConflictDoNothing().returning();
        if (!claimed) {
          const [prior] = await tx.select().from(priceSnapshots).where(eq(priceSnapshots.day, day));
          if (!prior || !isDeepStrictEqual(snapshot.parse(prior.payload), { day, rows })) throw new BadRequestException();
          return;
        }
      }
      if (rows.length)
        await tx.insert(marketPrices).values(
          rows.map((r) => ({
            id: r.id,
            priceKind: r.baseUnit === 'g' ? 'gold' : 'exchange_rate',
            baseUnit: r.baseUnit,
            quoteCurrency: 'KRW',
            price: r.price,
            provider: r.baseUnit === 'g' ? 'KB국민은행' : '한국수출입은행',
            priceType: r.baseUnit === 'g' ? '기준가격' : 'deal_bas_r',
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
  async collect() {
    const day = getKstDateParts().iso;
    const [claim] = await this.db.orm.insert(priceSnapshots).values({ day }).onConflictDoNothing().returning();
    if (!claim) {
      const [existing] = await this.db.orm.select().from(priceSnapshots).where(eq(priceSnapshots.day, day));
      if (!existing?.payload) throw new ServiceUnavailableException('시세 수집 중 또는 중단');
      return this.deliver();
    }
    const rows: Snapshot['rows'] = [];
    const sources = await Promise.allSettled([exchange(day), gold(day)]);
    let failed = false;
    for (const [i, result] of sources.entries()) {
      if (result.status === 'rejected') {
        failed = true;
        this.logger.warn(i === 0 ? '환율 조회 또는 검증 실패' : '금 고시 조회 또는 검증 실패');
        continue;
      }
      for (const row of result.value) {
        if (!snapshot.safeParse({ day, rows: [row] }).success || rows.some((r) => r.baseUnit.slice(0, 3) === row.baseUnit.slice(0, 3))) {
          failed = true;
          continue;
        }
        const [last] = await this.db.orm
          .select({ price: marketPrices.price })
          .from(marketPrices)
          .where(and(eq(marketPrices.baseUnit, row.baseUnit), eq(marketPrices.quoteCurrency, 'KRW')))
          .orderBy(desc(marketPrices.quotedAt))
          .limit(1);
        if (last && Math.abs(Number(row.price) / Number(last.price) - 1) > 0.2) {
          failed = true;
          this.logger.warn('시세 변동폭 초과 ' + row.baseUnit);
          continue;
        }
        rows.push(row);
      }
    }
    await this.save(snapshot.parse({ day, rows }), true);
    const delivery = await this.deliver();
    if (failed) throw new ServiceUnavailableException('일부 시세 수집 실패');
    return delivery;
  }
  async deliver() {
    let failed = 0;
    await Promise.all(
      (['DEV', 'LOC'] as const).map(async (env) => {
        const field = env === 'DEV' ? 'devAt' : 'locAt';
        const pending = await this.db.orm
          .select()
          .from(priceSnapshots)
          .where(and(isNull(priceSnapshots[field]), isNotNull(priceSnapshots.payload)))
          .orderBy(asc(priceSnapshots.day))
          .limit(5);
        for (const entry of pending) {
          try {
            const data = snapshot.parse(entry.payload);
            if (data.rows.length) {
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
            }
            await this.db.orm
              .update(priceSnapshots)
              .set({ [field]: new Date() })
              .where(eq(priceSnapshots.day, entry.day));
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
