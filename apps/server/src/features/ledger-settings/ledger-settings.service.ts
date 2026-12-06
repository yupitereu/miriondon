import { createHash, createHmac, randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm';

import { CryptoService } from '../../infra/crypto/crypto.service';
import { DataKeyCacheService } from '../../infra/crypto/data-key-cache.service';
import { DatabaseService } from '../../infra/database/database.service';
import {
  assetEvents,
  assets,
  auditEvents,
  cards,
  categories,
  categoryBudgetRevisions,
  expenseOccurrences,
  expenses,
  installments,
  ledgerInvitations,
  ledgerKeys,
  ledgerMembers,
  ledgerSubscriptions,
  ledgers,
  recurringRuleRevisions,
  recurringRules
} from '../../infra/database/schema';
import type { AuthenticatedRequest } from '../auth/session.guard';
import type { OnboardingInput } from '../onboarding/onboarding.dto';

type LedgerBasicSettings = { name: string; icon: string; taxEnabled: boolean };
type EditableAsset = { name: string; institution: string; ownerMemberId: string; kind: string; subtype: string; inactive: boolean; memo: string; version: string };
type NewAsset = { name: string; institution: string; ownerMemberId: string; kind: string; subtype: string; balance: string | null; memo: string; currency: string };
type EditableCard = {
  name: string;
  issuer: string;
  lastFour: string;
  ownerMemberId: string;
  paymentAssetId: string;
  fundingAssetId: string;
  paymentDay: number | null;
  status: 'active' | 'inactive';
  version: string;
};
type EditableCategory = { name: string; type: 'consumption' | 'saving_investment'; order: number; status: 'active' | 'inactive'; defaultBudget: string };
type NewCategory = { name: string; type: 'consumption' | 'saving_investment'; defaultBudget: string };
type EditableRule = {
  title: string;
  payer: string | null;
  amount: string | null;
  ownerMemberId: string;
  personId: string | null;
  cardId: string | null;
  assetId: string | null;
  categoryId: string | null;
  startMonth: string;
  day: number;
  monthOffset: number;
  status: 'active' | 'paused';
  version: string;
};
type NewRule = Omit<EditableRule, 'version' | 'status'> & { kind: 'income' | 'expense'; incomeType: string | null };
type InviteLedgerMember = { name: string; email: string; role: 'admin' | 'member'; personId?: string };
type MemberTaxProfileInput = NonNullable<OnboardingInput['ownerTaxProfile']>;

@Injectable()
export class LedgerSettingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly keyCache: DataKeyCacheService
  ) {}

  private async access(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string) {
    const [row] = await this.db.orm
      .select({
        ledgerId: ledgers.id,
        nameCipher: ledgers.nameCipher,
        icon: ledgers.icon,
        taxEnabled: ledgers.taxRecordingEnabled,
        role: ledgerMembers.role,
        memberId: ledgerMembers.id,
        version: ledgers.version
      })
      .from(ledgerMembers)
      .innerJoin(ledgers, eq(ledgerMembers.ledgerId, ledgers.id))
      .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.userId, auth.user.id), eq(ledgerMembers.status, 'active'), isNull(ledgers.deletedAt)))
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

  async get(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string) {
    const { row, key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      const [memberRows, assetRows, cardRows, categoryRows, ruleRows] = await Promise.all([
        this.db.orm
          .select({
            id: ledgerMembers.id,
            nameCipher: ledgerMembers.displayNameCipher,
            role: ledgerMembers.role,
            status: ledgerMembers.status,
            userId: ledgerMembers.userId,
            taxProfileCipher: ledgerMembers.taxProfileCipher,
            hiddenAt: ledgerMembers.hiddenAt
          })
          .from(ledgerMembers)
          .where(eq(ledgerMembers.ledgerId, ledgerId)),
        this.db.orm
          .select()
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted'))),
        this.db.orm
          .select()
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted'))),
        this.db.orm.select().from(categories).where(eq(categories.ledgerId, ledgerId)).orderBy(categories.sortOrder),
        this.db.orm
          .select()
          .from(recurringRules)
          .where(and(eq(recurringRules.ledgerId, ledgerId), ne(recurringRules.status, 'deleted')))
      ]);
      const invitationRows = await this.db.orm.select().from(ledgerInvitations).where(eq(ledgerInvitations.ledgerId, ledgerId));
      const decrypt = (cipher: Buffer | null, table: string, id: string, field: string) =>
        cipher ? this.crypto.decrypt(key, cipher, `ledger:${ledgerId}:${table}:${id}:${field}:${nameVersion}`) : null;
      const invitationsByMemberId = new Map<string, (typeof invitationRows)[number]>();
      for (const invitation of invitationRows) {
        const current = invitationsByMemberId.get(invitation.memberId);
        if (!current || invitation.createdAt > current.createdAt) invitationsByMemberId.set(invitation.memberId, invitation);
      }
      const members = memberRows
        .filter((member) => {
          const invitationStatus = invitationsByMemberId.get(member.id)?.status;
          return member.status === 'active' || (member.status === 'inactive' && !member.hiddenAt && (invitationStatus === 'pending' || invitationStatus === 'expired'));
        })
        .map((member) => {
          const invitation = invitationsByMemberId.get(member.id);
          const pending = member.status === 'inactive';
          const invitationExpired = Boolean(pending && (invitation?.status === 'expired' || (invitation?.expiresAt && invitation.expiresAt <= new Date())));
          const role = pending ? invitation?.invitedRole : member.role;
          return {
            id: member.id,
            name: decrypt(member.nameCipher, 'ledger_members', member.id, 'display_name') ?? '',
            email: pending && !invitationExpired && invitation?.emailCipher ? (decrypt(invitation.emailCipher, 'ledger_invitations', invitation.id, 'email') ?? '') : '',
            role: role === 'owner' ? '소유자' : role === 'admin' ? '관리자' : '구성원',
            pending,
            ...(invitationExpired ? { invitationExpired: true } : {}),
            ...(pending && member.taxProfileCipher ? { taxProfile: JSON.parse(decrypt(member.taxProfileCipher, 'ledger_members', member.id, 'tax_profile') ?? '{}') } : {})
          };
        });
      const outsiders = memberRows
        .filter((member) => {
          const invitationStatus = invitationsByMemberId.get(member.id)?.status;
          return member.status === 'inactive' && !member.hiddenAt && invitationStatus !== 'pending' && invitationStatus !== 'expired';
        })
        .map((member) => ({
          id: member.id,
          name: decrypt(member.nameCipher, 'ledger_members', member.id, 'display_name') ?? '',
          ...(member.taxProfileCipher ? { taxProfile: JSON.parse(decrypt(member.taxProfileCipher, 'ledger_members', member.id, 'tax_profile') ?? '{}') } : {})
        }));
      const assetValues = await Promise.all(
        assetRows.map(async (asset) => ({
          id: asset.id,
          name: decrypt(asset.nameCipher, 'assets', asset.id, 'name') ?? '',
          institution: decrypt(asset.institutionCipher, 'assets', asset.id, 'institution') ?? '',
          kind: asset.kind,
          subtype: asset.subtype,
          ownerMemberId: asset.ownerMemberId,
          inactive: asset.status === 'inactive',
          balance: decrypt(asset.balanceCipher, 'assets', asset.id, 'balance'),
          memo: decrypt(asset.noteCipher, 'assets', asset.id, 'note') ?? '',
          version: asset.version.toString(),
          updatedAt: asset.updatedAt.toISOString()
        }))
      );
      const cardValues = cardRows.map((card) => ({
        id: card.id,
        name: decrypt(card.displayNameCipher, 'cards', card.id, 'display_name') ?? '',
        issuer: decrypt(card.issuerCipher, 'cards', card.id, 'issuer') ?? '',
        lastFour: decrypt(card.lastFourCipher, 'cards', card.id, 'last_four') ?? '',
        ownerMemberId: card.ownerMemberId,
        paymentAssetId: card.paymentAssetId,
        fundingAssetId: card.fundingAssetId,
        paymentDay: card.paymentDay,
        cardType: card.cardType,
        conditionId: card.conditionId,
        status: card.status,
        version: card.version.toString()
      }));
      const categoryValues = categoryRows.map((category) => ({
        id: category.id,
        name: category.name,
        type: category.categoryType,
        order: category.sortOrder,
        status: category.status,
        defaultBudget: decrypt(category.defaultBudgetCipher, 'categories', category.id, 'default_budget')
      }));
      const ruleValues = ruleRows.map((rule) => ({
        id: rule.id,
        kind: rule.kind,
        title: decrypt(rule.titleCipher, 'recurring_rules', rule.id, 'title') ?? '',
        payer: decrypt(rule.payerCipher, 'recurring_rules', rule.id, 'payer'),
        amount: decrypt(rule.amountCipher, 'recurring_rules', rule.id, 'amount'),
        ownerMemberId: rule.ownerMemberId,
        personId: rule.userMemberId,
        cardId: rule.cardId,
        assetId: rule.assetId,
        categoryId: rule.categoryId,
        startMonth: rule.startMonth.slice(0, 7),
        day: rule.dayOfMonth,
        monthOffset: rule.monthOffset,
        incomeType: rule.incomeType,
        status: rule.status,
        version: rule.version.toString()
      }));
      return {
        ledger: {
          id: row.ledgerId,
          memberId: row.memberId,
          name: this.crypto.decrypt(key, row.nameCipher, `ledger:${ledgerId}:ledgers:${ledgerId}:name:${nameVersion}`),
          icon: row.icon,
          taxEnabled: row.taxEnabled,
          role: row.role,
          version: row.version.toString()
        },
        members,
        outsiders,
        assets: assetValues,
        cards: cardValues,
        categories: categoryValues,
        recurringRules: ruleValues
      };
    } finally {
      key.fill(0);
    }
  }

  async updateBasic(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: LedgerBasicSettings, secret: string) {
    const { row, key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      if (row.role !== 'owner') throw new ForbiddenException('가계부 소유자만 기본 정보를 수정할 수 있습니다.');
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

  async updateAsset(auth: AuthenticatedRequest['authenticated'], ledgerId: string, assetId: string, input: EditableAsset, secret: string) {
    const { row: access, key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      const [asset] = await this.db.orm
        .select()
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, assetId), ne(assets.status, 'deleted')))
        .limit(1);
      if (!asset) throw new NotFoundException('자산을 찾을 수 없습니다.');
      if (access.role === 'member' && asset.ownerMemberId !== access.memberId) throw new ForbiddenException('본인 자산만 관리할 수 있습니다.');
      if (access.role === 'member' && input.ownerMemberId !== access.memberId) throw new ForbiddenException('본인 명의 자산만 관리할 수 있습니다.');
      if (BigInt(input.version) !== asset.version) throw new ConflictException('자산이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
      if (input.subtype !== asset.subtype) throw new BadRequestException('자산 유형은 변경할 수 없습니다.');
      if (
        input.kind !== asset.kind &&
        !(asset.subtype === 'bank_account' && ['cash_account', 'savings_investment'].includes(asset.kind) && ['cash_account', 'savings_investment'].includes(input.kind))
      ) {
        throw new BadRequestException('이 자산은 선택한 구분으로 변경할 수 없습니다.');
      }
      const nameCipher = this.crypto.encrypt(key, input.name, `ledger:${ledgerId}:assets:${assetId}:name:${nameVersion}`, nameVersion);
      const institutionCipher = input.institution ? this.crypto.encrypt(key, input.institution, `ledger:${ledgerId}:assets:${assetId}:institution:${nameVersion}`, nameVersion) : null;
      const noteCipher = input.memo ? this.crypto.encrypt(key, input.memo, `ledger:${ledgerId}:assets:${assetId}:note:${nameVersion}`, nameVersion) : null;
      const now = new Date();
      const auditId = randomUUID();
      const auditAad = (field: string) => `ledger:${ledgerId}:audit_events:${auditId}:${field}:${nameVersion}`;
      const before = {
        name: this.crypto.decrypt(key, asset.nameCipher, `ledger:${ledgerId}:assets:${assetId}:name:${nameVersion}`),
        institution: asset.institutionCipher ? this.crypto.decrypt(key, asset.institutionCipher, `ledger:${ledgerId}:assets:${assetId}:institution:${nameVersion}`) : '',
        ownerMemberId: asset.ownerMemberId,
        kind: asset.kind,
        inactive: asset.status === 'inactive',
        memo: asset.noteCipher ? this.crypto.decrypt(key, asset.noteCipher, `ledger:${ledgerId}:assets:${assetId}:note:${nameVersion}`) : ''
      };
      await this.db.orm.transaction(async (tx) => {
        const [updated] = await tx
          .update(assets)
          .set({
            nameCipher,
            institutionCipher,
            noteCipher,
            ownerMemberId: input.ownerMemberId,
            kind: input.kind,
            status: input.inactive ? 'inactive' : 'active',
            updatedAt: now,
            version: asset.version + BigInt(1)
          })
          .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, assetId), eq(assets.version, asset.version)))
          .returning({ id: assets.id });
        if (!updated) throw new ConflictException('자산이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: access.memberId,
          entityType: 'asset',
          entityId: assetId,
          action: 'settings_updated',
          beforeCipher: this.crypto.encrypt(key, JSON.stringify(before), auditAad('before'), nameVersion),
          afterCipher: this.crypto.encrypt(key, JSON.stringify(input), auditAad('after'), nameVersion),
          occurredAt: now,
          actorKind: 'member'
        });
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async createAsset(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: NewAsset, secret: string) {
    const { row: access, key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      if (access.role === 'member' && input.ownerMemberId !== access.memberId) throw new ForbiddenException('본인 명의 자산만 추가할 수 있습니다.');
      const [owner] = await this.db.orm
        .select({ id: ledgerMembers.id })
        .from(ledgerMembers)
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, input.ownerMemberId), isNull(ledgerMembers.hiddenAt)))
        .limit(1);
      if (!owner) throw new NotFoundException('자산 소유자를 찾을 수 없습니다.');
      const id = randomUUID();
      const now = new Date();
      const initialBalance = input.balance ?? '0';
      const enc = (field: string, value: string) => this.crypto.encrypt(key, value, `ledger:${ledgerId}:assets:${id}:${field}:${nameVersion}`, nameVersion);
      await this.db.orm.transaction(async (tx) => {
        await tx.insert(assets).values({
          id,
          ledgerId,
          ownerMemberId: input.ownerMemberId,
          createdBy: access.memberId,
          kind: input.kind,
          subtype: input.subtype,
          nameCipher: enc('name', input.name),
          institutionCipher: input.institution ? enc('institution', input.institution) : null,
          noteCipher: input.memo ? enc('note', input.memo) : null,
          balanceCipher: enc('balance', initialBalance),
          currency: input.currency,
          status: 'active',
          version: BigInt(1),
          createdAt: now,
          updatedAt: now
        });
        const eventId = randomUUID();
        await tx.insert(assetEvents).values({
          id: eventId,
          ledgerId,
          assetId: id,
          kind: 'initial',
          valueKind: 'balance',
          effectRole: 'single',
          afterCipher: this.crypto.encrypt(key, initialBalance, `ledger:${ledgerId}:asset_events:${eventId}:after:${nameVersion}`, nameVersion),
          actorMemberId: access.memberId,
          occurredAt: now
        });
      });
      return { ok: true, id };
    } finally {
      key.fill(0);
    }
  }

  async updateCard(auth: AuthenticatedRequest['authenticated'], ledgerId: string, cardId: string, input: EditableCard, secret: string) {
    const { row: access, key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      const [card] = await this.db.orm
        .select()
        .from(cards)
        .where(and(eq(cards.ledgerId, ledgerId), eq(cards.id, cardId), ne(cards.status, 'deleted')))
        .limit(1);
      if (!card) throw new NotFoundException('카드를 찾을 수 없습니다.');
      if (access.role === 'member' && card.ownerMemberId !== access.memberId) throw new ForbiddenException('본인 카드만 관리할 수 있습니다.');
      if (access.role === 'member' && input.ownerMemberId !== access.memberId) throw new ForbiddenException('본인 명의 카드만 관리할 수 있습니다.');
      if (BigInt(input.version) !== card.version) throw new ConflictException('카드가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
      const [paymentAsset] = await this.db.orm
        .select({ id: assets.id })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, input.paymentAssetId), eq(assets.status, 'active')))
        .limit(1);
      const [fundingAsset] = await this.db.orm
        .select({ id: assets.id })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, input.fundingAssetId), eq(assets.status, 'active')))
        .limit(1);
      if (!paymentAsset || !fundingAsset) throw new NotFoundException('연결할 자산을 찾을 수 없습니다.');
      const enc = (value: string, field: string) => this.crypto.encrypt(key, value, `ledger:${ledgerId}:cards:${cardId}:${field}:${nameVersion}`, nameVersion);
      const now = new Date();
      const auditId = randomUUID();
      const auditAad = (field: string) => `ledger:${ledgerId}:audit_events:${auditId}:${field}:${nameVersion}`;
      const before = {
        name: this.crypto.decrypt(key, card.displayNameCipher, `ledger:${ledgerId}:cards:${cardId}:display_name:${nameVersion}`),
        issuer: this.crypto.decrypt(key, card.issuerCipher, `ledger:${ledgerId}:cards:${cardId}:issuer:${nameVersion}`),
        lastFour: this.crypto.decrypt(key, card.lastFourCipher, `ledger:${ledgerId}:cards:${cardId}:last_four:${nameVersion}`),
        ownerMemberId: card.ownerMemberId,
        paymentAssetId: card.paymentAssetId,
        fundingAssetId: card.fundingAssetId,
        paymentDay: card.paymentDay,
        status: card.status
      };
      await this.db.orm.transaction(async (tx) => {
        const [updated] = await tx
          .update(cards)
          .set({
            displayNameCipher: enc(input.name, 'display_name'),
            issuerCipher: enc(input.issuer, 'issuer'),
            lastFourCipher: enc(input.lastFour, 'last_four'),
            ownerMemberId: input.ownerMemberId,
            paymentAssetId: input.paymentAssetId,
            fundingAssetId: input.fundingAssetId,
            paymentDay: input.paymentDay,
            status: input.status,
            updatedAt: now,
            version: card.version + BigInt(1)
          })
          .where(and(eq(cards.ledgerId, ledgerId), eq(cards.id, cardId), eq(cards.version, card.version)))
          .returning({ id: cards.id });
        if (!updated) throw new ConflictException('카드가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: access.memberId,
          entityType: 'card',
          entityId: cardId,
          action: 'settings_updated',
          beforeCipher: this.crypto.encrypt(key, JSON.stringify(before), auditAad('before'), nameVersion),
          afterCipher: this.crypto.encrypt(key, JSON.stringify(input), auditAad('after'), nameVersion),
          occurredAt: now,
          actorKind: 'member'
        });
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async updateCategory(auth: AuthenticatedRequest['authenticated'], ledgerId: string, categoryId: string, input: EditableCategory, secret: string) {
    const { row: access, key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 분류와 예산을 수정할 수 있습니다.');
      const [category] = await this.db.orm
        .select()
        .from(categories)
        .where(and(eq(categories.ledgerId, ledgerId), eq(categories.id, categoryId)))
        .limit(1);
      if (!category) throw new NotFoundException('분류를 찾을 수 없습니다.');
      const budgetCipher = this.crypto.encrypt(key, input.defaultBudget, `ledger:${ledgerId}:categories:${categoryId}:default_budget:${nameVersion}`, nameVersion);
      const now = new Date();
      const effectiveMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
      await this.db.orm.transaction(async (tx) => {
        await tx
          .update(categories)
          .set({ name: input.name, categoryType: input.type, sortOrder: input.order, status: input.status, defaultBudgetCipher: budgetCipher, updatedAt: now })
          .where(and(eq(categories.ledgerId, ledgerId), eq(categories.id, categoryId)));
        const previous = await tx
          .select({ revision: categoryBudgetRevisions.revision })
          .from(categoryBudgetRevisions)
          .where(and(eq(categoryBudgetRevisions.ledgerId, ledgerId), eq(categoryBudgetRevisions.categoryId, categoryId), eq(categoryBudgetRevisions.effectiveMonth, effectiveMonth)))
          .orderBy(desc(categoryBudgetRevisions.revision))
          .limit(1);
        await tx.insert(categoryBudgetRevisions).values({
          id: randomUUID(),
          ledgerId,
          categoryId,
          effectiveMonth,
          status: input.status,
          defaultBudgetCipher: budgetCipher,
          createdAt: now,
          revision: (previous[0]?.revision ?? BigInt(0)) + BigInt(1)
        });
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async createCategory(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: NewCategory, secret: string) {
    const { row: access, key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 분류를 추가할 수 있습니다.');
      const id = randomUUID();
      const now = new Date();
      const effectiveMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
      const defaultBudgetCipher = this.crypto.encrypt(key, input.defaultBudget, `ledger:${ledgerId}:categories:${id}:default_budget:${nameVersion}`, nameVersion);
      await this.db.orm.transaction(async (tx) => {
        const current = await tx.select({ sortOrder: categories.sortOrder }).from(categories).where(eq(categories.ledgerId, ledgerId));
        const order = current.reduce((maximum, item) => Math.max(maximum, item.sortOrder), -1) + 1;
        await tx.insert(categories).values({ id, ledgerId, name: input.name, categoryType: input.type, sortOrder: order, status: 'active', defaultBudgetCipher, createdAt: now, updatedAt: now });
        await tx.insert(categoryBudgetRevisions).values({
          id: randomUUID(),
          ledgerId,
          categoryId: id,
          effectiveMonth,
          status: 'active',
          defaultBudgetCipher,
          createdAt: now,
          revision: BigInt(1)
        });
      });
      return { ok: true, id };
    } finally {
      key.fill(0);
    }
  }

  async updateRecurringRule(auth: AuthenticatedRequest['authenticated'], ledgerId: string, ruleId: string, input: EditableRule, secret: string) {
    const { key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      const [rule] = await this.db.orm
        .select()
        .from(recurringRules)
        .where(and(eq(recurringRules.ledgerId, ledgerId), eq(recurringRules.id, ruleId), ne(recurringRules.status, 'deleted')))
        .limit(1);
      if (!rule) throw new NotFoundException('고정 거래를 찾을 수 없습니다.');
      if (BigInt(input.version) !== rule.version) throw new ConflictException('고정 거래가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
      const enc = (value: string | null, field: string) =>
        value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:recurring_rules:${ruleId}:${field}:${nameVersion}`, nameVersion);
      const now = new Date();
      const effectiveMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
      const revisionId = randomUUID();
      const snapshot = { ...input, version: (rule.version + BigInt(1)).toString() };
      const snapshotCipher = this.crypto.encrypt(key, JSON.stringify(snapshot), `ledger:${ledgerId}:recurring_rule_revisions:${revisionId}:snapshot:${nameVersion}`, nameVersion);
      await this.db.orm.transaction(async (tx) => {
        const [updated] = await tx
          .update(recurringRules)
          .set({
            titleCipher: enc(input.title, 'title')!,
            payerCipher: enc(input.payer, 'payer'),
            amountCipher: enc(input.amount, 'amount'),
            ownerMemberId: input.ownerMemberId,
            userMemberId: input.personId,
            cardId: input.cardId,
            assetId: input.assetId,
            categoryId: input.categoryId,
            startMonth: `${input.startMonth.slice(0, 7)}-01`,
            dayOfMonth: input.day,
            monthOffset: input.monthOffset,
            status: input.status,
            updatedAt: now,
            version: rule.version + BigInt(1)
          })
          .where(and(eq(recurringRules.ledgerId, ledgerId), eq(recurringRules.id, ruleId), eq(recurringRules.version, rule.version)))
          .returning({ id: recurringRules.id });
        if (!updated) throw new ConflictException('고정 거래가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
        const previous = await tx
          .select({ revision: recurringRuleRevisions.revision })
          .from(recurringRuleRevisions)
          .where(and(eq(recurringRuleRevisions.ledgerId, ledgerId), eq(recurringRuleRevisions.ruleId, ruleId), eq(recurringRuleRevisions.effectiveMonth, effectiveMonth)))
          .orderBy(desc(recurringRuleRevisions.revision))
          .limit(1);
        await tx.insert(recurringRuleRevisions).values({
          id: revisionId,
          ledgerId,
          ruleId,
          effectiveMonth,
          status: input.status,
          snapshotCipher,
          createdAt: now,
          revision: (previous[0]?.revision ?? BigInt(0)) + BigInt(1)
        });
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async createRecurringRule(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: NewRule, secret: string) {
    const { key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      const [owner] = await this.db.orm
        .select({ id: ledgerMembers.id })
        .from(ledgerMembers)
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, input.ownerMemberId), isNull(ledgerMembers.hiddenAt)))
        .limit(1);
      if (!owner) throw new NotFoundException('소유자를 찾을 수 없습니다.');
      if (input.kind === 'income' && !input.incomeType) throw new ConflictException('고정 수입 유형을 선택해 주세요.');
      const id = randomUUID();
      const revisionId = randomUUID();
      const now = new Date();
      const enc = (field: string, value: string | null) => (value === null ? null : this.crypto.encrypt(key, value, `ledger:${ledgerId}:recurring_rules:${id}:${field}:${nameVersion}`, nameVersion));
      const snapshot = { ...input, status: 'active', version: '1' };
      const effectiveMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
      await this.db.orm.transaction(async (tx) => {
        await tx.insert(recurringRules).values({
          id,
          ledgerId,
          kind: input.kind,
          ownerMemberId: input.ownerMemberId,
          userMemberId: input.personId,
          cardId: input.cardId,
          assetId: input.assetId,
          categoryId: input.categoryId,
          startMonth: `${input.startMonth.slice(0, 7)}-01`,
          dayOfMonth: input.day,
          monthOffset: input.monthOffset,
          titleCipher: enc('title', input.title)!,
          payerCipher: enc('payer', input.payer),
          amountCipher: enc('amount', input.amount),
          status: 'active',
          version: BigInt(1),
          createdAt: now,
          updatedAt: now,
          incomeType: input.kind === 'income' ? input.incomeType : null,
          incomeDetailsCipher: null
        });
        await tx.insert(recurringRuleRevisions).values({
          id: revisionId,
          ledgerId,
          ruleId: id,
          effectiveMonth,
          status: 'active',
          snapshotCipher: this.crypto.encrypt(key, JSON.stringify(snapshot), `ledger:${ledgerId}:recurring_rule_revisions:${revisionId}:snapshot:${nameVersion}`, nameVersion),
          createdAt: now,
          revision: BigInt(1)
        });
      });
      return { ok: true, id };
    } finally {
      key.fill(0);
    }
  }

  async inviteMember(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: InviteLedgerMember, secret: string) {
    const { row: access, key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 구성원을 초대할 수 있습니다.');
      const memberId = input.personId ?? randomUUID();
      const invitationId = randomUUID();
      const token = createHmac('sha256', key).update(`invite:v2:${ledgerId}:${memberId}:${invitationId}`).digest('base64url');
      const enc = (table: string, id: string, field: string, value: string) => this.crypto.encrypt(key, value, `ledger:${ledgerId}:${table}:${id}:${field}:${nameVersion}`, nameVersion);
      await this.db.orm.transaction(async (tx) => {
        await tx.select({ id: ledgers.id }).from(ledgers).where(eq(ledgers.id, ledgerId)).for('update');
        const [subscription] = await tx.select().from(ledgerSubscriptions).where(eq(ledgerSubscriptions.ledgerId, ledgerId));
        const limit = subscription?.plan === 'plus' ? 5 : subscription?.plan === 'basic' ? 2 : 1;
        const participants = await tx
          .select({ id: ledgerMembers.id })
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.status, 'active')));
        const pending = await tx
          .selectDistinct({ memberId: ledgerInvitations.memberId })
          .from(ledgerInvitations)
          .where(and(eq(ledgerInvitations.ledgerId, ledgerId), eq(ledgerInvitations.status, 'pending'), or(isNull(ledgerInvitations.expiresAt), gte(ledgerInvitations.expiresAt, new Date()))));
        if (participants.length + pending.length >= limit) throw new ConflictException('현재 플랜의 참여 정원에 도달했어요. 플랜을 확인해 주세요.');
        if (input.personId) {
          const [member] = await tx
            .select()
            .from(ledgerMembers)
            .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, input.personId), eq(ledgerMembers.status, 'inactive'), isNull(ledgerMembers.hiddenAt)))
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
          await tx.insert(ledgerMembers).values({ id: memberId, ledgerId, displayNameCipher: enc('ledger_members', memberId, 'display_name', input.name), role: null, status: 'inactive' });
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
    const { row: access, key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 미참여 구성원을 관리할 수 있습니다.');
      const id = randomUUID();
      const displayNameCipher = this.crypto.encrypt(key, name, `ledger:${ledgerId}:ledger_members:${id}:display_name:${nameVersion}`, nameVersion);
      await this.db.orm.insert(ledgerMembers).values({ id, ledgerId, displayNameCipher, status: 'inactive', role: null });
      return { ok: true, id };
    } finally {
      key.fill(0);
    }
  }

  async updateOutsider(auth: AuthenticatedRequest['authenticated'], ledgerId: string, personId: string, name: string, secret: string) {
    const { row: access, key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 미참여 구성원을 관리할 수 있습니다.');
      const displayNameCipher = this.crypto.encrypt(key, name, `ledger:${ledgerId}:ledger_members:${personId}:display_name:${nameVersion}`, nameVersion);
      const [updated] = await this.db.orm
        .update(ledgerMembers)
        .set({ displayNameCipher, updatedAt: new Date() })
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, personId), eq(ledgerMembers.status, 'inactive'), isNull(ledgerMembers.hiddenAt)))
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
    const { row: access, key, nameVersion } = await this.access(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 미참여 구성원의 세무 설정을 관리할 수 있습니다.');
      const taxProfileCipher = this.crypto.encrypt(key, JSON.stringify(profile), `ledger:${ledgerId}:ledger_members:${personId}:tax_profile:${nameVersion}`, nameVersion);
      const [updated] = await this.db.orm
        .update(ledgerMembers)
        .set({ taxProfileCipher, updatedAt: new Date() })
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, personId), eq(ledgerMembers.status, 'inactive'), isNull(ledgerMembers.hiddenAt)))
        .returning({ id: ledgerMembers.id });
      if (!updated) throw new NotFoundException('미참여 구성원을 찾을 수 없습니다.');
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async removeOutsider(auth: AuthenticatedRequest['authenticated'], ledgerId: string, personId: string, secret: string) {
    const { row: access, key } = await this.access(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 미참여 구성원을 관리할 수 있습니다.');
      await this.db.orm.transaction(async (tx) => {
        await tx.select({ id: ledgers.id }).from(ledgers).where(eq(ledgers.id, ledgerId)).for('update');
        const [member] = await tx
          .select({ id: ledgerMembers.id })
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, personId), eq(ledgerMembers.status, 'inactive'), isNull(ledgerMembers.hiddenAt)))
          .for('update');
        if (!member) throw new NotFoundException('미참여 구성원을 찾을 수 없습니다.');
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
        await tx.update(ledgerMembers).set({ hiddenAt: new Date(), updatedAt: new Date() }).where(eq(ledgerMembers.id, personId));
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async updateMemberRole(auth: AuthenticatedRequest['authenticated'], ledgerId: string, targetMemberId: string, role: 'owner' | 'admin' | 'member', secret: string) {
    const { row: access, key } = await this.access(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 역할을 변경할 수 있습니다.');
      const [target] = await this.db.orm
        .select({ id: ledgerMembers.id, role: ledgerMembers.role, status: ledgerMembers.status })
        .from(ledgerMembers)
        .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, targetMemberId)))
        .limit(1);
      if (!target) throw new NotFoundException('구성원을 찾을 수 없습니다.');
      if (target.status === 'inactive') {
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
      if (role === 'owner' && (access.role !== 'owner' || target.status !== 'active')) throw new ForbiddenException('소유권은 소유자가 참여 중인 구성원에게 이전할 수 있습니다.');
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

  async removeMember(auth: AuthenticatedRequest['authenticated'], ledgerId: string, targetMemberId: string, secret: string) {
    const { row: access, key } = await this.access(auth, ledgerId, secret);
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
        if (target.status === 'active')
          await tx.update(ledgerMembers).set({ status: 'inactive', userId: null, role: null, leftAt: new Date(), updatedAt: new Date() }).where(eq(ledgerMembers.id, targetMemberId));
        await tx
          .update(ledgerInvitations)
          .set({ status: 'revoked', emailCipher: null, tokenHash: null, processedAt: new Date() })
          .where(and(eq(ledgerInvitations.ledgerId, ledgerId), eq(ledgerInvitations.memberId, targetMemberId), inArray(ledgerInvitations.status, ['pending', 'expired'])));
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }
}
