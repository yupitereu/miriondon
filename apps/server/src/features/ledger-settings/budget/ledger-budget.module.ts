import { Module } from '@nestjs/common';

import { CryptoModule } from '../../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../../infra/database/database.module';
import { AuthModule } from '../../auth/auth.module';
import { SettlementModule } from '../../settlement/settlement.module';
import { LedgerAccessModule } from '../access/ledger-access.module';

import { LedgerBudgetSettingsController } from './ledger-budget-settings.controller';
import { LedgerBudgetSettingsService } from './ledger-budget-settings.service';

@Module({
  imports: [DatabaseModule, CryptoModule, AuthModule, LedgerAccessModule, SettlementModule],
  controllers: [LedgerBudgetSettingsController],
  providers: [LedgerBudgetSettingsService],
  exports: [LedgerBudgetSettingsService]
})
export class LedgerBudgetModule {}
