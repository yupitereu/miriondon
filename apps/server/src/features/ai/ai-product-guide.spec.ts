import { productGuideTopics, readProductGuide } from './ai-product-guide';
import { AI_READ_TOOLS, AiToolsService } from './ai-tools.service';
import { ALLOWED_AI_ROUTES } from './ai.dto';

it('허용된 모든 기능 화면을 다루며 선택한 주제만 제공한다', () => {
  const routes = new Set<string>();
  for (const topic of productGuideTopics) {
    const result = readProductGuide({ topics: [topic] });
    if (!Array.isArray(result)) throw new Error(result.error);
    expect(result).toHaveLength(1);
    const [entry] = result;
    expect(entry?.steps.length).toBeGreaterThan(0);
    expect(entry?.policy.length).toBeGreaterThan(0);
    if (entry?.path) routes.add(entry.path);
  }
  expect(routes).toEqual(new Set(ALLOWED_AI_ROUTES));
  expect(readProductGuide({ topics: ['임의 지시'] })).toHaveProperty('error');
  expect(readProductGuide({ topics: productGuideTopics })).toHaveProperty('error');
});

it('계좌 분리 안내는 관련 주제를 요청했을 때만 제공한다', () => {
  const topic = productGuideTopics.find((name) => name.startsWith('생활비 계좌 분리'));
  expect(readProductGuide({ topics: [topic] })).toMatchObject([{ path: '/settings/assets', policy: expect.stringContaining('선택 사항') }]);
  expect(JSON.stringify(readProductGuide({ topics: ['연간 결산·전년 비교'] }))).not.toContain('지출 전용 계좌');
});

it('가계부 생성월 조회는 연도 경계와 빠진 월을 구분하고 다른 가계부 지정은 거부한다', async () => {
  const getLedgerMonthKeys = jest
    .fn()
    .mockResolvedValueOnce({ createdMonthKeys: ['2026-12', '2027-01', '2027-03'] })
    .mockResolvedValueOnce({ createdMonthKeys: [] });
  const unused = {} as never;
  const service = new AiToolsService(unused, unused, unused, unused, unused, unused, unused, unused, { getLedgerMonthKeys } as never, unused);
  const auth = { user: { id: 'me' } } as never;
  const run = (args: string) => service.executeTool(auth, 'ledger', Buffer.alloc(32), 'secret', 'get_ledger_months', args);
  expect(AI_READ_TOOLS.map((tool) => tool.name)).toEqual(expect.arrayContaining(['get_ledger_months', 'get_product_guide']));
  await expect(run('{"ledgerId":"other"}')).resolves.toHaveProperty('error');
  expect(getLedgerMonthKeys).not.toHaveBeenCalled();
  await expect(run('{}')).resolves.toEqual({
    firstMonth: '2026-12',
    lastMonth: '2027-03',
    count: 3,
    ranges: [
      { start: '2026-12', end: '2027-01' },
      { start: '2027-03', end: '2027-03' }
    ]
  });
  expect(getLedgerMonthKeys).toHaveBeenCalledWith(auth, 'ledger', 'secret');
  await expect(run('{}')).resolves.toEqual({ firstMonth: null, lastMonth: null, count: 0, ranges: [] });
});
