import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { CryptoModule } from '../../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../../infra/database/database.module';
import { RedisModule } from '../../../infra/redis/redis.module';
import { AuthModule } from '../../auth/auth.module';
import { LedgerAccessModule } from '../access/ledger-access.module';

import { CardDiscoveryService } from './card-discovery.service';
import { CardSourceService } from './card-source.service';
import { CardWebSearchService } from './card-web-search.service';
import { LedgerCardsController } from './ledger-cards.controller';
import { LedgerCardsService } from './ledger-cards.service';

@Module({
  imports: [ConfigModule, DatabaseModule, CryptoModule, RedisModule, AuthModule, LedgerAccessModule],
  controllers: [LedgerCardsController],
  providers: [LedgerCardsService, CardDiscoveryService, CardSourceService, CardWebSearchService],
  exports: [LedgerCardsService]
})
export class LedgerCardsModule {}
