import { randomUUID } from 'node:crypto';

import * as holidays from '@hyunbinseo/holidays-kr/all';
import { CURRENCY_NAMES, getKstDateParts } from '@repo/domain';
import { load } from 'cheerio';
import { z } from 'zod';

const silverUrl = 'https://api.gold-api.com/price/XAG/KRW';
// 이전 스냅샷에도 출처가 있으므로 별도 버전 변환 없이 같은 g 단위의 금과 은을 구분한다.
export const quoteKind = (row: { source: string }) => (row.source === silverUrl ? 'silver' : row.source === kb ? 'gold' : 'exchange_rate');
const legacyBank = 'https://oapi.koreaexim.go.kr/site/program/financial/exchangeJSON';
const kb = 'https://obank.kbstar.com/quics?page=C023489';
const kbExchange = 'https://obank.kbstar.com/quics?page=C101423';
const amount = z
  .string()
  .regex(/^\d{1,9}(\.\d{1,10})?$/)
  .refine((v) => Number(v) > 0);
const quote = z
  .object({
    id: z.uuid(),
    price: amount,
    quotedAt: z.iso.datetime(),
    fetchedAt: z.iso.datetime()
  })
  .extend({ baseUnit: z.string(), source: z.enum([legacyBank, kbExchange, kb, silverUrl]) })
  .strict();
export const snapshot = z
  .object({ day: z.iso.date(), rows: z.array(quote).max(50) })
  .strict()
  .refine(({ day, rows }) => {
    const units = new Set<string>();
    return rows.every((row) => {
      const unit = quoteKind(row) + ':' + row.baseUnit.replace(/\(100\)$/, '');
      if (units.has(unit)) return false;
      units.add(unit);
      return (
        (quoteKind(row) !== 'exchange_rate' ? row.baseUnit === 'g' : supported(row.baseUnit)) &&
        Number.isFinite(Date.parse(row.quotedAt)) &&
        getKstDateParts(new Date(row.quotedAt)).iso === day &&
        Date.parse(row.quotedAt) <= Date.parse(row.fetchedAt) &&
        Date.parse(row.fetchedAt) <= Date.now() + 60000
      );
    });
  });
export type Snapshot = z.infer<typeof snapshot>;
const supported = (unit: string) => /^[A-Z]{3}(\(100\))?$/.test(unit) && unit.slice(0, 3) !== 'KRW' && Object.hasOwn(CURRENCY_NAMES, unit.slice(0, 3));
const decimal = (s: string) => amount.parse(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replaceAll(',', '') : s);
export class QuoteError extends Error {}
export class BankHoliday extends QuoteError {}

const closedDates = new Set(Object.values(holidays).flatMap((year) => Object.keys(year)));

// 휴일에도 새 고시가 있으면 사용한다. 직전 영업일보다 오래된 원문은 장애로 처리한다.
function checkBankDate(day: string, published: string) {
  if (published === day) return;
  const cursor = new Date(day);
  while ([0, 6].includes(cursor.getUTCDay()) || closedDates.has(cursor.toISOString().slice(0, 10)) || cursor.toISOString().slice(5, 10) === '05-01') {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  if (published === cursor.toISOString().slice(0, 10)) throw new BankHoliday('KB 휴일 미고시 ' + published);
  throw new QuoteError('KB 고시일 불일치');
}

export type ExchangeDiagnostics = {
  publishedAt: string;
  currencyCodes: string[];
  supportedUnitCodes: string[];
  unsupportedCurrencyCodes: string[];
};
async function read(url: string) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new QuoteError('HTTP ' + response.status);
  return response;
}
export async function exchange(day: string, onDiagnostics?: (diagnostics: ExchangeDiagnostics) => void): Promise<Snapshot['rows']> {
  const response = await read(kbExchange);
  const charset = response.headers.get('content-type')?.match(/charset=([\w-]+)/i)?.[1] ?? 'utf-8';
  const $ = load(new TextDecoder(charset).decode(await response.arrayBuffer()));
  const pageText = $('body').text().replace(/\s/g, '');
  const published = pageText.match(/환율등록일시\(회차\)조회일시(\d{4})\.(\d{2})\.(\d{2})(\d{2}):(\d{2}):(\d{2})\((\d+)회차\)/);
  if (!published) throw new QuoteError('KB 환율 고시 시각 확인 실패');
  const publishedAt = `${published[1]}-${published[2]}-${published[3]}T${published[4]}:${published[5]}:${published[6]}+09:00`;
  if (!z.iso.datetime({ offset: true }).safeParse(publishedAt).success) throw new QuoteError('KB 환율 고시 시각 오류');
  const table = $('table')
    .filter((_, element) => {
      const headers = $(element).find('thead tr').first().children('th');
      return headers.eq(0).text().trim() === '통화종류' && headers.eq(1).text().trim() === '매매기준율';
    })
    .first();
  if (!table.length) throw new QuoteError('KB 매매기준율 표 없음');
  const rawRows = table
    .find('tbody tr')
    .toArray()
    .map((row) => {
      const cells = $(row).children('td');
      const code = cells.eq(0).text().trim();
      const name = cells.eq(1).text().trim();
      return { code, unit: /\(\s*100\s*(?:엔|동|루피아)\s*\)/.test(name) ? `${code}(100)` : code, price: cells.eq(2).text().trim() };
    })
    .filter((row) => row.code && row.price);
  const currencyCodes = rawRows.map((row) => row.code);
  const selectedRows = rawRows.filter((row) => supported(row.unit));
  onDiagnostics?.({
    publishedAt,
    currencyCodes,
    supportedUnitCodes: selectedRows.map((row) => row.unit),
    unsupportedCurrencyCodes: rawRows.filter((row) => !supported(row.unit)).map((row) => row.code)
  });
  const fetchedAt = new Date().toISOString();
  const rows = selectedRows.map((row) => ({
    id: randomUUID(),
    source: kbExchange as typeof kbExchange,
    price: decimal(row.price),
    baseUnit: row.unit,
    quotedAt: new Date(publishedAt).toISOString(),
    fetchedAt
  }));
  if (!rows.length) throw new QuoteError('KB 지원 통화 환율 없음');
  checkBankDate(day, getKstDateParts(new Date(publishedAt)).iso);
  return rows;
}

export async function gold(day: string): Promise<Snapshot['rows']> {
  const page = await read(kb);
  const charset = page.headers.get('content-type')?.match(/charset=([\w-]+)/i)?.[1] ?? 'utf-8';
  const $ = load(new TextDecoder(charset).decode(await page.arrayBuffer()));
  const table = $('table')
    .filter((_, el) => {
      const headers = $(el).find('thead tr').first().children('th');
      return headers.eq(0).text().trim() === '적용시간' && headers.eq(1).text().replace(/\s/g, '') === '기준가격(원/gram)';
    })
    .first();
  if (!table.length) throw new QuoteError('KB 기준가격 표 없음');
  const date = table.prev().text().replace(/\s/g, '');
  const published = date.match(/^고시기준일:(\d{4}\.\d{2}\.\d{2})$/)?.[1]?.replaceAll('.', '-');
  if (!published || !z.iso.date().safeParse(published).success) throw new QuoteError('KB 고시일 오류');
  const cells = table.find('tbody tr').first().children('td');
  const time = z.iso.time({ precision: 0 }).safeParse(cells.eq(0).text().trim());
  if (!time.success) throw new QuoteError('KB 적용시간 오류');
  const price = decimal(cells.eq(1).text().trim());
  checkBankDate(day, published);
  return [{ id: randomUUID(), source: kb, price, baseUnit: 'g', quotedAt: new Date(day + 'T' + time.data + '+09:00').toISOString(), fetchedAt: new Date().toISOString() }];
}

/** XAG/KRW는 트로이온스당 원화 가격이다. 환율을 다시 적용하지 않고 1g 기준으로 보관한다. */
export async function silver(day: string): Promise<Snapshot['rows']> {
  const response = await read(silverUrl);
  const data = z.object({ symbol: z.literal('XAG'), currency: z.literal('KRW'), price: z.number().positive(), updatedAt: z.iso.datetime({ offset: true }) }).parse(await response.json());
  const quotedAt = new Date(data.updatedAt);
  if (getKstDateParts(quotedAt).iso !== day) throw new QuoteError('은 시세 기준일 불일치');
  // 1 트로이온스 = 31.1034768g. 저장 정밀도(소수 10자리)에서 한 번만 반올림한다.
  const raw = String(data.price);
  if (!/^\d{1,11}(?:\.\d+)?$/.test(raw)) throw new QuoteError('은 시세 형식 오류');
  const [whole, part = ''] = raw.split('.');
  const divisor = BigInt('311034768' + '0'.repeat(part.length));
  const digits = ((BigInt(whole + part + '0'.repeat(17)) + divisor / 2n) / divisor).toString().padStart(11, '0');
  const price = decimal(digits.slice(0, -10) + '.' + digits.slice(-10));
  return [{ id: randomUUID(), source: silverUrl, baseUnit: 'g', price, quotedAt: quotedAt.toISOString(), fetchedAt: new Date().toISOString() }];
}
