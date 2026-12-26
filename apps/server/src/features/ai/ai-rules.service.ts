import { createHash } from 'node:crypto';

import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { ledgerMembers, ledgers } from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { LedgerAccessService } from '../ledger-settings/access/ledger-access.service';

import { AI_RULE_MAX_LENGTH, type AiRulesDto, type UpdateAiRulesInput } from './ai.dto';

type Tx = Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0];

@Injectable()
export class AiRulesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService
  ) {}

  /** 채팅과 설정이 동일한 참여자 범위로 읽는다. 저장 시에는 권한·동시 수정을 잠금 안에서 재확인한다. */
  async load(ledgerId: string, userId: string, key: Buffer, tx?: Tx) {
    const query = (tx ?? this.db.orm)
      .select({ shared: ledgers.aiRulesCipher, personal: ledgerMembers.aiRulesCipher, memberId: ledgerMembers.id, role: ledgerMembers.role })
      .from(ledgers)
      .innerJoin(ledgerMembers, eq(ledgerMembers.ledgerId, ledgers.id))
      .where(and(eq(ledgers.id, ledgerId), isNull(ledgers.deletedAt), eq(ledgerMembers.userId, userId), eq(ledgerMembers.status, 'joined')))
      .limit(1);
    const [row] = await (tx ? query.for('update') : query);
    if (!row) throw new NotFoundException('가계부를 찾을 수 없습니다.');

    const decode = (cipher: Buffer | null, target: string) => (cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${target}:ai_rules:${this.crypto.keyVersion(cipher)}`) : '');
    const rules: AiRulesDto = {
      shared: decode(row.shared, `ledgers:${ledgerId}`),
      personal: decode(row.personal, `ledger_members:${row.memberId}:${userId}`),
      revision: createHash('sha256')
        .update(row.shared ?? '')
        .update(':')
        .update(row.personal ?? '')
        .digest('hex'),
      maxLength: AI_RULE_MAX_LENGTH
    };
    return { rules, memberId: row.memberId, role: row.role };
  }

  /** 공통 규칙과 요청자 자신의 규칙만 한 번에 저장한다. 빈 값은 설정 해제다. */
  async settings(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string, input?: UpdateAiRulesInput) {
    const { key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (!input) return (await this.load(ledgerId, auth.user.id, key)).rules;
      return await this.db.orm.transaction(async (tx) => {
        const { rules, memberId, role } = await this.load(ledgerId, auth.user.id, key, tx);
        if (input.shared !== undefined && role !== 'owner' && role !== 'admin') throw new ForbiddenException('공통 규칙은 소유자와 관리자만 수정할 수 있어요.');
        if (input.revision !== rules.revision) throw new ConflictException('규칙이 다른 곳에서 변경됐어요. 다시 열어 확인해 주세요.');

        const encode = (text: string, target: string) => (text ? this.crypto.encrypt(key, text, `ledger:${ledgerId}:${target}:ai_rules:${nameVersion}`, nameVersion) : null);
        if (input.shared !== undefined && input.shared !== rules.shared) {
          await tx
            .update(ledgers)
            .set({ aiRulesCipher: encode(input.shared, `ledgers:${ledgerId}`), updatedAt: new Date() })
            .where(eq(ledgers.id, ledgerId));
        }
        if (input.personal !== rules.personal) {
          await tx
            .update(ledgerMembers)
            .set({ aiRulesCipher: encode(input.personal, `ledger_members:${memberId}:${auth.user.id}`), updatedAt: new Date() })
            .where(eq(ledgerMembers.id, memberId));
        }
        return { ok: true };
      });
    } finally {
      key.fill(0);
    }
  }
}
