import { createHmac, randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException } from '@nestjs/common';
import { and, eq, ne, or } from 'drizzle-orm';

import type { CryptoService } from '../crypto/crypto.service';

import { aggregateBalanceReflections } from './balance-reflections';
import type { DatabaseService } from './database.service';
import { assetEvents, assets, operations } from './schema';

type DbTransaction = Parameters<Parameters<DatabaseService['orm']['transaction']>[0]>[0];

export type LedgerBalanceReflectionItem = {
  accountId: string;
  delta: string;
  accountVersion: string;
};

export type LedgerAdjustedAccount = {
  id: string;
  balance: string;
  version: string;
};

/** 멱등성·감사 추적용 operations 레코드를 생성한다. */
export async function createLedgerOperation(
  tx: DbTransaction,
  key: Buffer,
  ledgerId: string,
  actorMemberId: string,
  operationType: string,
  payload: unknown,
  now: Date
): Promise<string> {
  const operationId = randomUUID();
  const requestHash = createHmac('sha256', key).update(JSON.stringify(payload)).digest();
  await tx.insert(operations).values({
    id: operationId,
    ledgerId,
    actorMemberId,
    operationType,
    idempotencyKey: randomUUID(),
    requestHash,
    requestHashKeyVersion: 1,
    createdAt: now,
    completedAt: now,
    resultExpiresAt: new Date(now.getTime() + 7 * 86400000)
  });
  return operationId;
}

/** 잔액 반영 목록을 계좌별로 합산해 낙관적 락 검증 후 잔액·자산 이벤트를 기록한다. */
export async function applyLedgerBalanceReflections(
  tx: DbTransaction,
  crypto: Pick<CryptoService, 'encrypt' | 'decrypt'>,
  params: {
    key: Buffer;
    nameVersion: number;
    ledgerId: string;
    actorMemberId: string;
    reflections: readonly LedgerBalanceReflectionItem[];
    operationId: string | null;
    eventKind: string;
    allowedSubtypes: ReadonlySet<string>;
    allowOwnPrivate: boolean;
    staleUpdateMessage: string;
    now: Date;
  }
): Promise<LedgerAdjustedAccount[]> {
  const { key, nameVersion, ledgerId, actorMemberId, reflections, operationId, eventKind, allowedSubtypes, allowOwnPrivate, staleUpdateMessage, now } = params;
  if (!reflections.length || !operationId) return [];

  const adjusted: LedgerAdjustedAccount[] = [];
  for (const { accountId, accountVersion, netDelta } of aggregateBalanceReflections(reflections)) {
    const [asset] = await tx
      .select()
      .from(assets)
      .where(
        and(
          eq(assets.ledgerId, ledgerId),
          eq(assets.id, accountId),
          ne(assets.status, 'deleted'),
          allowOwnPrivate ? or(eq(assets.isPrivate, false), eq(assets.ownerMemberId, actorMemberId)) : eq(assets.isPrivate, false)
        )
      )
      .limit(1);

    if (!asset || !allowedSubtypes.has(asset.subtype) || asset.valuationMode !== 'manual') {
      throw new BadRequestException('선택한 계좌의 잔액을 반영할 수 없습니다.');
    }
    if (accountVersion !== asset.version) {
      throw new ConflictException('계좌 잔액이 다른 곳에서 변경되었어요. 다시 불러온 뒤 확인해 주세요.');
    }

    const previousBalance = asset.balanceCipher ? crypto.decrypt(key, asset.balanceCipher, `ledger:${ledgerId}:assets:${asset.id}:balance:${nameVersion}`) : '0';
    const nextBalance = BigInt(previousBalance ?? '0') + netDelta;

    const [updatedAsset] = await tx
      .update(assets)
      .set({
        balanceCipher: crypto.encrypt(key, nextBalance.toString(), `ledger:${ledgerId}:assets:${asset.id}:balance:${nameVersion}`, nameVersion),
        version: asset.version + BigInt(1),
        updatedAt: now
      })
      .where(and(eq(assets.ledgerId, ledgerId), eq(assets.id, asset.id), eq(assets.version, asset.version), ne(assets.status, 'deleted')))
      .returning({ id: assets.id, version: assets.version });

    if (!updatedAsset) {
      throw new ConflictException(staleUpdateMessage);
    }

    const assetEventId = randomUUID();
    await tx.insert(assetEvents).values({
      id: assetEventId,
      ledgerId,
      assetId: asset.id,
      operationId,
      kind: eventKind,
      valueKind: 'balance',
      effectRole: netDelta >= BigInt(0) ? 'destination' : 'source',
      beforeCipher: crypto.encrypt(key, previousBalance ?? '0', `ledger:${ledgerId}:asset_events:${assetEventId}:before:${nameVersion}`, nameVersion),
      afterCipher: crypto.encrypt(key, nextBalance.toString(), `ledger:${ledgerId}:asset_events:${assetEventId}:after:${nameVersion}`, nameVersion),
      deltaCipher: crypto.encrypt(key, netDelta.toString(), `ledger:${ledgerId}:asset_events:${assetEventId}:delta:${nameVersion}`, nameVersion),
      actorMemberId,
      occurredAt: now
    });

    adjusted.push({ id: updatedAsset.id, balance: nextBalance.toString(), version: updatedAsset.version.toString() });
  }

  return adjusted;
}
