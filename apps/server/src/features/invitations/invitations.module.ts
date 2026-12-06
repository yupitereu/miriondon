import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { MailModule } from '../../infra/mail/mail.module';
import { RedisModule } from '../../infra/redis/redis.module';

import { InvitationsController } from './invitations.controller';
import { InvitationsService } from './invitations.service';

@Module({ imports: [DatabaseModule, CryptoModule, MailModule, RedisModule], controllers: [InvitationsController], providers: [InvitationsService] })
export class InvitationsModule {}
