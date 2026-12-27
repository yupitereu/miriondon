import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { recurringRules } from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';

import type { SettlementFixedExpensesResponseDto } from './settlement-fixed-expenses.dto';

/** 연간 결산 시뮬레이션에 필요한 활성 고정 지출 필드만 복호화한다. */
@Injectable()
export class SettlementFixedExpensesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService
  ) {}

  async getRules(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string): Promise<SettlementFixedExpensesResponseDto> {
    const { key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const rows = await this.db.orm
        .select({
          id: recurringRules.id,
          titleCipher: recurringRules.titleCipher,
          payerCipher: recurringRules.payerCipher,
          expenseAmountCipher: recurringRules.expenseAmountCipher,
          discountAmountCipher: recurringRules.discountAmountCipher,
          day: recurringRules.dayOfMonth
        })
        .from(recurringRules)
        .where(and(eq(recurringRules.ledgerId, ledgerId), eq(recurringRules.kind, 'expense'), eq(recurringRules.status, 'active')));
      const decrypt = (cipher: Buffer | null, id: string, field: string) => (cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:recurring_rules:${id}:${field}:${nameVersion}`) : null);
      const parseAmount = (raw: string | null) => {
        const value = Number(raw);
        return Number.isFinite(value) ? Math.max(0, value) : 0;
      };

      return {
        rules: rows
          .map((row) => {
            let amount = 0;
            if (row.expenseAmountCipher) {
              try {
                amount = parseAmount(decrypt(row.expenseAmountCipher, row.id, 'expense_amount'));
              } catch {
                amount = parseAmount(decrypt(row.expenseAmountCipher, row.id, 'amount'));
              }
            }
            const discountAmount = parseAmount(decrypt(row.discountAmountCipher, row.id, 'discount_amount'));
            return {
              id: row.id,
              title: decrypt(row.titleCipher, row.id, 'title')?.trim() || decrypt(row.payerCipher, row.id, 'payer')?.trim() || '고정 지출',
              day: row.day,
              amount,
              discountAmount,
              monthlyAmount: Math.max(0, amount - discountAmount)
            };
          })
          .filter((rule) => rule.monthlyAmount > 0)
          .sort((a, b) => a.day - b.day || b.monthlyAmount - a.monthlyAmount)
      };
    } finally {
      key.fill(0);
    }
  }
}
