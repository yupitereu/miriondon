import { createHash, createHmac, randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getPlanSeatLimit } from '@repo/domain';
import { and, eq, gt, inArray, isNull, lte, ne, notExists, or, sql } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DatabaseService } from '../../infra/database/database.service';
import { ledgerInvitations, ledgerKeys, ledgerMembers, ledgerSubscriptions, ledgers, userKeys, users } from '../../infra/database/schema';
import { MailService } from '../../infra/mail/mail.service';
import { RedisService } from '../../infra/redis/redis.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { taxProfile } from '../onboarding/onboarding.dto';

type Auth = AuthenticatedRequest['authenticated'];
const hash = (value: string) => createHash('sha256').update(value).digest();
const valid = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value);

const INVITATION_MAIL_LIMIT = 20;
const INVITATION_MAIL_WINDOW_SECONDS = 600;
const INVITATION_STATUS_LIMIT = 30;
const INVITATION_STATUS_WINDOW_SECONDS = 60;

@Injectable()
export class InvitationsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly redis: RedisService
  ) {}

  private async enforceMailRateLimit(userId: string) {
    let result: { allowed: boolean };
    try {
      result = await this.redis.consumeRateLimit(`ratelimit:invitation-mail:${userId}`, INVITATION_MAIL_LIMIT, INVITATION_MAIL_WINDOW_SECONDS);
    } catch {
      throw new ServiceUnavailableException('초대 메일 발송을 잠시 처리할 수 없어요. 잠시 후 다시 시도해 주세요.');
    }
    if (!result.allowed) {
      throw new HttpException('초대 메일 발송 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private async getKey(kind: 'account' | 'ledger', id: string, version: number) {
    const [row] =
      kind === 'account'
        ? await this.db.orm
            .select()
            .from(userKeys)
            .where(and(eq(userKeys.userId, id), eq(userKeys.keyVersion, version)))
            .limit(1)
        : await this.db.orm
            .select()
            .from(ledgerKeys)
            .where(and(eq(ledgerKeys.ledgerId, id), eq(ledgerKeys.keyVersion, version)))
            .limit(1);
    if (!row) throw new ServiceUnavailableException('암호화 키를 확인할 수 없습니다.');
    return this.crypto.unwrap(row.kmsKeyRef, row.wrappedKey, { kind, id });
  }

  async send(auth: Auth, ledgerId: string, invitationId?: string) {
    await this.enforceMailRateLimit(auth.user.id);
    const [owner] = await this.db.orm
      .select({ id: ledgerMembers.id, inviterCipher: ledgerMembers.displayNameCipher, ledgerCipher: ledgers.nameCipher })
      .from(ledgerMembers)
      .innerJoin(ledgers, eq(ledgers.id, ledgerMembers.ledgerId))
      .where(
        and(
          eq(ledgerMembers.ledgerId, ledgerId),
          eq(ledgerMembers.userId, auth.user.id),
          eq(ledgerMembers.status, 'joined'),
          inArray(ledgerMembers.role, ['owner', 'admin']),
          isNull(ledgers.deletedAt)
        )
      )
      .limit(1);
    if (!owner) throw new ForbiddenException();
    const origin = this.config.get<string>('CLIENT_ORIGIN');
    if (!origin) throw new ServiceUnavailableException('서비스 주소가 설정되지 않았습니다.');
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.origin !== origin || (parsedOrigin.protocol !== 'https:' && !(parsedOrigin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsedOrigin.hostname))))
      throw new ServiceUnavailableException('서비스 주소가 올바르지 않습니다.');
    const rows = await this.db.orm
      .select()
      .from(ledgerInvitations)
      .where(
        and(
          eq(ledgerInvitations.ledgerId, ledgerId),
          eq(ledgerInvitations.createdBy, owner.id),
          eq(ledgerInvitations.status, 'pending'),
          isNull(ledgerInvitations.sentAt),
          isNull(ledgerInvitations.expiresAt),
          invitationId ? eq(ledgerInvitations.id, invitationId) : undefined
        )
      );
    const [expiredCount] = await this.db.orm
      .select({ count: sql<number>`count(*)::int` })
      .from(ledgerInvitations)
      .where(
        and(
          eq(ledgerInvitations.ledgerId, ledgerId),
          eq(ledgerInvitations.createdBy, owner.id),
          isNull(ledgerInvitations.sentAt),
          or(eq(ledgerInvitations.status, 'expired'), and(eq(ledgerInvitations.status, 'pending'), lte(ledgerInvitations.expiresAt, new Date())))
        )
      );
    const expired = expiredCount?.count ?? 0;
    if (rows.length === 0) return { sent: 0, failed: 0, limited: 0, expired };
    const readName = async (cipher: Buffer, table: string, id: string, field: string) => {
      const version = this.crypto.keyVersion(cipher);
      const key = await this.getKey('ledger', ledgerId, version);
      try {
        return this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${id}:${field}:${version}`);
      } finally {
        key.fill(0);
      }
    };
    const [ledgerName, inviterName] = await Promise.all([readName(owner.ledgerCipher, 'ledgers', ledgerId, 'name'), readName(owner.inviterCipher, 'ledger_members', owner.id, 'display_name')]);
    let failed = 0;
    let limited = 0;
    let sent = 0;
    for (const row of rows) {
      if (!row.emailCipher || !row.tokenHash) {
        failed++;
        continue;
      }
      const version = this.crypto.keyVersion(row.emailCipher);
      const key = await this.getKey('ledger', ledgerId, version);
      try {
        const email = this.crypto.decrypt(key, row.emailCipher, `ledger:${ledgerId}:ledger_invitations:${row.id}:email:${version}`);
        const tokenV2 = createHmac('sha256', key).update(`invite:v2:${ledgerId}:${row.memberId}:${row.id}`).digest('base64url');
        const tokenV1 = createHmac('sha256', key).update(`invite:v1:${ledgerId}:${row.memberId}`).digest('base64url');
        const token = hash(tokenV2).equals(row.tokenHash) ? tokenV2 : tokenV1;
        if (!hash(token).equals(row.tokenHash)) throw new Error('Invalid invitation token');
        const delivered = await this.db.orm.transaction(async (tx) => {
          const [current] = await tx.select().from(ledgerInvitations).where(eq(ledgerInvitations.id, row.id)).for('update');
          if (!current || current.status !== 'pending' || current.sentAt || current.expiresAt) return;
          const recipientRef = this.crypto.hash('SESSION_HMAC_KEY', `invitation-recipient:v1:${email.trim().toLowerCase()}`).toString('hex');
          if (!(await this.redis.reserveInvitationDelivery(auth.userRef, recipientRef))) {
            limited++;
            return;
          }
          const sentAt = new Date();
          const expiresAt = new Date(sentAt.getTime() + 7 * 86400000);
          await this.mail.sendInvitation(email, `${origin}/#invite=${token}`, { ledgerName, inviterName, expiresAt });
          await tx.update(ledgerInvitations).set({ sentAt, expiresAt }).where(eq(ledgerInvitations.id, row.id));
          return true;
        });
        if (delivered) sent++;
      } catch {
        failed++;
      } finally {
        key.fill(0);
      }
    }
    return { sent, failed, limited, expired };
  }

  async listExpired(auth: Auth) {
    const memberships = await this.db.orm
      .select({ ledgerId: ledgerMembers.ledgerId })
      .from(ledgerMembers)
      .where(and(eq(ledgerMembers.userId, auth.user.id), eq(ledgerMembers.status, 'joined'), inArray(ledgerMembers.role, ['owner', 'admin'])));
    if (!memberships.length) return [];
    const now = new Date();
    const rows = await this.db.orm
      .selectDistinct({ member: { id: ledgerMembers.id }, ledger: { id: ledgers.id, nameCipher: ledgers.nameCipher } })
      .from(ledgerInvitations)
      .innerJoin(ledgerMembers, and(eq(ledgerMembers.id, ledgerInvitations.memberId), eq(ledgerMembers.ledgerId, ledgerInvitations.ledgerId)))
      .innerJoin(ledgers, eq(ledgers.id, ledgerInvitations.ledgerId))
      .where(
        and(
          inArray(
            ledgerInvitations.ledgerId,
            memberships.map((item) => item.ledgerId)
          ),
          eq(ledgerMembers.status, 'unjoined'),
          isNull(ledgers.deletedAt),
          or(eq(ledgerInvitations.status, 'expired'), and(eq(ledgerInvitations.status, 'pending'), lte(ledgerInvitations.expiresAt, now))),
          notExists(
            this.db.orm
              .select({ id: ledgerInvitations.id })
              .from(ledgerInvitations)
              .where(
                and(
                  eq(ledgerInvitations.ledgerId, ledgerMembers.ledgerId),
                  eq(ledgerInvitations.memberId, ledgerMembers.id),
                  eq(ledgerInvitations.status, 'pending'),
                  gt(ledgerInvitations.expiresAt, now)
                )
              )
          )
        )
      );
    if (!rows.length) return [];
    // 같은 가계부의 여러 초대에는 이름과 해당 버전의 키를 한 번만 읽는다.
    const ledgersById = new Map(rows.map(({ ledger }) => [ledger.id, ledger]));
    const keys = await this.db.orm
      .select({ ledgerId: ledgerKeys.ledgerId, keyVersion: ledgerKeys.keyVersion, kmsKeyRef: ledgerKeys.kmsKeyRef, wrappedKey: ledgerKeys.wrappedKey })
      .from(ledgerKeys)
      .where(or(...Array.from(ledgersById.values(), (ledger) => and(eq(ledgerKeys.ledgerId, ledger.id), eq(ledgerKeys.keyVersion, this.crypto.keyVersion(ledger.nameCipher))))));
    const names = new Map<string, string>();
    for (const record of keys) {
      const ledger = ledgersById.get(record.ledgerId);
      if (!ledger) continue;
      const key = await this.crypto.unwrap(record.kmsKeyRef, record.wrappedKey, { kind: 'ledger', id: ledger.id });
      try {
        names.set(ledger.id, this.crypto.decrypt(key, ledger.nameCipher, `ledger:${ledger.id}:ledgers:${ledger.id}:name:${record.keyVersion}`));
      } finally {
        key.fill(0);
      }
    }
    return rows.map(({ ledger, member }) => {
      const ledgerName = names.get(ledger.id);
      if (ledgerName === undefined) throw new ServiceUnavailableException('암호화 키를 확인할 수 없습니다.');
      return { ledgerId: ledger.id, memberId: member.id, ledgerName };
    });
  }

  async resend(auth: Auth, ledgerId: string, memberId: string, email: string) {
    await this.enforceMailRateLimit(auth.user.id);
    const [authorized] = await this.db.orm
      .select({ id: ledgerMembers.id })
      .from(ledgerMembers)
      .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.userId, auth.user.id), eq(ledgerMembers.status, 'joined'), inArray(ledgerMembers.role, ['owner', 'admin'])))
      .limit(1);
    if (!authorized) throw new ForbiddenException();
    const [activeKey] = await this.db.orm
      .select()
      .from(ledgerKeys)
      .where(and(eq(ledgerKeys.ledgerId, ledgerId), eq(ledgerKeys.status, 'active')))
      .limit(1);
    if (!activeKey) throw new NotFoundException();
    const key = await this.getKey('ledger', ledgerId, activeKey.keyVersion);
    let invitationId: string = randomUUID();
    let createdInvitation = false;
    try {
      await this.db.orm.transaction(async (tx) => {
        const [user] = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.id, auth.user.id), eq(users.accountStatus, 'active')))
          .for('update');
        if (!user) throw new ForbiddenException();
        const [ledger] = await tx
          .select({ id: ledgers.id })
          .from(ledgers)
          .where(and(eq(ledgers.id, ledgerId), isNull(ledgers.deletedAt)))
          .for('update');
        if (!ledger) throw new NotFoundException();
        const [actor] = await tx
          .select()
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.userId, user.id), eq(ledgerMembers.status, 'joined'), inArray(ledgerMembers.role, ['owner', 'admin'])))
          .for('update');
        if (!actor) throw new ForbiddenException();
        const [member] = await tx
          .select()
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, memberId), eq(ledgerMembers.status, 'unjoined')))
          .for('update');
        if (!member) throw new NotFoundException('초대 중인 구성원을 찾을 수 없습니다.');
        const previous = await tx
          .select()
          .from(ledgerInvitations)
          .where(and(eq(ledgerInvitations.ledgerId, ledgerId), eq(ledgerInvitations.memberId, memberId)))
          .for('update');
        const hasLiveInvitation = previous.some((item) => item.status === 'pending' && item.expiresAt && item.expiresAt > new Date());
        const unsent = previous.find((item) => item.status === 'pending' && !item.sentAt && !item.expiresAt);
        if (unsent) {
          if (unsent.createdBy !== actor.id || !unsent.emailCipher) throw new ConflictException('다른 구성원이 발송 중인 초대가 있습니다.');
          const version = this.crypto.keyVersion(unsent.emailCipher);
          const oldKey = await this.getKey('ledger', ledgerId, version);
          let existingEmail = '';
          try {
            existingEmail = this.crypto.decrypt(oldKey, unsent.emailCipher, `ledger:${ledgerId}:ledger_invitations:${unsent.id}:email:${version}`).toLowerCase();
          } finally {
            oldKey.fill(0);
          }
          if (hasLiveInvitation && existingEmail !== email.toLowerCase()) throw new ConflictException('초대를 다시 발송하고 있어요. 잠시 후 다시 시도해 주세요.');
          invitationId = unsent.id;
          if (existingEmail !== email.toLowerCase()) {
            const token = createHmac('sha256', key).update(`invite:v2:${ledgerId}:${memberId}:${invitationId}`).digest('base64url');
            await tx
              .update(ledgerInvitations)
              .set({
                tokenHash: hash(token),
                emailCipher: this.crypto.encrypt(key, email, `ledger:${ledgerId}:ledger_invitations:${invitationId}:email:${activeKey.keyVersion}`, activeKey.keyVersion)
              })
              .where(eq(ledgerInvitations.id, invitationId));
          }
          return;
        }
        const token = createHmac('sha256', key).update(`invite:v2:${ledgerId}:${memberId}:${invitationId}`).digest('base64url');
        await tx.insert(ledgerInvitations).values({
          id: invitationId,
          ledgerId,
          memberId,
          invitedRole: previous.at(-1)?.invitedRole ?? 'member',
          createdBy: actor.id,
          tokenHash: hash(token),
          emailCipher: this.crypto.encrypt(key, email, `ledger:${ledgerId}:ledger_invitations:${invitationId}:email:${activeKey.keyVersion}`, activeKey.keyVersion),
          status: 'pending'
        });
        createdInvitation = true;
      });
    } finally {
      key.fill(0);
    }
    try {
      const result = await this.send(auth, ledgerId, invitationId);
      const [delivery] = await this.db.orm
        .select({ sentAt: ledgerInvitations.sentAt, expiresAt: ledgerInvitations.expiresAt })
        .from(ledgerInvitations)
        .where(and(eq(ledgerInvitations.id, invitationId), eq(ledgerInvitations.ledgerId, ledgerId)))
        .limit(1);
      const sent = result.sent > 0 || Boolean(delivery?.sentAt && delivery.expiresAt && delivery.expiresAt > new Date());
      if (sent) {
        await this.db.orm
          .update(ledgerInvitations)
          .set({ status: 'expired', emailCipher: null })
          .where(and(eq(ledgerInvitations.ledgerId, ledgerId), eq(ledgerInvitations.memberId, memberId), eq(ledgerInvitations.status, 'pending'), ne(ledgerInvitations.id, invitationId)));
      } else if (createdInvitation) {
        await this.db.orm.delete(ledgerInvitations).where(eq(ledgerInvitations.id, invitationId));
      }
      return result;
    } catch (error) {
      if (createdInvitation) await this.db.orm.delete(ledgerInvitations).where(eq(ledgerInvitations.id, invitationId));
      throw error;
    }
  }

  private async find(token: string) {
    if (!valid(token)) throw new BadRequestException('초대 링크를 확인해 주세요.');
    const [row] = await this.db.orm
      .select({ invitation: ledgerInvitations, ledger: ledgers, member: ledgerMembers })
      .from(ledgerInvitations)
      .innerJoin(ledgers, eq(ledgers.id, ledgerInvitations.ledgerId))
      .innerJoin(ledgerMembers, and(eq(ledgerMembers.id, ledgerInvitations.memberId), eq(ledgerMembers.ledgerId, ledgerInvitations.ledgerId)))
      .where(
        and(
          eq(ledgerInvitations.tokenHash, hash(token)),
          eq(ledgerInvitations.status, 'pending'),
          gt(ledgerInvitations.expiresAt, new Date()),
          eq(ledgerMembers.status, 'unjoined'),
          isNull(ledgers.deletedAt)
        )
      )
      .limit(1);
    if (!row) throw new NotFoundException('초대가 만료되었거나 취소되었습니다.');
    return row;
  }

  private async enforceStatusRateLimit(clientIp: string) {
    const ipHash = createHash('sha256').update(clientIp).digest('hex');
    let result: { allowed: boolean };
    try {
      result = await this.redis.consumeRateLimit(`ratelimit:invitation-status:${ipHash}`, INVITATION_STATUS_LIMIT, INVITATION_STATUS_WINDOW_SECONDS);
    } catch {
      throw new ServiceUnavailableException('초대 상태를 잠시 확인할 수 없어요. 잠시 후 다시 시도해 주세요.');
    }
    if (!result.allowed) {
      throw new HttpException('요청이 너무 많아요. 잠시 후 다시 시도해 주세요.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  async status(token: string, clientIp: string) {
    await this.enforceStatusRateLimit(clientIp);
    await this.find(token);
    return { valid: true };
  }

  async preview(auth: Auth, token: string) {
    const row = await this.find(token);
    const keys = new Map<number, Buffer>();
    try {
      const read = async (value: Buffer, table: string, id: string, field: string) => {
        const version = this.crypto.keyVersion(value);
        let key = keys.get(version);
        if (!key) {
          key = await this.getKey('ledger', row.ledger.id, version);
          keys.set(version, key);
        }
        return this.crypto.decrypt(key, value, `ledger:${row.ledger.id}:${table}:${id}:${field}:${version}`);
      };
      const [inviter] = await this.db.orm
        .select()
        .from(ledgerMembers)
        .where(and(eq(ledgerMembers.id, row.invitation.createdBy), eq(ledgerMembers.ledgerId, row.ledger.id)))
        .limit(1);
      return {
        ledgerName: await read(row.ledger.nameCipher, 'ledgers', row.ledger.id, 'name'),
        inviterName: inviter ? await read(inviter.displayNameCipher, 'ledger_members', inviter.id, 'display_name') : '구성원',
        invitedName: await read(row.member.displayNameCipher, 'ledger_members', row.member.id, 'display_name'),
        email: row.invitation.emailCipher ? await read(row.invitation.emailCipher, 'ledger_invitations', row.invitation.id, 'email') : null,
        role: row.invitation.invitedRole,
        newAccount: auth.newAccount
      };
    } finally {
      keys.forEach((key) => key.fill(0));
    }
  }

  async accept(auth: Auth, token: string) {
    const row = await this.find(token);
    const ledgerVersion = this.crypto.keyVersion(row.member.displayNameCipher);
    const ledgerKey = await this.getKey('ledger', row.ledger.id, ledgerVersion);
    const [activeKey] = await this.db.orm
      .select()
      .from(userKeys)
      .where(and(eq(userKeys.userId, auth.user.id), eq(userKeys.status, 'active')))
      .limit(1);
    if (!activeKey) {
      ledgerKey.fill(0);
      throw new ServiceUnavailableException('계정 키를 확인할 수 없습니다.');
    }
    let accountKey: Buffer;
    try {
      accountKey = await this.getKey('account', auth.user.id, activeKey.keyVersion);
    } catch (error) {
      ledgerKey.fill(0);
      throw error;
    }
    try {
      const result = await this.db.orm.transaction(async (tx) => {
        const [user] = await tx
          .select()
          .from(users)
          .where(and(eq(users.id, auth.user.id), eq(users.accountStatus, 'active')))
          .for('update');
        if (!user) throw new ForbiddenException();
        const [ledger] = await tx
          .select()
          .from(ledgers)
          .where(and(eq(ledgers.id, row.ledger.id), isNull(ledgers.deletedAt)))
          .for('update');
        if (!ledger) throw new NotFoundException();
        const [member] = await tx
          .select()
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.id, row.member.id), eq(ledgerMembers.ledgerId, ledger.id)))
          .for('update');
        const [invitation] = await tx.select().from(ledgerInvitations).where(eq(ledgerInvitations.id, row.invitation.id)).for('update');
        if (
          !member ||
          member.status !== 'unjoined' ||
          !invitation ||
          invitation.status !== 'pending' ||
          !invitation.expiresAt ||
          invitation.expiresAt <= new Date() ||
          !invitation.tokenHash ||
          !invitation.tokenHash.equals(hash(token))
        )
          throw new ConflictException('초대가 만료되었거나 이미 처리되었습니다.');
        const [joined] = await tx
          .select({ id: ledgerMembers.id })
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledger.id), eq(ledgerMembers.userId, user.id), eq(ledgerMembers.status, 'joined')))
          .limit(1);
        if (joined) {
          await tx.update(ledgerInvitations).set({ status: 'revoked', emailCipher: null, tokenHash: null, processedAt: new Date() }).where(eq(ledgerInvitations.id, invitation.id));
          return { ledgerId: ledger.id, alreadyMember: true };
        }
        const [subscription] = await tx.select().from(ledgerSubscriptions).where(eq(ledgerSubscriptions.ledgerId, ledger.id));
        const capacity = getPlanSeatLimit(subscription?.plan);
        const activeMembers = await tx
          .select({ id: ledgerMembers.id })
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledger.id), eq(ledgerMembers.status, 'joined')));
        if (activeMembers.length >= capacity) throw new ConflictException('현재 플랜의 참여 정원이 가득 찼습니다.');
        const decryptAccountField = async (cipher: Buffer | null, field: string) => {
          if (!cipher) return null;
          const version = this.crypto.keyVersion(cipher);
          const fieldKey = version === activeKey.keyVersion ? accountKey : await this.getKey('account', user.id, version);
          try {
            return this.crypto.decrypt(fieldKey, cipher, `account:${user.id}:users:${user.id}:${field}:${version}`);
          } finally {
            if (fieldKey !== accountKey) fieldKey.fill(0);
          }
        };
        let displayName = member.displayNameCipher;
        const accountName = await decryptAccountField(user.displayNameCipher, 'display_name');
        if (accountName !== null) {
          displayName = this.crypto.encrypt(ledgerKey, accountName, `ledger:${ledger.id}:ledger_members:${member.id}:display_name:${ledgerVersion}`, ledgerVersion);
        }
        const accountEmail = await decryptAccountField(user.emailCipher, 'email');
        const emailCipher = accountEmail !== null ? this.crypto.encrypt(ledgerKey, accountEmail, `ledger:${ledger.id}:ledger_members:${member.id}:email:${ledgerVersion}`, ledgerVersion) : null;
        let avatarCipher: Buffer | null = null;
        const accountProfileSettings = await decryptAccountField(user.profileSettingsCipher, 'profile_settings');
        if (accountProfileSettings !== null) {
          const parsed = JSON.parse(accountProfileSettings) as { avatarColor?: string; avatarObjectKey?: string | null };
          avatarCipher = this.crypto.encrypt(
            ledgerKey,
            JSON.stringify({ avatarColor: parsed.avatarColor ?? 'wine', avatarObjectKey: parsed.avatarObjectKey ?? null }),
            `ledger:${ledger.id}:ledger_members:${member.id}:avatar:${ledgerVersion}`,
            ledgerVersion
          );
        }
        let taxProfileCipher: Buffer | null = null;
        const accountTaxProfile = await decryptAccountField(user.taxProfileCipher, 'tax_profile');
        if (accountTaxProfile !== null) {
          taxProfile.parse(JSON.parse(accountTaxProfile));
          taxProfileCipher = this.crypto.encrypt(ledgerKey, accountTaxProfile, `ledger:${ledger.id}:ledger_members:${member.id}:tax_profile:${ledgerVersion}`, ledgerVersion);
        }
        await tx
          .update(ledgerMembers)
          .set({
            userId: user.id,
            aiRulesCipher: null,
            role: invitation.invitedRole,
            status: 'joined',
            joinedAt: new Date(),
            leftAt: null,
            displayNameCipher: displayName,
            emailCipher,
            avatarCipher,
            taxProfileCipher
          })
          .where(eq(ledgerMembers.id, member.id));
        await tx
          .update(ledgerInvitations)
          .set({ status: 'accepted', acceptedAt: new Date(), processedAt: new Date(), emailCipher: null, tokenHash: null })
          .where(eq(ledgerInvitations.id, invitation.id));
        return { ledgerId: ledger.id, alreadyMember: false };
      });
      if (result.alreadyMember) throw new ConflictException('이미 참여 중인 구성원이어서 다른 구성원으로 참여할 수 없습니다.');
      return { ledgerId: result.ledgerId };
    } finally {
      ledgerKey.fill(0);
      accountKey.fill(0);
    }
  }

  async decline(auth: Auth, token: string) {
    const row = await this.find(token);
    return this.db.orm.transaction(async (tx) => {
      const [user] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, auth.user.id), eq(users.accountStatus, 'active')))
        .for('update');
      if (!user) throw new ForbiddenException();
      const [ledger] = await tx
        .select({ id: ledgers.id })
        .from(ledgers)
        .where(and(eq(ledgers.id, row.ledger.id), isNull(ledgers.deletedAt)))
        .for('update');
      if (!ledger) throw new NotFoundException();
      const [member] = await tx
        .select()
        .from(ledgerMembers)
        .where(and(eq(ledgerMembers.id, row.member.id), eq(ledgerMembers.ledgerId, ledger.id)))
        .for('update');
      const [invitation] = await tx.select().from(ledgerInvitations).where(eq(ledgerInvitations.id, row.invitation.id)).for('update');
      if (
        !member ||
        member.status !== 'inactive' ||
        !invitation ||
        invitation.status !== 'pending' ||
        !invitation.expiresAt ||
        invitation.expiresAt <= new Date() ||
        !invitation.tokenHash ||
        !invitation.tokenHash.equals(hash(token))
      )
        throw new ConflictException('초대가 만료되었거나 이미 처리되었습니다.');
      await tx.update(ledgerInvitations).set({ status: 'declined', emailCipher: null, tokenHash: null, processedAt: new Date() }).where(eq(ledgerInvitations.id, invitation.id));
      return { ok: true };
    });
  }
}
