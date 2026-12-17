import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import { createSwaggerDocument } from './app.setup';
import { AiModule } from './features/ai/ai.module';
import { AssetsModule } from './features/assets/assets.module';
import { AuthModule } from './features/auth/auth.module';
import { ExpensesModule } from './features/expenses/expenses.module';
import { FundsModule } from './features/funds/funds.module';
import { IncomesModule } from './features/incomes/incomes.module';
import { InstallmentsModule } from './features/installments/installments.module';
import { InvitationsModule } from './features/invitations/invitations.module';
import { LedgerAssetsModule } from './features/ledger-settings/assets/ledger-assets.module';
import { LedgerBudgetModule } from './features/ledger-settings/budget/ledger-budget.module';
import { LedgerCardsModule } from './features/ledger-settings/cards/ledger-cards.module';
import { LedgerSettingsModule } from './features/ledger-settings/ledger-settings.module';
import { LedgerMembersModule } from './features/ledger-settings/members/ledger-members.module';
import { LedgerPlanModule } from './features/ledger-settings/plan/ledger-plan.module';
import { LedgerMonthsModule } from './features/ledger-months/ledger-months.module';
import { OnboardingModule } from './features/onboarding/onboarding.module';
import { ReceivablesModule } from './features/receivables/receivables.module';
import { SettlementModule } from './features/settlement/settlement.module';
import { UsersModule } from './features/users/users.module';

const DOMAIN_MODULES = {
  ai: AiModule,
  assets: AssetsModule,
  auth: AuthModule,
  expenses: ExpensesModule,
  funds: FundsModule,
  incomes: IncomesModule,
  installments: InstallmentsModule,
  invitations: InvitationsModule,
  ledgerSettings: LedgerSettingsModule,
  onboarding: OnboardingModule,
  receivables: ReceivablesModule,
  users: UsersModule,
  settlement: SettlementModule
} as const;

async function exportOpenApi() {
  const app = await NestFactory.create(AppModule, { logger: false });
  const outputDir = path.resolve(process.cwd(), 'openapi');
  mkdirSync(outputDir, { recursive: true });

  for (const file of readdirSync(outputDir)) {
    if (file.endsWith('.json')) {
      rmSync(path.join(outputDir, file));
    }
  }

  for (const [domain, moduleClass] of Object.entries(DOMAIN_MODULES)) {
    const include =
      domain === 'ledgerSettings'
        ? [moduleClass, LedgerAssetsModule, LedgerBudgetModule, LedgerCardsModule, LedgerMembersModule, LedgerPlanModule]
        : domain === 'settlement'
          ? [moduleClass, LedgerMonthsModule]
          : [moduleClass];
    const document = createSwaggerDocument(app, { include });
    const outputPath = path.join(outputDir, `${domain}.json`);
    writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  }

  await app.close();
}

void exportOpenApi();
