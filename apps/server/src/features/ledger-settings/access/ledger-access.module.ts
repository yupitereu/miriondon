import { Module } from '@nestjs/common';

import { CryptoModule } from '../../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../../infra/database/database.module';

import { LedgerAccessService } from './ledger-access.service';

@Module({
  imports: [DatabaseModule, CryptoModule],
  providers: [LedgerAccessService],
  exports: [LedgerAccessService]
})
export class LedgerAccessModule {}
