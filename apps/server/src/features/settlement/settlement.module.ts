import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { LedgerAccessModule } from '../ledger-settings/access/ledger-access.module';

import { SettlementAnnualService } from './settlement-annual.service';
import { SettlementMonthlyService } from './settlement-monthly.service';
import { SettlementOnboardingService } from './settlement-onboarding.service';
import { SettlementTotalsService } from './settlement-totals.service';
import { SettlementController } from './settlement.controller';

@Module({
  imports: [DatabaseModule, CryptoModule, AuthModule, LedgerAccessModule],
  controllers: [SettlementController],
  providers: [SettlementMonthlyService, SettlementAnnualService, SettlementOnboardingService, SettlementTotalsService],
  exports: [SettlementTotalsService]
})
export class SettlementModule {}
