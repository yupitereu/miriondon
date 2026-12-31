import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { LedgerMonthsModule } from '../ledger-months/ledger-months.module';
import { LedgerAccessModule } from '../ledger-settings/access/ledger-access.module';

import { SettlementAnnualService } from './settlement-annual.service';
import { SettlementFixedExpensesService } from './settlement-fixed-expenses.service';
import { SettlementMonthlyService } from './settlement-monthly.service';
import { SettlementOnboardingService } from './settlement-onboarding.service';
import { SettlementTotalsModule } from './settlement-totals.module';
import { SettlementController } from './settlement.controller';

@Module({
  imports: [DatabaseModule, CryptoModule, AuthModule, LedgerAccessModule, LedgerMonthsModule, SettlementTotalsModule],
  controllers: [SettlementController],
  providers: [SettlementMonthlyService, SettlementAnnualService, SettlementFixedExpensesService, SettlementOnboardingService],
  exports: [SettlementTotalsModule, SettlementMonthlyService, SettlementAnnualService]
})
export class SettlementModule {}
