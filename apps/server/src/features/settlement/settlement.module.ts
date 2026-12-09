import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { LedgerAccessModule } from '../ledger-settings/access/ledger-access.module';

import { SettlementMonthlyService } from './settlement-monthly.service';
import { SettlementController } from './settlement.controller';

@Module({
  imports: [DatabaseModule, CryptoModule, AuthModule, LedgerAccessModule],
  controllers: [SettlementController],
  providers: [SettlementMonthlyService]
})
export class SettlementModule {}
