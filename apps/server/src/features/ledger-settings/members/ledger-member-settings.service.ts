import { createHash, createHmac, randomUUID } from 'node:crypto';

import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { getPlanSeatLimit } from '@repo/domain';
import { and, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm';

import { CryptoService } from '../../../infra/crypto/crypto.service';
import { DatabaseService } from '../../../infra/database/database.service';
import { assets, cards, expenseOccurrences, expenses, installments, ledgerInvitations, ledgerMembers, ledgerSubscriptions, ledgers, recurringRules } from '../../../infra/database/schema';
import type { AuthenticatedRequest } from '../../auth/session.guard';
import { LedgerAccessService } from '../access/ledger-access.service';

import type { InviteLedgerMemberInput, MemberTaxProfileInput } from './ledger-members.dto';

@Injectable()
export class LedgerMemberSettingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService
  ) {}

  async inviteMember(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: InviteLedgerMemberInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 구성원을 초대할 수 있습니다.');
      const memberId = input.personId ?? randomUUID();
      const invitationId = randomUUID();
      const token = createHmac('sha256', key).update(`invite:v2:${ledgerId}:${memberId}:${invitationId}`).digest('base64url');
      const enc = (table: string, id: string, field: string, value: string) => this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${id}:${field}:${nameVersion}`, nameVersion);
      await this.db.orm.transaction(async (tx) => {
        await tx.select({ id: ledgers.id }).from(ledgers).where(eq(ledgers.id, ledgerId)).for('update');
        const [subscription] = await tx.select().from(ledgerSubscriptions).where(eq(ledgerSubscriptions.ledgerId, ledgerId));
        const limit = getPlanSeatLimit(subscription?.plan);
        const participants = await tx
          .select({ id: ledgerMembers.id })
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.status, 'joined')));
        const pending = await tx
          .selectDistinct({ memberId: ledgerInvitations.memberId })
          .from(ledgerInvitations)
          .where(and(eq(ledgerInvitations.ledgerId, ledgerId), eq(ledgerInvitations.status, 'pending'), or(isNull(ledgerInvitations.expiresAt), gte(ledgerInvitations.expiresAt, new Date()))));
        if (participants.length + pending.length >= limit) throw new ConflictException('현재 플랜의 참여 정원에 도달했어요. 플랜을 확인해 주세요.');
        if (input.personId) {
          const [member] = await tx
            .select()
            .from(ledgerMembers)
            .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, input.personId), eq(ledgerMembers.status, 'unjoined'), isNull(ledgerMembers.hiddenAt)))
            .for('update');
          if (!member) throw new NotFoundException('미참여 구성원을 찾을 수 없습니다.');
          const name = this.crypto.decrypt(key, member.displayNameCipher, `ledger:${ledgerId}:ledger_members:${memberId}:display_name:${nameVersion}`);
          if (name !== input.name) throw new ConflictException('구성원 이름이 변경되었습니다. 새로고침 후 다시 시도해 주세요.');
          const [live] = await tx
            .select({ id: ledgerInvitations.id })
            .from(ledgerInvitations)
            .where(
              and(
                eq(ledgerInvitations.ledgerId, ledgerId),
                eq(ledgerInvitations.memberId, memberId),
                eq(ledgerInvitations.status, 'pending'),
                or(isNull(ledgerInvitations.expiresAt), gte(ledgerInvitations.expiresAt, new Date()))
              )
            );
          if (live) throw new ConflictException('이미 초대 중인 구성원입니다.');
        } else {
          await tx.insert(ledgerMembers).values({ id: memberId, ledgerId, displayNameCipher: enc('ledger_members', memberId, 'display_name', input.name), role: null, status: 'unjoined' });
        }
        await tx.insert(ledgerInvitations).values({
          id: invitationId,
          ledgerId,
          memberId,
          tokenHash: createHash('sha256').update(token).digest(),
          emailCipher: enc('ledger_invitations', invitationId, 'email', input.email),
          status: 'pending',
          invitedRole: input.role,
          createdBy: access.memberId
        });
      });
      return { ok: true, memberId };
    } finally {
      key.fill(0);
    }
  }

  async addOutsider(auth: AuthenticatedRequest['authenticated'], ledgerId: string, name: string, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 미참여 구성원을 관리할 수 있습니다.');
      const id = randomUUID();
      const displayNameCipher = this.crypto.encrypt(key, name, `ledger:${ledgerId}:ledger_members:${id}:display_name:${nameVersion}`, nameVersion);
      await this.db.orm.insert(ledgerMembers).values({ id, ledgerId, displayNameCipher, status: 'unjoined', role: null });
      return { ok: true, id };
    } finally {
      key.fill(0);
    }
  }

  async updateOutsider(auth: AuthenticatedRequest['authenticated'], ledgerId: string, personId: string, name: string, avatarColor: string | undefined, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 미참여 구성원을 관리할 수 있습니다.');
      const displayNameCipher = this.crypto.encrypt(key, name, `ledger:${ledgerId}:ledger_members:${personId}:display_name:${nameVersion}`, nameVersion);
      const avatarCipher = avatarColor
        ? this.crypto.encrypt(key, JSON.stringify({ avatarColor, avatarObjectKey: null }), `ledger:${ledgerId}:ledger_members:${personId}:avatar:${nameVersion}`, nameVersion)
        : undefined;
      const [updated] = await this.db.orm
        .update(ledgerMembers)
        .set({ displayNameCipher, ...(avatarCipher ? { avatarCipher } : {}), updatedAt: new Date() })
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, personId), eq(ledgerMembers.status, 'unjoined'), isNull(ledgerMembers.hiddenAt)))
        .returning({ id: ledgerMembers.id });
      if (!updated) throw new NotFoundException('미참여 구성원을 찾을 수 없습니다.');
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async updateMemberTaxProfile(auth: AuthenticatedRequest['authenticated'], ledgerId: string, memberId: string, profile: MemberTaxProfileInput, secret: string) {
    return this.updateOutsiderTaxProfile(auth, ledgerId, memberId, profile, secret);
  }

  async updateOutsiderTaxProfile(auth: AuthenticatedRequest['authenticated'], ledgerId: string, personId: string, profile: MemberTaxProfileInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 미참여 구성원의 세무 설정을 관리할 수 있습니다.');
      const taxProfileCipher = this.crypto.encrypt(key, JSON.stringify(profile), `ledger:${ledgerId}:ledger_members:${personId}:tax_profile:${nameVersion}`, nameVersion);
      const [updated] = await this.db.orm
        .update(ledgerMembers)
        .set({ taxProfileCipher, updatedAt: new Date() })
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, personId), eq(ledgerMembers.status, 'unjoined'), isNull(ledgerMembers.hiddenAt)))
        .returning({ id: ledgerMembers.id });
      if (!updated) throw new NotFoundException('미참여 구성원을 찾을 수 없습니다.');
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  /** 미참여 구성원 삭제를 막는 연결 내역을 사전 검토와 실제 삭제에서 동일하게 확인한다. */
  async checkOutsiderLinks(tx: Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0], ledgerId: string, personId: string) {
    const reasons = new Set<string>();
    const [asset] = await tx
      .select({ id: assets.id })
      .from(assets)
      .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted'), or(eq(assets.ownerMemberId, personId), eq(assets.counterpartyMemberId, personId))))
      .limit(1);
    if (asset) reasons.add('자산');
    const [card] = await tx
      .select({ id: cards.id })
      .from(cards)
      .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted'), eq(cards.ownerMemberId, personId)))
      .limit(1);
    if (card) reasons.add('카드');
    const [rule] = await tx
      .select({ id: recurringRules.id })
      .from(recurringRules)
      .where(and(eq(recurringRules.ledgerId, ledgerId), ne(recurringRules.status, 'deleted'), or(eq(recurringRules.ownerMemberId, personId), eq(recurringRules.userMemberId, personId))))
      .limit(1);
    if (rule) reasons.add('고정 수입·지출');
    const [future] = await tx
      .select({ id: installments.id })
      .from(installments)
      .innerJoin(expenses, and(eq(expenses.ledgerId, installments.ledgerId), eq(expenses.id, installments.expenseId)))
      .innerJoin(expenseOccurrences, and(eq(expenseOccurrences.ledgerId, expenses.ledgerId), eq(expenseOccurrences.expenseId, expenses.id)))
      .where(
        and(
          eq(installments.ledgerId, ledgerId),
          or(eq(expenses.ownerMemberId, personId), eq(expenses.userMemberId, personId)),
          eq(installments.status, 'active'),
          isNull(expenses.deletedAt),
          gte(expenseOccurrences.budgetMonth, sql`date_trunc('month', current_date)::date`),
          inArray(expenseOccurrences.status, ['needs_preparation', 'pending']),
          isNull(expenseOccurrences.deletedAt)
        )
      )
      .limit(1);
    if (future) reasons.add('미래 할부');
    const [invitation] = await tx
      .select({ id: ledgerInvitations.id })
      .from(ledgerInvitations)
      .where(
        and(
          eq(ledgerInvitations.ledgerId, ledgerId),
          eq(ledgerInvitations.memberId, personId),
          eq(ledgerInvitations.status, 'pending'),
          or(isNull(ledgerInvitations.expiresAt), gte(ledgerInvitations.expiresAt, new Date()))
        )
      )
      .limit(1);
    if (invitation) reasons.add('진행 중인 초대');
    if (reasons.size) throw new ConflictException(`연결된 ${Array.from(reasons).join('·')}을 먼저 정리해 주세요.`);
  }

  async removeOutsider(auth: AuthenticatedRequest['authenticated'], ledgerId: string, personId: string, secret: string) {
    const { row: access, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 미참여 구성원을 관리할 수 있습니다.');
      await this.db.orm.transaction(async (tx) => {
        await tx.select({ id: ledgers.id }).from(ledgers).where(eq(ledgers.id, ledgerId)).for('update');
        const [member] = await tx
          .select({ id: ledgerMembers.id })
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, personId), eq(ledgerMembers.status, 'unjoined'), isNull(ledgerMembers.hiddenAt)))
          .for('update');
        if (!member) throw new NotFoundException('미참여 구성원을 찾을 수 없습니다.');
        await this.checkOutsiderLinks(tx, ledgerId, personId);
        await tx.update(ledgerMembers).set({ hiddenAt: new Date(), updatedAt: new Date() }).where(eq(ledgerMembers.id, personId));
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async updateMemberRole(auth: AuthenticatedRequest['authenticated'], ledgerId: string, targetMemberId: string, role: 'owner' | 'admin' | 'member', secret: string) {
    const { row: access, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 역할을 변경할 수 있습니다.');
      const [target] = await this.db.orm
        .select({ id: ledgerMembers.id, role: ledgerMembers.role, status: ledgerMembers.status })
        .from(ledgerMembers)
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, targetMemberId)))
        .limit(1);
      if (!target) throw new NotFoundException('구성원을 찾을 수 없습니다.');
      if (target.status === 'unjoined') {
        if (role === 'owner') throw new ForbiddenException('참여 구성원만 소유자가 될 수 있습니다.');
        const [updated] = await this.db.orm
          .update(ledgerInvitations)
          .set({ invitedRole: role })
          .where(and(eq(ledgerInvitations.ledgerId, ledgerId), eq(ledgerInvitations.memberId, targetMemberId), inArray(ledgerInvitations.status, ['pending', 'expired'])))
          .returning({ id: ledgerInvitations.id });
        if (!updated) throw new NotFoundException('초대를 찾을 수 없습니다.');
        return { ok: true };
      }
      if (target.role === 'owner' && access.role !== 'owner') throw new ForbiddenException('소유자만 현재 소유자의 역할을 변경할 수 있습니다.');
      if (role === 'owner' && (access.role !== 'owner' || target.status !== 'joined')) throw new ForbiddenException('소유권은 소유자가 참여 중인 구성원에게 이전할 수 있습니다.');
      await this.db.orm.transaction(async (tx) => {
        if (role === 'owner') {
          await tx
            .update(ledgerMembers)
            .set({ role: 'admin' })
            .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, access.memberId), eq(ledgerMembers.role, 'owner')));
        }
        await tx
          .update(ledgerMembers)
          .set({ role })
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, targetMemberId)));
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  private async detachMemberFromLedger(tx: Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0], ledgerId: string, targetMemberId: string, isJoined: boolean) {
    if (isJoined)
      await tx.update(ledgerMembers).set({ status: 'unjoined', userId: null, aiRulesCipher: null, role: null, leftAt: new Date(), updatedAt: new Date() }).where(eq(ledgerMembers.id, targetMemberId));
    await tx
      .update(ledgerInvitations)
      .set({ status: 'revoked', emailCipher: null, tokenHash: null, processedAt: new Date() })
      .where(and(eq(ledgerInvitations.ledgerId, ledgerId), eq(ledgerInvitations.memberId, targetMemberId), inArray(ledgerInvitations.status, ['pending', 'expired'])));
  }

  async removeMember(auth: AuthenticatedRequest['authenticated'], ledgerId: string, targetMemberId: string, secret: string) {
    const { row: access, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 구성원을 관리할 수 있습니다.');
      await this.db.orm.transaction(async (tx) => {
        await tx.select({ id: ledgers.id }).from(ledgers).where(eq(ledgers.id, ledgerId)).for('update');
        const [target] = await tx
          .select()
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, targetMemberId)))
          .for('update');
        if (!target || target.role === 'owner' || target.id === access.memberId) throw new NotFoundException('구성원을 찾을 수 없습니다.');
        if (target.role === 'admin' && access.role !== 'owner') throw new ForbiddenException('소유자만 관리자를 내보낼 수 있습니다.');
        await this.detachMemberFromLedger(tx, ledgerId, targetMemberId, target.status === 'joined');
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async leaveLedger(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string) {
    const { row: access, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'owner') throw new ForbiddenException('소유자는 가계부를 나갈 수 없습니다. 가계부 삭제를 이용해 주세요.');
      await this.db.orm.transaction(async (tx) => {
        await tx
          .select({ id: ledgers.id })
          .from(ledgers)
          .where(and(eq(ledgers.id, ledgerId), isNull(ledgers.deletedAt)))
          .for('update');
        const [target] = await tx
          .select()
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, access.memberId), eq(ledgerMembers.status, 'joined')))
          .for('update');
        if (!target) throw new NotFoundException('구성원을 찾을 수 없습니다.');
        if (target.role === 'owner') throw new ForbiddenException('소유자는 가계부를 나갈 수 없습니다. 가계부 삭제를 이용해 주세요.');
        await this.detachMemberFromLedger(tx, ledgerId, target.id, true);
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async reorderMembers(auth: AuthenticatedRequest['authenticated'], ledgerId: string, memberIds: string[], secret: string) {
    const { row: access, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role !== 'owner' && access.role !== 'admin') throw new ForbiddenException('구성원 순서는 소유자 또는 관리자만 변경할 수 있습니다.');
      const uniqueIds = [...new Set(memberIds)];
      await this.db.orm.transaction(async (tx) => {
        const rows = await tx
          .select({ id: ledgerMembers.id, status: ledgerMembers.status })
          .from(ledgerMembers)
          .where(eq(ledgerMembers.ledgerId, ledgerId));
        const statusById = new Map(rows.map((item) => [item.id, item.status]));
        const joinedIds = uniqueIds.filter((id) => statusById.get(id) === 'joined');
        const unjoinedIds = uniqueIds.filter((id) => statusById.get(id) === 'unjoined');
        const orderedIds = [...joinedIds, ...unjoinedIds];
        for (let index = 0; index < orderedIds.length; index += 1) {
          await tx
            .update(ledgerMembers)
            .set({ sortOrder: index, updatedAt: new Date() })
            .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, orderedIds[index]!)));
        }
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }
}
