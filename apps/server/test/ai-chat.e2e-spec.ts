import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AiActionApplyService } from '../src/features/ai/ai-action-apply.service';
import { AiActionsService } from '../src/features/ai/ai-actions.service';
import { AiChatResultService } from '../src/features/ai/ai-chat-result.service';
import { AiImportService } from '../src/features/ai/ai-import.service';
import { AiRulesService } from '../src/features/ai/ai-rules.service';
import { AiController } from '../src/features/ai/ai.controller';
import { AiService } from '../src/features/ai/ai.service';
import { AuthService } from '../src/features/auth/auth.service';
import { LedgerAccessService } from '../src/features/ledger-settings/access/ledger-access.service';
import { CryptoService } from '../src/infra/crypto/crypto.service';
import { RedisService } from '../src/infra/redis/redis.service';

// 요청 ID가 없는 대화는 응답 복구용 저장소를 거치지 않고 실제 서비스에서 바로 실행한다.
const chatResultProviders = [
  AiChatResultService,
  { provide: CryptoService, useValue: {} },
  { provide: RedisService, useValue: {} },
  { provide: LedgerAccessService, useValue: {} }
];

it('카드 파일 업로드 응답에 자동 제외 여부와 기존 지출 비교 정보를 전달한다', async () => {
  const ledgerId = '12345678-1234-4123-8123-123456789012';
  const draft = {
    kind: 'expense',
    autoExcluded: false,
    amount: 7000,
    cardDiscount: null,
    splits: [
      { categoryId: 'food', categoryName: '식비', amount: 5000, discount: 0 },
      { categoryId: null, categoryName: null, amount: 2000, discount: 0 }
    ],
    duplicateCandidates: [{ id: 'occ', amount: 7000, cardDiscount: 500, budgetMonth: '2026-12' }]
  };
  const run = jest.fn().mockResolvedValue({ importJob: { status: 'running', completed: 0, total: 1000 } });
  const chat = jest.fn().mockResolvedValue({ reply: '비교', drafts: [draft] });
  const module = await Test.createTestingModule({
    controllers: [AiController],
    providers: [
      ...chatResultProviders,
      { provide: AiImportService, useValue: { run } },
      { provide: AiActionApplyService, useValue: {} },
      { provide: AiActionsService, useValue: {} },
      { provide: AiRulesService, useValue: {} },
      { provide: AiService, useValue: { chat } },
      { provide: AuthService, useValue: { ensureKeySecret: () => ({ raw: 'secret' }) } }
    ]
  }).compile();
  const app = module.createNestApplication();
  app.use((req: { authenticated: { id: string } }, _res: unknown, next: () => void) => {
    req.authenticated = { id: 'session' };
    next();
  });
  await app.init();
  try {
    const result = await request(app.getHttpServer())
      .post(`/ledgers/${ledgerId}/ai/chat-with-files`)
      .field('payload', JSON.stringify({ messages: [{ role: 'user', content: '지출 대조' }] }))
      .attach('files', Buffer.from('사용처,승인액\n카페,7000'), 'card.csv')
      .expect(201);
    expect(result.body.drafts).toEqual([draft]);
    const file = Buffer.from('거래일,가맹점명,금액\n' + '2026-12-01,카페,7000\n'.repeat(1000));
    const bulk = await request(app.getHttpServer())
      .post(`/ledgers/${ledgerId}/ai/chat-with-files`)
      .field('payload', JSON.stringify({ messages: [{ role: 'user', content: '지출 추출' }] }))
      .attach('files', file, 'card.csv')
      .expect(201);
    expect(bulk.body.importJob.total).toBe(1000);
    expect(run.mock.calls[0][4].rows).toHaveLength(1000);
    const check = `/ledgers/${ledgerId}/ai/imports/${run.mock.calls[0][3]}`;
    await request(app.getHttpServer()).post(check).send({ retry: true }).expect(201);
    await request(app.getHttpServer()).post(check).send({ userId: ledgerId }).expect(400);
    expect(run).toHaveBeenCalledTimes(2);
    for (const [content, csv, expected] of [
      ['고정지출 등록', '거래일,사용처,상세내역,금액\n15,은행,원금,0', { recurringDay: 15, amount: 0 }],
      ['고정수입 검토', '지급일,지급처,금액\n매월 25일,회사,50000', { recurringDay: 25, income: { payer: '회사' } }],
      ['지출·수입 내역 추출', '입금일,입금처,입금액\n2026-12-01,은행,7000', { date: '2026-12-01', income: { payer: '은행' } }]
    ] as const) {
      run.mockClear();
      await request(app.getHttpServer())
        .post(`/ledgers/${ledgerId}/ai/chat-with-files`)
        .field('payload', JSON.stringify({ messages: [{ role: 'user', content }] }))
        .attach('files', Buffer.from(csv), 'table.csv')
        .expect(201);
      expect(run.mock.calls[0]?.[4].rows).toMatchObject([expected]);
    }
    chat.mockResolvedValueOnce({ reply: '계좌를 알려 주세요.', needsInput: true, navigation: null });
    const followUp = await request(app.getHttpServer())
      .post(`/ledgers/${ledgerId}/ai/chat-with-files`)
      .field('payload', JSON.stringify({ messages: [{ role: 'user', content: '고정지출 등록' }] }))
      .attach('files', Buffer.from('사용처,승인액\n카페,7000'), 'card.csv')
      .expect(201);
    expect(followUp.body.needsInput).toBe(true);
    expect(chat.mock.calls[0][4]).toMatchObject([{ kind: 'csv' }]);
  } finally {
    await app.close();
  }
});

it('규칙 API는 현재 가계부와 인증 사용자만 전달하고 외부 회원 지정과 초과 입력을 거부한다', async () => {
  const settings = jest.fn().mockResolvedValue({ ok: true });
  const module = await Test.createTestingModule({
    controllers: [AiController],
    providers: [
      ...chatResultProviders,
      { provide: AiImportService, useValue: {} },
      { provide: AiActionApplyService, useValue: {} },
      { provide: AiActionsService, useValue: {} },
      { provide: AiService, useValue: {} },
      { provide: AiRulesService, useValue: { settings } },
      { provide: AuthService, useValue: { ensureKeySecret: () => ({ raw: 'secret' }) } }
    ]
  }).compile();
  const app = module.createNestApplication();
  app.use((req: { authenticated: { id: string } }, _res: unknown, next: () => void) => {
    req.authenticated = { id: 'session' };
    next();
  });
  await app.init();
  try {
    const ledgerId = '12345678-1234-4123-8123-123456789012';
    const url = `/ledgers/${ledgerId}/ai/rules`;
    const input = { personal: '간단히', revision: 'a'.repeat(64) };
    await request(app.getHttpServer()).get(url).expect(200);
    await request(app.getHttpServer()).patch(url).send(input).expect(200);
    expect(settings).toHaveBeenLastCalledWith({ id: 'session' }, ledgerId, 'secret', input);
    await request(app.getHttpServer())
      .patch(url)
      .send({ ...input, memberId: 'other' })
      .expect(400);
    await request(app.getHttpServer())
      .patch(url)
      .send({ ...input, shared: '가'.repeat(1001) })
      .expect(400);
    expect(settings).toHaveBeenCalledTimes(2);
  } finally {
    await app.close();
  }
});

it('검토 요청은 현재 가계부와 인증 사용자로 재검사하고 외부 권한·결과·임의 경로 입력을 거부한다', async () => {
  const ledgerId = '12345678-1234-4123-8123-123456789012';
  const review = jest.fn().mockResolvedValue([{ kind: 'ledgerDelete', reason: '소유자만 할 수 있어요.' }]);
  const module = await Test.createTestingModule({
    controllers: [AiController],
    providers: [
      ...chatResultProviders,
      { provide: AiService, useValue: {} },
      { provide: AiRulesService, useValue: { settings: async () => ({ shared: '반말로 간결하게', personal: '' }) } },
      { provide: AiImportService, useValue: {} },
      { provide: AiActionApplyService, useValue: {} },
      { provide: AiActionsService, useValue: { review } },
      { provide: AuthService, useValue: { ensureKeySecret: () => ({ raw: 'secret' }) } }
    ]
  }).compile();
  const app = module.createNestApplication();
  app.use((req: { authenticated: { id: string } }, _res: unknown, next: () => void) => {
    req.authenticated = { id: 'session' };
    next();
  });
  await app.init();
  try {
    const url = `/ledgers/${ledgerId}/ai/actions/review`;
    const input = { kind: 'ledgerDelete', targetId: null, month: null, value: null, mode: null, unit: null };
    const result = await request(app.getHttpServer()).post(url).send(input).expect(201);
    expect(result.body.reason).toBe('소유자만 할 수 있어.');
    expect(review).toHaveBeenCalledWith({ id: 'session' }, ledgerId, 'secret', [input]);
    for (const extra of [{ role: 'owner' }, { path: '/admin' }, { kind: 'arbitrary' }, { targetId: 'invalid' }, { after: '10' }, { previousStatus: 'pending' }, { netAmount: '1' }, { ledgerId }]) {
      await request(app.getHttpServer())
        .post(url)
        .send({ ...input, ...extra })
        .expect(400);
    }
    expect(review).toHaveBeenCalledTimes(1);
    const income = { ...input, kind: 'incomeEdit', targetId: ledgerId, field: 'status', value: 'received', paymentDate: '2026-12-18' };
    await request(app.getHttpServer()).post(url).send(income).expect(201);
    expect(review).toHaveBeenLastCalledWith({ id: 'session' }, ledgerId, 'secret', [income]);
    const asset = {
      ...input,
      kind: 'assetCreate',
      field: 'name',
      value: '골드투자통장',
      unit: 'g',
      assetDraft: { kind: 'investment', subtype: 'gold_account', institution: '국민은행', quantity: '0.43', balance: null, memo: null }
    };
    await request(app.getHttpServer()).post(url).send(asset).expect(201);
    expect(review).toHaveBeenLastCalledWith({ id: 'session' }, ledgerId, 'secret', [asset]);
    await request(app.getHttpServer())
      .post(url)
      .send({ ...asset, assetDraft: { ...asset.assetDraft, ownerMemberId: ledgerId } })
      .expect(400);
    const category = { ...input, kind: 'categoryCreate', field: 'name', value: '적금', categoryType: 'saving_investment', defaultBudget: '50000' };
    await request(app.getHttpServer()).post(url).send(category).expect(201);
    expect(review).toHaveBeenLastCalledWith({ id: 'session' }, ledgerId, 'secret', [category]);
    await request(app.getHttpServer())
      .post(url)
      .send({ ...category, categoryType: 'unknown' })
      .expect(400);
  } finally {
    await app.close();
  }
});
