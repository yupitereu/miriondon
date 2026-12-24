import path from 'node:path';

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';

import { AppController } from './app.controller';
import { AiModule } from './features/ai/ai.module';
import { AssetsModule } from './features/assets/assets.module';
import { AuthModule } from './features/auth/auth.module';
import { SessionGuard } from './features/auth/session.guard';
import { DemoModule } from './features/demo/demo.module';
import { ExpensesModule } from './features/expenses/expenses.module';
import { FeedbackModule } from './features/feedback/feedback.module';
import { FundsModule } from './features/funds/funds.module';
import { IncomesModule } from './features/incomes/incomes.module';
import { InstallmentsModule } from './features/installments/installments.module';
import { InvitationsModule } from './features/invitations/invitations.module';
import { JobsModule } from './features/jobs/jobs.module';
import { LedgerMonthsModule } from './features/ledger-months/ledger-months.module';
import { LedgerSettingsModule } from './features/ledger-settings/ledger-settings.module';
import { OnboardingModule } from './features/onboarding/onboarding.module';
import { ReceivablesModule } from './features/receivables/receivables.module';
import { SettlementModule } from './features/settlement/settlement.module';
import { UsersModule } from './features/users/users.module';
import { DatabaseModule } from './infra/database/database.module';
import { ServerErrorFilter } from './infra/errors/server-error.filter';
import { MailModule } from './infra/mail/mail.module';

const appRoot = process.cwd();
const envFilePath = [path.resolve(appRoot, '.env.local'), path.resolve(appRoot, '.env')];

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath
    }),
    AiModule,
    AuthModule,
    AssetsModule,
    DemoModule,
    ExpensesModule,
    FeedbackModule,
    FundsModule,
    IncomesModule,
    InstallmentsModule,
    InvitationsModule,
    LedgerSettingsModule,
    LedgerMonthsModule,
    JobsModule,
    OnboardingModule,
    ReceivablesModule,
    UsersModule,
    SettlementModule,
    DatabaseModule,
    MailModule
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useExisting: SessionGuard },
    { provide: APP_FILTER, useClass: ServerErrorFilter }
  ]
})
export class AppModule {}
