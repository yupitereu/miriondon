import { Module } from '@nestjs/common';

import { CryptoModule } from '../../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../../infra/database/database.module';
import { AuthModule } from '../../auth/auth.module';
import { LedgerAccessModule } from '../access/ledger-access.module';

import { LedgerBudgetSettingsController } from './ledger-budget-settings.controller';
import { LedgerBudgetSettingsService } from './ledger-budget-settings.service';

@Module({
  imports: [DatabaseModule, CryptoModule, AuthModule, LedgerAccessModule],
  controllers: [LedgerBudgetSettingsController],
  providers: [LedgerBudgetSettingsService]
})
export class LedgerBudgetModule {}
