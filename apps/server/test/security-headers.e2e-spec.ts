import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { configureApp } from '../src/app.setup';

@Controller()
class SecurityHeaderTestController {
  @Get('check')
  check() {
    return { ok: true };
  }
}

describe('security response headers', () => {
  let app: INestApplication;
  const oldNodeEnv = process.env.NODE_ENV;
  const oldVercelEnv = process.env.VERCEL_ENV;
  afterEach(async () => {
    await app?.close();
    process.env.NODE_ENV = oldNodeEnv;
    if (oldVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = oldVercelEnv;
  });
  const start = async (nodeEnv: string, vercelEnv?: string) => {
    process.env.NODE_ENV = nodeEnv;
    if (vercelEnv) process.env.VERCEL_ENV = vercelEnv;
    else delete process.env.VERCEL_ENV;
    const module = await Test.createTestingModule({ controllers: [SecurityHeaderTestController] }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  };
  it('keeps API CSP strict while allowing local Swagger assets and CORS', async () => {
    await start('development');
    const api = await request(app.getHttpServer()).get('/check').expect(200);
    expect(api.headers['content-security-policy']).toContain("default-src 'none'");
    expect(api.headers['content-security-policy']).not.toContain("'unsafe-inline'");
    expect(api.headers['x-frame-options']).toBe('DENY');
    expect(api.headers['x-content-type-options']).toBe('nosniff');
    expect(api.headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    expect(api.headers['strict-transport-security']).toBeUndefined();
    const docs = await request(app.getHttpServer()).get('/docs/').expect(200);
    expect(docs.headers['content-security-policy']).toContain("script-src 'self' 'unsafe-inline'");
    const cors = await request(app.getHttpServer()).options('/check').set('Origin', 'https://miriondon.com').set('Access-Control-Request-Method', 'GET').expect(200);
    expect(cors.headers['access-control-allow-origin']).toBe('https://miriondon.com');
    expect(cors.headers['x-content-type-options']).toBe('nosniff');
  });
  it('disables Swagger and sends HSTS in production', async () => {
    await start('production', 'production');
    const api = await request(app.getHttpServer()).get('/check').expect(200);
    expect(api.headers['strict-transport-security']).toBe('max-age=31536000');
    expect(api.headers['content-security-policy']).toContain("default-src 'none'");
    await request(app.getHttpServer()).get('/docs/').expect(404);
  });
});
