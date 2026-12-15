import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AuthService } from '../src/features/auth/auth.service';
import { LedgerMonthsService } from '../src/features/ledger-months/ledger-months.service';
import { LedgerMonthsController } from '../src/features/ledger-months/ledger-months.controller';

describe('월 생성 HTTP 계약', () => {
  let app: INestApplication;
  const ledgerId = '12345678-1234-4123-8123-123456789012';
  const url = `/ledgers/${ledgerId}/settlement/months`;
  const preview = { previous: false, incomeCount: 1, expenseCount: 2, installmentCount: 3, previewToken: 'a'.repeat(64) };
  const monthly = { previewMonth: jest.fn().mockResolvedValue(preview), createMonth: jest.fn().mockResolvedValue({ ok: true, firstMonthChanged: false }) };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [LedgerMonthsController],
      providers: [
        { provide: LedgerMonthsService, useValue: monthly },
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
  it('passes the preview token back with the selected month', async () => {
    const period = { year: 2027, month: 1 };
    const result = await request(app.getHttpServer())
      .get(url + '/preview')
      .query(period)
      .expect(200, preview);
    const input = { ...period, previewToken: result.body.previewToken };
    await request(app.getHttpServer()).post(url).send(input).expect(201);
    expect(monthly.createMonth).toHaveBeenCalledWith({ id: 'session' }, ledgerId, input, 'secret');
  });
  it('rejects missing dates and malformed tokens', async () => {
    await request(app.getHttpServer())
      .get(url + '/preview?month=1')
      .expect(400);
    await request(app.getHttpServer()).post(url).send({ year: 2027, month: 1, previewToken: 'bad' }).expect(400);
  });
});
