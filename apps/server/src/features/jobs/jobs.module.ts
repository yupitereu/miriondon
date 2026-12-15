import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { RedisModule } from '../../infra/redis/redis.module';
import { LedgerMonthsModule } from '../ledger-months/ledger-months.module';

import { JobsController } from './jobs.controller';
import { MonthsService } from './months.service';
import { PurgeService } from './purge.service';
import { ReceiverModule } from './receiver.module';

@Module({ imports: [ReceiverModule, DatabaseModule, CryptoModule, RedisModule, LedgerMonthsModule], controllers: [JobsController], providers: [MonthsService, PurgeService] })
export class JobsModule {}
