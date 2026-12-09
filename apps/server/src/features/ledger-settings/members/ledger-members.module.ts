import { Module } from '@nestjs/common';

import { CryptoModule } from '../../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../../infra/database/database.module';
import { AuthModule } from '../../auth/auth.module';
import { LedgerAccessModule } from '../access/ledger-access.module';

import { LedgerMemberSettingsController } from './ledger-member-settings.controller';
import { LedgerMemberSettingsService } from './ledger-member-settings.service';

@Module({
  imports: [DatabaseModule, CryptoModule, AuthModule, LedgerAccessModule],
  controllers: [LedgerMemberSettingsController],
  providers: [LedgerMemberSettingsService]
})
export class LedgerMembersModule {}
