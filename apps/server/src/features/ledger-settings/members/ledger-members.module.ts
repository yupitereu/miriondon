import { Module } from '@nestjs/common';

import { CryptoModule } from '../../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../../infra/database/database.module';
import { StorageModule } from '../../../infra/storage/storage.module';
import { AuthModule } from '../../auth/auth.module';
import { LedgerAccessModule } from '../access/ledger-access.module';

import { LedgerMemberProfilesController } from './ledger-member-profiles.controller';
import { LedgerMemberProfilesService } from './ledger-member-profiles.service';
import { LedgerMemberSettingsController } from './ledger-member-settings.controller';
import { LedgerMemberSettingsService } from './ledger-member-settings.service';

@Module({
  imports: [DatabaseModule, CryptoModule, StorageModule, AuthModule, LedgerAccessModule],
  controllers: [LedgerMemberSettingsController, LedgerMemberProfilesController],
  exports: [LedgerMemberSettingsService],
  providers: [LedgerMemberSettingsService, LedgerMemberProfilesService]
})
export class LedgerMembersModule {}
