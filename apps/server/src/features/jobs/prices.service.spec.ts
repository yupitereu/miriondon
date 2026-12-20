import { getKstDateParts, metalValue } from '@repo/domain';

import type { DatabaseService } from '../../infra/database/database.service';

import { PricesService } from './prices.service';
import * as quotes from './quotes';

const day = getKstDateParts().iso;
const html = `<div>고시기준일 : ${day.replaceAll('-', '.')}</div>
<table><thead><tr><th>적용시간</th><th>기준가격 (원/gram)</th><th>매입가격</th></tr></thead>
<tbody><tr><td>00:00:00</td><td>158,123.45</td><td>170,000</td></tr></tbody></table>`;
const exchangeHtml = `<div>환율등록일시(회차) 조회일시 ${day.replaceAll('-', '.')} 12:40:31 (206회차) ${day.replaceAll('-', '.')} 12:45:00</div>
<table><thead><tr><th colspan="2">통화종류</th><th>매매기준율</th></tr></thead><tbody>
<tr><td>CNY</td><td>중국(위안)</td><td>200.86</td></tr><tr><td>PHP</td><td>필리핀(페소)</td><td>21.04</td></tr>
<tr><td>TWD</td><td>대만(달러)</td><td>40.81</td></tr><tr><td>VND</td><td>베트남(100동)</td><td>5.17</td></tr></tbody></table>`;

afterEach(() => jest.restoreAllMocks());
it('은 가격은 XAG/KRW 당일 값만 허용하고 kg·돈 환산 전에는 반올림하지 않는다', async () => {
  const payload = { price: 31119.0285384, updatedAt: new Date().toISOString(), symbol: 'XAG', currency: 'KRW' };
  const fetch = jest.spyOn(global, 'fetch');
  for (const patch of [{ symbol: 'XAU' }, { currency: 'USD' }, { price: -1 }, { updatedAt: '2000-01-01T00:00:00Z' }]) {
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ ...payload, ...patch })));
    await expect(quotes.silver(day)).rejects.toThrow();
  }
  fetch.mockResolvedValueOnce(new Response(JSON.stringify(payload)));
  const [row] = await quotes.silver(day);
  expect(row?.price).toBe('1000.5000000000');
  expect(metalValue(row!.price, 'kg')).toBe(1000500n);
  expect(metalValue(row!.price, '돈', '2')).toBe(7504n);
  expect(metalValue(row!.price, 'g', '7.5')).toBe(7504n);
});

it('KB 매매기준율 원문에서 지원 통화와 100단위 통화를 읽고 진단한다', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(exchangeHtml));
  const diagnostics: quotes.ExchangeDiagnostics[] = [];
  const rows = await quotes.exchange(day, (value) => diagnostics.push(value));
  expect(diagnostics).toEqual([
    {
      publishedAt: `${day}T12:40:31+09:00`,
      currencyCodes: ['CNY', 'PHP', 'TWD', 'VND'],
      supportedUnitCodes: ['CNY', 'PHP', 'TWD', 'VND(100)'],
      unsupportedCurrencyCodes: []
    }
  ]);
  expect(rows.map((row) => row.baseUnit)).toEqual(['CNY', 'PHP', 'TWD', 'VND(100)']);
});

it('KB 당일 기준가격만 읽고 다른 날짜와 매입가 열은 거부한다', async () => {
  jest
    .spyOn(global, 'fetch')
    .mockResolvedValueOnce(new Response(html))
    .mockResolvedValueOnce(new Response(html))
    .mockResolvedValueOnce(new Response(html.replace('기준가격', '매입가격')));
  await expect(quotes.gold(day)).resolves.toMatchObject([{ price: '158123.45', baseUnit: 'g' }]);
  await expect(quotes.gold('2000-01-01')).rejects.toThrow('고시일');
  await expect(quotes.gold(day)).rejects.toThrow('기준가격');
});

it('빈 스냅샷은 세 출처를 재조회하고 부분 성공 이후에는 누락된 출처만 조회한다', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(html));
  const goldRows = await quotes.gold(day);
  jest.mocked(global.fetch).mockResolvedValueOnce(new Response(JSON.stringify({ currency: 'KRW', symbol: 'XAG', updatedAt: new Date().toISOString(), price: 31103.4768 })));
  const silverRows = await quotes.silver(day);
  const silver = jest.spyOn(quotes, 'silver').mockResolvedValueOnce([]).mockResolvedValue(silverRows);
  const rates = jest
    .spyOn(quotes, 'exchange')
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ ...goldRows[0]!, id: crypto.randomUUID(), baseUnit: 'USD', price: '1300', source: 'https://oapi.koreaexim.go.kr/site/program/financial/exchangeJSON' }]);
  const gold = jest.spyOn(quotes, 'gold').mockResolvedValue(goldRows);
  const state: { payload: quotes.Snapshot } = { payload: { day, rows: [] } };
  const where = () => Object.assign([state], { for: () => [state], orderBy: () => ({ limit: () => [] }) });
  const insertRows = jest.fn(() => ({ onConflictDoNothing: () => undefined }));
  const orm = {
    select: () => ({ from: () => ({ where }) }),
    insert: () => ({ values: insertRows }),
    update: () => ({ set: (value: unknown) => ({ where: () => Object.assign(state, value) }) }),
    transaction: (run: (tx: unknown) => Promise<void>) => run(orm)
  };
  const service = new PricesService({ orm } as unknown as DatabaseService);
  await expect(service.collect()).rejects.toThrow('일부 시세 수집 실패');
  expect(state.payload.rows).toEqual(goldRows);
  await service.collect();
  await service.collect();
  expect(state.payload.rows.map((r) => r.baseUnit)).toEqual(['g', 'USD', 'g']);
  expect(gold).toHaveBeenCalledTimes(1);
  expect(silver).toHaveBeenCalledTimes(2);
  expect(silverRows[0]?.price).toBe('1000.0000000000');
  expect(state.payload.rows.map(quotes.quoteKind)).toEqual(['gold', 'exchange_rate', 'silver']);
  expect(quotes.snapshot.safeParse({ day, rows: [...silverRows, ...silverRows] }).success).toBe(false);
  expect(rates).toHaveBeenCalledTimes(2);
  await expect(service.receive({ day, rows: [] })).rejects.toThrow();
  await expect(service.receive({ day, rows: [{ ...goldRows[0], price: '1' }] })).rejects.toThrow();
  await service.receive(state.payload);
  expect(insertRows.mock.calls.filter(([value]: unknown[]) => Array.isArray(value))).toHaveLength(2);
});

it('KB 휴일에는 직전 영업일 고시만 미고시로 구분하고, 영업일 지연과 오래된 원문은 실패한다', async () => {
  const page = (source: string, date: string) => new Response(source.replaceAll(day.replaceAll('-', '.'), date));
  jest
    .spyOn(global, 'fetch')
    .mockResolvedValueOnce(page(exchangeHtml, '2026.12.18'))
    .mockResolvedValueOnce(page(html, '2026.12.18'))
    .mockResolvedValueOnce(page(html, '2026.12.17'))
    .mockResolvedValueOnce(page(html, '2026.12.18'))
    .mockResolvedValueOnce(page(html, '2026.12.24'))
    .mockResolvedValueOnce(page(html, '2026.12.20'));
  await expect(quotes.exchange('2026-12-19')).rejects.toBeInstanceOf(quotes.BankHoliday);
  await expect(quotes.gold('2026-12-20')).rejects.toBeInstanceOf(quotes.BankHoliday);
  await expect(quotes.gold('2026-12-20')).rejects.toThrow('고시일 불일치');
  await expect(quotes.gold('2026-12-21')).rejects.toThrow('고시일 불일치');
  await expect(quotes.gold('2026-12-27')).rejects.toBeInstanceOf(quotes.BankHoliday);
  await expect(quotes.gold('2026-12-20')).resolves.toHaveLength(1);
});
