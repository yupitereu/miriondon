import { Module } from '@nestjs/common';

import { CryptoModule } from '../../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../../infra/database/database.module';
import { AuthModule } from '../../auth/auth.module';
import { LedgerAccessModule } from '../access/ledger-access.module';

import { LedgerPlanController } from './ledger-plan.controller';
import { LedgerPlanService } from './ledger-plan.service';

@Module({
  imports: [DatabaseModule, CryptoModule, AuthModule, LedgerAccessModule],
  controllers: [LedgerPlanController],
  providers: [LedgerPlanService],
  exports: [LedgerPlanService]
})
export class LedgerPlanModule {}
