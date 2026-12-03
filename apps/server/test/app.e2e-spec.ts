import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { AuthService } from '../src/features/auth/auth.service';
import { DatabaseService } from '../src/infra/database/database.service';
import { RedisService } from '../src/infra/redis/redis.service';

describe('App HTTP routes (e2e)', () => {
  let app: INestApplication;
  const database = { query: jest.fn() };
  const redis = { getJson: jest.fn(), setJson: jest.fn(), delete: jest.fn() };
  const auth = { authenticate: jest.fn(), origin: () => 'https://client.example' };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DatabaseService)
      .useValue(database)
      .overrideProvider(RedisService)
      .useValue(redis)
      .overrideProvider(AuthService)
      .useValue(auth)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('serves the public root route', async () => {
    await request(app.getHttpServer()).get('/').expect(200).expect({ status: 'ok' });
  });

  it('blocks user and security routes before accessing storage', async () => {
    const server = app.getHttpServer();
    auth.authenticate.mockResolvedValue({ id: 'valid' });
    await request(server).get('/users').expect(503);
    await request(server).get('/users/test/security').expect(503);
    await request(server).post('/users/test/security/failed-login').set('Origin', 'https://client.example').expect(503);
    await request(server).delete('/users/test/security').set('Origin', 'https://client.example').expect(503);
    expect(database.query).not.toHaveBeenCalled();
    expect(redis.getJson).not.toHaveBeenCalled();
    expect(redis.setJson).not.toHaveBeenCalled();
    expect(redis.delete).not.toHaveBeenCalled();
  });
});
