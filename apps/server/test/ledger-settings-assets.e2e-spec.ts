import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AssetsController } from '../src/features/assets/assets.controller';
import { AssetsService } from '../src/features/assets/assets.service';
import { AuthService } from '../src/features/auth/auth.service';
import { SessionGuard } from '../src/features/auth/session.guard';
import { LedgerAssetSettingsController } from '../src/features/ledger-settings/assets/ledger-asset-settings.controller';
import { LedgerAssetSettingsService } from '../src/features/ledger-settings/assets/ledger-asset-settings.service';
import { LedgerBudgetSettingsController } from '../src/features/ledger-settings/budget/ledger-budget-settings.controller';
import { LedgerBudgetSettingsService } from '../src/features/ledger-settings/budget/ledger-budget-settings.service';
import { LedgerBasicSettingsController } from '../src/features/ledger-settings/ledger-basic-settings.controller';
import { LedgerBasicSettingsService } from '../src/features/ledger-settings/ledger-basic-settings.service';
import { LedgerPlanController } from '../src/features/ledger-settings/plan/ledger-plan.controller';
import { LedgerPlanService } from '../src/features/ledger-settings/plan/ledger-plan.service';

describe('ledger asset and basic settings HTTP', () => {
  let app: INestApplication;
  const auth = {
    authenticate: jest.fn().mockResolvedValue({ id: 'session', user: { id: 'user' } }),
    ensureKeySecret: jest.fn(() => ({ raw: 'secret', token: 'signed', issued: true })),
    origin: () => 'https://client.example',
    cookieOptions: () => ({ httpOnly: true })
  };
  const assetSettings = {
    createAsset: jest.fn().mockResolvedValue({ ok: true }),
    updateCard: jest.fn().mockResolvedValue({ ok: true }),
    getExchangeRate: jest.fn().mockResolvedValue({ currency: 'JPY', baseUnit: 'JPY(100)', price: '819.96' }),
    getMetalPrice: jest.fn().mockResolvedValue({ baseUnit: 'g', price: '160630' })
  };
  const assetStates = {
    getAssetStates: jest.fn(),
    updateAssetBalance: jest.fn()
  };
  const budget = { createRecurringRule: jest.fn().mockResolvedValue({ ok: true }), updateRecurringRule: jest.fn().mockResolvedValue({ ok: true }) };
  const basicSettings = { deleteLedger: jest.fn().mockResolvedValue({ ok: true }) };
  const planSettings = {
    getPlan: jest.fn().mockResolvedValue({ plan: 'free', status: 'free' }),
    changePlan: jest.fn().mockResolvedValue({ ok: true, mode: 'immediate' }),
    chargeCredits: jest.fn().mockResolvedValue({ ok: true, credits: 500, price: 2500 })
  };
  const ledgerId = '22222222-2222-4222-8222-222222222222';
  const ownerMemberId = '33333333-3333-4333-8333-333333333333';
  const asset = { name: '비상금', institution: '은행', ownerMemberId, kind: 'savings_deposit', subtype: 'bank_account', memo: '', currency: 'KRW' };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [LedgerBudgetSettingsController, AssetsController, LedgerAssetSettingsController, LedgerBasicSettingsController, LedgerPlanController],
      providers: [
        { provide: LedgerBudgetSettingsService, useValue: budget },
        { provide: AuthService, useValue: auth },
        { provide: LedgerAssetSettingsService, useValue: assetSettings },
        { provide: AssetsService, useValue: assetStates },
        { provide: LedgerBasicSettingsService, useValue: basicSettings },
        { provide: LedgerPlanService, useValue: planSettings },
        SessionGuard,
        { provide: APP_GUARD, useExisting: SessionGuard }
      ]
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => app.close());

  it('고정 지출 등록과 수정에서 송금 계좌를 전달하고 해제할 수 있다', async () => {
    const endpoint = `/ledgers/${ledgerId}/recurring-rules`;
    const fundingAssetId = '44444444-4444-4444-8444-444444444444';
    const input = {
      title: '월세',
      payer: null,
      amount: '5000',
      ownerMemberId,
      personId: null,
      assetId: ownerMemberId,
      cardId: null,
      categoryId: ledgerId,
      startMonth: '2026-12',
      day: 1,
      monthOffset: 0,
      incomeType: null
    };
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...input, kind: 'expense', fundingAssetId })
      .expect(201);
    expect(budget.createRecurringRule).toHaveBeenCalledWith(expect.anything(), ledgerId, expect.objectContaining({ fundingAssetId }), 'secret');
    await request(app.getHttpServer())
      .patch(`${endpoint}/${ledgerId}`)
      .set('Origin', 'https://client.example')
      .send({ ...input, status: 'active', version: '1', fundingAssetId: null })
      .expect(200);
    expect(budget.updateRecurringRule).toHaveBeenCalledWith(expect.anything(), ledgerId, ledgerId, expect.objectContaining({ fundingAssetId: null }), 'secret');
  });

  it('requires authentication for shared asset state and returns the confirmed balance and version on save', async () => {
    const id = '44444444-4444-4444-8444-444444444444';
    const account = { id, balance: '12000', quantity: null, quantityUnit: null, version: '1' };
    const saved = { ...account, balance: '25000', version: '2', ok: true, updatedAt: '2026-12-10T00:00:00.000Z' };
    assetStates.getAssetStates.mockResolvedValue([account]);
    assetStates.updateAssetBalance.mockResolvedValue(saved);
    const endpoint = `/ledgers/${ledgerId}/assets`;

    auth.authenticate.mockRejectedValueOnce(new UnauthorizedException());
    await request(app.getHttpServer()).get(`${endpoint}/state`).expect(401);
    expect(assetStates.getAssetStates).not.toHaveBeenCalled();
    await request(app.getHttpServer()).get(`${endpoint}/state`).expect(200, [account]);
    expect(assetStates.getAssetStates).toHaveBeenCalledWith(expect.anything(), ledgerId, 'secret');

    await request(app.getHttpServer()).patch(`${endpoint}/${id}/balance`).set('Origin', 'https://client.example').send({ balance: '25000', version: '1' }).expect(200, saved);
    expect(assetStates.updateAssetBalance).toHaveBeenCalledWith(expect.anything(), ledgerId, id, { balance: '25000', version: '1' }, 'secret');
  });

  it('accepts a savings account without the former flag and defaults its balance to zero', async () => {
    await request(app.getHttpServer()).post(`/ledgers/${ledgerId}/assets`).set('Origin', 'https://client.example').send(asset).expect(201);
    expect(assetSettings.createAsset).toHaveBeenCalledWith(expect.anything(), ledgerId, expect.objectContaining({ kind: 'savings_deposit', subtype: 'bank_account', balance: '0' }), 'secret');
  });

  it('accepts an insurance asset under investment and rejects it under other kinds', async () => {
    await request(app.getHttpServer())
      .post(`/ledgers/${ledgerId}/assets`)
      .set('Origin', 'https://client.example')
      .send({ ...asset, name: '종신보험', institution: '삼성생명', kind: 'investment', subtype: 'insurance', balance: '3500000', principal: '3000000' })
      .expect(201);
    expect(assetSettings.createAsset).toHaveBeenCalledWith(
      expect.anything(),
      ledgerId,
      expect.objectContaining({ kind: 'investment', subtype: 'insurance', balance: '3500000', principal: '3000000' }),
      'secret'
    );
    await request(app.getHttpServer())
      .post(`/ledgers/${ledgerId}/assets`)
      .set('Origin', 'https://client.example')
      .send({ ...asset, name: '종신보험', kind: 'cash_account', subtype: 'insurance' })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/ledgers/${ledgerId}/assets`)
      .set('Origin', 'https://client.example')
      .send({ ...asset, name: '비상금', kind: 'savings_deposit', subtype: 'bank_account', principal: '1000000' })
      .expect(400);
  });

  it('rejects the removed flag and invalid category and subtype combinations', async () => {
    await request(app.getHttpServer())
      .post(`/ledgers/${ledgerId}/assets`)
      .set('Origin', 'https://client.example')
      .send({ ...asset, livingExpense: false })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/ledgers/${ledgerId}/assets`)
      .set('Origin', 'https://client.example')
      .send({ ...asset, kind: 'liability' })
      .expect(400);
  });

  it('restricts living cash to KRW and foreign cash to the investment group and a foreign currency', async () => {
    const endpoint = `/ledgers/${ledgerId}/assets`;
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...asset, kind: 'cash_account', subtype: 'cash', currency: 'KRW' })
      .expect(201);
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...asset, kind: 'cash_account', subtype: 'cash', currency: 'USD' })
      .expect(400);
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...asset, kind: 'cash_account', subtype: 'foreign_cash', currency: 'USD' })
      .expect(400);
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...asset, kind: 'other_asset', subtype: 'foreign_cash', currency: 'KRW' })
      .expect(400);
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...asset, kind: 'other_asset', subtype: 'foreign_cash', currency: 'USD', quantity: '12.345600' })
      .expect(201);
    expect(assetSettings.createAsset).toHaveBeenCalledWith(expect.anything(), ledgerId, expect.objectContaining({ quantity: '12.345600' }), 'secret');
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...asset, kind: 'other_asset', subtype: 'foreign_cash', currency: 'USD' })
      .expect(400);
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...asset, kind: 'other_asset', subtype: 'foreign_cash', currency: 'USD', quantity: '-1' })
      .expect(400);
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...asset, kind: 'other_asset', subtype: 'foreign_cash', currency: 'USD', quantity: '0.0000001' })
      .expect(400);
    await request(app.getHttpServer()).get(`/ledgers/${ledgerId}/assets/exchange-rates/JPY`).set('Origin', 'https://client.example').expect(200);
    expect(assetSettings.getExchangeRate).toHaveBeenCalledWith(expect.anything(), ledgerId, 'JPY', 'secret');
  });

  it('accepts gold quantities with a supported unit and rejects incomplete or invalid input', async () => {
    const endpoint = `/ledgers/${ledgerId}/assets`;
    for (const [kind, subtype] of [
      ['other_asset', 'physical_silver'],
      ['investment', 'silver_account'],
      ['investment', 'gold_account'],
      ['other_asset', 'physical_gold']
    ] as const) {
      for (const quantityUnit of ['g', '돈', 'kg'])
        await request(app.getHttpServer())
          .post(endpoint)
          .set('Origin', 'https://client.example')
          .send({ ...asset, kind, subtype, quantityUnit, quantity: '0.012345' })
          .expect(201);
    }
    const gold = { ...asset, kind: 'other_asset', subtype: 'physical_gold', quantity: '1.250000', quantityUnit: '돈' };
    await request(app.getHttpServer()).post(endpoint).set('Origin', 'https://client.example').send(gold).expect(201);
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...gold, kind: 'investment', subtype: 'gold_account', quantityUnit: 'g' })
      .expect(201);
    expect(assetSettings.createAsset).toHaveBeenCalledWith(expect.anything(), ledgerId, expect.objectContaining({ quantity: '1.250000', quantityUnit: 'g', currency: 'KRW' }), 'secret');
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...gold, quantityUnit: 'oz' })
      .expect(400);
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...gold, quantity: '-1' })
      .expect(400);
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...gold, quantityUnit: undefined })
      .expect(400);
    await request(app.getHttpServer())
      .post(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...gold, currency: 'USD' })
      .expect(400);
    await request(app.getHttpServer()).get(`/ledgers/${ledgerId}/assets/gold-price`).set('Origin', 'https://client.example').expect(200);
    expect(assetSettings.getMetalPrice).toHaveBeenCalledWith(expect.anything(), ledgerId, 'secret', 'gold');
    await request(app.getHttpServer()).get(`/ledgers/${ledgerId}/assets/silver-price`).set('Origin', 'https://client.example').expect(200);
    expect(assetSettings.getMetalPrice).toHaveBeenCalledWith(expect.anything(), ledgerId, 'secret', 'silver');
    await request(app.getHttpServer()).get('/ledgers/invalid/assets/gold-price').set('Origin', 'https://client.example').expect(400);
  });

  it('allows editable card fields including ownerMemberId and rejects changes to protected fields', async () => {
    const cardId = '44444444-4444-4444-8444-444444444444';
    const accountId = '55555555-5555-4555-8555-555555555555';
    const input = { name: '카드', lastFour: '0042', paymentAssetId: accountId, fundingAssetId: accountId, paymentDay: 14, version: '1' };
    const endpoint = `/ledgers/${ledgerId}/cards/${cardId}`;
    await request(app.getHttpServer()).patch(endpoint).set('Origin', 'https://client.example').send(input).expect(200);
    await request(app.getHttpServer())
      .patch(endpoint)
      .set('Origin', 'https://client.example')
      .send({ ...input, ownerMemberId })
      .expect(200);
    for (const extra of [{ exclusionText: '임의 조건', exclusionEffectiveOn: '2026-01-01' }, { issuer: '임의 카드사' }, { status: 'inactive' }]) {
      await request(app.getHttpServer())
        .patch(endpoint)
        .set('Origin', 'https://client.example')
        .send({ ...input, ...extra })
        .expect(400);
    }
  });

  it('delegates ledger deletion for a valid ledger id and rejects invalid ids', async () => {
    await request(app.getHttpServer()).delete(`/ledgers/${ledgerId}`).set('Origin', 'https://client.example').expect(200);
    expect(basicSettings.deleteLedger).toHaveBeenCalledWith(expect.anything(), ledgerId, 'secret');

    await request(app.getHttpServer()).delete('/ledgers/not-a-uuid').set('Origin', 'https://client.example').expect(400);
  });

  it('delegates plan queries, changes, and credit charges', async () => {
    await request(app.getHttpServer()).get(`/ledgers/${ledgerId}/plan`).set('Origin', 'https://client.example').expect(200);
    expect(planSettings.getPlan).toHaveBeenCalledWith(expect.anything(), ledgerId, 'secret');

    await request(app.getHttpServer()).post(`/ledgers/${ledgerId}/plan/change`).set('Origin', 'https://client.example').send({ targetPlan: 'plus' }).expect(201);
    expect(planSettings.changePlan).toHaveBeenCalledWith(expect.anything(), ledgerId, { targetPlan: 'plus' }, 'secret');

    await request(app.getHttpServer()).post(`/ledgers/${ledgerId}/plan/credits/charge`).set('Origin', 'https://client.example').send({ pack: '500' }).expect(201);
    expect(planSettings.chargeCredits).toHaveBeenCalledWith(expect.anything(), ledgerId, '500', 'secret');

    await request(app.getHttpServer()).post(`/ledgers/${ledgerId}/plan/credits/charge`).set('Origin', 'https://client.example').send({ pack: '999' }).expect(400);
  });
});
