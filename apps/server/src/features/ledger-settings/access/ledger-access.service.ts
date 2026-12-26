import { Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import type { Response } from 'express';

import { CryptoService } from '../../../infra/crypto/crypto.service';
import { DataKeyCacheService } from '../../../infra/crypto/data-key-cache.service';
import { DatabaseService } from '../../../infra/database/database.service';
import { ledgerKeys, ledgerMembers, ledgers } from '../../../infra/database/schema';
import { AuthService } from '../../auth/auth.service';
import { resolveKeyCache, type AuthenticatedRequest } from '../../auth/session.guard';

export { LedgerOkDto, ledgerIdSchema } from './ledger-access.dto';

export const ensureRequestKeySecret = (auth: AuthService, req: AuthenticatedRequest, res: Response) => {
  const secret = auth.ensureKeySecret(req.authenticated.id, resolveKeyCache(req));
  if (secret.issued && !req.authenticated.isDemo) res.cookie('key_cache', secret.token, auth.cookieOptions());
  return secret.raw;
};

@Injectable()
export class LedgerAccessService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly keyCache: DataKeyCacheService
  ) {}

  async resolve(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string) {
    const [row] = await this.db.orm
      .select({
        ledgerId: ledgers.id,
        nameCipher: ledgers.nameCipher,
        icon: ledgers.icon,
        taxEnabled: ledgers.taxRecordingEnabled,
        role: ledgerMembers.role,
        memberId: ledgerMembers.id,
        version: ledgers.version,
        createdAt: ledgers.createdAt
      })
      .from(ledgerMembers)
      .innerJoin(ledgers, eq(ledgerMembers.ledgerId, ledgers.id))
      .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.userId, auth.user.id), eq(ledgerMembers.status, 'joined'), isNull(ledgers.deletedAt)))
      .limit(1);
    if (!row) throw new NotFoundException('가계부를 찾을 수 없습니다.');

    const nameVersion = this.crypto.keyVersion(row.nameCipher);
    const [keyRecord] = await this.db.orm
      .select()
      .from(ledgerKeys)
      .where(and(eq(ledgerKeys.ledgerId, ledgerId), eq(ledgerKeys.keyVersion, nameVersion)))
      .limit(1);
    if (!keyRecord) throw new Error('Ledger key is unavailable');
    const key = await this.keyCache.getKey({
      scope: { kind: 'ledger', id: ledgerId },
      sessionKey: auth.key,
      userRef: auth.userRef,
      version: nameVersion,
      secret,
      kmsKeyRef: keyRecord.kmsKeyRef,
      wrappedKey: keyRecord.wrappedKey
    });
    return { row, key, nameVersion };
  }
}
