import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { AuthModule } from '../auth/auth.module';

import { LedgerSettingsController } from './ledger-settings.controller';
import { LedgerSettingsService } from './ledger-settings.service';

@Module({ imports: [DatabaseModule, CryptoModule, AuthModule], controllers: [LedgerSettingsController], providers: [LedgerSettingsService] })
export class LedgerSettingsModule {}
