import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';

import { SettlementTotalsService } from './settlement-totals.service';

@Module({ imports: [DatabaseModule, CryptoModule], providers: [SettlementTotalsService], exports: [SettlementTotalsService] })
export class SettlementTotalsModule {}
