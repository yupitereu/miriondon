import { HttpException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { getKstDateParts } from '@repo/domain';
import { and, asc, eq, exists, gt, isNull, notExists } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { ledgerKeys, ledgerMonths, ledgers } from '../../infra/database/schema';
import { LedgerMonthsService } from '../ledger-months/ledger-months.service';
import { toMonthDate } from '../ledger-months/month-date';

// DB 예외 원문에는 SQL과 금융 데이터가 포함될 수 있어 고정 문구와 진단 코드만 기록한다.
const safeReasons = new Set([
  '고정 수입의 계좌와 종류를 확인해 주세요.',
  '고정 지출의 분류와 금액을 확인해 주세요.',
  '고정 지출의 금액과 할인을 확인해 주세요.',
  '결제 카드를 확인할 수 없습니다.',
  '결제 수단 자산을 확인할 수 없습니다.',
  '결제 수단을 선택해 주세요.',
  '가계부 월은 기존 월에 이어서 한 달씩 만들 수 있어요.',
  '미래 가계부는 이번 달부터 두 달 후까지만 만들 수 있어요.',
  'Invalid ciphertext',
  'Unsupported state or unable to authenticate data'
]);

function failureReason(error: unknown) {
  for (let depth = 0; depth < 4 && error && typeof error === 'object'; depth++) {
    if (error instanceof Error && safeReasons.has(error.message)) return error.message;
    if ('code' in error) {
      const code = error.code;
      if (typeof code === 'string' && /^(?:[0-9A-Z]{5}|ECONNRESET|ETIMEDOUT|ECONNREFUSED|ENOTFOUND)$/.test(code)) return code;
      if (typeof code === 'number' && Number.isInteger(code) && code >= 0 && code <= 599) return `code_${code}`;
    }
    if (error instanceof HttpException) return `HTTP_${error.getStatus()}`;
    if (error instanceof SyntaxError) return 'invalid_data_format';
    error = 'cause' in error ? error.cause : undefined;
  }
  return 'unexpected_error';
}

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
        const context = { ledgerId, month: target.yearMonth, trigger: replay ? 'replay' : 'cron' };
        let stage = 'read_key_version';
        const skip = (reason: string) => {
          Logger.warn({ event: 'month_generation_skipped', ...context, stage, reason }, MonthsService.name);
          return false;
        };
        try {
          const nameVersion = this.crypto.keyVersion(candidate.cipher);
          stage = 'lookup_active_key';
          const [keyRecord] = await orm
            .select({ keyVersion: ledgerKeys.keyVersion, kmsKeyRef: ledgerKeys.kmsKeyRef, wrappedKey: ledgerKeys.wrappedKey })
            .from(ledgerKeys)
            .where(and(eq(ledgerKeys.ledgerId, ledgerId), eq(ledgerKeys.keyVersion, nameVersion), eq(ledgerKeys.status, 'active')));
          if (!keyRecord) {
            failed++;
            Logger.error({ event: 'month_generation_failed', ...context, stage, reason: 'active_key_missing' }, MonthsService.name);
            return;
          }
          stage = 'unwrap_key';
          const key = await this.crypto.unwrap(keyRecord.kmsKeyRef, keyRecord.wrappedKey, { kind: 'ledger', id: ledgerId });
          try {
            stage = 'lock_ledger';
            const done = await orm.transaction(async (tx) => {
              const [ledger] = await tx
                .select({ cipher: ledgers.nameCipher })
                .from(ledgers)
                .where(and(eq(ledgers.id, ledgerId), active))
                .for('update', { skipLocked: true });
              // SKIP LOCKED는 다른 실행이 이미 생성했거나 대상에서 제외된 경우에도 행을 반환하지 않는다.
              if (!ledger) return skip('locked_or_no_longer_eligible');
              stage = 'recheck_key';
              if (this.crypto.keyVersion(ledger.cipher) !== nameVersion) return skip('key_version_changed');
              const [currentKeyRecord] = await tx
                .select()
                .from(ledgerKeys)
                .where(and(eq(ledgerKeys.ledgerId, ledgerId), eq(ledgerKeys.keyVersion, nameVersion), eq(ledgerKeys.status, 'active')));
              if (!currentKeyRecord) return skip('active_key_missing');
              if (currentKeyRecord.kmsKeyRef !== keyRecord.kmsKeyRef || !currentKeyRecord.wrappedKey.equals(keyRecord.wrappedKey)) return skip('active_key_changed');
              stage = 'prepare_month';
              const result = await this.months.prepareMonth(tx, { ledgerId, key, nameVersion, now }, target);
              stage = 'commit';
              return result.created;
            });
            if (done) created++;
          } finally {
            key.fill(0);
          }
        } catch (error) {
          failed++;
          Logger.error({ event: 'month_generation_failed', ...context, stage, reason: failureReason(error) }, MonthsService.name);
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
