import { randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { and, eq, isNull, or } from 'drizzle-orm';
import { z } from 'zod';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DataKeyCacheService } from '../../infra/crypto/data-key-cache.service';
import { DatabaseService } from '../../infra/database/database.service';
import { ledgerKeys, ledgerMembers, ledgerSubscriptions, ledgers, userBusinesses, userKeys, users } from '../../infra/database/schema';
import { StorageService } from '../../infra/storage/storage.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { taxProfile } from '../onboarding/onboarding.dto';

const colors = ['wine', 'rose', 'coral', 'amber', 'mint', 'teal', 'sky', 'indigo', 'lavender', 'stone', 'white', 'black'] as const;
export const profileInput = z
  .object({
    name: z.string().trim().min(1).max(30),
    email: z.email().max(120),
    avatarColor: z.enum(colors),
    avatarMode: z.enum(['color', 'image'])
  })
  .strict();
export const settingsInput = z.object({ defaultLedgerId: z.uuid().nullable() }).strict();
export const profileTaxInput = taxProfile
  .refine((profile) => profile.businesses.every((business) => business.vatType), { message: '사업자별 부가가치세 유형을 선택해 주세요.' })
  .refine((profile) => new Set(profile.businesses.map((business) => business.id)).size === profile.businesses.length, { message: '사업자 정보가 중복되었습니다.' })
  .refine((profile) => profile.businesses.every((business) => !business.businessNumber || /^\d{3}-\d{2}-\d{5}$/.test(business.businessNumber)), { message: '사업자 번호 10자리를 확인해 주세요.' });
type ProfileSettings = { avatarColor?: (typeof colors)[number]; avatarObjectKey?: string | null; defaultLedgerId?: string | null };
type Auth = AuthenticatedRequest['authenticated'];

@Injectable()
export class ProfileService {
  private readonly logger = new Logger(ProfileService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly keyCache: DataKeyCacheService,
    private readonly storage: StorageService
  ) {}

  private async accountKey(auth: Auth, secret: string | undefined, version?: number) {
    const userId = auth.user.id;
    const [record] = await this.db.orm
      .select()
      .from(userKeys)
      .where(and(eq(userKeys.userId, userId), version ? eq(userKeys.keyVersion, version) : eq(userKeys.status, 'active')))
      .limit(1);
    if (!record) throw new Error('Account key is unavailable');
    const scope = { kind: 'account' as const, id: userId };
    const key = secret
      ? await this.keyCache.getKey({ scope, sessionKey: auth.key, userRef: auth.userRef, version: record.keyVersion, secret, kmsKeyRef: record.kmsKeyRef, wrappedKey: record.wrappedKey })
      : await this.crypto.unwrap(record.kmsKeyRef, record.wrappedKey, scope);
    return { ...record, key };
  }

  private async readSettings(auth: Auth, secret: string | undefined, cipher: Buffer | null, activeKey?: { key: Buffer; keyVersion: number }): Promise<ProfileSettings> {
    if (!cipher) return {};
    const userId = auth.user.id;
    const version = this.crypto.keyVersion(cipher);
    if (activeKey?.keyVersion === version) {
      return JSON.parse(this.crypto.decrypt(activeKey.key, cipher, `account:${userId}:users:${userId}:profile_settings:${version}`)) as ProfileSettings;
    }
    const record = await this.accountKey(auth, secret, version);
    try {
      return JSON.parse(this.crypto.decrypt(record.key, cipher, `account:${userId}:users:${userId}:profile_settings:${version}`)) as ProfileSettings;
    } finally {
      record.key.fill(0);
    }
  }

  async get(auth: Auth, secret?: string, cachedAvatarUrl?: string) {
    const userId = auth.user.id;
    const settings = await this.readSettings(auth, secret, auth.user.profileSettingsCipher);
    const rows = await this.db.orm
      .select({ id: ledgers.id, nameCipher: ledgers.nameCipher, icon: ledgers.icon })
      .from(ledgerMembers)
      .innerJoin(ledgers, eq(ledgerMembers.ledgerId, ledgers.id))
      .where(and(eq(ledgerMembers.userId, userId), eq(ledgerMembers.status, 'joined'), isNull(ledgers.deletedAt)));
    const items = await Promise.all(
      rows.map(async (row) => {
        const version = this.crypto.keyVersion(row.nameCipher);
        const [record] = await this.db.orm
          .select()
          .from(ledgerKeys)
          .where(and(eq(ledgerKeys.ledgerId, row.id), eq(ledgerKeys.keyVersion, version)))
          .limit(1);
        if (!record) throw new Error('Ledger key is unavailable');
        const scope = { kind: 'ledger' as const, id: row.id };
        const key = secret
          ? await this.keyCache.getKey({ scope, sessionKey: auth.key, userRef: auth.userRef, version, secret, kmsKeyRef: record.kmsKeyRef, wrappedKey: record.wrappedKey })
          : await this.crypto.unwrap(record.kmsKeyRef, record.wrappedKey, scope);
        try {
          return { id: row.id, name: this.crypto.decrypt(key, row.nameCipher, `ledger:${row.id}:ledgers:${row.id}:name:${version}`), icon: row.icon };
        } finally {
          key.fill(0);
        }
      })
    );
    const [existingFreeOrTrial] = await this.db.orm
      .select({ id: ledgers.id })
      .from(ledgerMembers)
      .innerJoin(ledgers, eq(ledgers.id, ledgerMembers.ledgerId))
      .innerJoin(ledgerSubscriptions, eq(ledgerSubscriptions.ledgerId, ledgers.id))
      .where(
        and(
          eq(ledgerMembers.userId, userId),
          eq(ledgerMembers.role, 'owner'),
          eq(ledgerMembers.status, 'joined'),
          isNull(ledgers.deletedAt),
          or(eq(ledgerSubscriptions.plan, 'free'), eq(ledgerSubscriptions.status, 'trial'))
        )
      )
      .limit(1);
    return {
      avatarColor: settings.avatarColor ?? 'wine',
      avatarSrc: settings.avatarObjectKey ? await this.storage.signedReadUrl(settings.avatarObjectKey, 7 * 24 * 60 * 60, cachedAvatarUrl) : null,
      defaultLedgerId: items.some((item) => item.id === settings.defaultLedgerId) ? settings.defaultLedgerId : null,
      canCreateLedger: !existingFreeOrTrial,
      ledgers: items
    };
  }

  async getTax(auth: Auth, secret?: string) {
    const ciphertext = auth.user.taxProfileCipher;
    if (!ciphertext) return { profile: null };
    const version = this.crypto.keyVersion(ciphertext);
    const record = await this.accountKey(auth, secret, version);
    try {
      const plaintext = this.crypto.decrypt(record.key, ciphertext, `account:${auth.user.id}:users:${auth.user.id}:tax_profile:${version}`);
      return { profile: taxProfile.parse(JSON.parse(plaintext)) };
    } finally {
      record.key.fill(0);
    }
  }

  /** 프로필 정보를 저장하고 이미지 파일은 비공개 Storage에 따로 보관한다. */
  async saveProfile(auth: Auth, input: z.infer<typeof profileInput>, secret?: string, file?: { buffer: Buffer; mimetype: string }, cachedAvatarUrl?: string) {
    const userId = auth.user.id;
    const record = await this.accountKey(auth, secret);
    let previousObjectKey: string | null = null;
    let avatarObjectKey: string | null = null;
    let uploadedObjectKey: string | undefined;
    try {
      if (input.avatarMode === 'image' && file) {
        uploadedObjectKey = await this.storage.uploadProfileImage(userId, file);
      }

      await this.db.orm.transaction(async (tx) => {
        const [user] = await tx.select().from(users).where(eq(users.id, userId)).for('update');
        if (!user || user.accountStatus !== 'active') throw new ConflictException('계정 상태를 확인해 주세요.');
        const settings = await this.readSettings(auth, secret, user.profileSettingsCipher, record);
        previousObjectKey = settings.avatarObjectKey ?? null;
        if (input.avatarMode === 'image') {
          avatarObjectKey = uploadedObjectKey ?? previousObjectKey;
          if (!avatarObjectKey) throw new BadRequestException('프로필 사진을 선택해 주세요.');
        }
        const encrypt = (field: string, value: string) => this.crypto.encrypt(record.key, value, `account:${userId}:users:${userId}:${field}:${record.keyVersion}`, record.keyVersion);
        const memberships = await tx
          .select({ id: ledgerMembers.id, ledgerId: ledgerMembers.ledgerId })
          .from(ledgerMembers)
          .innerJoin(ledgers, eq(ledgers.id, ledgerMembers.ledgerId))
          .where(and(eq(ledgerMembers.userId, userId), eq(ledgerMembers.status, 'joined'), isNull(ledgers.deletedAt)))
          .orderBy(ledgerMembers.ledgerId);
        for (const member of memberships) {
          const [ledgerKey] = await tx
            .select()
            .from(ledgerKeys)
            .where(and(eq(ledgerKeys.ledgerId, member.ledgerId), eq(ledgerKeys.status, 'active')))
            .limit(1);
          if (!ledgerKey) throw new Error('Ledger key is unavailable');
          const scope = { kind: 'ledger' as const, id: member.ledgerId };
          const key = secret
            ? await this.keyCache.getKey({
                scope,
                sessionKey: auth.key,
                userRef: auth.userRef,
                version: ledgerKey.keyVersion,
                secret,
                kmsKeyRef: ledgerKey.kmsKeyRef,
                wrappedKey: ledgerKey.wrappedKey
              })
            : await this.crypto.unwrap(ledgerKey.kmsKeyRef, ledgerKey.wrappedKey, scope);
          try {
            await tx
              .update(ledgerMembers)
              .set({
                displayNameCipher: this.crypto.encrypt(key, input.name, `ledger:${member.ledgerId}:ledger_members:${member.id}:display_name:${ledgerKey.keyVersion}`, ledgerKey.keyVersion),
                emailCipher: this.crypto.encrypt(key, input.email, `ledger:${member.ledgerId}:ledger_members:${member.id}:email:${ledgerKey.keyVersion}`, ledgerKey.keyVersion),
                avatarCipher: this.crypto.encrypt(
                  key,
                  JSON.stringify({ avatarColor: input.avatarColor, avatarObjectKey }),
                  `ledger:${member.ledgerId}:ledger_members:${member.id}:avatar:${ledgerKey.keyVersion}`,
                  ledgerKey.keyVersion
                ),
                updatedAt: new Date()
              })
              .where(eq(ledgerMembers.id, member.id));
          } finally {
            key.fill(0);
          }
        }
        await tx
          .update(users)
          .set({
            displayNameCipher: encrypt('display_name', input.name),
            emailCipher: encrypt('email', input.email),
            profileSettingsCipher: encrypt('profile_settings', JSON.stringify({ ...settings, avatarColor: input.avatarColor, avatarObjectKey })),
            updatedAt: new Date()
          })
          .where(eq(users.id, userId));
      });
    } catch (error) {
      if (uploadedObjectKey) await this.storage.deleteObject(uploadedObjectKey).catch(() => undefined);
      throw error;
    } finally {
      record.key.fill(0);
    }

    if (previousObjectKey && previousObjectKey !== avatarObjectKey) {
      await this.storage.deleteObject(previousObjectKey).catch(() => this.logger.warn('교체된 프로필 이미지 정리에 실패했습니다.'));
    }

    return { ok: true, avatarSrc: avatarObjectKey ? await this.storage.signedReadUrl(avatarObjectKey, 7 * 24 * 60 * 60, cachedAvatarUrl) : null };
  }

  async saveDefault(auth: Auth, input: z.infer<typeof settingsInput>, secret?: string) {
    const userId = auth.user.id;
    const record = await this.accountKey(auth, secret);
    try {
      await this.db.orm.transaction(async (tx) => {
        const [user] = await tx.select().from(users).where(eq(users.id, userId)).for('update');
        if (!user || user.accountStatus !== 'active') throw new ConflictException('계정 상태를 확인해 주세요.');
        if (input.defaultLedgerId) {
          const [member] = await tx
            .select({ id: ledgerMembers.id })
            .from(ledgerMembers)
            .innerJoin(ledgers, eq(ledgers.id, ledgerMembers.ledgerId))
            .where(and(eq(ledgerMembers.userId, userId), eq(ledgerMembers.ledgerId, input.defaultLedgerId), eq(ledgerMembers.status, 'joined'), isNull(ledgers.deletedAt)))
            .limit(1);
          if (!member) throw new BadRequestException('참여 중인 가계부를 선택해 주세요.');
        }
        const settings = await this.readSettings(auth, secret, user.profileSettingsCipher, record);
        await tx
          .update(users)
          .set({
            profileSettingsCipher: this.crypto.encrypt(
              record.key,
              JSON.stringify({ ...settings, defaultLedgerId: input.defaultLedgerId }),
              `account:${userId}:users:${userId}:profile_settings:${record.keyVersion}`,
              record.keyVersion
            ),
            updatedAt: new Date()
          })
          .where(eq(users.id, userId));
      });
    } finally {
      record.key.fill(0);
    }
    return { ok: true };
  }

  async saveTax(auth: Auth, input: z.infer<typeof taxProfile>, secret?: string) {
    const userId = auth.user.id;
    const record = await this.accountKey(auth, secret);
    try {
      await this.db.orm.transaction(async (tx) => {
        const [user] = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.id, userId), eq(users.accountStatus, 'active')))
          .for('update');
        if (!user) throw new ConflictException('계정 상태를 확인해 주세요.');
        const businesses = input.businesses.map((item) => ({ ...item, id: z.uuid().safeParse(item.id).success ? item.id : randomUUID() }));
        const encrypt = (table: string, id: string, field: string, value: string) =>
          this.crypto.encrypt(record.key, value, `account:${userId}:${table}:${id}:${field}:${record.keyVersion}`, record.keyVersion);
        const existing = await tx.select({ id: userBusinesses.id }).from(userBusinesses).where(eq(userBusinesses.userId, userId));
        for (const row of existing)
          if (!businesses.some((item) => item.id === row.id))
            await tx
              .update(userBusinesses)
              .set({ status: 'deleted', updatedAt: new Date() })
              .where(and(eq(userBusinesses.id, row.id), eq(userBusinesses.userId, userId)));
        for (const item of businesses) {
          const [other] = await tx.select({ userId: userBusinesses.userId }).from(userBusinesses).where(eq(userBusinesses.id, item.id)).limit(1);
          if (other && other.userId !== userId) throw new ConflictException('사업자 정보를 확인해 주세요.');
          const values = {
            nameCipher: encrypt('user_businesses', item.id, 'name', item.name),
            detailsCipher: encrypt('user_businesses', item.id, 'details', JSON.stringify({ businessNumber: item.businessNumber ?? null, vatType: item.vatType ?? null })),
            status: item.active ? 'active' : 'inactive',
            updatedAt: new Date()
          };
          if (other)
            await tx
              .update(userBusinesses)
              .set(values)
              .where(and(eq(userBusinesses.id, item.id), eq(userBusinesses.userId, userId)));
          else await tx.insert(userBusinesses).values({ id: item.id, userId, ...values });
        }
        await tx
          .update(users)
          .set({ taxProfileCipher: encrypt('users', userId, 'tax_profile', JSON.stringify({ ...input, businesses })), updatedAt: new Date() })
          .where(eq(users.id, userId));
        const memberships = await tx
          .select({ id: ledgerMembers.id, ledgerId: ledgerMembers.ledgerId })
          .from(ledgerMembers)
          .innerJoin(ledgers, eq(ledgers.id, ledgerMembers.ledgerId))
          .where(and(eq(ledgerMembers.userId, userId), eq(ledgerMembers.status, 'joined'), isNull(ledgers.deletedAt)))
          .orderBy(ledgerMembers.ledgerId);
        for (const member of memberships) {
          const [ledgerKey] = await tx
            .select()
            .from(ledgerKeys)
            .where(and(eq(ledgerKeys.ledgerId, member.ledgerId), eq(ledgerKeys.status, 'active')))
            .limit(1);
          if (!ledgerKey) throw new Error('Ledger key is unavailable');
          const scope = { kind: 'ledger' as const, id: member.ledgerId };
          const key = secret
            ? await this.keyCache.getKey({
                scope,
                sessionKey: auth.key,
                userRef: auth.userRef,
                version: ledgerKey.keyVersion,
                secret,
                kmsKeyRef: ledgerKey.kmsKeyRef,
                wrappedKey: ledgerKey.wrappedKey
              })
            : await this.crypto.unwrap(ledgerKey.kmsKeyRef, ledgerKey.wrappedKey, scope);
          try {
            const taxProfileCipher = this.crypto.encrypt(
              key,
              JSON.stringify({ ...input, businesses }),
              `ledger:${member.ledgerId}:ledger_members:${member.id}:tax_profile:${ledgerKey.keyVersion}`,
              ledgerKey.keyVersion
            );
            const [updated] = await tx
              .update(ledgerMembers)
              .set({ taxProfileCipher, updatedAt: new Date() })
              .where(and(eq(ledgerMembers.id, member.id), eq(ledgerMembers.userId, userId), eq(ledgerMembers.status, 'joined')))
              .returning({ id: ledgerMembers.id });
            if (!updated) throw new ConflictException('구성원 상태가 변경되어 다시 시도해 주세요.');
          } finally {
            key.fill(0);
          }
        }
      });
    } finally {
      record.key.fill(0);
    }
    return { ok: true };
  }
}
