import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { AuthModule } from '../auth/auth.module';
import { LedgerAccessModule } from '../ledger-settings/access/ledger-access.module';
import { SettlementModule } from '../settlement/settlement.module';

import { ExpensesController } from './expenses.controller';
import { ExpensesService } from './expenses.service';

@Module({
  imports: [DatabaseModule, CryptoModule, AuthModule, LedgerAccessModule, SettlementModule],
  controllers: [ExpensesController],
  exports: [ExpensesService],
  providers: [ExpensesService]
})
export class ExpensesModule {}
