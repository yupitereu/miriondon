import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { SecurityController } from '../../features/security/security.controller';
import { UserSecurityService } from '../../features/security/user-security.service';
import { UsersController } from '../../features/users/users.controller';
import { UsersService } from '../../features/users/users.service';

describe('protected API while authentication is unavailable', () => {
  let app: INestApplication;
  const users = { findAll: jest.fn() };
  const security = { getState: jest.fn(), recordFailedLogin: jest.fn(), reset: jest.fn() };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [UsersController, SecurityController],
      providers: [
        { provide: UsersService, useValue: users },
        { provide: UserSecurityService, useValue: security }
      ]
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(async () => app.close());

  it('blocks all user and security routes without invoking services', async () => {
    const server = app.getHttpServer();
    await request(server).get('/users').expect(503);
    await request(server).get('/users/test/security').expect(503);
    await request(server).post('/users/test/security/failed-login').expect(503);
    await request(server).delete('/users/test/security').expect(503);
    expect(users.findAll).not.toHaveBeenCalled();
    expect(security.getState).not.toHaveBeenCalled();
    expect(security.recordFailedLogin).not.toHaveBeenCalled();
    expect(security.reset).not.toHaveBeenCalled();
  });
});
