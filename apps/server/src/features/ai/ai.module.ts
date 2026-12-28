import { Module } from '@nestjs/common';

import { CryptoModule } from '../../infra/crypto/crypto.module';
import { DatabaseModule } from '../../infra/database/database.module';
import { RedisModule } from '../../infra/redis/redis.module';
import { AssetsModule } from '../assets/assets.module';
import { AuthModule } from '../auth/auth.module';
import { ExpensesModule } from '../expenses/expenses.module';
import { FundsModule } from '../funds/funds.module';
import { IncomesModule } from '../incomes/incomes.module';
import { InstallmentsModule } from '../installments/installments.module';
import { LedgerMonthsModule } from '../ledger-months/ledger-months.module';
import { LedgerAccessModule } from '../ledger-settings/access/ledger-access.module';
import { LedgerAssetsModule } from '../ledger-settings/assets/ledger-assets.module';
import { LedgerSettingsModule } from '../ledger-settings/ledger-settings.module';
import { LedgerMembersModule } from '../ledger-settings/members/ledger-members.module';
import { ReceivablesModule } from '../receivables/receivables.module';
import { SettlementModule } from '../settlement/settlement.module';

import { AiActionApplyService } from './ai-action-apply.service';
import { AiChatResultService } from './ai-chat-result.service';
import { AiActionsService } from './ai-actions.service';
import { AiCreditsService } from './ai-credits.service';
import { AiImportService } from './ai-import.service';
import { AiRulesService } from './ai-rules.service';
import { AiToolsService } from './ai-tools.service';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';

@Module({
  imports: [
    DatabaseModule,
    CryptoModule,
    RedisModule,
    AuthModule,
    LedgerMonthsModule,
    LedgerAccessModule,
    LedgerAssetsModule,
    LedgerSettingsModule,
    SettlementModule,
    AssetsModule,
    FundsModule,
    ReceivablesModule,
    ExpensesModule,
    IncomesModule,
    InstallmentsModule,
    LedgerMembersModule
  ],
  controllers: [AiController],
  providers: [AiChatResultService, AiImportService, AiActionsService, AiActionApplyService, AiService, AiRulesService, AiToolsService, AiCreditsService]
})
export class AiModule {}
