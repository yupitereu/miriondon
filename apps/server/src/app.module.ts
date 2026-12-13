import path from 'node:path';

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';

import { AppController } from './app.controller';
import { AssetsModule } from './features/assets/assets.module';
import { AuthModule } from './features/auth/auth.module';
import { SessionGuard } from './features/auth/session.guard';
import { ExpensesModule } from './features/expenses/expenses.module';
import { FundsModule } from './features/funds/funds.module';
import { IncomesModule } from './features/incomes/incomes.module';
import { InstallmentsModule } from './features/installments/installments.module';
import { InvitationsModule } from './features/invitations/invitations.module';
import { LedgerSettingsModule } from './features/ledger-settings/ledger-settings.module';
import { OnboardingModule } from './features/onboarding/onboarding.module';
import { ReceivablesModule } from './features/receivables/receivables.module';
import { SecurityModule } from './features/security/security.module';
import { SettlementModule } from './features/settlement/settlement.module';
import { UsersModule } from './features/users/users.module';

const appRoot = process.cwd();
const envFilePath = [path.resolve(appRoot, '.env.local'), path.resolve(appRoot, '.env')];

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath
    }),
    AuthModule,
    AssetsModule,
    ExpensesModule,
    FundsModule,
    IncomesModule,
    InstallmentsModule,
    InvitationsModule,
    LedgerSettingsModule,
    OnboardingModule,
    ReceivablesModule,
    UsersModule,
    SecurityModule,
    SettlementModule
  ],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useExisting: SessionGuard }]
})
export class AppModule {}
