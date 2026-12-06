import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { RedisModule } from '../../infra/redis/redis.module';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { KakaoService } from './kakao.service';
import { SessionGuard } from './session.guard';

@Module({ imports: [DatabaseModule, RedisModule, CryptoModule], controllers: [AuthController], providers: [AuthService, KakaoService, SessionGuard], exports: [AuthService, SessionGuard] })
export class AuthModule {}
