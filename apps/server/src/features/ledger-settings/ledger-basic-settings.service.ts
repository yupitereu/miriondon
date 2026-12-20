import { randomUUID } from 'node:crypto';

import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { commitDeletion, journalConfigured, stageDeletion } from '../../infra/database/deletion-journal';
import { auditEvents, ledgerInvitations, ledgers } from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';

import { LedgerAccessService } from './access/ledger-access.service';
import type { LedgerBasicSettingsInput } from './ledger-settings.dto';

@Injectable()
export class LedgerBasicSettingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService
  ) {}

  async updateBasic(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: LedgerBasicSettingsInput, secret: string) {
    const { row, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (row.role !== 'owner' && row.role !== 'admin') throw new ForbiddenException('가계부 소유자 또는 관리자만 기본 정보를 수정할 수 있습니다.');
      if (row.role !== 'owner' && input.taxEnabled !== row.taxEnabled) {
        throw new ForbiddenException('세무정보 기록 여부는 가계부 소유자만 변경할 수 있습니다.');
      }
      const now = new Date();
      const nameCipher = this.crypto.encrypt(key, input.name, `ledger:${ledgerId}:ledgers:${ledgerId}:name:${nameVersion}`, nameVersion);
      await this.db.orm.transaction(async (tx) => {
        const [updated] = await tx
          .update(ledgers)
          .set({ nameCipher, icon: input.icon, taxRecordingEnabled: input.taxEnabled, updatedAt: now, version: row.version + BigInt(1) })
          .where(and(eq(ledgers.id, ledgerId), eq(ledgers.version, row.version), isNull(ledgers.deletedAt)))
          .returning({ id: ledgers.id });
        if (!updated) throw new ConflictException('가계부 설정이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
        const auditId = randomUUID();
        const aad = (field: string) => `ledger:${ledgerId}:audit_events:${auditId}:${field}:${nameVersion}`;
        const before = {
          name: this.crypto.decrypt(key, row.nameCipher, `ledger:${ledgerId}:ledgers:${ledgerId}:name:${nameVersion}`),
          icon: row.icon,
          taxEnabled: row.taxEnabled
        };
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: row.memberId,
          entityType: 'ledger',
          entityId: ledgerId,
          action: 'settings_updated',
          beforeCipher: this.crypto.encrypt(key, JSON.stringify(before), aad('before'), nameVersion),
          afterCipher: this.crypto.encrypt(key, JSON.stringify(input), aad('after'), nameVersion),
          occurredAt: now,
          actorKind: 'member'
        });
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async deleteLedger(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string) {
    const { row, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (row.role !== 'owner') throw new ForbiddenException('가계부 소유자만 삭제할 수 있습니다.');
      const now = new Date();
      const event = await this.db.orm.transaction(async (tx) => {
        const [updated] = await tx
          .update(ledgers)
          .set({
            deletedAt: now,
            deletedOwnerUserId: auth.user.id,
            recoveryAllowed: true,
            updatedAt: now,
            version: row.version + BigInt(1)
          })
          .where(and(eq(ledgers.id, ledgerId), eq(ledgers.version, row.version), isNull(ledgers.deletedAt)))
          .returning({ id: ledgers.id });
        if (!updated) throw new ConflictException('가계부 설정이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');

        await tx
          .update(ledgerInvitations)
          .set({ status: 'revoked', emailCipher: null, tokenHash: null, processedAt: now })
          .where(and(eq(ledgerInvitations.ledgerId, ledgerId), eq(ledgerInvitations.status, 'pending')));

        const auditId = randomUUID();
        const aad = (field: string) => `ledger:${ledgerId}:audit_events:${auditId}:${field}:${nameVersion}`;
        const before = {
          name: this.crypto.decrypt(key, row.nameCipher, `ledger:${ledgerId}:ledgers:${ledgerId}:name:${nameVersion}`),
          deletedAt: null
        };
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: row.memberId,
          entityType: 'ledger',
          entityId: ledgerId,
          action: 'ledger_deleted',
          beforeCipher: this.crypto.encrypt(key, JSON.stringify(before), aad('before'), nameVersion),
          afterCipher: this.crypto.encrypt(key, JSON.stringify({ deletedAt: now.toISOString() }), aad('after'), nameVersion),
          occurredAt: now,
          actorKind: 'member'
        });
        if (journalConfigured()) return stageDeletion(tx, ledgerId, 'ledger_delete_requested', now);
      });
      if (event) await commitDeletion(this.db, event);
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }
}
