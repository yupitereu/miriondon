import { type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AuthService } from '../src/features/auth/auth.service';
import { SessionGuard } from '../src/features/auth/session.guard';
import { LedgerCardsController } from '../src/features/ledger-settings/cards/ledger-cards.controller';
import { LedgerCardsService } from '../src/features/ledger-settings/cards/ledger-cards.service';

describe('card search HTTP', () => {
  let app: INestApplication;
  const auth = {
    authenticate: jest.fn().mockResolvedValue({ id: 'session', user: { id: 'user' } }),
    ensureKeySecret: jest.fn(() => ({ raw: 'secret', token: 'signed', issued: true })),
    origin: () => 'https://client.example',
    cookieOptions: () => ({ httpOnly: true })
  };
  const cards = {
    search: jest.fn().mockResolvedValue({ products: [], institutionOnly: false }),
    discover: jest.fn().mockResolvedValue({ products: [], institutionOnly: false }),
    create: jest.fn().mockResolvedValue({ ok: true, id: 'card' })
  };
  const ledgerId = '22222222-2222-4222-8222-222222222222';
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [LedgerCardsController],
      providers: [{ provide: AuthService, useValue: auth }, { provide: LedgerCardsService, useValue: cards }, SessionGuard, { provide: APP_GUARD, useExisting: SessionGuard }]
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => app.close());

  it('validates queries and delegates search and discovery after authentication', async () => {
    await request(app.getHttpServer()).get(`/ledgers/${ledgerId}/card-products`).query({ query: '드림' }).expect(200);
    expect(cards.search).toHaveBeenCalledWith(expect.anything(), ledgerId, '드림', 'secret', 0);
    await request(app.getHttpServer()).get(`/ledgers/${ledgerId}/card-products`).query({ query: '가' }).expect(400);
    await request(app.getHttpServer()).post(`/ledgers/${ledgerId}/card-products/discover`).set('Origin', 'https://client.example').send({ query: '드림' }).expect(201);
    expect(cards.discover).toHaveBeenCalledWith(expect.anything(), ledgerId, '드림', 'secret', undefined);
    await request(app.getHttpServer()).post(`/ledgers/${ledgerId}/card-products/discover`).set('Origin', 'https://client.example').send({ query: '드림', searchLogId: ledgerId }).expect(201);
    expect(cards.discover).toHaveBeenLastCalledWith(expect.anything(), ledgerId, '드림', 'secret', ledgerId);
    await request(app.getHttpServer()).post(`/ledgers/${ledgerId}/card-products/discover`).set('Origin', 'https://client.example').send({ query: '드림', extra: true }).expect(400);
    await request(app.getHttpServer()).post(`/ledgers/${ledgerId}/card-products/discover`).set('Origin', 'https://invalid.example').send({ query: '드림' }).expect(403);
  });
  it('requires a complete card payload and a request id', async () => {
    const input = {
      productId: '33333333-3333-4333-8333-333333333333',
      name: '카드',
      lastFour: '0042',
      paymentAssetId: '44444444-4444-4444-8444-444444444444',
      fundingAssetId: '44444444-4444-4444-8444-444444444444',
      paymentDay: 14,
      requestId: '55555555-5555-4555-8555-555555555555'
    };
    await request(app.getHttpServer()).post(`/ledgers/${ledgerId}/cards`).set('Origin', 'https://client.example').send(input).expect(201);
    expect(cards.create).toHaveBeenCalledWith(expect.anything(), ledgerId, input, 'secret');
    await request(app.getHttpServer())
      .post(`/ledgers/${ledgerId}/cards`)
      .set('Origin', 'https://client.example')
      .send({ ...input, lastFour: '42' })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/ledgers/${ledgerId}/cards`)
      .set('Origin', 'https://client.example')
      .send({ ...input, requestId: undefined })
      .expect(400);
  });
});
