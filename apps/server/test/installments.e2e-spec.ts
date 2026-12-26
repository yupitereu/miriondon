import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AuthService } from '../src/features/auth/auth.service';
import { InstallmentsController } from '../src/features/installments/installments.controller';
import { InstallmentsService } from '../src/features/installments/installments.service';

describe('할부 선결제 HTTP 계약', () => {
  let app: INestApplication;
  const ledgerId = '12345678-1234-4123-8123-123456789012';
  const installmentId = '12345678-1234-4123-8123-123456789013';
  const url = `/ledgers/${ledgerId}/installments/${installmentId}/prepay`;
  const service = { prepay: jest.fn().mockResolvedValue({ ok: true }) };
  const input = {
    rounds: [{ id: '12345678-1234-4123-8123-123456789014', version: '1' }],
    method: 'current_then_equal',
    payoffAmount: '10010',
    payoffFee: '10',
    payoffDate: '2026-12-12',
    budgetMonth: '2026-12',
    status: 'paid'
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [InstallmentsController],
      providers: [
        { provide: InstallmentsService, useValue: service },
        { provide: AuthService, useValue: { ensureKeySecret: () => ({ raw: 'secret' }) } }
      ]
    }).compile();
    app = module.createNestApplication();
    app.use((req: { authenticated: { id: string } }, _res: unknown, next: () => void) => {
      req.authenticated = { id: 'session' };
      next();
    });
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  it('passes the method, fee and round versions', async () => {
    await request(app.getHttpServer()).post(url).send(input).expect(201);
    expect(service.prepay).toHaveBeenCalledWith({ id: 'session' }, ledgerId, installmentId, input, 'secret');
  });
  it.each([{ method: 'invalid' }, { rounds: [] }, { payoffFee: '10010' }, { payoffAmount: '0' }])('rejects invalid input %o', async (patch) => {
    await request(app.getHttpServer())
      .post(url)
      .send({ ...input, ...patch })
      .expect(400);
  });
});
