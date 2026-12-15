import { randomUUID } from 'node:crypto';

import { CURRENCY_NAMES, getKstDateParts } from '@repo/domain';
import { load } from 'cheerio';
import { z } from 'zod';

const bank = 'https://oapi.koreaexim.go.kr/site/program/financial/exchangeJSON';
const kb = 'https://obank.kbstar.com/quics?page=C023489';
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
  .extend({ baseUnit: z.string(), source: z.enum([bank, kb]) })
  .strict();
export const snapshot = z
  .object({ day: z.iso.date(), rows: z.array(quote).max(50) })
  .strict()
  .refine(({ day, rows }) => {
    const units = new Set<string>();
    return rows.every((row) => {
      const unit = row.baseUnit.replace(/\(100\)$/, '');
      if (units.has(unit)) return false;
      units.add(unit);
      return (
        (row.source === kb ? row.baseUnit === 'g' : supported(row.baseUnit)) &&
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
async function read(url: string, init: RequestInit = {}) {
  const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('시세 조회 실패');
  return response;
}
export async function exchange(day: string): Promise<Snapshot['rows']> {
  const authkey = process.env.KOREAEXIM_API_KEY;
  if (!authkey) throw new Error('환율 키 미설정');
  const params = new URLSearchParams({ authkey, searchdate: day.replaceAll('-', ''), data: 'AP01' });
  const data: unknown = await (await read(bank + '?' + params.toString())).json();
  if (data === null) return [];
  const rates = z.array(z.object({ result: z.literal(1), cur_unit: z.string(), deal_bas_r: z.string() })).parse(data);
  const fetchedAt = new Date().toISOString();
  // 일환율은 고시 시간이 없어 기준일의 KST 자정으로 표현한다.
  return rates
    .filter((r) => supported(r.cur_unit))
    .map((r) => ({ id: randomUUID(), source: bank, baseUnit: r.cur_unit, price: decimal(r.deal_bas_r), quotedAt: new Date(day + 'T00:00:00+09:00').toISOString(), fetchedAt }));
}

export async function gold(day: string): Promise<Snapshot['rows']> {
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.GOLD_SEARCH_MODEL;
  if (!key || !model || !/^gemini-[a-z0-9.-]+$/.test(model)) throw new Error('검색 설정 누락');
  const response = await read('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tools: [{ google_search: {} }],
      contents: [
        {
          parts: [
            {
              text:
                day +
                ' KST 한국 KB국민은행 골드 가격조회 ' +
                kb +
                ' 를 Google 검색하여 당일 최신 기준가격(원/gram)만 JSON {"url":"' +
                kb +
                '","date":"YYYY-MM-DD","time":"HH:mm:ss","price":"쉼표 없는 숫자"}로 반환. 매입 매도 금지. 확인 불가 시 null.'
            }
          ]
        }
      ]
    })
  });
  const result = z
    .object({ candidates: z.array(z.object({ groundingMetadata: z.object({ groundingChunks: z.array(z.unknown()).min(1) }), content: z.object({ parts: z.array(z.object({ text: z.string() })) }) })) })
    .parse(await response.json());
  const raw = result.candidates[0]!.content.parts.map((p) => p.text)
    .join('')
    .trim()
    .replace(/^```(?:json)?\s*|\s*```$/g, '');
  const value = z.object({ url: z.literal(kb), date: z.literal(day), time: z.iso.time({ precision: 0 }), price: amount }).parse(JSON.parse(raw));
  const page = await read(kb);
  const bytes = await page.arrayBuffer();
  const charset = page.headers.get('content-type')?.match(/charset=([\w-]+)/i)?.[1] ?? 'utf-8';
  const $ = load(new TextDecoder(charset).decode(bytes));
  const body = $('body').text().replace(/\s/g, '');
  if (!body.includes('고시기준일:' + day.replaceAll('-', '.'))) throw new Error('고시일 불일치');
  const table = $('table')
    .filter((_, el) => $(el).text().replace(/\s/g, '').includes('기준가격(원/gram)'))
    .first();
  const match = table
    .find('tr')
    .toArray()
    .some((tr) => {
      const cells = $(tr).children('th,td');
      return cells.eq(0).text().trim() === value.time && Number(decimal(cells.eq(1).text().trim())) === Number(value.price);
    });
  if (!match) throw new Error('KB 원문 불일치');
  return [{ id: randomUUID(), source: kb, price: value.price, baseUnit: 'g', quotedAt: new Date(day + 'T' + value.time + '+09:00').toISOString(), fetchedAt: new Date().toISOString() }];
}
