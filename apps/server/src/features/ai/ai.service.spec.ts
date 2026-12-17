import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { HttpException, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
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

  it('throws ServiceUnavailableException when OPENAI_API_KEY is missing', async () => {
    const service = new AiService(new ConfigService({}), {} as never, {} as never, makeRedisMock() as never, makeToolsMock() as never, makeCreditsMock() as never);
    await expect(service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '안녕' }] }, 'secret')).rejects.toThrow(ServiceUnavailableException);
  });

  it('throws 429 Too Many Requests when rate limit is exceeded and zeroes key', async () => {
    const key = Buffer.alloc(32, 7);
    const access = { resolve: jest.fn().mockResolvedValue({ row: { memberId: 'member-1', nameCipher: Buffer.from('우리집') }, key, nameVersion: 1 }) };
    const fetchSpy = jest.spyOn(globalThis, 'fetch');

    const service = new AiService(new ConfigService({ OPENAI_API_KEY: 'test-key' }), {} as never, access as never, makeRedisMock(false) as never, makeToolsMock() as never, makeCreditsMock() as never);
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

    const service = new AiService(new ConfigService({ OPENAI_API_KEY: 'test-key' }), {} as never, access as never, makeRedisMock() as never, makeToolsMock() as never, credits as never);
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
    const service = new AiService(new ConfigService({ OPENAI_API_KEY: 'test-key' }), crypto as never, access as never, makeRedisMock() as never, tools as never, credits as never);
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
      reply: '가장 큰 지출은 스타벅스 5,500원이에요.',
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
    const service = new AiService(new ConfigService({ OPENAI_API_KEY: 'test-key' }), crypto as never, access as never, makeRedisMock() as never, tools as never, makeCreditsMock() as never);
    const text = JSON.stringify({ reply: '생성 완료', navigation: null, drafts: null, createMonth: '2027-01' });
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] })));
    const result = await service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '1월 장부 만들어줘' }] }, 'secret');
    expect(result).toMatchObject({ createMonth: '2027-01', navigation: null, reply: '2027년 1월 장부 생성 조건 확인' });
    expect(tools.executeTool).not.toHaveBeenCalled();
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
    const service = new AiService(new ConfigService({ OPENAI_API_KEY: 'test-key' }), crypto as never, access as never, makeRedisMock() as never, makeToolsMock() as never, credits as never);
    await expect(service.chat(authMock, 'ledger-1', { messages: [{ role: 'user', content: '관리자 페이지' }] }, 'secret')).rejects.toThrow(ServiceUnavailableException);
    expect(credits.consumeCredits).not.toHaveBeenCalled();
    expect(key.every((byte) => byte === 0)).toBe(true);
  });

  it('selects reasoning effort based on question complexity', () => {
    expect(resolveReasoningEffort([{ role: 'user', content: '지출 화면 열어줘' }])).toBe('low');
    expect(resolveReasoningEffort([{ role: 'user', content: '돈을 너무 많이 썼네?' }])).toBe('low');
    expect(resolveReasoningEffort([{ role: 'user', content: '이번달 수입 대비 지출은 몇%이고 가장 큰 지출은 뭐야?' }])).toBe('medium');
  });
});
