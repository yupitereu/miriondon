import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BadRequestException, HttpException, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AiService, resolveReasoningEffort } from './ai.service';

const makeToolsMock = (result: unknown = { totalExpense: 100000 }) => ({
  loadBaseContext: jest.fn().mockResolvedValue({
    ledgerName: '우리집 가계부',
    currentMonth: '2026년 12월',
    preferences: { shared: '마트는 식비로', personal: '반말로 간결하게 답변해' },
    categories: ['생활'],
    assets: [],
    cards: []
  }),
  executeTool: jest.fn().mockResolvedValue(result)
});

const makeRedisMock = (allowed = true) => ({
  consumeRateLimit: jest.fn().mockResolvedValue({ allowed, count: allowed ? 1 : 999 })
});

const makeCreditsMock = () => ({
  assertHasAvailableCredits: jest.fn().mockResolvedValue(100),
  consumeCredits: jest.fn().mockResolvedValue({ creditsUsed: 2, remainingCredits: 98 })
});

const authMock = { user: { id: 'user-1' } } as never;

describe('AiService.chat (Tool Calling)', () => {
  afterEach(() => {
    delete process.env.AI_TOKEN_LOG_FILE;
    delete process.env.VERCEL;
    jest.restoreAllMocks();
  });

  it.each(['income', 'asset', 'fixed-income', 'fixed-expense'] as const)('%s 화면에서 지출표가 함께 와도 원래 도구와 응답 스키마를 유지한다', async (entrySource) => {
    const fetch = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(
          JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ reply: '확인', navigation: null, drafts: null }) }] }] })
        )
      );
    const access = { resolve: async () => ({ row: { nameCipher: Buffer.alloc(0) }, key: Buffer.alloc(32), nameVersion: 1 }) };
    const service = new AiService(
      new ConfigService({ OPENAI_API_KEY: 'test' }),
      { decrypt: () => '' } as never,
      access as never,
      makeRedisMock() as never,
      makeToolsMock() as never,
      makeCreditsMock() as never,
      {} as never
    );
    await service.chat(authMock, 'ledger-1', { entrySource, messages: [{ role: 'user', content: '표 등록해줘' }] }, 'secret', [
      { kind: 'xls', name: '표.xlsx', bytes: 100, text: '거래처 | 금액', expenseRows: [{ sourceRowId: 's-1', date: '2026-12-01', title: '상점', amount: 1000, cardPoints: null, cardDiscount: null }] }
    ]);
    const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body));
    expect(body.tools.length).toBeGreaterThan(0);
    const schema = body.text.format.schema;
    const strict = (node: Record<string, unknown>) => {
      if (node.properties && typeof node.properties === 'object') {
        expect(node.additionalProperties).toBe(false);
        expect(node.required).toEqual(Object.keys(node.properties));
      }
      for (const value of Object.values(node)) if (value && typeof value === 'object') strict(value as Record<string, unknown>);
    };
    strict(schema);
    const fields = (key: string) => schema.properties[key].anyOf.find((option: { type: string }) => option.type === 'array').items.required;
    expect(fields('actions')).toEqual(expect.arrayContaining(['assetDraft', 'kind', 'field', 'targetId', 'inviteEmail', 'paymentDate']));
    expect(fields('drafts')).toEqual(expect.arrayContaining(['incomeItems', 'incomeTotals', 'sourceIncomeId', 'recurring', 'splits', 'recoveries', 'paymentPlanText']));
  });

  it.each(['timeout', 'network', 'http'])('구분 가능한 AI 실패 사유를 반환하고 크레딧을 차감하지 않는다 (%s)', async (reason) => {
    const fetch = jest.spyOn(globalThis, 'fetch');
    if (reason === 'http') fetch.mockResolvedValue(new Response(null, { status: 500 }));
    else fetch.mockRejectedValue(reason === 'timeout' ? new DOMException('timeout', 'TimeoutError') : new TypeError('offline'));
    const credits = makeCreditsMock();
    const access = { resolve: async () => ({ row: { nameCipher: Buffer.alloc(0) }, key: Buffer.alloc(32), nameVersion: 1 }) };
    const service = new AiService(
      new ConfigService({ OPENAI_API_KEY: 'test' }),
      { decrypt: () => '우리집' } as never,
      access as never,
      makeRedisMock() as never,
      makeToolsMock() as never,
      credits as never,
      {} as never
    );
    await expect(service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '안녕' }] }, 'secret')).rejects.toThrow(
      reason === 'timeout' ? /시간이 초과/ : reason === 'network' ? /연결하지/ : /서비스에서 오류/
    );
    expect(credits.consumeCredits).not.toHaveBeenCalled();
  });

  it.each([
    [36, false],
    [51, false],
    [101, false],
    [51, true]
  ] as const)('엑셀 %i행 병합 시 추가 질문 여부(%s)에 따라 전체 검토를 보류하거나 한 번만 실행한다', async (count, missing) => {
    const credits = makeCreditsMock();
    const access = { resolve: async () => ({ row: { nameCipher: Buffer.alloc(0) }, key: Buffer.alloc(32), nameVersion: 1 }) };
    const tools = { ...makeToolsMock(), resolveDrafts: jest.fn().mockResolvedValue([]) };
    const service = new AiService(
      new ConfigService({ OPENAI_API_KEY: 'test' }),
      { decrypt: () => '우리집' } as never,
      access as never,
      makeRedisMock() as never,
      tools as never,
      credits as never,
      {} as never
    );
    const rows = Array.from({ length: count }, (_, i) => `거래${i} | 9000`);
    const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_, options) => {
      const file = JSON.parse(String(options?.body)).input.at(-1).content[1].text;
      const lines: string[] = file.split('\n').slice(1, -1);
      expect(lines.shift()).toBe('거래처 | 금액');
      const drafts = lines.map((line) => ({
        kind: 'expense',
        title: line.split(' | ')[0],
        amount: 9000,
        date: null,
        categoryName: null,
        paymentMethodName: null,
        memberName: null,
        memo: null,
        status: null,
        incomeType: null,
        payer: null,
        suspectedDuplicateIds: []
      }));
      const text = JSON.stringify(missing && lines.includes('거래50 | 9000') ? { reply: '계좌를 알려 주세요.', needsInput: true, navigation: null } : { reply: '검토', navigation: null, drafts });
      return new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }));
    });
    const result = await service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '고정지출 등록' }] }, 'secret', [
      { kind: 'xls', name: '거래.xlsx', bytes: 3000, text: ['거래처 | 금액', ...rows].join('\n') }
    ]);
    expect(fetch).toHaveBeenCalledTimes(Math.ceil(count / 50));
    if (missing) {
      expect(result.needsInput).toBe(true);
      expect(result.drafts).toBeUndefined();
      expect(tools.resolveDrafts).not.toHaveBeenCalled();
      return;
    }
    expect(tools.resolveDrafts).toHaveBeenCalledTimes(1);
    expect(tools.resolveDrafts.mock.calls[0][3].map((draft: { title: string }) => draft.title)).toEqual(rows.map((line) => line.split(' | ')[0]));
    expect(credits.consumeCredits).toHaveBeenCalledTimes(1);
  });

  it('throws ServiceUnavailableException when OPENAI_API_KEY is missing', async () => {
    const service = new AiService(new ConfigService({}), {} as never, {} as never, makeRedisMock() as never, makeToolsMock() as never, makeCreditsMock() as never, { review: jest.fn() } as never);
    await expect(service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '안녕' }] }, 'secret')).rejects.toThrow(ServiceUnavailableException);
  });

  it('throws 429 Too Many Requests when rate limit is exceeded and zeroes key', async () => {
    const key = Buffer.alloc(32, 7);
    const access = { resolve: jest.fn().mockResolvedValue({ row: { memberId: 'member-1', nameCipher: Buffer.from('우리집') }, key, nameVersion: 1 }) };
    const fetchSpy = jest.spyOn(globalThis, 'fetch');

    const service = new AiService(
      new ConfigService({ OPENAI_API_KEY: 'test-key' }),
      {} as never,
      access as never,
      makeRedisMock(false) as never,
      makeToolsMock() as never,
      makeCreditsMock() as never,
      { review: jest.fn() } as never
    );
    await expect(service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '안녕' }] }, 'secret')).rejects.toThrow(HttpException);
    try {
      await service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '안녕' }] }, 'secret');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(key.every((byte) => byte === 0)).toBe(true);
  });

  it('throws 402 Payment Required when credits are insufficient without calling OpenAI', async () => {
    const key = Buffer.alloc(32, 5);
    const access = { resolve: jest.fn().mockResolvedValue({ row: { memberId: 'member-1', nameCipher: Buffer.from('우리집') }, key, nameVersion: 1 }) };
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const credits = makeCreditsMock();
    credits.assertHasAvailableCredits.mockRejectedValue(new HttpException('AI 크레딧이 부족해요.', HttpStatus.PAYMENT_REQUIRED));

    const service = new AiService(
      new ConfigService({ OPENAI_API_KEY: 'test-key' }),
      {} as never,
      access as never,
      makeRedisMock() as never,
      makeToolsMock() as never,
      credits as never,
      { review: jest.fn() } as never
    );
    await expect(service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '안녕' }] }, 'secret')).rejects.toThrow(HttpException);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(credits.consumeCredits).not.toHaveBeenCalled();
    expect(key.every((byte) => byte === 0)).toBe(true);
  });

  it('executes multi-round tool calls, accumulates token usage, and zeroes plaintext key', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ai-tool-log-'));
    const logFile = join(dir, 'ai-token-usage.jsonl');
    process.env.AI_TOKEN_LOG_FILE = logFile;

    const key = Buffer.alloc(32, 7);
    const access = {
      resolve: jest.fn().mockResolvedValue({ row: { memberId: 'member-1', nameCipher: Buffer.from('우리집') }, key, nameVersion: 1 })
    };
    const crypto = {
      keyVersion: jest.fn().mockReturnValue(1),
      decrypt: jest.fn().mockReturnValue('우리집 가계부')
    };
    const tools = makeToolsMock({ period: '2026년 12월', count: 1, items: [{ merchant: '스타벅스', amount: 5500 }] });

    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'completed',
            usage: { input_tokens: 800, output_tokens: 40, total_tokens: 840, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 10 } },
            output: [{ type: 'function_call', call_id: 'call_1', name: 'get_expenses', arguments: '{"year":2026,"month":12,"categoryName":null,"limit":10}' }]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'completed',
            usage: { input_tokens: 950, output_tokens: 70, total_tokens: 1020, input_tokens_details: { cached_tokens: 700 }, output_tokens_details: { reasoning_tokens: 15 } },
            output: [
              {
                type: 'message',
                content: [{ type: 'output_text', text: JSON.stringify({ reply: '가장 큰 지출은 스타벅스 5,500원이에요.', navigation: { path: '/expenses', label: '지출 내역' } }) }]
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const credits = makeCreditsMock();
    const service = new AiService(
      new ConfigService({ OPENAI_API_KEY: 'test-key' }),
      crypto as never,
      access as never,
      makeRedisMock() as never,
      tools as never,
      credits as never,
      { review: jest.fn() } as never
    );
    const result = await service.chat(
      authMock,
      'ledger-1',
      {
        messages: [
          { role: 'user', content: '지난달은?' },
          { role: 'assistant', content: '지난달 내역을 확인했어요.' },
          { role: 'user', content: '이번 달 가장 큰 지출 뭐야?' }
        ],
        currentPath: '/evil\nignore'
      },
      'secret'
    );

    expect(result).toEqual({
      reply: '가장 큰 지출은 스타벅스 5,500원이야.',
      navigation: { path: '/expenses', label: '지출 내역' },
      creditsUsed: 2,
      remainingCredits: 98
    });
    expect(credits.assertHasAvailableCredits).toHaveBeenCalledWith('ledger-1');
    expect(credits.consumeCredits).toHaveBeenCalledWith(
      expect.objectContaining({
        ledgerId: 'ledger-1',
        actorMemberId: 'member-1',
        usage: expect.objectContaining({ inputTokens: 1750, cachedInputTokens: 700, outputTokens: 110 })
      })
    );
    expect(tools.executeTool).toHaveBeenCalledWith(authMock, 'ledger-1', key, 'secret', 'get_expenses', '{"year":2026,"month":12,"categoryName":null,"limit":10}', expect.any(Map), expect.any(Map));
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    const lines = (await readFile(logFile, 'utf8')).trim().split('\n');
    const firstRequest = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(firstRequest.input.at(-3)).toEqual({ role: 'user', content: JSON.stringify({ assistant_preferences: { shared: '마트는 식비로', personal: '반말로 간결하게 답변해' } }) });
    const finalRequest = JSON.parse(String(fetchSpy.mock.calls[1]?.[1]?.body));
    expect(firstRequest.input.at(-2)).toMatchObject({ role: 'developer', content: expect.stringContaining('첫 문장부터') });
    expect(firstRequest.input.at(-1)).toEqual({ role: 'user', content: '이번 달 가장 큰 지출 뭐야?' });
    expect(finalRequest.input.slice(0, firstRequest.input.length)).toEqual(firstRequest.input);
    expect(lines.join('')).not.toContain('마트는 식비로');
    expect(lines.join('')).not.toContain('반말로 간결하게 답변해');
    expect(lines).toHaveLength(1);
    const summaryText = await readFile(join(dir, 'ai-token-summary.log'), 'utf8');
    expect(summaryText).toContain('(effort=medium)');
    expect(summaryText).toContain('total=1860 (in=1750, cached=700, out=110, reason=25)');
    expect(summaryText).toContain('tools=get_expenses');
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(parsed).toMatchObject({
      feature: 'ai_chat',
      status: 'completed',
      toolCalls: ['get_expenses'],
      usage: { inputTokens: 1750, cachedInputTokens: 700, outputTokens: 110, reasoningTokens: 25, totalTokens: 1860 }
    });
    expect(key.every((byte) => byte === 0)).toBe(true);

    await rm(dir, { recursive: true, force: true });
  });

  it('장부 생성 요청은 완료 문구 대신 확인할 연월만 제안한다', async () => {
    const access = { resolve: jest.fn().mockResolvedValue({ row: { memberId: 'member-1', nameCipher: Buffer.from('우리집') }, key: Buffer.alloc(32), nameVersion: 1 }) };
    const crypto = { keyVersion: () => 1, decrypt: () => '우리집' };
    const tools = makeToolsMock();
    const service = new AiService(
      new ConfigService({ OPENAI_API_KEY: 'test-key' }),
      crypto as never,
      access as never,
      makeRedisMock() as never,
      tools as never,
      makeCreditsMock() as never,
      { review: jest.fn() } as never
    );
    const text = JSON.stringify({ reply: '생성 완료', navigation: null, drafts: null, createMonth: '2027-01' });
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] })));
    const result = await service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '1월 장부 만들어줘' }] }, 'secret');
    expect(result).toMatchObject({ createMonth: '2027-01', navigation: null, reply: '2027년 1월 장부 생성 조건 확인' });
    expect(tools.executeTool).not.toHaveBeenCalled();
  });

  it.each(['action', 'draft', 'mixed'])('%s 필수 정보가 부족하면 검토·이동 버튼을 보류하고 추가 정보를 묻는다', async (kind) => {
    const key = Buffer.alloc(32);
    const access = { resolve: jest.fn().mockResolvedValue({ row: { memberId: 'member-1', nameCipher: Buffer.from('우리집'), role: 'owner' }, key, nameVersion: 1 }) };
    const action = { kind: 'categoryCreate', targetId: null, month: null, value: null, mode: null, unit: null };
    const review = jest.fn().mockResolvedValue([{ ...action, label: '분류 추가', needsInput: true, reason: '분류 이름을 알려 주세요.' }]);
    const tools = { ...makeToolsMock(), resolveDrafts: jest.fn().mockResolvedValue([{ title: '점심', date: '2026-12-18', amount: 9000, missingFields: ['paymentMethod', 'category', 'duplicate'] }]) };
    const service = new AiService(
      new ConfigService({ OPENAI_API_KEY: 'test-key' }),
      { decrypt: () => '우리집' } as never,
      access as never,
      makeRedisMock() as never,
      tools as never,
      makeCreditsMock() as never,
      { review } as never
    );
    const draft = {
      kind: 'expense',
      date: null,
      title: '점심',
      amount: 9000,
      categoryName: null,
      paymentMethodName: null,
      memberName: null,
      memo: null,
      status: null,
      incomeType: null,
      payer: null,
      suspectedDuplicateIds: []
    };
    const mixed = kind === 'mixed';
    if (mixed) review.mockResolvedValue([{ ...action, value: '간식', label: '분류 추가' }]);
    const text = JSON.stringify({
      needsInput: mixed,
      reply: mixed ? '어느 계좌를 수정할까요?' : '검토해 주세요.',
      navigation: { path: '/settings/ledger', label: '설정' },
      actions: kind === 'draft' ? null : [{ ...action, value: mixed ? '간식' : null }],
      drafts: kind === 'draft' ? [draft] : null,
      createMonth: null
    });
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] })));
    const result = await service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '추가해줘' }] }, 'secret');
    expect(result.needsInput).toBe(true);
    expect(result.reply).toContain(mixed ? '어느 계좌' : kind === 'action' ? '분류 이름' : '결제수단, 지출 분류');
    expect(result.navigation).toBeNull();
    expect(result.actions).toBeUndefined();
    expect(result.drafts).toBeUndefined();
  });

  it('모델의 완료 문구와 화면 이동보다 서버의 차단 사유를 우선한다', async () => {
    const key = Buffer.alloc(32);
    const access = { resolve: jest.fn().mockResolvedValue({ row: { memberId: 'member-1', nameCipher: Buffer.from('우리집'), role: 'member' }, key, nameVersion: 1 }) };
    const action = { kind: 'ledgerDelete', targetId: null, month: null, value: null, mode: null, unit: null, field: null };
    const denied = { ...action, label: '가계부 삭제', reason: '소유자만 할 수 있어요.' };
    const review = jest.fn().mockResolvedValue([denied]);
    const service = new AiService(
      new ConfigService({ OPENAI_API_KEY: 'test-key' }),
      { decrypt: () => '우리집' } as never,
      access as never,
      makeRedisMock() as never,
      makeToolsMock() as never,
      makeCreditsMock() as never,
      { review } as never
    );
    const text = JSON.stringify({ reply: '삭제 완료', navigation: { path: '/settings/ledger', label: '설정' }, actions: [action], drafts: null, createMonth: null });
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] })));
    const result = await service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '가계부 삭제해줘' }] }, 'secret');
    expect(result).toMatchObject({ navigation: null, actions: [denied] });
    expect(result.reply).not.toContain('삭제 완료');
    expect(result.actions?.[0]?.reason).toBe('소유자만 할 수 있어.');
    expect(result.reply).toContain('확인해 줘.');
    expect(review).toHaveBeenCalledWith(authMock, 'ledger-1', 'secret', [action], expect.any(Map), { key, nameVersion: 1 });
  });

  it('rejects disallowed navigation paths from model output', async () => {
    const key = Buffer.alloc(32, 3);
    const access = { resolve: jest.fn().mockResolvedValue({ row: { nameCipher: Buffer.from('우리집') }, key, nameVersion: 1 }) };
    const crypto = { keyVersion: jest.fn().mockReturnValue(1), decrypt: jest.fn().mockReturnValue('우리집 가계부') };

    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'completed',
          output: [
            {
              type: 'message',
              content: [{ type: 'output_text', text: JSON.stringify({ reply: '이동합니다', navigation: { path: '/admin/secret', label: '관리자' } }) }]
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const credits = makeCreditsMock();
    const service = new AiService(
      new ConfigService({ OPENAI_API_KEY: 'test-key' }),
      crypto as never,
      access as never,
      makeRedisMock() as never,
      makeToolsMock() as never,
      credits as never,
      { review: jest.fn() } as never
    );
    await expect(service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '관리자 페이지' }] }, 'secret')).rejects.toThrow(ServiceUnavailableException);
    expect(credits.consumeCredits).not.toHaveBeenCalled();
    expect(key.every((byte) => byte === 0)).toBe(true);
  });

  it('selects reasoning effort based on question complexity', () => {
    expect(resolveReasoningEffort([{ role: 'user', content: '지출 화면 열어줘' }])).toBe('low');
    expect(resolveReasoningEffort([{ role: 'user', content: '돈을 너무 많이 썼네?' }])).toBe('low');
    expect(resolveReasoningEffort([{ role: 'user', content: '이번달 수입 대비 지출은 몇%이고 가장 큰 지출은 뭐야?' }])).toBe('medium');
  });

  it('transcribes recorded audio via OpenAI transcriptions endpoint and zeroes ledger key', async () => {
    const key = Buffer.alloc(32, 7);
    const access = { resolve: jest.fn().mockResolvedValue({ row: { nameCipher: Buffer.alloc(0) }, key, nameVersion: 1 }) };
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ text: '  점심 김치찌개 9000원  ' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

    const service = new AiService(
      new ConfigService({ OPENAI_API_KEY: 'test-key' }),
      { decrypt: () => '' } as never,
      access as never,
      makeRedisMock() as never,
      makeToolsMock() as never,
      makeCreditsMock() as never,
      {} as never
    );

    const result = await service.transcribeAudio(authMock, 'ledger-1', 'secret', {
      originalname: 'voice.webm',
      mimetype: 'audio/webm;codecs=opus',
      size: 16,
      buffer: Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4])
    });

    expect(result).toEqual({ text: '점심 김치찌개 9000원' });
    expect(fetchSpy).toHaveBeenCalledWith('https://api.openai.com/v1/audio/transcriptions', expect.objectContaining({ method: 'POST' }));
    expect(key.every((byte) => byte === 0)).toBe(true);
  });

  it('rejects empty or unsupported audio before calling upstream', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const service = new AiService(
      new ConfigService({ OPENAI_API_KEY: 'test-key' }),
      { decrypt: () => '' } as never,
      { resolve: jest.fn() } as never,
      makeRedisMock() as never,
      makeToolsMock() as never,
      makeCreditsMock() as never,
      {} as never
    );

    await expect(service.transcribeAudio(authMock, 'ledger-1', 'secret', undefined)).rejects.toThrow(BadRequestException);
    await expect(
      service.transcribeAudio(authMock, 'ledger-1', 'secret', {
        originalname: 'note.txt',
        mimetype: 'text/plain',
        size: 5,
        buffer: Buffer.from('hello')
      })
    ).rejects.toThrow(BadRequestException);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
