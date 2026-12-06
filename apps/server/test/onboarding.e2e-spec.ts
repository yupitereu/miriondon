import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AuthService } from '../src/features/auth/auth.service';
import { SessionGuard } from '../src/features/auth/session.guard';
import { OnboardingController } from '../src/features/onboarding/onboarding.controller';
import { OnboardingService } from '../src/features/onboarding/onboarding.service';

describe('Onboarding HTTP routes', () => {
  let app: INestApplication;
  const auth = {
    ensureKeySecret: jest.fn(() => ({ raw: 'cache-secret', token: 'signed-cookie', issued: true })),
    authenticate: jest.fn(),
    origin: () => 'https://client.example',
    cookieOptions: () => ({ httpOnly: true })
  };
  const onboarding = { create: jest.fn(), getTaxProfile: jest.fn() };
  const valid = { ledgerId: '22222222-2222-4222-8222-222222222222', name: '가계부', icon: 'home', taxEnabled: false, outsiders: [], assets: [{ kind: 'cash', name: '현금', balance: 0 }] };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [OnboardingController],
      providers: [{ provide: AuthService, useValue: auth }, { provide: OnboardingService, useValue: onboarding }, SessionGuard, { provide: APP_GUARD, useExisting: SessionGuard }]
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => {
    await app.close();
  });

  it('requires a valid session and trusted origin', async () => {
    auth.authenticate.mockRejectedValueOnce(new UnauthorizedException());
    await request(app.getHttpServer()).post('/onboarding').set('Origin', 'https://client.example').send(valid).expect(401);
    await request(app.getHttpServer()).post('/onboarding').set('Origin', 'https://other.example').send(valid).expect(403);
    expect(onboarding.create).not.toHaveBeenCalled();
  });
  it('validates the request before saving', async () => {
    auth.authenticate.mockResolvedValue({ id: 'session', user: { id: 'user' } });
    await request(app.getHttpServer())
      .post('/onboarding')
      .set('Origin', 'https://client.example')
      .send({ ...valid, assets: [] })
      .expect(400);
    await request(app.getHttpServer())
      .post('/onboarding')
      .set('Origin', 'https://client.example')
      .send({ ...valid, assets: [{ kind: 'cash', name: '현금', balance: -1 }] })
      .expect(400);
    expect(onboarding.create).not.toHaveBeenCalled();
    onboarding.create.mockResolvedValue({ ledgerId: valid.ledgerId });
    await request(app.getHttpServer()).post('/onboarding').set('Origin', 'https://client.example').send(valid).expect(201, { ledgerId: valid.ledgerId });
    expect(onboarding.create).toHaveBeenCalledTimes(1);
  });
  it('allows an outsider to own an initial asset and rejects onboarding invitations', async () => {
    const outsiderId = '33333333-3333-4333-8333-333333333333';
    auth.authenticate.mockResolvedValue({ id: 'session', user: { id: 'user' } });
    onboarding.create.mockResolvedValue({ ledgerId: valid.ledgerId });
    await request(app.getHttpServer())
      .post('/onboarding')
      .set('Origin', 'https://client.example')
      .send({ ...valid, outsiders: [{ id: outsiderId, name: '가족' }], assets: [{ kind: 'cash', name: '현금', balance: 0, ownerId: outsiderId }] })
      .expect(201);
    await request(app.getHttpServer())
      .post('/onboarding')
      .set('Origin', 'https://client.example')
      .send({ ...valid, invitees: [{ id: outsiderId, name: '가족', email: 'test@example.test', role: 'member' }] })
      .expect(400);
    expect(onboarding.create).toHaveBeenCalledTimes(1);
  });
  it('requires unique outsider IDs and forwards them to the service', async () => {
    const outsiderId = '33333333-3333-4333-8333-333333333333';
    auth.authenticate.mockResolvedValue({ id: 'session', user: { id: 'user' } });
    await request(app.getHttpServer())
      .post('/onboarding')
      .set('Origin', 'https://client.example')
      .send({ ...valid, outsiders: [{ name: '가족' }] })
      .expect(400);
    await request(app.getHttpServer())
      .post('/onboarding')
      .set('Origin', 'https://client.example')
      .send({
        ...valid,
        outsiders: [
          { id: outsiderId, name: '가족' },
          { id: outsiderId, name: '친구' }
        ]
      })
      .expect(400);
    onboarding.create.mockResolvedValue({ ledgerId: valid.ledgerId });
    await request(app.getHttpServer())
      .post('/onboarding')
      .set('Origin', 'https://client.example')
      .send({ ...valid, outsiders: [{ id: outsiderId, name: '가족' }] })
      .expect(201);
    expect(onboarding.create).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ outsiders: [{ id: outsiderId, name: '가족' }] }));
  });
});
