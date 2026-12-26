import { Injectable } from '@nestjs/common';
import { eq, asc } from 'drizzle-orm';

import { CryptoService } from '../../../infra/crypto/crypto.service';
import { DatabaseService } from '../../../infra/database/database.service';
import { ledgerInvitations, ledgerMembers } from '../../../infra/database/schema';
import { StorageService } from '../../../infra/storage/storage.service';
import type { AuthenticatedRequest } from '../../auth/session.guard';
import { LedgerAccessService } from '../access/ledger-access.service';

@Injectable()
export class LedgerMemberProfilesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly storage: StorageService,
    private readonly access: LedgerAccessService
  ) {}

  /** 가계부 프로필 카드에 필요한 최소 구성원 정보를 조회한다. */
  async get(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string) {
    const { key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const [members, invitations] = await Promise.all([
        this.db.orm
          .select({
            id: ledgerMembers.id,
            nameCipher: ledgerMembers.displayNameCipher,
            emailCipher: ledgerMembers.emailCipher,
            avatarCipher: ledgerMembers.avatarCipher,
            status: ledgerMembers.status,
            hiddenAt: ledgerMembers.hiddenAt
          })
          .from(ledgerMembers)
          .where(eq(ledgerMembers.ledgerId, ledgerId))
          .orderBy(asc(ledgerMembers.sortOrder), asc(ledgerMembers.createdAt)),
        this.db.orm.select().from(ledgerInvitations).where(eq(ledgerInvitations.ledgerId, ledgerId))
      ]);
      const latestInvitations = new Map<string, (typeof invitations)[number]>();
      for (const invitation of invitations) {
        const current = latestInvitations.get(invitation.memberId);
        if (!current || invitation.createdAt > current.createdAt) latestInvitations.set(invitation.memberId, invitation);
      }
      const decrypt = (cipher: Buffer | null, table: string, id: string, field: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${id}:${field}:${nameVersion}`) : null;
      const profiles = (
        await Promise.all(
          members.map(async (member) => {
            const invitation = latestInvitations.get(member.id);
            const pending = member.status === 'unjoined';
            const invitationMember = invitation?.status === 'pending' || invitation?.status === 'expired';
            if (member.hiddenAt || (member.status !== 'joined' && member.status !== 'unjoined')) return [];
            const invitationExpired = Boolean(pending && (invitation?.status === 'expired' || (invitation?.expiresAt && invitation.expiresAt <= new Date())));
            const avatar =
              (!pending || !invitationMember) && member.avatarCipher
                ? (JSON.parse(decrypt(member.avatarCipher, 'ledger_members', member.id, 'avatar') ?? '{}') as { avatarColor?: string; avatarObjectKey?: string | null })
                : null;

            return [
              {
                id: member.id,
                name: decrypt(member.nameCipher, 'ledger_members', member.id, 'display_name') ?? '',
                email: pending
                  ? (invitation?.status === 'pending' || invitation?.status === 'expired') && !invitationExpired && invitation?.emailCipher
                    ? (decrypt(invitation.emailCipher, 'ledger_invitations', invitation.id, 'email') ?? '')
                    : ''
                  : (decrypt(member.emailCipher, 'ledger_members', member.id, 'email') ?? ''),
                avatarColor: avatar?.avatarColor ?? null,
                avatarSrc: avatar?.avatarObjectKey ? await this.storage.signedReadUrl(avatar.avatarObjectKey) : null,
                isNonMember: pending
              }
            ];
          })
        )
      ).flat();

      return { profiles };
    } finally {
      key.fill(0);
    }
  }
}
