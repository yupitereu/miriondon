import { randomUUID, timingSafeEqual } from 'node:crypto';

import { ConflictException, Injectable } from '@nestjs/common';
import { and, eq, isNull, or } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DataKeyCacheService } from '../../infra/crypto/data-key-cache.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assetEvents,
  assets,
  categories,
  categoryBudgetRevisions,
  ledgerKeys,
  ledgerMembers,
  ledgerSubscriptions,
  ledgers,
  operations,
  userBusinesses,
  userKeys,
  users
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';

import { taxProfile, type OnboardingInput } from './onboarding.dto';

const DEFAULT_ONBOARDING_CATEGORIES = [
  { name: '식비', categoryType: 'consumption', iconKey: 'utensils', color: 2 },
  { name: '생활', categoryType: 'consumption', iconKey: 'basket', color: 1 },
  { name: '주거', categoryType: 'consumption', iconKey: 'home', color: 0 },
  { name: '통신', categoryType: 'consumption', iconKey: 'smartphone', color: 10 },
  { name: '교통', categoryType: 'consumption', iconKey: 'bus', color: 11 },
  { name: '쇼핑', categoryType: 'consumption', iconKey: 'shopping', color: 6 },
  { name: '의료', categoryType: 'consumption', iconKey: 'health', color: 5 },
  { name: '저축', categoryType: 'saving_investment', iconKey: 'piggy', color: 13 },
  { name: '기타', categoryType: 'consumption', iconKey: 'tag', color: 19 }
] as const;

@Injectable()
export class OnboardingService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly keyCache: DataKeyCacheService
  ) {}

  async getTaxProfile(auth: AuthenticatedRequest['authenticated'], secret?: string) {
    const ciphertext = auth.user.taxProfileCipher;
    if (!ciphertext) return { profile: null };
    const version = this.crypto.keyVersion(ciphertext);
    const [record] = await this.db.orm
      .select()
      .from(userKeys)
      .where(and(eq(userKeys.userId, auth.user.id), eq(userKeys.keyVersion, version)))
      .limit(1);
    if (!record) throw new Error('Account key is unavailable');
    const scope = { kind: 'account' as const, id: auth.user.id };
    const key = secret
      ? await this.keyCache.getKey({ scope, sessionKey: auth.key, userRef: auth.userRef, version, secret, kmsKeyRef: record.kmsKeyRef, wrappedKey: record.wrappedKey })
      : await this.crypto.unwrap(record.kmsKeyRef, record.wrappedKey, scope);
    try {
      const plaintext = this.crypto.decrypt(key, ciphertext, `account:${auth.user.id}:users:${auth.user.id}:tax_profile:${version}`);
      return { profile: taxProfile.parse(JSON.parse(plaintext)) };
    } finally {
      key.fill(0);
    }
  }

  async create(auth: AuthenticatedRequest['authenticated'], input: OnboardingInput) {
    if (input.invitees.length) throw new ConflictException('구성원 초대는 가계부 시작 후 설정에서 진행해 주세요.');
    const requestHash = this.crypto.hash('SESSION_HMAC_KEY', `onboarding:v1:${auth.user.id}:${JSON.stringify(input)}`);
    const ledgerId = input.ledgerId;
    const scope = { kind: 'ledger' as const, id: ledgerId };
    const ledgerKey = await this.crypto.createKey(scope);
    let accountKey: Buffer | undefined;
    try {
      const recovery = this.crypto.wrapRecoveryKey(ledgerKey.key, scope, 1);
      const decryptUserField = async (cipher: Buffer | null, field: string) => {
        if (!cipher) return null;
        const version = this.crypto.keyVersion(cipher);
        const [fieldRecord] = await this.db.orm
          .select()
          .from(userKeys)
          .where(and(eq(userKeys.userId, auth.user.id), eq(userKeys.keyVersion, version)))
          .limit(1);
        if (!fieldRecord) throw new Error('Account key is unavailable');
        const fieldKey = await this.crypto.unwrap(fieldRecord.kmsKeyRef, fieldRecord.wrappedKey, { kind: 'account', id: auth.user.id });
        try {
          return this.crypto.decrypt(fieldKey, cipher, `account:${auth.user.id}:users:${auth.user.id}:${field}:${version}`);
        } finally {
          fieldKey.fill(0);
        }
      };
      const ownerName = (await decryptUserField(auth.user.displayNameCipher, 'display_name')) ?? '나';
      const ownerEmail = await decryptUserField(auth.user.emailCipher, 'email');
      const rawProfileSettings = await decryptUserField(auth.user.profileSettingsCipher, 'profile_settings');
      const ownerAvatar = rawProfileSettings
        ? (() => {
            const parsed = JSON.parse(rawProfileSettings) as { avatarColor?: string; avatarSrc?: string | null };
            return JSON.stringify({ avatarColor: parsed.avatarColor ?? 'wine', avatarSrc: parsed.avatarSrc ?? null });
          })()
        : null;
      const ownerProfile = { name: ownerName, email: ownerEmail, avatar: ownerAvatar };
      if (input.taxEnabled && input.ownerTaxProfile) {
        const [record] = await this.db.orm
          .select()
          .from(userKeys)
          .where(and(eq(userKeys.userId, auth.user.id), eq(userKeys.status, 'active')))
          .limit(1);
        if (!record) throw new Error('Account key is unavailable');
        const activeKey = await this.crypto.unwrap(record.kmsKeyRef, record.wrappedKey, { kind: 'account', id: auth.user.id });
        accountKey = activeKey;
        const accountVersion = record.keyVersion;
        const profile = {
          ...input.ownerTaxProfile,
          businesses: input.ownerTaxProfile.businesses.map((business) => ({
            ...business,
            id: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(business.id) ? business.id : randomUUID()
          }))
        };
        const accountEnc = (table: string, id: string, field: string, value: string) =>
          this.crypto.encrypt(activeKey, value, `account:${auth.user.id}:${table}:${id}:${field}:${accountVersion}`, accountVersion);
        const taxCipher = accountEnc('users', auth.user.id, 'tax_profile', JSON.stringify(profile));
        const businessRows = profile.businesses.map((business) => ({
          id: business.id,
          userId: auth.user.id,
          nameCipher: accountEnc('user_businesses', business.id, 'name', business.name),
          detailsCipher: accountEnc('user_businesses', business.id, 'details', JSON.stringify({ businessNumber: business.businessNumber ?? null, vatType: business.vatType ?? null })),
          status: business.active ? 'active' : 'inactive'
        }));
        return await this.save(auth, input, requestHash, ledgerKey, recovery, ownerProfile, { taxCipher, businessRows });
      }
      return await this.save(auth, input, requestHash, ledgerKey, recovery, ownerProfile);
    } finally {
      ledgerKey.key.fill(0);
      accountKey?.fill(0);
    }
  }

  private async save(
    auth: AuthenticatedRequest['authenticated'],
    input: OnboardingInput,
    requestHash: Buffer,
    key: { key: Buffer; wrapped: Buffer; name: string },
    recovery: { wrapped: Buffer; fingerprint: string },
    ownerProfile: { name: string; email: string | null; avatar: string | null },
    tax?: { taxCipher: Buffer; businessRows: (typeof userBusinesses.$inferInsert)[] }
  ) {
    const ledgerId = input.ledgerId;
    const enc = (table: string, id: string, field: string, value: string) => this.crypto.encrypt(key.key, value, `ledger:${ledgerId}:${table}:${id}:${field}:1`);
    return this.db.orm.transaction(async (tx) => {
      const [user] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, auth.user.id), eq(users.accountStatus, 'active')))
        .for('update');
      if (!user) throw new ConflictException('계정 상태를 확인해 주세요.');
      const [existing] = await tx
        .select({ hash: operations.requestHash })
        .from(operations)
        .innerJoin(ledgerMembers, and(eq(ledgerMembers.id, operations.actorMemberId), eq(ledgerMembers.ledgerId, operations.ledgerId)))
        .innerJoin(ledgers, eq(ledgers.id, operations.ledgerId))
        .where(and(eq(operations.ledgerId, ledgerId), eq(operations.idempotencyKey, ledgerId), eq(ledgerMembers.userId, user.id), eq(ledgerMembers.status, 'joined'), isNull(ledgers.deletedAt)))
        .limit(1);
      if (existing) {
        const legacyInput = { ...input, outsiders: input.outsiders.map(({ id: _id, ...person }) => person) };
        const legacyHash = this.crypto.hash('SESSION_HMAC_KEY', `onboarding:v1:${auth.user.id}:${JSON.stringify(legacyInput)}`);
        if (existing.hash.length !== requestHash.length || (!timingSafeEqual(existing.hash, requestHash) && !timingSafeEqual(existing.hash, legacyHash)))
          throw new ConflictException('이미 처리된 요청과 내용이 다릅니다.');
        return { ledgerId };
      }
      const [existingFree] = await tx
        .select({ id: ledgers.id })
        .from(ledgerMembers)
        .innerJoin(ledgers, eq(ledgers.id, ledgerMembers.ledgerId))
        .innerJoin(ledgerSubscriptions, eq(ledgerSubscriptions.ledgerId, ledgers.id))
        .where(
          and(
            eq(ledgerMembers.userId, user.id),
            eq(ledgerMembers.role, 'owner'),
            eq(ledgerMembers.status, 'joined'),
            isNull(ledgers.deletedAt),
            or(eq(ledgerSubscriptions.plan, 'free'), eq(ledgerSubscriptions.status, 'trial'))
          )
        )
        .limit(1);
      if (existingFree) throw new ConflictException('무료 또는 무료 체험 중인 가계부를 소유하고 있어 새 무료 가계부를 만들 수 없습니다.');
      const [collision] = await tx.select({ id: ledgers.id }).from(ledgers).where(eq(ledgers.id, ledgerId)).limit(1);
      if (collision) throw new ConflictException('가계부 생성 요청이 중복되었습니다.');
      const memberId = randomUUID();
      const operationId = randomUUID();
      await tx.insert(ledgers).values({ id: ledgerId, nameCipher: enc('ledgers', ledgerId, 'name', input.name), icon: input.icon, taxRecordingEnabled: input.taxEnabled });
      await tx.insert(ledgerKeys).values({
        id: randomUUID(),
        ledgerId,
        keyVersion: 1,
        kmsKeyRef: key.name,
        wrappedKey: key.wrapped,
        recoveryWrappedKey: recovery.wrapped,
        recoveryKeyFingerprint: recovery.fingerprint,
        status: 'active'
      });
      await tx.insert(ledgerMembers).values({
        id: memberId,
        ledgerId,
        userId: user.id,
        displayNameCipher: enc('ledger_members', memberId, 'display_name', ownerProfile.name),
        ...(ownerProfile.email !== null ? { emailCipher: enc('ledger_members', memberId, 'email', ownerProfile.email) } : {}),
        ...(ownerProfile.avatar !== null ? { avatarCipher: enc('ledger_members', memberId, 'avatar', ownerProfile.avatar) } : {}),
        role: 'owner',
        status: 'joined',
        joinedAt: new Date(),
        ...(input.taxEnabled && input.ownerTaxProfile ? { taxProfileCipher: enc('ledger_members', memberId, 'tax_profile', JSON.stringify(input.ownerTaxProfile)) } : {})
      });
      await tx.insert(ledgerSubscriptions).values({ ledgerId, plan: 'free', status: 'free' });
      if (tax) {
        const savedBusinesses = await tx
          .select({ id: userBusinesses.id })
          .from(userBusinesses)
          .where(and(eq(userBusinesses.userId, user.id), eq(userBusinesses.status, 'active')));
        for (const saved of savedBusinesses) {
          if (!tax.businessRows.some((row) => row.id === saved.id)) {
            await tx
              .update(userBusinesses)
              .set({ status: 'deleted', updatedAt: new Date() })
              .where(and(eq(userBusinesses.id, saved.id), eq(userBusinesses.userId, user.id)));
          }
        }
        for (const row of tax.businessRows) {
          const [existingBusiness] = await tx.select({ userId: userBusinesses.userId }).from(userBusinesses).where(eq(userBusinesses.id, row.id)).limit(1);
          if (existingBusiness && existingBusiness.userId !== user.id) throw new ConflictException('사업자 정보를 확인해 주세요.');
          if (existingBusiness)
            await tx
              .update(userBusinesses)
              .set({ nameCipher: row.nameCipher, detailsCipher: row.detailsCipher, status: row.status, updatedAt: new Date() })
              .where(and(eq(userBusinesses.id, row.id), eq(userBusinesses.userId, user.id)));
          else await tx.insert(userBusinesses).values(row);
        }
        await tx.update(users).set({ taxProfileCipher: tax.taxCipher, updatedAt: new Date() }).where(eq(users.id, user.id));
      }
      if (input.outsiders.length)
        await tx.insert(ledgerMembers).values(
          input.outsiders.map((person) => {
            const id = person.id;
            return {
              id,
              ledgerId,
              displayNameCipher: enc('ledger_members', id, 'display_name', person.name),
              status: 'unjoined',
              role: null,
              taxProfileCipher: person.taxProfile ? enc('ledger_members', id, 'tax_profile', JSON.stringify(person.taxProfile)) : null
            };
          })
        );
      await tx.insert(operations).values({
        id: operationId,
        ledgerId,
        actorMemberId: memberId,
        operationType: 'onboarding',
        idempotencyKey: ledgerId,
        requestHash,
        requestHashKeyVersion: 1,
        completedAt: new Date(),
        resultExpiresAt: new Date(Date.now() + 30 * 86400000)
      });
      for (const asset of input.assets) {
        const id = randomUUID();
        await tx.insert(assets).values({
          id,
          ledgerId,
          ownerMemberId: asset.ownerId && asset.ownerId !== 'me' ? asset.ownerId : memberId,
          createdBy: memberId,
          kind: 'cash_account',
          subtype: asset.kind,
          nameCipher: enc('assets', id, 'name', asset.name),
          institutionCipher: asset.institution ? enc('assets', id, 'institution', asset.institution) : null,
          noteCipher: asset.memo ? enc('assets', id, 'note', asset.memo) : null,
          currency: 'KRW',
          balanceCipher: enc('assets', id, 'balance', String(asset.balance))
        });
        {
          const eventId = randomUUID();
          await tx.insert(assetEvents).values({
            id: eventId,
            ledgerId,
            assetId: id,
            operationId,
            kind: 'initial',
            valueKind: 'balance',
            effectRole: 'single',
            afterCipher: enc('asset_events', eventId, 'after', String(asset.balance)),
            actorMemberId: memberId
          });
        }
      }
      const categoryNow = new Date();
      const effectiveMonth = `${categoryNow.getUTCFullYear()}-${String(categoryNow.getUTCMonth() + 1).padStart(2, '0')}-01`;
      for (let sortOrder = 0; sortOrder < DEFAULT_ONBOARDING_CATEGORIES.length; sortOrder += 1) {
        const defaultCat = DEFAULT_ONBOARDING_CATEGORIES[sortOrder]!;
        const categoryId = randomUUID();
        const defaultBudgetCipher = enc('categories', categoryId, 'default_budget', '0');
        await tx.insert(categories).values({
          id: categoryId,
          ledgerId,
          name: defaultCat.name,
          categoryType: defaultCat.categoryType,
          sortOrder,
          status: 'active',
          color: defaultCat.color,
          iconKey: defaultCat.iconKey,
          defaultBudgetCipher,
          createdAt: categoryNow,
          updatedAt: categoryNow
        });
        await tx.insert(categoryBudgetRevisions).values({
          id: randomUUID(),
          ledgerId,
          categoryId,
          effectiveMonth,
          status: 'active',
          defaultBudgetCipher,
          createdAt: categoryNow,
          revision: BigInt(1)
        });
      }
      return { ledgerId };
    });
  }
}
