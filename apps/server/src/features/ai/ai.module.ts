import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { RedisModule } from '../../infra/redis/redis.module';
import { AssetsModule } from '../assets/assets.module';
import { AuthModule } from '../auth/auth.module';
import { FundsModule } from '../funds/funds.module';
import { LedgerMonthsModule } from '../ledger-months/ledger-months.module';
import { LedgerAccessModule } from '../ledger-settings/access/ledger-access.module';
import { LedgerSettingsModule } from '../ledger-settings/ledger-settings.module';
import { SettlementModule } from '../settlement/settlement.module';

import { AiCreditsService } from './ai-credits.service';
import { AiRulesService } from './ai-rules.service';
import { AiToolsService } from './ai-tools.service';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';

@Module({
  imports: [DatabaseModule, CryptoModule, RedisModule, AuthModule, LedgerMonthsModule, LedgerAccessModule, LedgerSettingsModule, SettlementModule, AssetsModule, FundsModule],
  controllers: [AiController],
  providers: [AiService, AiRulesService, AiToolsService, AiCreditsService]
})
export class AiModule {}
