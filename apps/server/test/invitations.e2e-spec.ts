import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AuthService } from '../src/features/auth/auth.service';
import { SessionGuard } from '../src/features/auth/session.guard';
import { InvitationsController } from '../src/features/invitations/invitations.controller';
import { InvitationsService } from '../src/features/invitations/invitations.service';

describe('invitation HTTP protection', () => {
  let app: INestApplication;
  const auth = { authenticate: jest.fn(), origin: () => 'https://client.example', cookieOptions: () => ({ httpOnly: true }) };
  const invitations = { send: jest.fn(), resend: jest.fn(), listExpired: jest.fn(), preview: jest.fn(), accept: jest.fn(), status: jest.fn() };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [InvitationsController],
      providers: [{ provide: AuthService, useValue: auth }, { provide: InvitationsService, useValue: invitations }, SessionGuard, { provide: APP_GUARD, useExisting: SessionGuard }]
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => {
    await app.close();
  });
  it('rejects unauthenticated requests and untrusted origins', async () => {
    auth.authenticate.mockRejectedValueOnce(new UnauthorizedException());
    await request(app.getHttpServer()).post('/invitations/accept').set('Origin', 'https://client.example').send({ token: 'x' }).expect(401);
    await request(app.getHttpServer()).post('/invitations/send').set('Origin', 'https://other.example').send({ ledgerId: 'x' }).expect(403);
    expect(invitations.accept).not.toHaveBeenCalled();
    expect(invitations.send).not.toHaveBeenCalled();
  });
  it('allows checking token validity without exposing invitation details', async () => {
    invitations.status.mockResolvedValue({ valid: true });
    await request(app.getHttpServer())
      .post('/invitations/status')
      .send({ token: 'x'.repeat(43) })
      .expect(200, { valid: true })
      .expect('Cache-Control', 'no-store');
    expect(invitations.status).toHaveBeenCalledWith('x'.repeat(43), expect.any(String));
    expect(auth.authenticate).not.toHaveBeenCalled();
  });
  it('validates the request body and forwards the authenticated caller', async () => {
    const caller = { id: 'session', user: { id: 'user' } };
    auth.authenticate.mockResolvedValue(caller);
    await request(app.getHttpServer()).post('/invitations/send').set('Origin', 'https://client.example').send({ ledgerId: 'invalid' }).expect(400);
    invitations.accept.mockResolvedValue({ ledgerId: 'ledger' });
    await request(app.getHttpServer())
      .post('/invitations/accept')
      .set('Origin', 'https://client.example')
      .send({ token: 'x'.repeat(43) })
      .expect(200);
    expect(invitations.accept).toHaveBeenCalledWith(caller, 'x'.repeat(43));
    const input = { ledgerId: '7b2df350-5c54-456f-aeee-e4a31ccfe841', memberId: '57b41083-331e-419c-a111-30449c352fb0', email: 'test@example.test' };
    await request(app.getHttpServer())
      .post('/invitations/resend')
      .set('Origin', 'https://client.example')
      .send({ ...input, email: 'bad' })
      .expect(400);
    invitations.resend.mockResolvedValue({ sent: 1, failed: 0, limited: 0, expired: 0 });
    await request(app.getHttpServer()).post('/invitations/resend').set('Origin', 'https://client.example').send(input).expect(200);
    expect(invitations.resend).toHaveBeenCalledWith(caller, input.ledgerId, input.memberId, input.email);
  });
});
