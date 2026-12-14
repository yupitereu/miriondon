import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { StorageModule } from '../../infra/storage/storage.module';
import { AuthModule } from '../auth/auth.module';

import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [DatabaseModule, CryptoModule, StorageModule, AuthModule],
  controllers: [UsersController, ProfileController],
  providers: [UsersService, ProfileService]
})
export class UsersModule {}
