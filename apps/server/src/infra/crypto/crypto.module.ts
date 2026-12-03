import { Module } from '@nestjs/common';

import { RedisModule } from '../redis/redis.module';

import { CryptoService } from './crypto.service';
import { DataKeyCacheService } from './data-key-cache.service';

@Module({ imports: [RedisModule], providers: [CryptoService, DataKeyCacheService], exports: [CryptoService, DataKeyCacheService] })
export class CryptoModule {}
