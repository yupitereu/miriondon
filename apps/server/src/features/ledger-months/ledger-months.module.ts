import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { LedgerAccessModule } from '../ledger-settings/access/ledger-access.module';
import { SettlementTotalsModule } from '../settlement/settlement-totals.module';

import { LedgerMonthsController } from './ledger-months.controller';
import { LedgerMonthsService } from './ledger-months.service';

@Module({
  imports: [DatabaseModule, CryptoModule, AuthModule, LedgerAccessModule, SettlementTotalsModule],
  controllers: [LedgerMonthsController],
  providers: [LedgerMonthsService],
  exports: [LedgerMonthsService]
})
export class LedgerMonthsModule {}
