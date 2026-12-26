import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { AuthModule } from '../auth/auth.module';

import { LedgerAccessModule } from './access/ledger-access.module';
import { LedgerAssetsModule } from './assets/ledger-assets.module';
import { LedgerBudgetModule } from './budget/ledger-budget.module';
import { LedgerCardsModule } from './cards/ledger-cards.module';
import { LedgerBasicSettingsController } from './ledger-basic-settings.controller';
import { LedgerBasicSettingsService } from './ledger-basic-settings.service';
import { LedgerSettingsQueryService } from './ledger-settings-query.service';
import { LedgerSettingsController } from './ledger-settings.controller';
import { LedgerMembersModule } from './members/ledger-members.module';
import { LedgerPlanModule } from './plan/ledger-plan.module';

@Module({
  imports: [DatabaseModule, CryptoModule, AuthModule, LedgerAccessModule, LedgerAssetsModule, LedgerBudgetModule, LedgerCardsModule, LedgerMembersModule, LedgerPlanModule],
  controllers: [LedgerSettingsController, LedgerBasicSettingsController],
  providers: [LedgerSettingsQueryService, LedgerBasicSettingsService],
  exports: [LedgerSettingsQueryService, LedgerAssetsModule, LedgerBudgetModule, LedgerCardsModule, LedgerPlanModule]
})
export class LedgerSettingsModule {}
