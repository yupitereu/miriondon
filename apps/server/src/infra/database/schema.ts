import { sql } from 'drizzle-orm';
import { bigint, check, customType, integer, pgSchema, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });
export const app = pgSchema('app');

export const users = app.table(
  'users',
  {
    id: uuid('id').primaryKey(),
    kakaoSubjectCipher: bytea('kakao_subject_cipher').notNull(),
    kakaoLookupHash: bytea('kakao_lookup_hash').notNull().unique(),
    displayNameCipher: bytea('display_name_cipher'),
    emailCipher: bytea('email_cipher'),
    taxProfileCipher: bytea('tax_profile_cipher'),
    authVersion: bigint('auth_version', { mode: 'bigint' })
      .notNull()
      .default(sql`1`),
    sessionUserRef: bytea('session_user_ref').notNull().unique(),
    accountStatus: text('account_status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [check('users_auth_version_check', sql`${t.authVersion} > 0`), check('users_account_status_check', sql`${t.accountStatus} IN ('active', 'locked', 'withdrawn')`)]
);

export const accountKeys = app.table(
  'account_keys',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    keyVersion: integer('key_version').notNull(),
    kmsKeyRef: text('kms_key_ref').notNull(),
    wrappedKey: bytea('wrapped_key').notNull(),
    recoveryWrappedKey: bytea('recovery_wrapped_key'),
    recoveryKeyFingerprint: text('recovery_key_fingerprint'),
    status: text('status').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    retiredAt: timestamp('retired_at', { withTimezone: true })
  },
  (t) => [
    unique('account_keys_user_version_unique').on(t.userId, t.keyVersion),
    uniqueIndex('account_keys_one_active_per_user')
      .on(t.userId)
      .where(sql`${t.status} = 'active'`),
    check(
      'account_keys_recovery_pair_check',
      sql`(${t.recoveryWrappedKey} IS NULL AND ${t.recoveryKeyFingerprint} IS NULL) OR (${t.recoveryWrappedKey} IS NOT NULL AND ${t.recoveryKeyFingerprint} IS NOT NULL AND ${t.recoveryKeyFingerprint} ~ '^[0-9a-f]{64}$')`
    ),
    check('account_keys_key_version_check', sql`${t.keyVersion} > 0`),
    check('account_keys_status_check', sql`${t.status} IN ('active', 'retired')`),
    check('account_keys_retirement_consistent', sql`(${t.status} = 'active' AND ${t.retiredAt} IS NULL) OR (${t.status} = 'retired' AND ${t.retiredAt} IS NOT NULL)`)
  ]
);
