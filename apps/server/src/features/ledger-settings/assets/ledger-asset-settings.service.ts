import { randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, ne, or } from 'drizzle-orm';

import { CryptoService } from '../../../infra/crypto/crypto.service';
import { DatabaseService } from '../../../infra/database/database.service';
import { assetEvents, assets, auditEvents, cards, ledgerMembers, marketPrices, recurringRules } from '../../../infra/database/schema';
import type { AuthenticatedRequest } from '../../auth/session.guard';
import { LedgerAccessService } from '../access/ledger-access.service';

import type { EditableAssetInput, EditableCardInput, NewAssetInput, ReorderAssetsInput, ReorderCardsInput } from './ledger-assets.dto';

@Injectable()
export class LedgerAssetSettingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly access: LedgerAccessService
  ) {}

  async getExchangeRate(auth: AuthenticatedRequest['authenticated'], ledgerId: string, currency: string, secret: string) {
    const { key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const [rate] = await this.db.orm
        .select()
        .from(marketPrices)
        .where(and(eq(marketPrices.priceKind, 'exchange_rate'), eq(marketPrices.quoteCurrency, 'KRW'), inArray(marketPrices.baseUnit, [currency, `${currency}(100)`])))
        .orderBy(desc(marketPrices.quotedAt), desc(marketPrices.fetchedAt), desc(marketPrices.id))
        .limit(1);
      if (!rate) throw new NotFoundException('해당 통화의 환율을 찾을 수 없습니다.');
      return {
        currency,
        baseUnit: rate.baseUnit,
        price: rate.price,
        provider: rate.provider,
        priceType: rate.priceType,
        quotedAt: rate.quotedAt.toISOString(),
        fetchedAt: rate.fetchedAt.toISOString()
      };
    } finally {
      key.fill(0);
    }
  }

  async getGoldPrice(auth: AuthenticatedRequest['authenticated'], ledgerId: string, secret: string) {
    const { key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const [price] = await this.db.orm
        .select()
        .from(marketPrices)
        .where(and(eq(marketPrices.priceKind, 'gold'), eq(marketPrices.quoteCurrency, 'KRW'), eq(marketPrices.baseUnit, 'g')))
        .orderBy(desc(marketPrices.quotedAt), desc(marketPrices.fetchedAt), desc(marketPrices.id))
        .limit(1);
      if (!price) throw new NotFoundException('금 시세를 찾을 수 없습니다.');
      return { baseUnit: price.baseUnit, price: price.price, provider: price.provider, priceType: price.priceType, quotedAt: price.quotedAt.toISOString(), fetchedAt: price.fetchedAt.toISOString() };
    } finally {
      key.fill(0);
    }
  }

  async updateAsset(auth: AuthenticatedRequest['authenticated'], ledgerId: string, assetId: string, input: EditableAssetInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const [asset] = await this.db.orm
        .select()
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, assetId), ne(assets.status, 'deleted')))
        .limit(1);
      if (!asset) throw new NotFoundException('자산을 찾을 수 없습니다.');
      if (access.role === 'member' && asset.ownerMemberId !== access.memberId) throw new ForbiddenException('본인 자산만 관리할 수 있습니다.');
      if (access.role === 'member' && input.ownerMemberId !== access.memberId) throw new ForbiddenException('본인 명의 자산만 관리할 수 있습니다.');
      if (input.ownerMemberId !== asset.ownerMemberId) {
        const [owner] = await this.db.orm
          .select({ id: ledgerMembers.id })
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, input.ownerMemberId), isNull(ledgerMembers.hiddenAt)))
          .limit(1);
        if (!owner) throw new NotFoundException('자산 소유자를 찾을 수 없습니다.');
      }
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
      const nextVersion = asset.version + BigInt(1);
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
            version: nextVersion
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
      return { ok: true, version: nextVersion.toString() };
    } finally {
      key.fill(0);
    }
  }

  async createAsset(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: NewAssetInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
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
        const existingOrders = await tx
          .select({ sortOrder: assets.sortOrder })
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted')));
        const nextSortOrder = existingOrders.reduce((max, item) => Math.max(max, item.sortOrder), -1) + 1;
        const quantity = input.quantity;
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
          balanceCipher: quantity === undefined ? enc('balance', initialBalance) : null,
          quantityCipher: quantity === undefined ? null : enc('quantity', quantity),
          quantityUnit: quantity === undefined ? null : (input.quantityUnit ?? input.currency),
          valuationMode: quantity === undefined ? 'manual' : 'market',
          currency: input.currency,
          status: 'active',
          sortOrder: nextSortOrder,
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
          valueKind: quantity === undefined ? 'balance' : 'quantity',
          effectRole: 'single',
          afterCipher: this.crypto.encrypt(key, quantity ?? initialBalance, `ledger:${ledgerId}:asset_events:${eventId}:after:${nameVersion}`, nameVersion),
          actorMemberId: access.memberId,
          occurredAt: now
        });
      });
      return { ok: true, id };
    } finally {
      key.fill(0);
    }
  }

  async updateCard(auth: AuthenticatedRequest['authenticated'], ledgerId: string, cardId: string, input: EditableCardInput, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const [card] = await this.db.orm
        .select()
        .from(cards)
        .where(and(eq(cards.ledgerId, ledgerId), eq(cards.id, cardId), ne(cards.status, 'deleted')))
        .limit(1);
      if (!card) throw new NotFoundException('카드를 찾을 수 없습니다.');
      if (access.role === 'member' && card.ownerMemberId !== access.memberId) throw new ForbiddenException('본인 카드만 관리할 수 있습니다.');
      const nextOwnerMemberId = input.ownerMemberId ?? card.ownerMemberId;
      if (access.role === 'member' && nextOwnerMemberId !== access.memberId) throw new ForbiddenException('본인 명의 카드만 관리할 수 있습니다.');
      if (nextOwnerMemberId !== card.ownerMemberId) {
        const [owner] = await this.db.orm
          .select({ id: ledgerMembers.id })
          .from(ledgerMembers)
          .where(and(eq(ledgerMembers.ledgerId, ledgerId), eq(ledgerMembers.id, nextOwnerMemberId), isNull(ledgerMembers.hiddenAt)))
          .limit(1);
        if (!owner) throw new NotFoundException('카드 소유자를 찾을 수 없습니다.');
      }
      if (BigInt(input.version) !== card.version) throw new ConflictException('카드가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
      const nextStatus = input.inactive === undefined ? card.status : input.inactive ? 'inactive' : 'active';
      const assetStatusFilter = nextStatus === 'inactive' ? ne(assets.status, 'deleted') : eq(assets.status, 'active');
      const [paymentAsset] = await this.db.orm
        .select({ id: assets.id })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, input.paymentAssetId), assetStatusFilter))
        .limit(1);
      const [fundingAsset] = await this.db.orm
        .select({ id: assets.id })
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, input.fundingAssetId), assetStatusFilter))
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
            lastFourCipher: enc(input.lastFour, 'last_four'),
            ownerMemberId: nextOwnerMemberId,
            paymentAssetId: input.paymentAssetId,
            fundingAssetId: input.fundingAssetId,
            paymentDay: input.paymentDay,
            status: nextStatus,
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

  async deleteAsset(auth: AuthenticatedRequest['authenticated'], ledgerId: string, assetId: string, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const [asset] = await this.db.orm
        .select()
        .from(assets)
        .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, assetId), ne(assets.status, 'deleted')))
        .limit(1);
      if (!asset) throw new NotFoundException('자산을 찾을 수 없습니다.');
      if (access.role === 'member' && asset.ownerMemberId !== access.memberId) throw new ForbiddenException('본인 자산만 관리할 수 있습니다.');
      if (asset.status !== 'inactive') throw new BadRequestException('사용 중지된 자산만 삭제할 수 있습니다.');

      const [linkedCard] = await this.db.orm
        .select({ id: cards.id })
        .from(cards)
        .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted'), or(eq(cards.paymentAssetId, assetId), eq(cards.fundingAssetId, assetId))))
        .limit(1);
      if (linkedCard) throw new BadRequestException('연결된 카드가 있어 자산을 삭제할 수 없습니다.');

      const [linkedRule] = await this.db.orm
        .select({ id: recurringRules.id })
        .from(recurringRules)
        .where(and(eq(recurringRules.ledgerId, ledgerId), ne(recurringRules.status, 'deleted'), eq(recurringRules.assetId, assetId)))
        .limit(1);
      if (linkedRule) throw new BadRequestException('연결된 고정 거래가 있어 자산을 삭제할 수 없습니다.');

      const now = new Date();
      const auditId = randomUUID();
      const auditAad = (field: string) => `ledger:${ledgerId}:audit_events:${auditId}:${field}:${nameVersion}`;
      const before = {
        name: this.crypto.decrypt(key, asset.nameCipher, `ledger:${ledgerId}:assets:${assetId}:name:${nameVersion}`),
        ownerMemberId: asset.ownerMemberId,
        kind: asset.kind,
        status: asset.status
      };
      await this.db.orm.transaction(async (tx) => {
        const [updated] = await tx
          .update(assets)
          .set({ status: 'deleted', updatedAt: now, version: asset.version + BigInt(1) })
          .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, assetId), eq(assets.version, asset.version)))
          .returning({ id: assets.id });
        if (!updated) throw new ConflictException('자산이 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: access.memberId,
          entityType: 'asset',
          entityId: assetId,
          action: 'deleted',
          beforeCipher: this.crypto.encrypt(key, JSON.stringify(before), auditAad('before'), nameVersion),
          afterCipher: this.crypto.encrypt(key, JSON.stringify({ status: 'deleted' }), auditAad('after'), nameVersion),
          occurredAt: now,
          actorKind: 'member'
        });
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  async deleteCard(auth: AuthenticatedRequest['authenticated'], ledgerId: string, cardId: string, secret: string) {
    const { row: access, key, nameVersion } = await this.access.resolve(auth, ledgerId, secret);
    try {
      const [card] = await this.db.orm
        .select()
        .from(cards)
        .where(and(eq(cards.ledgerId, ledgerId), eq(cards.id, cardId), ne(cards.status, 'deleted')))
        .limit(1);
      if (!card) throw new NotFoundException('카드를 찾을 수 없습니다.');
      if (access.role === 'member' && card.ownerMemberId !== access.memberId) throw new ForbiddenException('본인 카드만 관리할 수 있습니다.');
      if (card.status !== 'inactive') throw new BadRequestException('사용 중지된 카드만 삭제할 수 있습니다.');

      const now = new Date();
      const auditId = randomUUID();
      const auditAad = (field: string) => `ledger:${ledgerId}:audit_events:${auditId}:${field}:${nameVersion}`;
      const before = {
        name: this.crypto.decrypt(key, card.displayNameCipher, `ledger:${ledgerId}:cards:${cardId}:display_name:${nameVersion}`),
        ownerMemberId: card.ownerMemberId,
        status: card.status
      };
      await this.db.orm.transaction(async (tx) => {
        const [updated] = await tx
          .update(cards)
          .set({ status: 'deleted', updatedAt: now, version: card.version + BigInt(1) })
          .where(and(eq(cards.ledgerId, ledgerId), eq(cards.id, cardId), eq(cards.version, card.version)))
          .returning({ id: cards.id });
        if (!updated) throw new ConflictException('카드가 다른 곳에서 변경되었어요. 새로고침 후 다시 시도해 주세요.');
        await tx.insert(auditEvents).values({
          id: auditId,
          ledgerId,
          actorMemberId: access.memberId,
          entityType: 'card',
          entityId: cardId,
          action: 'deleted',
          beforeCipher: this.crypto.encrypt(key, JSON.stringify(before), auditAad('before'), nameVersion),
          afterCipher: this.crypto.encrypt(key, JSON.stringify({ status: 'deleted' }), auditAad('after'), nameVersion),
          occurredAt: now,
          actorKind: 'member'
        });
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  /** 가계부 자산의 표시 순서를 일괄 변경합니다. */
  async reorderAssets(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: ReorderAssetsInput, secret: string) {
    const { row: access, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 자산 순서를 변경할 수 있습니다.');
      const now = new Date();
      await this.db.orm.transaction(async (tx) => {
        const allAssets = await tx
          .select({ id: assets.id })
          .from(assets)
          .where(and(eq(assets.ledgerId, ledgerId), ne(assets.status, 'deleted')))
          .orderBy(asc(assets.sortOrder), asc(assets.createdAt));
        const existingIds = new Set(allAssets.map((item) => item.id));
        const orderedIds = input.assetIds.filter((id) => existingIds.has(id));
        const seen = new Set(orderedIds);
        for (const item of allAssets) {
          if (!seen.has(item.id)) orderedIds.push(item.id);
        }
        for (let index = 0; index < orderedIds.length; index += 1) {
          await tx
            .update(assets)
            .set({ sortOrder: index, updatedAt: now })
            .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, orderedIds[index]!)));
        }
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }

  /** 가계부 카드의 표시 순서를 일괄 변경합니다. */
  async reorderCards(auth: AuthenticatedRequest['authenticated'], ledgerId: string, input: ReorderCardsInput, secret: string) {
    const { row: access, key } = await this.access.resolve(auth, ledgerId, secret);
    try {
      if (access.role === 'member') throw new ForbiddenException('소유자 또는 관리자만 카드 순서를 변경할 수 있습니다.');
      const now = new Date();
      await this.db.orm.transaction(async (tx) => {
        const allCards = await tx
          .select({ id: cards.id })
          .from(cards)
          .where(and(eq(cards.ledgerId, ledgerId), ne(cards.status, 'deleted')))
          .orderBy(asc(cards.sortOrder), asc(cards.createdAt));
        const existingIds = new Set(allCards.map((item) => item.id));
        const orderedIds = input.cardIds.filter((id) => existingIds.has(id));
        const seen = new Set(orderedIds);
        for (const item of allCards) {
          if (!seen.has(item.id)) orderedIds.push(item.id);
        }
        for (let index = 0; index < orderedIds.length; index += 1) {
          await tx
            .update(cards)
            .set({ sortOrder: index, updatedAt: now })
            .where(and(eq(cards.ledgerId, ledgerId), eq(cards.id, orderedIds[index]!)));
        }
      });
      return { ok: true };
    } finally {
      key.fill(0);
    }
  }
}
