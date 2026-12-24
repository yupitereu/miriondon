import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { RedisModule } from '../../infra/redis/redis.module';
import { AuthModule } from '../auth/auth.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { IncomesModule } from '../incomes/incomes.module';
import { JobsModule } from '../jobs/jobs.module';
import { LedgerAccessModule } from '../ledger-settings/access/ledger-access.module';
import { LedgerSettingsModule } from '../ledger-settings/ledger-settings.module';
import { OnboardingModule } from '../onboarding/onboarding.module';

import { DemoController } from './demo.controller';
import { DemoService } from './demo.service';

@Module({
  imports: [DatabaseModule, RedisModule, CryptoModule, AuthModule, JobsModule, OnboardingModule, LedgerAccessModule, LedgerSettingsModule, IncomesModule, ExpensesModule],
  controllers: [DemoController],
  providers: [DemoService]
})
export class DemoModule {}
