import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';

import { DatabaseService } from '../../infra/database/database.service';
import { ledgers } from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';

import type { UpdateOnboardingGuideInput } from './settlement.dto';

@Injectable()
export class SettlementOnboardingService {
  constructor(
    private readonly db: DatabaseService,
    private readonly access: LedgerAccessService
  ) {}

  /** 가계부 시작 가이드의 체크 완료 단계 목록 및 닫기 시각(`onboardingDismissedAt`)을 갱신한다. */
  async updateOnboardingGuide(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: UpdateOnboardingGuideInput, secret: string) {
    const { key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const updates: Partial<typeof ledgers.$inferInsert> = { updatedAt: new Date() };
      if (input.checkedSteps !== undefined) updates.onboardingCheckedSteps = input.checkedSteps;
      if (input.dismissed === true) updates.onboardingDismissedAt = new Date();
      await this.db.orm.update(ledgers).set(updates).where(eq(ledgers.id, ledgerId));
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }
}
