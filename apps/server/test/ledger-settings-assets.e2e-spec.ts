import { type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AuthService } from '../src/features/auth/auth.service';
import { SessionGuard } from '../src/features/auth/session.guard';
import { LedgerSettingsController } from '../src/features/ledger-settings/ledger-settings.controller';
import { LedgerSettingsService } from '../src/features/ledger-settings/ledger-settings.service';

describe('ledger asset settings HTTP', () => {
  let app: INestApplication;
  const auth = {
    authenticate: jest.fn().mockResolvedValue({ id: 'session', user: { id: 'user' } }),
    ensureKeySecret: jest.fn(() => ({ raw: 'secret', token: 'signed', issued: true })),
    origin: () => 'https://client.example',
    cookieOptions: () => ({ httpOnly: true })
  };
  const settings = { createAsset: jest.fn().mockResolvedValue({ ok: true }) };
  const ledgerId = '22222222-2222-4222-8222-222222222222';
  const ownerMemberId = '33333333-3333-4333-8333-333333333333';
  const asset = { name: '비상금', institution: '은행', ownerMemberId, kind: 'savings_investment', subtype: 'bank_account', memo: '', currency: 'KRW' };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [LedgerSettingsController],
      providers: [{ provide: AuthService, useValue: auth }, { provide: LedgerSettingsService, useValue: settings }, SessionGuard, { provide: APP_GUARD, useExisting: SessionGuard }]
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => app.close());

  it('accepts a savings account without the former flag and defaults its balance to zero', async () => {
    await request(app.getHttpServer()).post(`/ledgers/${ledgerId}/settings/assets`).set('Origin', 'https://client.example').send(asset).expect(201);
    expect(settings.createAsset).toHaveBeenCalledWith(expect.anything(), ledgerId, expect.objectContaining({ kind: 'savings_investment', subtype: 'bank_account', balance: '0' }), 'secret');
  });

  it('rejects the removed flag and invalid category and subtype combinations', async () => {
    await request(app.getHttpServer())
      .post(`/ledgers/${ledgerId}/settings/assets`)
      .set('Origin', 'https://client.example')
      .send({ ...asset, livingExpense: false })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/ledgers/${ledgerId}/settings/assets`)
      .set('Origin', 'https://client.example')
      .send({ ...asset, kind: 'liability' })
      .expect(400);
  });
});
