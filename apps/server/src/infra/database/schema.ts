import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  check,
  customType,
  foreignKey,
  index,
  integer,
  pgSchema,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid
} from 'drizzle-orm/pg-core';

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

export const ledgers = app.table(
  'ledgers',
  {
    id: uuid('id').primaryKey(),
    nameCipher: bytea('name_cipher').notNull(),
    icon: text('icon').notNull(),
    taxRecordingEnabled: boolean('tax_recording_enabled').notNull().default(false),
    onboardingCheckedSteps: text('onboarding_checked_steps')
      .array()
      .notNull()
      .default(sql`ARRAY['members']::text[]`),
    onboardingDismissedAt: timestamp('onboarding_dismissed_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedOwnerUserId: uuid('deleted_owner_user_id').references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    recoveryAllowed: boolean('recovery_allowed').notNull().default(true),
    version: bigint('version', { mode: 'bigint' })
      .notNull()
      .default(sql`1`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    index('ledgers_deleted_owner_user_id_idx').on(t.deletedOwnerUserId),
    check('ledgers_version_check', sql`${t.version} > 0`),
    check('ledgers_deleted_recovery_consistent', sql`${t.deletedAt} IS NOT NULL OR (${t.deletedOwnerUserId} IS NULL AND ${t.recoveryAllowed} = true)`)
  ]
);

export const ledgerKeys = app.table(
  'ledger_keys',
  {
    id: uuid('id').primaryKey(),
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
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
    unique('ledger_keys_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('ledger_keys_ledger_version_unique').on(t.ledgerId, t.keyVersion),
    uniqueIndex('ledger_keys_one_active_per_ledger')
      .on(t.ledgerId)
      .where(sql`${t.status} = 'active'`),
    check(
      'ledger_keys_recovery_pair_check',
      sql`(${t.recoveryWrappedKey} IS NULL AND ${t.recoveryKeyFingerprint} IS NULL) OR (${t.recoveryWrappedKey} IS NOT NULL AND ${t.recoveryKeyFingerprint} IS NOT NULL AND ${t.recoveryKeyFingerprint} ~ '^[0-9a-f]{64}$')`
    ),
    check('ledger_keys_key_version_check', sql`${t.keyVersion} > 0`),
    check('ledger_keys_status_check', sql`${t.status} IN ('active', 'retired')`),
    check('ledger_keys_retirement_consistent', sql`(${t.status} = 'active' AND ${t.retiredAt} IS NULL) OR (${t.status} = 'retired' AND ${t.retiredAt} IS NOT NULL)`)
  ]
);

export const members = app.table(
  'members',
  {
    id: uuid('id').primaryKey(),
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    displayNameCipher: bytea('display_name_cipher').notNull(),
    role: text('role').notNull(),
    status: text('status').notNull(),
    taxProfileCipher: bytea('tax_profile_cipher'),
    joinedAt: timestamp('joined_at', { withTimezone: true }),
    leftAt: timestamp('left_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('members_ledger_id_id_unique').on(t.ledgerId, t.id),
    uniqueIndex('members_one_active_user_per_ledger')
      .on(t.ledgerId, t.userId)
      .where(sql`${t.status} = 'active' AND ${t.userId} IS NOT NULL`),
    uniqueIndex('members_one_active_owner_per_ledger')
      .on(t.ledgerId)
      .where(sql`${t.role} = 'owner' AND ${t.status} = 'active'`),
    index('members_user_id_idx').on(t.userId),
    check('members_role_check', sql`${t.role} IN ('owner', 'admin', 'member')`),
    check('members_status_check', sql`${t.status} IN ('invited', 'active', 'left')`),
    check('members_invited_no_user_check', sql`${t.status} <> 'invited' OR (${t.userId} IS NULL AND ${t.joinedAt} IS NULL AND ${t.leftAt} IS NULL)`),
    check('members_left_at_consistent', sql`(${t.status} = 'left' AND ${t.leftAt} IS NOT NULL) OR (${t.status} <> 'left' AND ${t.leftAt} IS NULL)`)
  ]
);

export const persons = app.table(
  'persons',
  {
    id: uuid('id').primaryKey(),
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    memberId: uuid('member_id'),
    nameCipher: bytea('name_cipher'),
    taxProfileCipher: bytea('tax_profile_cipher'),
    state: text('state').notNull().default('active'),
    mergedIntoId: uuid('merged_into_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('persons_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({
      name: 'persons_ledger_member_fk',
      columns: [t.ledgerId, t.memberId],
      foreignColumns: [members.ledgerId, members.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'persons_ledger_merged_into_fk',
      columns: [t.ledgerId, t.mergedIntoId],
      foreignColumns: [t.ledgerId, t.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    uniqueIndex('persons_one_active_per_member')
      .on(t.ledgerId, t.memberId)
      .where(sql`${t.memberId} IS NOT NULL AND ${t.state} = 'active'`),
    index('persons_ledger_member_idx').on(t.ledgerId, t.memberId),
    index('persons_ledger_merged_into_idx').on(t.ledgerId, t.mergedIntoId),
    check('persons_state_check', sql`${t.state} IN ('active', 'inactive', 'merged')`),
    check(
      'persons_source_consistent',
      sql`(${t.memberId} IS NOT NULL AND ${t.nameCipher} IS NULL AND ${t.taxProfileCipher} IS NULL) OR (${t.memberId} IS NULL AND ${t.nameCipher} IS NOT NULL)`
    ),
    check(
      'persons_merge_consistent',
      sql`(${t.state} = 'merged' AND ${t.mergedIntoId} IS NOT NULL AND ${t.mergedIntoId} <> ${t.id}) OR (${t.state} <> 'merged' AND ${t.mergedIntoId} IS NULL)`
    )
  ]
);

export const invitations = app.table(
  'invitations',
  {
    id: uuid('id').primaryKey(),
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    memberId: uuid('member_id').notNull(),
    tokenHash: bytea('token_hash').notNull().unique(),
    emailCipher: bytea('email_cipher'),
    status: text('status').notNull().default('pending'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('invitations_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({
      name: 'invitations_ledger_member_fk',
      columns: [t.ledgerId, t.memberId],
      foreignColumns: [members.ledgerId, members.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'invitations_ledger_created_by_fk',
      columns: [t.ledgerId, t.createdBy],
      foreignColumns: [members.ledgerId, members.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('invitations_ledger_status_expires_idx').on(t.ledgerId, t.status, t.expiresAt),
    index('invitations_ledger_member_idx').on(t.ledgerId, t.memberId),
    index('invitations_ledger_created_by_idx').on(t.ledgerId, t.createdBy),
    check('invitations_status_check', sql`${t.status} IN ('pending', 'accepted', 'declined', 'revoked', 'expired')`),
    check('invitations_accepted_at_consistent', sql`(${t.status} = 'accepted' AND ${t.acceptedAt} IS NOT NULL) OR (${t.status} <> 'accepted' AND ${t.acceptedAt} IS NULL)`),
    check('invitations_pending_email_check', sql`${t.status} <> 'pending' OR ${t.emailCipher} IS NOT NULL`)
  ]
);

export const businesses = app.table(
  'businesses',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    nameCipher: bytea('name_cipher').notNull(),
    detailsCipher: bytea('details_cipher'),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('businesses_user_status_idx').on(t.userId, t.status), check('businesses_status_check', sql`${t.status} IN ('active', 'inactive', 'deleted')`)]
);

export const assets = app.table(
  'assets',
  {
    id: uuid('id').primaryKey(),
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    ownerMemberId: uuid('owner_member_id').notNull(),
    createdBy: uuid('created_by').notNull(),
    kind: text('kind').notNull(),
    subtype: text('subtype').notNull(),
    nameCipher: bytea('name_cipher').notNull(),
    institutionCipher: bytea('institution_cipher'),
    currency: char('currency', { length: 3 }),
    livingExpense: boolean('living_expense').notNull().default(false),
    status: text('status').notNull().default('active'),
    counterpartyPersonId: uuid('counterparty_person_id'),
    counterpartyNameCipher: bytea('counterparty_name_cipher'),
    noteCipher: bytea('note_cipher'),
    balanceCipher: bytea('balance_cipher'),
    quantityCipher: bytea('quantity_cipher'),
    quantityUnit: text('quantity_unit'),
    valuationMode: text('valuation_mode').notNull().default('manual'),
    manualValuationCipher: bytea('manual_valuation_cipher'),
    version: bigint('version', { mode: 'bigint' })
      .notNull()
      .default(sql`1`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('assets_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({
      name: 'assets_ledger_owner_member_fk',
      columns: [t.ledgerId, t.ownerMemberId],
      foreignColumns: [members.ledgerId, members.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'assets_ledger_created_by_fk',
      columns: [t.ledgerId, t.createdBy],
      foreignColumns: [members.ledgerId, members.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'assets_ledger_counterparty_person_fk',
      columns: [t.ledgerId, t.counterpartyPersonId],
      foreignColumns: [persons.ledgerId, persons.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('assets_ledger_status_owner_idx').on(t.ledgerId, t.status, t.ownerMemberId),
    index('assets_ledger_owner_member_idx').on(t.ledgerId, t.ownerMemberId),
    index('assets_ledger_created_by_idx').on(t.ledgerId, t.createdBy),
    index('assets_ledger_counterparty_person_idx').on(t.ledgerId, t.counterpartyPersonId),
    check(
      'assets_kind_subtype_check',
      sql`(${t.kind} = 'cash_account' AND ${t.subtype} IN ('cash', 'bank_account'))
        OR (${t.kind} = 'savings_investment' AND ${t.subtype} IN ('savings', 'investment', 'pension', 'foreign_currency_account', 'gold_account', 'physical_gold', 'real_estate'))
        OR (${t.kind} = 'receivable_deposit' AND ${t.subtype} IN ('loan_receivable', 'rental_deposit_asset'))
        OR (${t.kind} = 'liability' AND ${t.subtype} IN ('loan_payable', 'borrowed_money', 'rental_deposit_liability', 'other_liability'))`
    ),
    check('assets_status_check', sql`${t.status} IN ('active', 'inactive', 'deleted')`),
    check('assets_valuation_mode_check', sql`${t.valuationMode} IN ('market', 'manual')`),
    check('assets_version_check', sql`${t.version} > 0`)
  ]
);

export const operations = app.table(
  'operations',
  {
    id: uuid('id').primaryKey(),
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    actorMemberId: uuid('actor_member_id').notNull(),
    operationType: text('operation_type').notNull(),
    idempotencyKey: uuid('idempotency_key').notNull(),
    requestHash: bytea('request_hash').notNull(),
    requestHashKeyVersion: integer('request_hash_key_version').notNull(),
    reversalOfId: uuid('reversal_of_id'),
    resultCipher: bytea('result_cipher'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    resultExpiresAt: timestamp('result_expires_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('operations_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('operations_ledger_idempotency_unique').on(t.ledgerId, t.idempotencyKey),
    foreignKey({
      name: 'operations_ledger_actor_member_fk',
      columns: [t.ledgerId, t.actorMemberId],
      foreignColumns: [members.ledgerId, members.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'operations_ledger_reversal_of_fk',
      columns: [t.ledgerId, t.reversalOfId],
      foreignColumns: [t.ledgerId, t.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('operations_ledger_actor_created_idx').on(t.ledgerId, t.actorMemberId, t.createdAt),
    index('operations_ledger_reversal_of_idx').on(t.ledgerId, t.reversalOfId),
    check('operations_request_hash_key_version_check', sql`${t.requestHashKeyVersion} > 0`),
    check('operations_no_self_reversal_check', sql`${t.reversalOfId} IS NULL OR ${t.reversalOfId} <> ${t.id}`)
  ]
);

export const assetEvents = app.table(
  'asset_events',
  {
    id: uuid('id').primaryKey(),
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    assetId: uuid('asset_id').notNull(),
    operationId: uuid('operation_id'),
    kind: text('kind').notNull(),
    valueKind: text('value_kind').notNull(),
    effectRole: text('effect_role').notNull(),
    beforeCipher: bytea('before_cipher'),
    afterCipher: bytea('after_cipher').notNull(),
    deltaCipher: bytea('delta_cipher'),
    actorMemberId: uuid('actor_member_id').notNull(),
    reversesId: uuid('reverses_id'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('asset_events_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({
      name: 'asset_events_ledger_asset_fk',
      columns: [t.ledgerId, t.assetId],
      foreignColumns: [assets.ledgerId, assets.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'asset_events_ledger_operation_fk',
      columns: [t.ledgerId, t.operationId],
      foreignColumns: [operations.ledgerId, operations.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'asset_events_ledger_actor_member_fk',
      columns: [t.ledgerId, t.actorMemberId],
      foreignColumns: [members.ledgerId, members.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'asset_events_ledger_reverses_fk',
      columns: [t.ledgerId, t.reversesId],
      foreignColumns: [t.ledgerId, t.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('asset_events_ledger_asset_occurred_idx').on(t.ledgerId, t.assetId, t.occurredAt, t.id),
    uniqueIndex('asset_events_operation_asset_role_unique')
      .on(t.ledgerId, t.operationId, t.assetId, t.valueKind, t.effectRole)
      .where(sql`${t.operationId} IS NOT NULL`),
    index('asset_events_ledger_operation_idx').on(t.ledgerId, t.operationId),
    index('asset_events_ledger_actor_member_idx').on(t.ledgerId, t.actorMemberId),
    index('asset_events_ledger_reverses_idx').on(t.ledgerId, t.reversesId),
    check('asset_events_value_kind_check', sql`${t.valueKind} IN ('balance', 'quantity', 'manual_valuation')`),
    check('asset_events_effect_role_check', sql`${t.effectRole} IN ('source', 'destination', 'single')`),
    check('asset_events_no_self_reverse_check', sql`${t.reversesId} IS NULL OR ${t.reversesId} <> ${t.id}`)
  ]
);
