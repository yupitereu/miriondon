import { type INestApplication, UnauthorizedException } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AuthService } from '../src/features/auth/auth.service';
import { SessionGuard } from '../src/features/auth/session.guard';
import { ProfileController } from '../src/features/users/profile.controller';
import { ProfileService } from '../src/features/users/profile.service';

describe('profile HTTP access', () => {
  let app: INestApplication;
  const auth = {
    ensureKeySecret: jest.fn(() => ({ raw: 'cache-secret', token: 'signed-cookie', issued: true })),
    authenticate: jest.fn(),
    origin: () => 'https://client.example',
    cookieOptions: () => ({ httpOnly: true })
  };
  const profile = { get: jest.fn(), saveProfile: jest.fn(), saveDefault: jest.fn(), saveTax: jest.fn() };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ProfileController],
      providers: [{ provide: AuthService, useValue: auth }, { provide: ProfileService, useValue: profile }, SessionGuard, { provide: APP_GUARD, useExisting: SessionGuard }]
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => {
    await app.close();
  });
  it('rejects unauthenticated profile reads and updates', async () => {
    auth.authenticate.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer()).get('/profile').expect(401);
    await request(app.getHttpServer()).patch('/profile/tax').set('Origin', 'https://client.example').send({ businesses: [] }).expect(401);
    expect(profile.saveTax).not.toHaveBeenCalled();
  });
  it('rejects malformed profile updates and unrelated origins', async () => {
    auth.authenticate.mockResolvedValue({ id: 'session', user: { id: 'user' } });
    await request(app.getHttpServer()).patch('/profile').set('Origin', 'https://client.example').send({ name: '', email: 'invalid', avatarColor: 'wine', avatarMode: 'color' }).expect(400);
    await request(app.getHttpServer()).patch('/profile/default-ledger').set('Origin', 'https://other.example').send({ defaultLedgerId: null }).expect(403);
    expect(profile.saveProfile).not.toHaveBeenCalled();
    expect(profile.saveDefault).not.toHaveBeenCalled();
  });
  it('rejects a valid name with an email address missing @', async () => {
    auth.authenticate.mockResolvedValue({ id: 'session', user: { id: 'user' } });
    await request(app.getHttpServer()).patch('/profile').set('Origin', 'https://client.example').send({ name: '사용자', email: 'example.com', avatarColor: 'wine', avatarMode: 'color' }).expect(400);
    expect(profile.saveProfile).not.toHaveBeenCalled();
  });
  it('rejects an incomplete business number', async () => {
    auth.authenticate.mockResolvedValue({ id: 'session', user: { id: 'user' } });
    await request(app.getHttpServer())
      .patch('/profile/tax')
      .set('Origin', 'https://client.example')
      .send({ taxStatus: '근로자', businesses: [{ id: 'business', name: '사업장', businessNumber: '123-45', active: true }] })
      .expect(400);
    expect(profile.saveTax).not.toHaveBeenCalled();
  });
  it('passes the validated cache secret to the service and sets a newly issued cookie', async () => {
    const authenticated = { id: 'session', user: { id: 'user' } };
    auth.authenticate.mockResolvedValue(authenticated);
    profile.saveTax.mockResolvedValue({ ok: true });
    const response = await request(app.getHttpServer()).patch('/profile/tax').set('Origin', 'https://client.example').send({ businesses: [] }).expect(200);
    expect(auth.ensureKeySecret).toHaveBeenCalledWith('session', undefined);
    expect(profile.saveTax).toHaveBeenCalledWith(authenticated, { businesses: [] }, 'cache-secret');
    expect(response.get('Set-Cookie')?.join(';')).toContain('key_cache=signed-cookie');
  });
});
