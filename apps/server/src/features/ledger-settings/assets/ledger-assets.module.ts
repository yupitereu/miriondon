import { Module } from '@nestjs/common';

import { CryptoModule } from '../../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../../infra/database/database.module';
import { AuthModule } from '../../auth/auth.module';
import { LedgerAccessModule } from '../access/ledger-access.module';

import { LedgerAssetSettingsController } from './ledger-asset-settings.controller';
import { LedgerAssetSettingsService } from './ledger-asset-settings.service';

@Module({
  imports: [DatabaseModule, CryptoModule, AuthModule, LedgerAccessModule],
  controllers: [LedgerAssetSettingsController],
  providers: [LedgerAssetSettingsService],
  exports: [LedgerAssetSettingsService]
})
export class LedgerAssetsModule {}
