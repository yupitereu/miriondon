import { getKstDateParts } from '@repo/domain';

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

it('빈 스냅샷은 두 출처를 재조회하고 부분 성공 이후에는 누락된 출처만 조회한다', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response(html));
  const goldRows = await quotes.gold(day);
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
  expect(state.payload.rows.map((r) => r.baseUnit)).toEqual(['g', 'USD']);
  expect(gold).toHaveBeenCalledTimes(1);
  expect(rates).toHaveBeenCalledTimes(2);
  await expect(service.receive({ day, rows: [] })).rejects.toThrow();
  await expect(service.receive({ day, rows: [{ ...goldRows[0], price: '1' }] })).rejects.toThrow();
  await service.receive(state.payload);
  expect(insertRows.mock.calls.filter(([value]: unknown[]) => Array.isArray(value))).toHaveLength(2);
});
