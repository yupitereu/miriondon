import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/infra/database/database.service';
import { RedisService } from '../src/infra/redis/redis.service';

describe('App HTTP routes (e2e)', () => {
  let app: INestApplication;
  const database = { query: jest.fn() };
  const redis = { getJson: jest.fn(), setJson: jest.fn(), delete: jest.fn() };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DatabaseService)
      .useValue(database)
      .overrideProvider(RedisService)
      .useValue(redis)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('serves the public root route', async () => {
    await request(app.getHttpServer()).get('/').expect(200).expect('Hello World!');
  });

  it('blocks user and security routes before accessing storage', async () => {
    const server = app.getHttpServer();
    await request(server).get('/users').expect(503);
    await request(server).get('/users/test/security').expect(503);
    await request(server).post('/users/test/security/failed-login').expect(503);
    await request(server).delete('/users/test/security').expect(503);
    expect(database.query).not.toHaveBeenCalled();
    expect(redis.getJson).not.toHaveBeenCalled();
    expect(redis.setJson).not.toHaveBeenCalled();
    expect(redis.delete).not.toHaveBeenCalled();
  });
});
