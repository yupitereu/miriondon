import { Controller, Get, Post, UnauthorizedException, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AuthController } from '../src/features/auth/auth.controller';
import { AuthService } from '../src/features/auth/auth.service';
import { SessionGuard } from '../src/features/auth/session.guard';

@Controller('protected-test')
class ProtectedTestController {
  @Get()
  read() {
    return { ok: true };
  }

  @Post()
  write() {
    return { ok: true };
  }
}

describe('Authentication HTTP routes', () => {
  let app: INestApplication;
  const auth = {
    keySecretDetails: jest.fn(() => null),
    newKeySecret: jest.fn(() => 'test'),
    start: jest.fn(),
    finish: jest.fn(),
    authenticate: jest.fn(),
    me: jest.fn(),
    logout: jest.fn(),
    origin: () => 'https://client.example',
    cookieOptions: (maxAge: number) => ({ httpOnly: true, secure: true, sameSite: 'none' as const, path: '/', maxAge })
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthController, ProtectedTestController],
      providers: [{ provide: AuthService, useValue: auth }, SessionGuard, { provide: APP_GUARD, useExisting: SessionGuard }]
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => {
    await app.close();
  });

  it('redirects to Kakao with an HttpOnly state cookie', async () => {
    auth.start.mockResolvedValue({ state: 'A'.repeat(43), url: 'https://kauth.kakao.com/oauth/authorize' });
    const res = await request(app.getHttpServer()).get('/auth/kakao/start').expect(302);
    expect(res.headers.location).toBe('https://kauth.kakao.com/oauth/authorize');
    expect(res.headers['set-cookie'][0]).toContain('HttpOnly');
    expect(res.headers['set-cookie'][0]).toContain('Secure');
  });

  it('sets session cookies only after a successful callback', async () => {
    auth.finish.mockResolvedValue({ id: 'B'.repeat(43), keySecret: 'C'.repeat(43) });
    const res = await request(app.getHttpServer()).get('/auth/kakao/callback?state=x&code=y').set('Cookie', 'oauth_state=x').expect(303);
    expect(res.headers.location).toBe('https://client.example/auth?login=success');
    expect(res.headers['set-cookie'].join(';')).toContain('session=');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('does not expose a profile without a session', async () => {
    auth.authenticate.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer()).get('/auth/me').expect(401);
  });

  it('protects new routes by default and authenticates the session cookie', async () => {
    auth.authenticate.mockRejectedValueOnce(new UnauthorizedException()).mockResolvedValueOnce({ id: 'session' });
    await request(app.getHttpServer()).get('/protected-test').expect(401);
    await request(app.getHttpServer()).get('/protected-test').set('Cookie', 'session=valid').expect(200);
    expect(auth.authenticate).toHaveBeenLastCalledWith('valid');
  });

  it('does not treat a storage failure as an authenticated request', async () => {
    auth.authenticate.mockRejectedValueOnce(new Error('storage unavailable'));
    await request(app.getHttpServer()).get('/protected-test').set('Cookie', 'session=valid').expect(503);
  });

  it('rejects cross-origin state changes before authenticating', async () => {
    await request(app.getHttpServer()).post('/protected-test').set('Origin', 'https://attacker.example').set('Cookie', 'session=valid').expect(403);
    expect(auth.authenticate).not.toHaveBeenCalled();
    auth.authenticate.mockResolvedValueOnce({ id: 'session' });
    await request(app.getHttpServer()).post('/protected-test').set('Origin', 'https://client.example').set('Cookie', 'session=valid').expect(201);
  });

  it('rejects a logout request from another origin', async () => {
    await request(app.getHttpServer()).post('/auth/logout').set('Origin', 'https://attacker.example').expect(403);
    expect(auth.logout).not.toHaveBeenCalled();
  });

  it('clears an invalid session and both cookies before login', async () => {
    auth.authenticate.mockRejectedValueOnce(new UnauthorizedException());
    const res = await request(app.getHttpServer()).post('/auth/clear-invalid-session').set('Origin', 'https://client.example').set('Cookie', 'session=old; key_cache=old').expect(204);
    expect(auth.logout).toHaveBeenCalledWith('old');
    expect(res.headers['set-cookie']).toEqual(expect.arrayContaining([expect.stringMatching(/^session=;/), expect.stringMatching(/^key_cache=;/)]));
  });

  it('does not clear a session that became valid in another tab', async () => {
    auth.authenticate.mockResolvedValueOnce({ id: 'new' });
    const res = await request(app.getHttpServer()).post('/auth/clear-invalid-session').set('Origin', 'https://client.example').set('Cookie', 'session=new').expect(409);
    expect(auth.logout).not.toHaveBeenCalled();
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('does not clear cookies when storage is unavailable or the origin is invalid', async () => {
    auth.authenticate.mockRejectedValueOnce(new Error('storage unavailable'));
    const unavailable = await request(app.getHttpServer()).post('/auth/clear-invalid-session').set('Origin', 'https://client.example').expect(503);
    const forbidden = await request(app.getHttpServer()).post('/auth/clear-invalid-session').set('Origin', 'https://attacker.example').expect(403);
    expect(unavailable.headers['set-cookie']).toBeUndefined();
    expect(forbidden.headers['set-cookie']).toBeUndefined();
    expect(auth.logout).not.toHaveBeenCalled();
  });
});
