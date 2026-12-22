import { Controller, Get, Post, ServiceUnavailableException, UnauthorizedException, type INestApplication } from '@nestjs/common';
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
    keySecretDetails: jest.fn((): { raw: string } | null => null),
    newKeySecret: jest.fn(() => 'test'),
    enforceStartRateLimit: jest.fn(),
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
    expect(res.get('Set-Cookie')?.[0]).toContain('HttpOnly');
    expect(res.get('Set-Cookie')?.[0]).toContain('Secure');
  });

  it('requests reauthentication only when the login prompt is explicitly selected', async () => {
    auth.start.mockResolvedValue({ state: 'A'.repeat(43), url: 'https://kauth.kakao.com/oauth/authorize' });
    await request(app.getHttpServer()).get('/auth/kakao/start?prompt=login').expect(302);
    expect(auth.start).toHaveBeenCalledWith(true);
    await request(app.getHttpServer()).get('/auth/kakao/start?prompt=other').expect(302);
    expect(auth.start).toHaveBeenLastCalledWith(false);
  });

  it('sets session cookies only after a successful callback', async () => {
    auth.finish.mockResolvedValue({ id: 'B'.repeat(43), keySecret: 'C'.repeat(43) });
    const res = await request(app.getHttpServer()).get('/auth/kakao/callback?state=x&code=y').set('Cookie', 'oauth_state=x').expect(303);
    expect(res.headers.location).toBe('https://client.example/settlement/monthly');
    expect(res.get('Set-Cookie')?.join(';')).toContain('session=');
    const keyCookie = res.get('Set-Cookie')?.find((value) => value.startsWith('key_cache='));
    expect(keyCookie).toBeDefined();
    expect(keyCookie).not.toMatch(/Max-Age|Expires/i);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('reissues a valid key-cache cookie as a browser session cookie', async () => {
    auth.authenticate.mockResolvedValueOnce({ id: 'session' });
    auth.keySecretDetails.mockReturnValueOnce({ raw: 'secret' });
    auth.me.mockResolvedValueOnce({ id: 'user' });
    const res = await request(app.getHttpServer()).get('/auth/me').set('Cookie', 'session=session; key_cache=existing').expect(200);
    const keyCookie = res.get('Set-Cookie')?.find((value) => value.startsWith('key_cache='));
    expect(keyCookie).toContain('key_cache=existing');
    expect(keyCookie).not.toMatch(/Max-Age|Expires/i);
    expect(auth.newKeySecret).not.toHaveBeenCalled();
  });

  it('issues a new session cookie when the key-cache cookie is missing', async () => {
    auth.authenticate.mockResolvedValueOnce({ id: 'session' });
    auth.keySecretDetails.mockReturnValueOnce(null);
    auth.newKeySecret.mockReturnValueOnce('new-secret');
    auth.me.mockResolvedValueOnce({ id: 'user' });
    const res = await request(app.getHttpServer()).get('/auth/me').set('Cookie', 'session=session').expect(200);
    const keyCookie = res.get('Set-Cookie')?.find((value) => value.startsWith('key_cache='));
    expect(keyCookie).toContain('key_cache=new-secret');
    expect(keyCookie).not.toMatch(/Max-Age|Expires/i);
    expect(auth.me).toHaveBeenCalledWith({ id: 'session' }, 'new-secret');
  });

  it('preserves the KMS 503 code without clearing cookies', async () => {
    auth.authenticate.mockResolvedValueOnce({ id: 'session' });
    auth.keySecretDetails.mockReturnValueOnce({ raw: 'secret' });
    auth.me.mockRejectedValueOnce(new ServiceUnavailableException({ code: 'KMS_UNAVAILABLE' }));
    const res = await request(app.getHttpServer()).get('/auth/me').set('Cookie', 'session=session; key_cache=existing').expect(503);
    expect(res.body).toEqual({ code: 'KMS_UNAVAILABLE' });
    expect(res.get('Set-Cookie')).toEqual([expect.stringMatching(/^session=session; Max-Age=604800;/)]);
  });

  it('does not expose a profile without a session', async () => {
    auth.authenticate.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer()).get('/auth/me').expect(401);
  });

  it('protects new routes by default and authenticates the session cookie', async () => {
    auth.authenticate.mockRejectedValueOnce(new UnauthorizedException()).mockResolvedValueOnce({ id: 'session' });
    await request(app.getHttpServer()).get('/protected-test').expect(401);
    const res = await request(app.getHttpServer()).get('/protected-test').set('Cookie', 'session=valid').expect(200);
    expect(auth.authenticate).toHaveBeenLastCalledWith('valid');
    expect(res.get('Set-Cookie')).toEqual(expect.arrayContaining([expect.stringMatching(/^session=session; Max-Age=604800;/)]));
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
    expect(res.get('Set-Cookie')).toEqual(expect.arrayContaining([expect.stringMatching(/^session=;/), expect.stringMatching(/^key_cache=;/)]));
  });

  it('does not clear a session that became valid in another tab', async () => {
    auth.authenticate.mockResolvedValueOnce({ id: 'new' });
    const res = await request(app.getHttpServer()).post('/auth/clear-invalid-session').set('Origin', 'https://client.example').set('Cookie', 'session=new').expect(409);
    expect(auth.logout).not.toHaveBeenCalled();
    expect(res.get('Set-Cookie')).toBeUndefined();
  });

  it('does not clear cookies when storage is unavailable or the origin is invalid', async () => {
    auth.authenticate.mockRejectedValueOnce(new Error('storage unavailable'));
    const unavailable = await request(app.getHttpServer()).post('/auth/clear-invalid-session').set('Origin', 'https://client.example').expect(503);
    const forbidden = await request(app.getHttpServer()).post('/auth/clear-invalid-session').set('Origin', 'https://attacker.example').expect(403);
    expect(unavailable.get('Set-Cookie')).toBeUndefined();
    expect(forbidden.get('Set-Cookie')).toBeUndefined();
    expect(auth.logout).not.toHaveBeenCalled();
  });
});
