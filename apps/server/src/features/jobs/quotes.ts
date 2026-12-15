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
  const key = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_GOLD_SEARCH_MODEL?.trim() || 'gpt-6-luna';
  if (!key || !/^gpt-[a-z0-9.-]+$/.test(model)) throw new Error('검색 설정 누락');
  const response = await read('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      reasoning: { effort: 'low' },
      store: false,
      max_output_tokens: 700,
      max_tool_calls: 2,
      tools: [{ type: 'web_search', filters: { allowed_domains: ['obank.kbstar.com'] } }],
      tool_choice: 'required',
      include: ['web_search_call.action.sources'],
      input: [
        {
          role: 'system',
          content:
            '웹 검색으로 지정된 KB국민은행 금시세 페이지를 찾아 당일 고시 기준가격(원/gram)을 확인하세요. 날짜·시각·가격은 검색 결과에 표시된 값만 반환하고 다른 출처의 값을 섞거나 추측하지 마세요. 확인할 수 없으면 price를 null로 반환하세요.'
        },
        {
          role: 'user',
          content: day + ' KST 기준. ' + kb + '에서 해당 날짜의 기준가격(원/gram) 한 건을 찾아 JSON 스키마에 맞게 반환하세요. 매입가·매도가가 아닌 기준가격만 사용하세요.'
        }
      ],
      text: {
        format: {
          type: 'json_schema',
          name: 'kb_gold_quote',
          strict: true,
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              url: { type: 'string', enum: [kb] },
              date: { type: 'string', enum: [day] },
              time: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d$' },
              price: { type: ['string', 'null'], pattern: '^\\d{1,9}(\\.\\d{1,10})?$' }
            },
            required: ['url', 'date', 'time', 'price']
          }
        }
      }
    })
  });
  const result = z
    .object({ status: z.literal('completed'), output: z.array(z.object({ type: z.string(), action: z.unknown().optional(), content: z.array(z.unknown()).optional() }).passthrough()) })
    .passthrough()
    .parse(await response.json());
  const cited = new Set<string>();
  let raw = '';
  for (const item of result.output) {
    if (item.type === 'web_search_call') {
      const action = z
        .object({ sources: z.array(z.object({ url: z.string().url() }).passthrough()).optional() })
        .passthrough()
        .safeParse(item.action);
      for (const source of action.success ? (action.data.sources ?? []) : []) cited.add(source.url);
    }
    if (item.type === 'message') {
      for (const content of item.content ?? []) {
        const text = z.object({ type: z.string(), text: z.string().optional() }).passthrough().safeParse(content);
        if (text.success && text.data.type === 'output_text') raw += text.data.text ?? '';
      }
    }
  }
  if (![...cited].some((url) => new URL(url).hostname === 'obank.kbstar.com')) throw new Error('KB 출처 확인 실패');
  const value = z.object({ url: z.literal(kb), date: z.literal(day), time: z.iso.time({ precision: 0 }), price: amount.nullable() }).parse(JSON.parse(raw));
  if (value.price === null) throw new Error('금 고시값 미확인');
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
