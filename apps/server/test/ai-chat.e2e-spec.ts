import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AiActionsService } from '../src/features/ai/ai-actions.service';
import { AiRulesService } from '../src/features/ai/ai-rules.service';
import { AiController } from '../src/features/ai/ai.controller';
import { AiService } from '../src/features/ai/ai.service';
import { AuthService } from '../src/features/auth/auth.service';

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
  const chat = jest.fn().mockResolvedValue({ reply: '비교', drafts: [draft] });
  const module = await Test.createTestingModule({
    controllers: [AiController],
    providers: [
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
      { provide: AiService, useValue: {} },
      { provide: AiRulesService, useValue: { settings: async () => ({ shared: '반말로 간결하게', personal: '' }) } },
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
      assetDraft: { kind: 'savings_investment', subtype: 'gold_account', institution: '국민은행', quantity: '0.43', balance: null, memo: null }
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
