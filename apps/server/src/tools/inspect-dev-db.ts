import 'reflect-metadata';

import { constants, createHash, createPrivateKey, createPublicKey, privateDecrypt, type KeyObject } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

import { ConfigService } from '@nestjs/config';
import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import type { AnyPgTable } from 'drizzle-orm/pg-core';

import { CryptoService } from '../infra/crypto/crypto.service';
import { DatabaseService } from '../infra/database/database.service';
import { assetEvents, assets, ledgerInvitations, ledgerKeys, ledgerMembers, ledgers, operations, userBusinesses, userKeys, users } from '../infra/database/schema';

// 개발 DB 연결 대상의 식별값(비밀번호 제외). 운영 DB로 실행하지 않도록 고정한다.
const DEV_DB_ID = 'f2877dfec7d8016acece661bd03534d01ea00c8115a9879dc60fa55b7460f9fe';
const DEV_RECOVERY_FINGERPRINT = 'a60007316350d395ea674937e202793eb1a7671a05420c93a4c2472e149b00c6';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tables = {
  users: { table: users, scope: 'account', fields: { display_name: 'displayNameCipher', email: 'emailCipher', tax_profile: 'taxProfileCipher' } },
  user_businesses: { table: userBusinesses, scope: 'account', fields: { name: 'nameCipher', details: 'detailsCipher' } },
  ledgers: { table: ledgers, scope: 'ledger', fields: { name: 'nameCipher' } },
  ledger_members: { table: ledgerMembers, scope: 'ledger', fields: { display_name: 'displayNameCipher', tax_profile: 'taxProfileCipher' } },
  ledger_invitations: { table: ledgerInvitations, scope: 'ledger', fields: { email: 'emailCipher' } },
  assets: { table: assets, scope: 'ledger', fields: { name: 'nameCipher', institution: 'institutionCipher', note: 'noteCipher', balance: 'balanceCipher' } },
  asset_events: { table: assetEvents, scope: 'ledger', fields: { after: 'afterCipher' } },
  operations: { table: operations, scope: 'ledger', fields: {} },
  user_keys: { table: userKeys, scope: 'account', fields: {} },
  ledger_keys: { table: ledgerKeys, scope: 'ledger', fields: {} }
} as const;

type TableName = keyof typeof tables;

export function assertDevelopmentTarget(databaseUrl: string) {
  const url = new URL(databaseUrl);
  const identity = JSON.stringify([url.hostname, url.port || '5432', decodeURIComponent(url.username), url.pathname]);
  if (createHash('sha256').update(identity).digest('hex') !== DEV_DB_ID) throw new Error('허용된 개발 DB가 아닙니다.');
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') throw new Error('배포 환경에서는 사용할 수 없습니다.');
}

export function recoveryFingerprint(privateKey: KeyObject): string {
  return createHash('sha256')
    .update(createPublicKey(privateKey).export({ format: 'der', type: 'spki' }))
    .digest('hex');
}

export function unwrapRecoveryKey(privateKey: KeyObject, wrapped: Buffer, fingerprint: string, scope: { kind: 'account' | 'ledger'; id: string }, version: number): Buffer {
  if (recoveryFingerprint(privateKey) !== fingerprint) throw new Error('복구 개인키와 저장된 공개키가 일치하지 않습니다.');
  const key = privateDecrypt(
    { key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256', oaepLabel: Buffer.from(`miriondon:recovery:v1:${scope.kind}:${scope.id}:${version}`) },
    wrapped
  );
  if (key.length !== 32) {
    key.fill(0);
    throw new Error('복구된 데이터 키가 올바르지 않습니다.');
  }
  return key;
}

async function readRecoveryKey(): Promise<KeyObject> {
  if (!process.stdin.isTTY || !process.stderr.isTTY) throw new Error('개인키 비밀번호 입력을 위해 터미널에서 실행해 주세요.');
  const keyPath = join(process.env.MIRIONDON_RECOVERY_DIRECTORY || join(homedir(), '.local/share/miriondon-recovery/dev'), 'private-key.encrypted.pem');
  const pem = readFileSync(keyPath);
  if (!pem.toString('ascii', 0, 37).startsWith('-----BEGIN ENCRYPTED PRIVATE KEY-----')) {
    pem.fill(0);
    throw new Error('암호화된 복구 개인키 파일이 필요합니다.');
  }
  const muted = new Writable({
    write(_chunk, _encoding, callback) {
      callback();
    }
  });
  const input = createInterface({ input: process.stdin, output: muted, terminal: true });
  process.stderr.write('개발 복구 개인키 비밀번호: ');
  try {
    const password = await new Promise<string>((resolve, reject) => {
      input.once('SIGINT', () => reject(new Error('입력이 취소되었습니다.')));
      input.question('', resolve);
    });
    const secret = Buffer.from(password, 'utf8');
    try {
      const key = createPrivateKey({ key: pem, format: 'pem', passphrase: secret });
      if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 3072 || recoveryFingerprint(key) !== DEV_RECOVERY_FINGERPRINT)
        throw new Error('개발 전용 복구 개인키가 아닙니다.');
      return key;
    } finally {
      secret.fill(0);
    }
  } finally {
    process.stderr.write('\n');
    input.close();
    muted.destroy();
    pem.fill(0);
  }
}

export async function inspect(tableName: string, id: string, field: string, recoveryKey?: KeyObject) {
  if (!Object.hasOwn(tables, tableName) || !UUID.test(id)) throw new Error('테이블 이름 또는 레코드 ID를 확인해 주세요.');
  const definition = tables[tableName as TableName];
  const fields: Record<string, string> = definition.fields;
  const fieldColumn = Object.hasOwn(fields, field) ? fields[field] : undefined;
  if (!fieldColumn) throw new Error('지원하지 않는 필드입니다.');
  const config = new ConfigService();
  const connection = config.get<string>('DATABASE_URL');
  if (!connection) throw new Error('개발 DB 설정을 확인해 주세요.');
  assertDevelopmentTarget(connection);
  if (!recoveryKey) throw new Error('개발 복구 개인키를 확인해 주세요.');
  const db = new DatabaseService(config);
  const crypto = new CryptoService(config);
  try {
    return await db.orm.transaction(async (tx) => {
      await tx.execute(sql`SET TRANSACTION READ ONLY`);
      const table = definition.table as AnyPgTable;
      const columns = getTableColumns(table);
      const scopeColumn = tableName === 'users' || tableName === 'ledgers' ? columns.id : definition.scope === 'account' ? columns.userId : columns.ledgerId;
      if (!columns.id || !columns[fieldColumn] || !scopeColumn) throw new Error('테이블 식별자를 확인할 수 없습니다.');
      const [record] = await tx.select({ value: columns[fieldColumn], scopeId: scopeColumn }).from(table).where(eq(columns.id, id)).limit(1);
      if (!record) throw new Error('레코드를 찾을 수 없습니다.');
      const value = record.value;
      if (value == null) return null;
      if (!Buffer.isBuffer(value)) throw new Error('암호문 형식을 확인해 주세요.');
      const scopeId = record.scopeId as string;
      const kind = definition.scope;
      if (!UUID.test(scopeId)) throw new Error('키 소유자 식별자를 확인해 주세요.');
      const version = crypto.keyVersion(value);
      const [keyRow] =
        kind === 'account'
          ? await tx
              .select({ wrapped: userKeys.recoveryWrappedKey, fingerprint: userKeys.recoveryKeyFingerprint })
              .from(userKeys)
              .where(and(eq(userKeys.userId, scopeId), eq(userKeys.keyVersion, version)))
              .limit(1)
          : await tx
              .select({ wrapped: ledgerKeys.recoveryWrappedKey, fingerprint: ledgerKeys.recoveryKeyFingerprint })
              .from(ledgerKeys)
              .where(and(eq(ledgerKeys.ledgerId, scopeId), eq(ledgerKeys.keyVersion, version)))
              .limit(1);
      if (!keyRow?.wrapped || !keyRow.fingerprint) throw new Error('복구 키 사본이 없습니다.');
      const key = unwrapRecoveryKey(recoveryKey, keyRow.wrapped, keyRow.fingerprint, { kind, id: scopeId }, version);
      try {
        return crypto.decrypt(key, value, `${kind}:${scopeId}:${tableName}:${id}:${field}:${version}`);
      } finally {
        key.fill(0);
      }
    });
  } finally {
    await db.onModuleDestroy();
  }
}

export async function inspectRow(tableName: string, id: string, recoveryKey?: KeyObject) {
  if (!Object.hasOwn(tables, tableName) || !UUID.test(id)) throw new Error('테이블 이름 또는 레코드 ID를 확인해 주세요.');
  const definition = tables[tableName as TableName];
  const config = new ConfigService();
  const connection = config.get<string>('DATABASE_URL');
  if (!connection) throw new Error('개발 DB 설정을 확인해 주세요.');
  assertDevelopmentTarget(connection);
  if (!recoveryKey) throw new Error('개발 복구 개인키를 확인해 주세요.');
  const db = new DatabaseService(config);
  const crypto = new CryptoService(config);
  try {
    return await db.orm.transaction(async (tx) => {
      await tx.execute(sql`SET TRANSACTION READ ONLY`);
      const table = definition.table as AnyPgTable;
      const columns = getTableColumns(table);
      if (!columns.id) throw new Error('테이블 식별자를 확인할 수 없습니다.');
      const cipherFields = Object.fromEntries(Object.entries(definition.fields).map(([field, property]) => [property, field])) as Record<string, string>;
      const selection = Object.fromEntries(Object.entries(columns).filter(([property, column]) => column.getSQLType() !== 'bytea' || Object.hasOwn(cipherFields, property)));
      const [record] = await tx.select(selection).from(table).where(eq(columns.id, id)).limit(1);
      if (!record) throw new Error('레코드를 찾을 수 없습니다.');
      const row = record as Record<string, unknown>;
      const result: Record<string, unknown> = {};
      const errors: string[] = [];
      const cachedKeys = new Map<number, Buffer>();
      const scopeId = (tableName === 'users' || tableName === 'ledgers' ? id : definition.scope === 'account' ? row.userId : row.ledgerId) as string;
      try {
        for (const [property, column] of Object.entries(columns)) {
          const field = cipherFields[property];
          if (column.getSQLType() === 'bytea' && !field) {
            result[column.name] = property.endsWith('Cipher') && property !== 'kakaoSubjectCipher' ? '[복호화 미지원]' : '[숨김]';
            continue;
          }
          const value = row[property];
          if (!field || value == null) {
            result[column.name] = value;
            continue;
          }
          try {
            if (!Buffer.isBuffer(value) || !UUID.test(scopeId)) throw new Error('invalid ciphertext');
            const version = crypto.keyVersion(value);
            let key = cachedKeys.get(version);
            if (!key) {
              const [keyRow] =
                definition.scope === 'account'
                  ? await tx
                      .select({ wrapped: userKeys.recoveryWrappedKey, fingerprint: userKeys.recoveryKeyFingerprint })
                      .from(userKeys)
                      .where(and(eq(userKeys.userId, scopeId), eq(userKeys.keyVersion, version)))
                      .limit(1)
                  : await tx
                      .select({ wrapped: ledgerKeys.recoveryWrappedKey, fingerprint: ledgerKeys.recoveryKeyFingerprint })
                      .from(ledgerKeys)
                      .where(and(eq(ledgerKeys.ledgerId, scopeId), eq(ledgerKeys.keyVersion, version)))
                      .limit(1);
              if (!keyRow?.wrapped || !keyRow.fingerprint) throw new Error('복구 키 사본이 없습니다.');
              key = unwrapRecoveryKey(recoveryKey, keyRow.wrapped, keyRow.fingerprint, { kind: definition.scope, id: scopeId }, version);
              cachedKeys.set(version, key);
            }
            result[column.name] = crypto.decrypt(key, value, `${definition.scope}:${scopeId}:${tableName}:${id}:${field}:${version}`);
          } catch {
            result[column.name] = '[복호화 실패]';
            errors.push(column.name);
          }
        }
      } finally {
        cachedKeys.forEach((key) => key.fill(0));
      }
      return { row: result, errors };
    });
  } finally {
    await db.onModuleDestroy();
  }
}

if (require.main === module) {
  const [tableName, id, field, ...extra] = process.argv.slice(2);
  if (!tableName || !id || extra.length) {
    process.stderr.write('사용법: pnpm --filter miriondon-server db:inspect-dev <테이블> <레코드 UUID> [필드]\n');
    process.stderr.write(
      `지원 항목: ${Object.entries(tables)
        .map(([name, item]) => `${name}(${Object.keys(item.fields).join(', ')})`)
        .join(' / ')}\n`
    );
    process.exitCode = 1;
  } else {
    readRecoveryKey()
      .then(async (key) => (field ? await inspect(tableName, id, field, key) : await inspectRow(tableName, id, key)))
      .then((value) => {
        process.stdout.write(`${JSON.stringify(value, (_key, item: unknown) => (typeof item === 'bigint' ? item.toString() : item), 2)}\n`);
        if (!field && typeof value === 'object' && value !== null && 'errors' in value && value.errors.length) process.exitCode = 1;
      })
      .catch((error: unknown) => {
        process.stderr.write(`${error instanceof Error ? error.message : '조회하지 못했습니다.'}\n`);
        process.exitCode = 1;
      });
  }
}
