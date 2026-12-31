import { sql } from 'drizzle-orm';
import { bigint, boolean, char, check, customType, date, foreignKey, index, integer, jsonb, numeric, pgSchema, smallint, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

/** 미리온돈 애플리케이션 데이터 스키마 */
export const app = pgSchema('app');

/** 사용자 계정 */
export const users = app.table(
  'users',
  {
    /** 사용자 고유 ID (UUID) */
    id: uuid('id').primaryKey(),
    /** 암호화된 카카오 사용자 식별자(sub) */
    kakaoSubjectCipher: bytea('kakao_subject_cipher').notNull(),
    /** 카카오 로그인 조회용 해시(HMAC) */
    kakaoLookupHash: bytea('kakao_lookup_hash').notNull().unique(),
    /** 암호화된 사용자 표시명 */
    displayNameCipher: bytea('display_name_cipher'),
    /** 암호화된 사용자 이메일 */
    emailCipher: bytea('email_cipher'),
    /** 암호화된 계정 기본 세무 정보(근로자·사업자 등) */
    taxProfileCipher: bytea('tax_profile_cipher'),
    /** 암호화된 프로필 사진·색상과 기본 진입 설정 */
    profileSettingsCipher: bytea('profile_settings_cipher'),
    /** 인증 세션 무효화 버전(로그아웃·탈퇴 시 증가) */
    authVersion: bigint('auth_version', { mode: 'bigint' })
      .notNull()
      .default(sql`1`),
    /** 세션 저장소(Redis)와 연결하는 불투명 사용자 참조값 */
    sessionUserRef: bytea('session_user_ref').notNull().unique(),
    /** 계정 상태 (active: 활성, locked: 잠금, withdrawn: 탈퇴) */
    accountStatus: text('account_status').notNull().default('active'),
    /** 이용약관 동의 시각 */
    termsAgreedAt: timestamp('terms_agreed_at', { withTimezone: true }),
    /** 개인정보처리방침 동의 시각 */
    privacyAgreedAt: timestamp('privacy_agreed_at', { withTimezone: true }),
    /** 동의한 이용약관·개인정보처리방침 버전 */
    termsVersion: text('terms_version'),
    /** 비로그인 체험용 일회성 데모 계정 여부 */
    isDemo: boolean('is_demo').notNull().default(false),
    /** 체험용 데모 계정 만료 시각(만료 시 자동 정리) */
    demoExpiresAt: timestamp('demo_expires_at', { withTimezone: true }),
    /** 계정 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 계정 최종 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    check('users_auth_version_check', sql`${t.authVersion} > 0`),
    check('users_account_status_check', sql`${t.accountStatus} IN ('active', 'locked', 'withdrawn')`),
    index('users_demo_expires_at_idx')
      .on(t.demoExpiresAt)
      .where(sql`${t.isDemo} = true`)
  ]
);

/** 사용자 계정 데이터 암호화 키(ADK) */
export const userKeys = app.table(
  'user_keys',
  {
    /** 사용자 암호화 키 고유 ID */
    id: uuid('id').primaryKey(),
    /** 키 소유 사용자 ID (users.id) */
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 사용자별 키 버전(1부터 순차 증가) */
    keyVersion: integer('key_version').notNull(),
    /** 래핑에 사용한 KMS 키 참조 경로 */
    kmsKeyRef: text('kms_key_ref').notNull(),
    /** KMS로 래핑된 사용자 데이터 암호화 키(ADK) */
    wrappedKey: bytea('wrapped_key').notNull(),
    /** 복구 키로 이중 래핑된 백업 ADK */
    recoveryWrappedKey: bytea('recovery_wrapped_key'),
    /** 복구 키 식별용 SHA-256 지문(hex 64자) */
    recoveryKeyFingerprint: text('recovery_key_fingerprint'),
    /** 키 상태 (active: 현재 사용, retired: 폐기·복호화 전용) */
    status: text('status').notNull(),
    /** 키 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 키 폐기 시각(retired일 때 필수) */
    retiredAt: timestamp('retired_at', { withTimezone: true })
  },
  (t) => [
    unique('user_keys_user_version_unique').on(t.userId, t.keyVersion),
    uniqueIndex('user_keys_one_active_per_user')
      .on(t.userId)
      .where(sql`${t.status} = 'active'`),
    check(
      'user_keys_recovery_pair_check',
      sql`(${t.recoveryWrappedKey} IS NULL AND ${t.recoveryKeyFingerprint} IS NULL) OR (${t.recoveryWrappedKey} IS NOT NULL AND ${t.recoveryKeyFingerprint} IS NOT NULL AND ${t.recoveryKeyFingerprint} ~ '^[0-9a-f]{64}$')`
    ),
    check('user_keys_key_version_check', sql`${t.keyVersion} > 0`),
    check('user_keys_status_check', sql`${t.status} IN ('active', 'retired')`),
    check('user_keys_retirement_consistent', sql`(${t.status} = 'active' AND ${t.retiredAt} IS NULL) OR (${t.status} = 'retired' AND ${t.retiredAt} IS NOT NULL)`)
  ]
);

/** 가계부 */
export const ledgers = app.table(
  'ledgers',
  {
    /** 가계부 고유 ID (UUID) */
    id: uuid('id').primaryKey(),
    /** 암호화된 가계부 이름 */
    nameCipher: bytea('name_cipher').notNull(),
    /** 가계부 참여자에게 공통으로 적용하는 암호화된 AI 비서 규칙 */
    aiRulesCipher: bytea('ai_rules_cipher'),
    /** 가계부 아이콘 식별 키 */
    icon: text('icon').notNull(),
    /** 세무 정보(연말정산·사업자 경비) 기록 사용 여부 */
    taxRecordingEnabled: boolean('tax_recording_enabled').notNull().default(false),
    /** 시작 가이드에서 완료·확인 처리한 단계 목록 */
    onboardingCheckedSteps: text('onboarding_checked_steps')
      .array()
      .notNull()
      .default(sql`ARRAY['members']::text[]`),
    /** 시작 가이드 네 단계 완료 시각 */
    onboardingDismissedAt: timestamp('onboarding_dismissed_at', { withTimezone: true }),
    /** 가계부 삭제 유예 시작 시각(NULL이면 활성) */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    /** 삭제 시점 소유자 사용자 ID(유예 기간 복구 권한 확인용) */
    deletedOwnerUserId: uuid('deleted_owner_user_id').references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 삭제 유예 중 복구 가능 여부(소유자 탈퇴 시 false) */
    recoveryAllowed: boolean('recovery_allowed').notNull().default(true),
    /** 낙관적 동시성 제어 버전 */
    version: bigint('version', { mode: 'bigint' })
      .notNull()
      .default(sql`1`),
    /** 가계부 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 가계부 최종 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    index('ledgers_deleted_at_idx')
      .on(t.deletedAt)
      .where(sql`${t.deletedAt} IS NOT NULL`),
    index('ledgers_deleted_owner_user_id_idx').on(t.deletedOwnerUserId),
    check('ledgers_version_check', sql`${t.version} > 0`),
    check('ledgers_deleted_recovery_consistent', sql`${t.deletedAt} IS NOT NULL OR (${t.deletedOwnerUserId} IS NULL AND ${t.recoveryAllowed} = true)`)
  ]
);

/** 가계부 데이터 암호화 키(LDK) */
export const ledgerKeys = app.table(
  'ledger_keys',
  {
    /** 가계부 암호화 키 고유 ID */
    id: uuid('id').primaryKey(),
    /** 대상 가계부 ID (ledgers.id) */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 가계부별 키 버전(1부터 순차 증가) */
    keyVersion: integer('key_version').notNull(),
    /** 래핑에 사용한 KMS 키 참조 경로 */
    kmsKeyRef: text('kms_key_ref').notNull(),
    /** KMS로 래핑된 가계부 데이터 암호화 키(LDK) */
    wrappedKey: bytea('wrapped_key').notNull(),
    /** 복구 키로 이중 래핑된 백업 LDK */
    recoveryWrappedKey: bytea('recovery_wrapped_key'),
    /** 복구 키 식별용 SHA-256 지문(hex 64자) */
    recoveryKeyFingerprint: text('recovery_key_fingerprint'),
    /** 키 상태 (active: 현재 사용, retired: 폐기·복호화 전용) */
    status: text('status').notNull(),
    /** 키 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 키 폐기 시각(retired일 때 필수) */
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

/** 가계부 구성원 */
export const ledgerMembers = app.table(
  'ledger_members',
  {
    /** 구성원 고유 ID (UUID) */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 ID (ledgers.id) */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 연결된 사용자 계정 ID(초대 대기·탈퇴 시 NULL) */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 암호화된 가계부 내 표시명 */
    displayNameCipher: bytea('display_name_cipher').notNull(),
    /** 해당 참여자 본인에게만 적용하는 암호화된 AI 비서 규칙 */
    aiRulesCipher: bytea('ai_rules_cipher'),
    /** 암호화된 가계부 내 참여 구성원 이메일 사본 */
    emailCipher: bytea('email_cipher'),
    /** 암호화된 가계부 구성원 아바타 설정({ avatarColor, avatarObjectKey }) */
    avatarCipher: bytea('avatar_cipher'),
    /** 권한 역할 (owner: 소유자, admin: 관리자, member: 일반 구성원) */
    role: text('role'),
    /** 참여 상태 (joined: 참여, unjoined: 미참여) */
    status: text('status').notNull(),
    /** 구성원 표시 순서 */
    sortOrder: integer('sort_order').notNull().default(0),
    /** 암호화된 가계부 내 공유 세무 정보 사본 */
    taxProfileCipher: bytea('tax_profile_cipher'),
    /** 가계부 참여 완료 시각 */
    joinedAt: timestamp('joined_at', { withTimezone: true }),
    /** 가계부 참여 종료 시각 */
    leftAt: timestamp('left_at', { withTimezone: true }),
    /** 미참여 구성원 목록 제거 시각 */
    hiddenAt: timestamp('hidden_at', { withTimezone: true }),
    /** 구성원 레코드 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 구성원 레코드 최종 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('ledger_members_ledger_id_id_unique').on(t.ledgerId, t.id),
    uniqueIndex('ledger_members_one_joined_user_per_ledger')
      .on(t.ledgerId, t.userId)
      .where(sql`${t.status} = 'joined' AND ${t.userId} IS NOT NULL`),
    uniqueIndex('ledger_members_one_joined_owner_per_ledger')
      .on(t.ledgerId)
      .where(sql`${t.role} = 'owner' AND ${t.status} = 'joined'`),
    index('ledger_members_user_id_idx').on(t.userId),
    check('ledger_members_role_check', sql`${t.role} IN ('owner', 'admin', 'member')`),
    check('ledger_members_status_check', sql`${t.status} IN ('joined', 'unjoined')`),
    check(
      'ledger_members_participation_check',
      sql`(${t.status} = 'joined' AND ${t.userId} IS NOT NULL AND ${t.role} IS NOT NULL AND ${t.hiddenAt} IS NULL) OR (${t.status} = 'unjoined' AND ${t.userId} IS NULL AND ${t.role} IS NULL)`
    )
  ]
);

/** 가계부 구성원 초대 */
export const ledgerInvitations = app.table(
  'ledger_invitations',
  {
    /** 초대 고유 ID (UUID) */
    id: uuid('id').primaryKey(),
    /** 대상 가계부 ID (ledgers.id) */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 초대 시 미리 생성된 구성원 자리 ID (ledger_members.id) */
    memberId: uuid('member_id').notNull(),
    /** 초대 링크 토큰의 SHA-256 해시 */
    tokenHash: bytea('token_hash').unique(),
    /** 암호화된 초대 수신 이메일(pending일 때 필수) */
    emailCipher: bytea('email_cipher'),
    /** 초대 상태 (pending: 대기, accepted: 수락, declined: 거절, revoked: 취소, expired: 만료) */
    status: text('status').notNull().default('pending'),
    /** 발송 시각부터 7일 후 만료; 발송 전에는 없음 */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    /** 초대 수락 시각(accepted일 때 필수) */
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    /** 초대 이메일 발송 시각 */
    sentAt: timestamp('sent_at', { withTimezone: true }),
    /** 초대를 발송한 구성원 ID (ledger_members.id) */
    createdBy: uuid('created_by').notNull(),
    /** 수락 후 부여할 역할 */
    invitedRole: text('invited_role').notNull(),
    /** 발송 처리 상태 */
    deliveryState: text('delivery_state').notNull().default('idle'),
    /** 초대 종료 시각 */
    processedAt: timestamp('processed_at', { withTimezone: true }),
    /** 초대 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('ledger_invitations_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({
      name: 'ledger_invitations_ledger_member_fk',
      columns: [t.ledgerId, t.memberId],
      foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'ledger_invitations_ledger_created_by_fk',
      columns: [t.ledgerId, t.createdBy],
      foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('ledger_invitations_ledger_status_expires_idx').on(t.ledgerId, t.status, t.expiresAt),
    index('ledger_invitations_ledger_member_idx').on(t.ledgerId, t.memberId),
    index('ledger_invitations_ledger_created_by_idx').on(t.ledgerId, t.createdBy),
    check('ledger_invitations_status_check', sql`${t.status} IN ('pending', 'accepted', 'declined', 'revoked', 'expired')`),
    check('ledger_invitations_accepted_at_consistent', sql`(${t.status} = 'accepted' AND ${t.acceptedAt} IS NOT NULL) OR (${t.status} <> 'accepted' AND ${t.acceptedAt} IS NULL)`),
    check('ledger_invitations_role_check', sql`${t.invitedRole} IN ('admin', 'member')`),
    check('ledger_invitations_delivery_state_check', sql`${t.deliveryState} IN ('idle', 'sending', 'uncertain')`),
    check('ledger_invitations_pending_email_check', sql`${t.status} <> 'pending' OR ${t.emailCipher} IS NOT NULL`)
  ]
);

/** 사용자 사업장 정보 */
export const userBusinesses = app.table(
  'user_businesses',
  {
    /** 사업장 고유 ID (UUID) */
    id: uuid('id').primaryKey(),
    /** 사업장 소유 사용자 ID (users.id) */
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 암호화된 상호·사업장명 */
    nameCipher: bytea('name_cipher').notNull(),
    /** 암호화된 사업자등록번호 등 상세 정보 */
    detailsCipher: bytea('details_cipher'),
    /** 사업장 상태 (active: 활성, inactive: 비활성, deleted: 삭제) */
    status: text('status').notNull().default('active'),
    /** 사업장 등록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 사업장 최종 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('user_businesses_user_status_idx').on(t.userId, t.status), check('user_businesses_status_check', sql`${t.status} IN ('active', 'inactive', 'deleted')`)]
);

/** 가계부 자산·부채 */
export const assets = app.table(
  'assets',
  {
    /** 자산·부채 고유 ID (UUID) */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 ID (ledgers.id) */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 현재 자산 소유 구성원 ID (ledger_members.id) */
    ownerMemberId: uuid('owner_member_id').notNull(),
    /** 자산을 최초 등록한 구성원 ID (ledger_members.id) */
    createdBy: uuid('created_by').notNull(),
    /** 자산 대분류 (cash_account: 생활 자금, savings_deposit: 저축·예비 자금, investment: 투자·연금·보험, real_estate: 부동산, other_asset: 실물·기타 자산, receivable_deposit: 대여·임차보증금, liability: 부채·임대보증금) */
    kind: text('kind').notNull(),
    /** 자산 세부 유형 (cash: 원화 현금, foreign_cash: 외화 현금, bank_account, savings, digital_asset, stock_bond_fund, pension, insurance 등) */
    subtype: text('subtype').notNull(),
    /** 암호화된 자산·계좌명 */
    nameCipher: bytea('name_cipher').notNull(),
    /** 암호화된 금융기관명(은행·증권사 등) */
    institutionCipher: bytea('institution_cipher'),
    /** 통화 코드 (ISO 4217 3자리, 예: KRW, USD) */
    currency: char('currency', { length: 3 }),
    /** 자산 상태 (active: 사용 중, inactive: 비활성, deleted: 삭제) */
    status: text('status').notNull().default('active'),
    /** 비공개 자산 여부 (true이면 ownerMemberId 본인만 자산 관리·현황에서 열람 가능, 통계·거래·결산·AI 제외) */
    isPrivate: boolean('is_private').notNull().default(false),
    /** 같은 유형 내 표시 순서 */
    sortOrder: integer('sort_order').notNull().default(0),
    /** 대여금·차입금·보증금 거래 상대 구성원 ID */
    counterpartyMemberId: uuid('counterparty_member_id'),
    /** 암호화된 거래 상대방 직접 입력명 */
    counterpartyNameCipher: bytea('counterparty_name_cipher'),
    /** 암호화된 자산 메모 */
    noteCipher: bytea('note_cipher'),
    /** 암호화된 현재 잔액(원화 또는 표시 통화 기준) */
    balanceCipher: bytea('balance_cipher'),
    /** 암호화된 투자·매입 원금(원화 정수, 저축·예비 자금 중 입출금 계좌·현금 제외·투자·연금·보험·부동산 선택 입력) */
    principalCipher: bytea('principal_cipher'),
    /** 암호화된 보유 수량(금·은·외화·투자자산 등) */
    quantityCipher: bytea('quantity_cipher'),
    /** 보유 수량 단위(g, 주, USD 등) */
    quantityUnit: text('quantity_unit'),
    /** 평가 방식 (market: 시세 연동, manual: 수동 입력) */
    valuationMode: text('valuation_mode').notNull().default('manual'),
    /** 암호화된 수동 평가 금액 */
    manualValuationCipher: bytea('manual_valuation_cipher'),
    /** 낙관적 동시성 제어 버전 */
    version: bigint('version', { mode: 'bigint' })
      .notNull()
      .default(sql`1`),
    /** 자산 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 자산 최종 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('assets_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({
      name: 'assets_ledger_owner_member_fk',
      columns: [t.ledgerId, t.ownerMemberId],
      foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'assets_ledger_created_by_fk',
      columns: [t.ledgerId, t.createdBy],
      foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'assets_ledger_counterparty_person_fk',
      columns: [t.ledgerId, t.counterpartyMemberId],
      foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('assets_ledger_status_owner_idx').on(t.ledgerId, t.status, t.ownerMemberId),
    index('assets_ledger_owner_member_idx').on(t.ledgerId, t.ownerMemberId),
    index('assets_ledger_created_by_idx').on(t.ledgerId, t.createdBy),
    index('assets_ledger_counterparty_member_idx').on(t.ledgerId, t.counterpartyMemberId),
    check(
      'assets_kind_subtype_check',
      sql`(${t.kind} = 'cash_account' AND ${t.subtype} IN ('cash', 'bank_account'))
        OR (${t.kind} = 'savings_deposit' AND ${t.subtype} IN ('bank_account', 'cash', 'savings'))
        OR (${t.kind} = 'investment' AND ${t.subtype} IN ('digital_asset', 'stock_bond_fund', 'pension', 'insurance', 'foreign_currency_account', 'gold_account', 'silver_account'))
        OR (${t.kind} = 'real_estate' AND ${t.subtype} = 'real_estate')
        OR (${t.kind} = 'other_asset' AND ${t.subtype} IN ('foreign_cash', 'physical_gold', 'physical_silver', 'luxury_goods', 'vehicle', 'collectible', 'membership', 'gift_card', 'other_asset'))
        OR (${t.kind} = 'receivable_deposit' AND ${t.subtype} IN ('loan_receivable', 'rental_deposit_asset'))
        OR (${t.kind} = 'liability' AND ${t.subtype} IN ('loan_payable', 'borrowed_money', 'rental_deposit_liability', 'other_liability'))`
    ),
    check('assets_cash_currency_check', sql`${t.subtype} <> 'cash' OR (${t.kind} <> 'cash_account' AND ${t.kind} <> 'savings_deposit') OR ${t.currency} IS NULL OR ${t.currency} = 'KRW'`),
    check('assets_foreign_cash_currency_check', sql`${t.subtype} <> 'foreign_cash' OR (${t.currency} IS NOT NULL AND ${t.currency} <> 'KRW')`),
    check('assets_status_check', sql`${t.status} IN ('active', 'inactive', 'deleted')`),
    check('assets_valuation_mode_check', sql`${t.valuationMode} IN ('market', 'manual')`),
    check('assets_version_check', sql`${t.version} > 0`)
  ]
);

/** 금융 작업 단위(멱등성 보장·결과 재조회·역작업 추적) */
export const operations = app.table(
  'operations',
  {
    /** 작업 고유 ID (UUID) */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 ID (ledgers.id) */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 작업을 요청한 구성원 ID (ledger_members.id) */
    actorMemberId: uuid('actor_member_id').notNull(),
    /** 작업 유형 식별자(초기 잔액 설정, 일괄 납부, 수입 입금, 이체 등) */
    operationType: text('operation_type').notNull(),
    /** 클라이언트 요청 중복 방지용 멱등 키 (UUID) */
    idempotencyKey: uuid('idempotency_key').notNull(),
    /** 동일 멱등 키의 요청 본문 일치 검증용 HMAC */
    requestHash: bytea('request_hash').notNull(),
    /** request_hash 계산에 사용한 키 버전 */
    requestHashKeyVersion: integer('request_hash_key_version').notNull(),
    /** 되돌리기(역작업) 대상 원본 작업 ID (operations.id) */
    reversalOfId: uuid('reversal_of_id'),
    /** 암호화된 작업 응답 캐시(멱등 재요청 시 재반환) */
    resultCipher: bytea('result_cipher'),
    /** 작업 시작(멱등 키 확보) 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 작업 완료 시각(NULL이면 처리 중) */
    completedAt: timestamp('completed_at', { withTimezone: true }),
    /** 응답 캐시 만료 시각 */
    resultExpiresAt: timestamp('result_expires_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('operations_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('operations_ledger_idempotency_unique').on(t.ledgerId, t.idempotencyKey),
    foreignKey({
      name: 'operations_ledger_actor_member_fk',
      columns: [t.ledgerId, t.actorMemberId],
      foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id]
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

/** 자산 잔액·수량·평가액 변동 이력 */
export const assetEvents = app.table(
  'asset_events',
  {
    /** 자산 변동 이력 고유 ID (UUID) */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 ID (ledgers.id) */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 변동 대상 자산 ID (assets.id) */
    assetId: uuid('asset_id').notNull(),
    /** 변동을 일으킨 금융 작업 ID (operations.id) */
    operationId: uuid('operation_id'),
    /** 변동 사유 유형(초기 잔액, 납부, 입금, 수동 조정, 이체 등) */
    kind: text('kind').notNull(),
    /** 변동 값 종류 (balance: 잔액, quantity: 수량, manual_valuation: 수동 평가액) */
    valueKind: text('value_kind').notNull(),
    /** 작업 내 자산 역할 (source: 출금·감소측, destination: 입금·증가측, single: 단일 자산) */
    effectRole: text('effect_role').notNull(),
    /** 암호화된 변동 전 값(최초 등록 시 NULL 가능) */
    beforeCipher: bytea('before_cipher'),
    /** 암호화된 변동 후 값 */
    afterCipher: bytea('after_cipher').notNull(),
    /** 암호화된 증감액(after - before) */
    deltaCipher: bytea('delta_cipher'),
    /** 변동을 기록한 구성원 ID (ledger_members.id) */
    actorMemberId: uuid('actor_member_id').notNull(),
    /** 역처리(취소) 대상 원본 자산 이벤트 ID (asset_events.id) */
    reversesId: uuid('reverses_id'),
    /** 자산 변동 발생 시각 */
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
      foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id]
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

/** 가계부별 월 준비 상태 */
export const ledgerMonths = app.table(
  'ledger_months',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 기준 월, DB에는 해당 월 1일로 저장 */
    month: date('month').notNull(),
    /** 월 예산 준비 상태 */
    budgetState: text('budget_state').notNull(),
    /** 고정 수입·지출 생성 상태 */
    scheduledState: text('scheduled_state').notNull(),
    /** 월 준비·재생성 세대 번호 */
    generation: integer('generation').notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    /** 월별 분류 합계에 영향이 있는 원본 변경마다 트랜잭션에서 증가하는 세대 */
    totalsVersion: bigint('totals_version', { mode: 'bigint' })
      .notNull()
      .default(sql`0`)
  },
  (t) => [
    unique('ledger_months_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('ledger_months_ledger_id_month_unique').on(t.ledgerId, t.month),
    check('ledger_months_rule_1_check', sql`extract(day from month) = 1`),
    check('ledger_months_rule_2_check', sql`generation > 0`),
    check('ledger_months_rule_3_check', sql`totals_version >= 0`)
  ]
);

/** 예산 분류와 기본 예산 */
export const categories = app.table(
  'categories',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 조회·표시에 사용하는 평문 분류명 */
    name: text('name').notNull(),
    /** consumption: 소비 / saving_investment: 저축·투자. 직접 추가는 소비를 기본으로 하고 온보딩 추천의 저축·투자 항목은 명시적으로 지정한다. */
    categoryType: text('category_type').notNull().default('consumption'),
    /** 사용자가 정한 표시 순서 */
    sortOrder: integer('sort_order').notNull(),
    /** active: 활성 inactive: 비활성 */
    status: text('status').notNull(),
    /** 분류 색상 인덱스 */
    color: smallint('color').notNull().default(0),
    /** 분류 아이콘 키 */
    iconKey: text('icon_key').notNull().default('tag'),
    /** 분류의 기본 예산 금액 암호문 */
    defaultBudgetCipher: bytea('default_budget_cipher').notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('categories_ledger_id_id_unique').on(t.ledgerId, t.id),
    index('categories_ledger_id_status_sort_order_idx').on(t.ledgerId, t.status, t.sortOrder),
    index('categories_ledger_id_category_type_status_idx').on(t.ledgerId, t.categoryType, t.status),
    check('categories_rule_1_check', sql`category_type IN ('consumption', 'saving_investment')`),
    check('categories_rule_2_check', sql`status IN ('active', 'inactive')`),
    check('categories_rule_3_check', sql`sort_order >= 0`)
  ]
);

/** 분류 기본 예산과 상태 변경 이력 */
export const categoryBudgetRevisions = app.table(
  'category_budget_revisions',
  {
    /** 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 대상 분류 */
    categoryId: uuid('category_id').notNull(),
    /** 설정이 적용되는 첫 월의 1일 */
    effectiveMonth: date('effective_month').notNull(),
    /** 해당 월의 분류 활성 상태: active / inactive */
    status: text('status').notNull(),
    /** 분류 기본 예산 암호문 */
    defaultBudgetCipher: bytea('default_budget_cipher').notNull(),
    /** 이력 기록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 동일 적용월 내 설정 변경 순서 */
    revision: bigint('revision', { mode: 'bigint' }).notNull()
  },
  (t) => [
    unique('category_budget_revisions_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('category_budget_revisions_version_unique').on(t.ledgerId, t.categoryId, t.effectiveMonth, t.revision),
    foreignKey({ name: 'category_budget_revisions_ledger_category_id_fk', columns: [t.ledgerId, t.categoryId], foreignColumns: [categories.ledgerId, categories.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('category_budget_revisions_rule_1_check', sql`status IN ('active', 'inactive')`),
    check('category_budget_revisions_rule_2_check', sql`extract(day from effective_month) = 1`),
    check('category_budget_revisions_rule_3_check', sql`revision > 0`)
  ]
);

/** 월별 분류 예산 */
export const monthlyBudgets = app.table(
  'monthly_budgets',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** ledger_months 테이블의 대상 레코드 식별자 */
    monthId: uuid('month_id').notNull(),
    /** categories 테이블의 대상 레코드 식별자 */
    categoryId: uuid('category_id').notNull(),
    /** 해당 월 분류 예산 암호문 */
    budgetCipher: bytea('budget_cipher').notNull(),
    /** 기존 월별 예산에 저장된 시작 이월금 암호문. 결산은 ledger_initial_carryovers를 조회한다. */
    initialCarryCipher: bytea('initial_carry_cipher'),
    /** 낙관적 동시 수정 검사용 버전 번호 */
    version: bigint('version', { mode: 'bigint' }).notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('monthly_budgets_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('monthly_budgets_ledger_id_month_id_category_id_unique').on(t.ledgerId, t.monthId, t.categoryId),
    foreignKey({ name: 'monthly_budgets_ledger_month_id_fk', columns: [t.ledgerId, t.monthId], foreignColumns: [ledgerMonths.ledgerId, ledgerMonths.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'monthly_budgets_ledger_category_id_fk', columns: [t.ledgerId, t.categoryId], foreignColumns: [categories.ledgerId, categories.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('monthly_budgets_ledger_category_id_idx').on(t.ledgerId, t.categoryId)
  ]
);

/** 가계부의 기준월과 분류별로 보존하는 시작 이월금 */
export const ledgerInitialCarryovers = app.table(
  'ledger_initial_carryovers',
  {
    /** 이월금 식별자. 이전 데이터는 암호문 인증에 사용된 예산 ID를 유지한다. */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id').notNull(),
    /** 이월금을 입력한 기준월 식별자 */
    monthId: uuid('month_id').notNull(),
    /** 이월금을 배정한 분류 식별자 */
    categoryId: uuid('category_id').notNull(),
    /** 해당 기준월 분류의 시작 이월금 암호문 */
    amountCipher: bytea('amount_cipher').notNull()
  },
  (t) => [
    unique('ledger_initial_carryovers_ledger_month_category_unique').on(t.ledgerId, t.monthId, t.categoryId),
    foreignKey({ name: 'ledger_initial_carryovers_month_fk', columns: [t.ledgerId, t.monthId], foreignColumns: [ledgerMonths.ledgerId, ledgerMonths.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'ledger_initial_carryovers_category_fk', columns: [t.ledgerId, t.categoryId], foreignColumns: [categories.ledgerId, categories.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('ledger_initial_carryovers_ledger_category_idx').on(t.ledgerId, t.categoryId)
  ]
);

/** 월별 분류 예산과 지출 합계 */
export const monthlyCategoryTotals = app.table(
  'monthly_category_totals',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** ledger_months 테이블의 대상 레코드 식별자 */
    monthId: uuid('month_id').notNull(),
    /** categories 테이블의 대상 레코드 식별자 */
    categoryId: uuid('category_id').notNull(),
    /** 해당 월 분류별 생활비 지출 단월 합계 암호문 */
    expenseCipher: bytea('expense_cipher').notNull(),
    /** 집계가 반영한 원본의 버전 */
    sourceVersion: bigint('source_version', { mode: 'bigint' }).notNull(),
    /** 월별 분류 합계를 계산한 로직 버전 */
    calculationVersion: integer('calculation_version').notNull().default(0),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    /** 해당 월 분류의 예산 단월 합계 암호문 */
    budgetCipher: bytea('budget_cipher').notNull(),
    /** 구성원별 지출 단월 합계 JSON 암호문 */
    expenseByMemberCipher: bytea('expense_by_member_cipher').notNull(),
    /** 분류·구성원별 고정·변동·할부 지출 합계 암호문. 기존 캐시는 다음 집계 시 채운다. */
    expenseStructureCipher: bytea('expense_structure_cipher')
  },
  (t) => [
    unique('monthly_category_totals_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('monthly_category_totals_ledger_id_month_id_category_id_unique').on(t.ledgerId, t.monthId, t.categoryId),
    foreignKey({ name: 'monthly_category_totals_ledger_month_id_fk', columns: [t.ledgerId, t.monthId], foreignColumns: [ledgerMonths.ledgerId, ledgerMonths.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'monthly_category_totals_ledger_category_id_fk', columns: [t.ledgerId, t.categoryId], foreignColumns: [categories.ledgerId, categories.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('monthly_category_totals_ledger_category_id_idx').on(t.ledgerId, t.categoryId)
  ]
);

/** 월별 구성원별 수입 합계 캐시 */
export const monthlyIncomeTotals = app.table(
  'monthly_income_totals',
  {
    /** 집계 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 수입이 예산에 반영되는 기준 월 */
    budgetMonth: date('budget_month').notNull(),
    /** 구성원별 지급·공제·순수입 합계 JSON 암호문 */
    totalsCipher: bytea('totals_cipher'),
    /** 원본 수입 또는 지급·공제 항목이 변경될 때 증가하는 세대 */
    sourceVersion: bigint('source_version', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    /** 집계 암호문에 반영된 원본 세대 */
    calculatedVersion: bigint('calculated_version', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    /** 월별 수입 합계를 계산한 로직 버전 */
    calculationVersion: integer('calculation_version').notNull().default(0),
    /** 서버가 기록한 마지막 집계 갱신 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('monthly_income_totals_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('monthly_income_totals_ledger_id_budget_month_unique').on(t.ledgerId, t.budgetMonth),
    check('monthly_income_totals_month_check', sql`extract(day from ${t.budgetMonth}) = 1`),
    check('monthly_income_totals_source_version_check', sql`${t.sourceVersion} >= 0`),
    check('monthly_income_totals_calculated_version_check', sql`${t.calculatedVersion} >= 0 AND ${t.calculatedVersion} <= ${t.sourceVersion}`)
  ]
);

/** 연도·분류별 예산과 지출 합계 */
export const annualCategoryTotals = app.table(
  'annual_category_totals',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 기준 연도 */
    year: integer('year').notNull(),
    /** categories 테이블의 대상 레코드 식별자 */
    categoryId: uuid('category_id').notNull(),
    /** 해당 연도 분류 예산 합계 암호문 */
    budgetCipher: bytea('budget_cipher').notNull(),
    /** 해당 연도 분류 지출 합계 암호문 */
    expenseCipher: bytea('expense_cipher').notNull(),
    /** 구성원별 지출 연간 합계 JSON 암호문 */
    expenseByMemberCipher: bytea('expense_by_member_cipher').notNull(),
    /** 연간 집계가 반영한 월별 원본 세대의 합 */
    sourceVersion: bigint('source_version', { mode: 'bigint' }).notNull(),
    /** 월별 집계와 연간 합계를 계산한 로직 버전 */
    calculationVersion: integer('calculation_version').notNull().default(0),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('annual_category_totals_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('annual_category_totals_ledger_id_year_category_id_unique').on(t.ledgerId, t.year, t.categoryId),
    foreignKey({ name: 'annual_category_totals_ledger_category_id_fk', columns: [t.ledgerId, t.categoryId], foreignColumns: [categories.ledgerId, categories.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('annual_category_totals_year_check', sql`${t.year} BETWEEN 2000 AND 2100`),
    check('annual_category_totals_source_version_check', sql`${t.sourceVersion} >= 0`)
  ]
);

/** 공용 외화·금·은 참고 시세 */
export const marketPrices = app.table(
  'market_prices',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** exchange_rate: 환율 gold: 금 시세 silver: 은 시세 */
    priceKind: text('price_kind').notNull(),
    /** 가격을 적용할 통화·귀금속의 기준 수량과 단위 */
    baseUnit: text('base_unit').notNull(),
    /** 공통 시세의 기준 통화 코드 */
    quoteCurrency: char('quote_currency', { length: 3 }).notNull(),
    /** 공통 시세의 정확한 십진수 가격 */
    price: numeric('price').notNull(),
    /** 공통 시세 제공처 */
    provider: text('provider').notNull(),
    /** 제공처의 가격 기준 유형 */
    priceType: text('price_type').notNull(),
    /** 시세 제공처의 가격 기준 시각 */
    quotedAt: timestamp('quoted_at', { withTimezone: true }).notNull(),
    /** 시세를 서버가 조회한 시각 */
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull()
  },
  (t) => [
    index('market_prices_price_kind_base_unit_quote_currency_quoted_at_idx').on(t.priceKind, t.baseUnit, t.quoteCurrency, t.quotedAt),
    check('market_prices_rule_1_check', sql`price_kind IN ('exchange_rate', 'gold', 'silver')`),
    check('market_prices_rule_2_check', sql`price >= 0`)
  ]
);

/** 공용 카드사별 결제일 기준 청구 이용기간 */
export const cardIssuerBillingCycles = app.table(
  'card_issuer_billing_cycles',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 카드사 표준 명칭 (예: 신한카드, KB국민카드, 삼성카드, 현대카드) */
    issuer: text('issuer').notNull(),
    /** 카드 결제일 (1~31) */
    paymentDay: smallint('payment_day').notNull(),
    /** 청구 월 기준 이용 시작월 오프셋 (-2: 전전월, -1: 전월, 0: 당월) */
    startMonthOffset: smallint('start_month_offset').notNull(),
    /** 이용 시작일 (1~31) */
    startDay: smallint('start_day').notNull(),
    /** 청구 월 기준 이용 종료월 오프셋 (-1: 전월, 0: 당월) */
    endMonthOffset: smallint('end_month_offset').notNull(),
    /** 이용 종료일 (0: 해당 월 말일, 1~31: 지정 일자) */
    endDay: smallint('end_day').notNull(),
    /** 전월 1일~전월 말일과 일치하는 권장 결제일 여부 */
    isMonthEndAligned: boolean('is_month_end_aligned').notNull().default(false),
    /** 카드사별 특수 안내 및 비고 */
    notes: text('notes'),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('card_issuer_billing_cycles_issuer_payment_day_unique').on(t.issuer, t.paymentDay),
    check('card_issuer_billing_cycles_payment_day_check', sql`payment_day BETWEEN 1 AND 31`),
    check('card_issuer_billing_cycles_start_day_check', sql`start_day BETWEEN 1 AND 31`),
    check('card_issuer_billing_cycles_end_day_check', sql`end_day BETWEEN 0 AND 31`),
    check('card_issuer_billing_cycles_start_offset_check', sql`start_month_offset BETWEEN -2 AND 0`),
    check('card_issuer_billing_cycles_end_offset_check', sql`end_month_offset BETWEEN -1 AND 0`)
  ]
);

/** 공용 카드 상품 */
export const cardProducts = app.table(
  'card_products',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 카드 발급사 명칭 */
    issuer: text('issuer').notNull(),
    /** 공용 카드 상품명 */
    productName: text('product_name').notNull(),
    /** 카드 상품의 제휴 금융기관 명칭 */
    partner: text('partner'),
    /** 동일 상품의 발급 버전 또는 에디션 */
    edition: text('edition'),
    /** credit: 신용카드 debit: 체크카드 */
    cardType: text('card_type').notNull(),
    /** 직접 등록 검수 전 소속 가계부 식별자. NULL이면 공용 상품 */
    submittedLedgerId: uuid('submitted_ledger_id').references(() => ledgers.id, { onDelete: 'set null', onUpdate: 'restrict' }),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull()
  },
  (t) => [index('card_products_submitted_ledger_id_idx').on(t.submittedLedgerId), check('card_products_rule_1_check', sql`card_type IN ('credit', 'debit')`)]
);

/** 공용 카드 조건 버전 */
export const cardConditions = app.table(
  'card_conditions',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** card_products 테이블의 대상 레코드 식별자 */
    productId: uuid('product_id').references(() => cardProducts.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 공용 카드 조건의 버전 */
    version: integer('version').notNull(),
    /** 카드 실적을 산정하는 기간 규칙 */
    performancePeriod: text('performance_period').notNull(),
    /** first_month_total: 첫 회차 결제월에 승인액 전체 인정, monthly_payment: 매 회차 납부액 인정 */
    installmentRule: text('installment_rule').notNull().default('first_month_total'),
    /** 카드 조건을 확인한 공식 자료 주소 */
    sourceUrl: text('source_url').notNull(),
    /** 카드 조건 확인·검수 시각 */
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    /** 카드 조건의 운영자 검수 상태 */
    reviewStatus: text('review_status').notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 카드사 공식 적용일. NULL은 확인되지 않은 상태이며 자동 적용할 수 없음 */
    effectiveOn: date('effective_on'),
    /** 기존 공용 실적 제외 조건 구조화 정보. 이전 데이터 보존용 */
    exclusionRules: jsonb('exclusion_rules'),
    /** 공용 실적 제외 조건 문장. NULL은 미확인 */
    exclusionText: text('exclusion_text'),
    /** 공식 자료에서 확인한 실적 산정 기간과 기준·단계 설명 */
    performanceDescription: text('performance_description'),
    /** 공용 조건의 혜택 설명 */
    benefitDescription: text('benefit_description')
  },
  (t) => [
    index('card_conditions_product_id_version_idx').on(t.productId, t.version),
    check('card_conditions_installment_rule_check', sql`installment_rule IN ('first_month_total', 'monthly_payment')`)
  ]
);

/** 카드 조건별 실적 산정 규칙 */
export const cardPerformanceRules = app.table(
  'card_performance_rules',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** card_conditions 테이블의 대상 레코드 식별자 */
    conditionId: uuid('condition_id')
      .notNull()
      .references(() => cardConditions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 카드 조건 내 실적 규칙 표시 순서 */
    sortOrder: integer('sort_order').notNull().default(0),
    /** 실적 규칙 명칭 (예: 월간 실적, 직전 3개월 월평균, 연간 실적) */
    name: text('name').notNull(),
    /** fixed: 고정 기간 / rolling: 이동 기간 / none: 실적 조건 없음 */
    periodType: text('period_type').notNull(),
    /** month: 월 / quarter: 달력 분기 / year: 연 / none: 없음 */
    periodUnit: text('period_unit').notNull(),
    /** 산정 기간 길이 (예: 1, 3, 6, 12) */
    periodLength: integer('period_length').notNull().default(1),
    /** calendar_month: 달력 월 / calendar_quarter: 달력 분기 / calendar_year: 달력 연도 / annual_fee_month: 연회비 결제월 기준 카드사 회원 합산 / card_issued_month: 카드 발급일 기준 / anchor_month: 기준월 / none: 없음 */
    anchorType: text('anchor_type').notNull(),
    /** anchor_type이 anchor_month일 때 기준 시작 월(1~12) */
    anchorMonth: smallint('anchor_month'),
    /** 기준 기간 대비 이동 오프셋. 달력 분기는 당분기 0, 직전 분기 -1 */
    periodOffset: integer('period_offset').notNull().default(-1),
    /** sum: 합계 / average: 월평균 / none: 없음 */
    aggregationType: text('aggregation_type').notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('card_performance_rules_condition_id_sort_order_unique').on(t.conditionId, t.sortOrder),
    check('card_performance_rules_period_type_check', sql`period_type IN ('fixed', 'rolling', 'none')`),
    check('card_performance_rules_period_unit_check', sql`period_unit IN ('month', 'quarter', 'year', 'none')`),
    check('card_performance_rules_anchor_type_check', sql`anchor_type IN ('calendar_month', 'calendar_quarter', 'calendar_year', 'annual_fee_month', 'card_issued_month', 'anchor_month', 'none')`),
    check(
      'card_performance_rules_quarter_check',
      sql`(period_unit <> 'quarter' AND anchor_type <> 'calendar_quarter') OR (period_unit = 'quarter' AND anchor_type = 'calendar_quarter' AND period_type = 'fixed' AND period_length = 1 AND aggregation_type = 'sum' AND period_offset IN (-1, 0))`
    ),
    check('card_performance_rules_aggregation_type_check', sql`aggregation_type IN ('sum', 'average', 'none')`),
    check('card_performance_rules_period_length_check', sql`period_length >= 0`),
    check('card_performance_rules_anchor_month_check', sql`(anchor_month IS NULL OR anchor_month BETWEEN 1 AND 12)`)
  ]
);

/** 카드 조건별 실적 단계 */
export const cardConditionTiers = app.table(
  'card_condition_tiers',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** card_conditions 테이블의 대상 레코드 식별자 */
    conditionId: uuid('condition_id')
      .notNull()
      .references(() => cardConditions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** card_performance_rules 테이블의 대상 레코드 식별자 */
    performanceRuleId: uuid('performance_rule_id').references(() => cardPerformanceRules.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 카드 실적 단계 순서 */
    rank: integer('rank').notNull(),
    /** 공용 조건의 실적 기준 금액(원) */
    threshold: bigint('threshold', { mode: 'bigint' }),
    /** 공용 조건의 단계별 혜택 */
    benefitText: text('benefit_text')
  },
  (t) => [unique('card_condition_tiers_rule_id_rank_unique').on(t.performanceRuleId, t.rank), index('card_condition_tiers_condition_id_rank_idx').on(t.conditionId, t.rank)]
);

/** 가계부 구성원이 등록한 카드 */
export const cards = app.table(
  'cards',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 자산·카드·수입 등의 소유·귀속 구성원 */
    ownerMemberId: uuid('owner_member_id').notNull(),
    /** 가계부 내 등록을 수행한 구성원 */
    createdBy: uuid('created_by').notNull(),
    /** card_conditions 테이블의 대상 레코드 식별자 */
    conditionId: uuid('condition_id')
      .notNull()
      .references(() => cardConditions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 표시 이름 암호문 */
    displayNameCipher: bytea('display_name_cipher').notNull(),
    /** 숫자 네 자리 카드 식별 값 암호문, 앞자리 0 보존 */
    lastFourCipher: bytea('last_four_cipher').notNull(),
    /** assets 테이블의 대상 레코드 식별자 */
    paymentAssetId: uuid('payment_asset_id').notNull(),
    /** assets 테이블의 대상 레코드 식별자 */
    fundingAssetId: uuid('funding_asset_id').notNull(),
    /** 신용카드 결제일의 일 숫자 */
    paymentDay: smallint('payment_day'),
    /** 연회비 결제월(1~12), 모르면 null */
    annualFeeMonth: smallint('annual_fee_month'),
    /** 카드 플레이트 색상 프리셋 키, null이면 카드사 기본 색상 */
    plateColor: text('plate_color'),
    /** 카드 플레이트 방향(vertical | horizontal) */
    plateOrientation: text('plate_orientation').notNull().default('vertical'),
    /** 카드 플레이트 표시 레이블 암호문, null이면 카드사 기본 약칭 */
    plateLabelCipher: bytea('plate_label_cipher'),
    /** 카드 발급 달력 날짜 */
    issuedOn: date('issued_on'),
    /** active: 활성 inactive: 사용 중지 deleted: 논리 삭제 */
    status: text('status').notNull(),
    /** 같은 유형 내 표시 순서 */
    sortOrder: integer('sort_order').notNull().default(0),
    /** 낙관적 동시 수정 검사용 버전 번호 */
    version: bigint('version', { mode: 'bigint' }).notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    /** 카드사 명칭 암호문. 직접 입력 및 공용 상품 선택 시 카드별 사본 */
    issuerCipher: bytea('issuer_cipher').notNull(),
    /** credit: 신용 / debit: 체크. 공용 상품 선택 시에도 카드에 확정 사본 저장 */
    cardType: text('card_type').notNull()
  },
  (t) => [
    check('cards_annual_fee_month_check', sql`annual_fee_month BETWEEN 1 AND 12`),
    check('cards_plate_orientation_check', sql`plate_orientation IN ('vertical', 'horizontal')`),
    check(
      'cards_plate_color_check',
      sql`plate_color IS NULL OR plate_color IN ('obsidian', 'charcoal', 'slate', 'ash', 'cloud', 'silver', 'pearl', 'espresso', 'bronze', 'tangerine', 'amber', 'mustard', 'lemon', 'champagne', 'sand', 'wine', 'rose', 'crimson', 'scarlet', 'coral', 'blush', 'plum', 'violet', 'lavender', 'navy', 'indigo', 'ocean', 'sky', 'aqua', 'forest', 'olive', 'emerald', 'teal', 'lime', 'mint', 'sage')`
    ),
    unique('cards_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'cards_ledger_owner_member_id_fk', columns: [t.ledgerId, t.ownerMemberId], foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('cards_ledger_owner_member_id_idx').on(t.ledgerId, t.ownerMemberId),
    index('cards_ledger_status_owner_idx').on(t.ledgerId, t.status, t.ownerMemberId),
    foreignKey({ name: 'cards_ledger_created_by_fk', columns: [t.ledgerId, t.createdBy], foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('cards_ledger_created_by_idx').on(t.ledgerId, t.createdBy),
    index('cards_ledger_condition_id_idx').on(t.ledgerId, t.conditionId),
    foreignKey({ name: 'cards_ledger_payment_asset_id_fk', columns: [t.ledgerId, t.paymentAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('cards_ledger_payment_asset_id_idx').on(t.ledgerId, t.paymentAssetId),
    foreignKey({ name: 'cards_ledger_funding_asset_id_fk', columns: [t.ledgerId, t.fundingAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('cards_ledger_funding_asset_id_idx').on(t.ledgerId, t.fundingAssetId),
    check('cards_rule_1_check', sql`status IN ('active', 'inactive', 'deleted')`),
    check('cards_rule_2_check', sql`card_type IN ('credit', 'debit')`),
    check('cards_rule_3_check', sql`(payment_day IS NULL OR payment_day BETWEEN 1 AND 31)`),
    check('cards_rule_4_check', sql`version > 0`)
  ]
);

/** 카드별 조건 적용 이력 */
export const cardConditionAssignments = app.table(
  'card_condition_assignments',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** cards 테이블의 대상 레코드 식별자 */
    cardId: uuid('card_id').notNull(),
    /** card_conditions 테이블의 대상 레코드 식별자 */
    conditionId: uuid('condition_id')
      .notNull()
      .references(() => cardConditions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 카드사의 조건이 실제로 적용되기 시작하는 날짜 */
    effectiveOn: date('effective_on').notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('card_condition_assignments_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('card_assignments_effective_unique').on(t.ledgerId, t.cardId, t.effectiveOn),
    foreignKey({ name: 'card_condition_assignments_ledger_card_id_fk', columns: [t.ledgerId, t.cardId], foreignColumns: [cards.ledgerId, cards.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('card_condition_assignments_ledger_condition_id_idx').on(t.ledgerId, t.conditionId)
  ]
);

/** 고정 수입·지출 설정 */
export const recurringRules = app.table(
  'recurring_rules',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** income: 고정 수입 expense: 고정 지출 */
    kind: text('kind').notNull(),
    /** 자산·카드·수입 등의 소유·귀속 구성원 */
    ownerMemberId: uuid('owner_member_id').notNull(),
    /** 지출 실사용 구성원 식별자 */
    userMemberId: uuid('user_member_id'),
    /** cards 테이블의 대상 레코드 식별자 */
    cardId: uuid('card_id'),
    /** assets 테이블의 대상 레코드 식별자 */
    assetId: uuid('asset_id'),
    /** 계좌 이체 고정 지출의 준비금 송금 계좌 */
    fundingAssetId: uuid('funding_asset_id'),
    /** categories 테이블의 대상 레코드 식별자 */
    categoryId: uuid('category_id'),
    /** 매월 예정일의 일 숫자 */
    dayOfMonth: smallint('day_of_month').notNull(),
    /** 주말·공휴일 발생 시 반영일 보정 방식: none | previous_business_day | next_business_day */
    holidayAdjustment: text('holiday_adjustment').notNull().default('none'),
    /** 고정수입 입금월 대비 예산 반영월 차이 (expense는 NULL) */
    incomeMonthOffset: smallint('income_month_offset'),
    /** 수입 또는 반복 거래 내용 암호문 */
    titleCipher: bytea('title_cipher').notNull(),
    /** 수입 지급처 또는 지출 사용처 암호문 */
    payerCipher: bytea('payer_cipher'),
    /** 고정 지출의 예정 금액 암호문 (income은 NULL) */
    expenseAmountCipher: bytea('expense_amount_cipher'),
    /** active: 활성 paused: 일시중지 deleted: 논리 삭제 */
    status: text('status').notNull(),
    /** 낙관적 동시 수정 검사용 버전 번호 */
    version: bigint('version', { mode: 'bigint' }).notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    /** kind=income일 때 incomes.income_type과 동일 코드 필수; expense는 NULL */
    incomeType: text('income_type'),
    /** 고정 수입의 상용·일용 등 수입 종류별 기본 사실과 구조 버전 암호문 */
    incomeDetailsCipher: bytea('income_details_cipher'),
    /** 고정 지출의 카드사 할인 예정 금액 암호문 */
    discountAmountCipher: bytea('discount_amount_cipher'),
    /** 고정 지출의 예정 포인트 적립량 암호문 */
    cardPointsCipher: bytea('card_points_cipher'),
    /** 고정 지출 카드 결제 시 카드 이용 실적 반영 여부 */
    performanceIncluded: boolean('performance_included'),
    /** 할인 고정 지출의 사용자 확인 카드 실적 기준: 승인액 전체, 할인 후 결제액, 실적 제외 */
    discountPerformanceRule: text('discount_performance_rule'),
    /** 고정 지출의 연말정산·현금영수증·사업경비 등 세무 정보 암호문 */
    expenseDetailsCipher: bytea('expense_details_cipher')
  },
  (t) => [
    unique('recurring_rules_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'recurring_rules_ledger_owner_member_id_fk', columns: [t.ledgerId, t.ownerMemberId], foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('recurring_rules_ledger_owner_member_id_idx').on(t.ledgerId, t.ownerMemberId),
    foreignKey({ name: 'recurring_rules_ledger_user_member_id_fk', columns: [t.ledgerId, t.userMemberId], foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('recurring_rules_ledger_user_member_id_idx').on(t.ledgerId, t.userMemberId),
    foreignKey({ name: 'recurring_rules_ledger_card_id_fk', columns: [t.ledgerId, t.cardId], foreignColumns: [cards.ledgerId, cards.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('recurring_rules_ledger_card_id_idx').on(t.ledgerId, t.cardId),
    foreignKey({ name: 'recurring_rules_ledger_asset_id_fk', columns: [t.ledgerId, t.assetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'recurring_rules_ledger_funding_asset_id_fk', columns: [t.ledgerId, t.fundingAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('recurring_rules_ledger_funding_asset_id_idx').on(t.ledgerId, t.fundingAssetId),
    index('recurring_rules_ledger_asset_id_idx').on(t.ledgerId, t.assetId),
    foreignKey({ name: 'recurring_rules_ledger_category_id_fk', columns: [t.ledgerId, t.categoryId], foreignColumns: [categories.ledgerId, categories.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('recurring_rules_ledger_category_id_idx').on(t.ledgerId, t.categoryId),
    index('recurring_rules_ledger_id_kind_status_idx').on(t.ledgerId, t.kind, t.status),
    check('recurring_rules_rule_1_check', sql`kind IN ('income', 'expense')`),
    check('recurring_rules_rule_2_check', sql`status IN ('active', 'paused', 'deleted')`),
    check('recurring_rules_rule_3_check', sql`day_of_month BETWEEN 1 AND 31`),
    check('recurring_rules_rule_5_check', sql`version > 0`),
    check('recurring_rules_rule_6_check', sql`(kind = 'income' AND income_type IS NOT NULL) OR (kind = 'expense' AND income_type IS NULL)`),
    check('recurring_rules_discount_performance_rule_check', sql`${t.discountPerformanceRule} IS NULL OR ${t.discountPerformanceRule} IN ('approved_amount', 'actual_paid', 'excluded')`)
  ]
);

/** 고정 수입·지출 설정 이력 */
export const recurringRuleRevisions = app.table(
  'recurring_rule_revisions',
  {
    /** 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 원본 고정 수입·지출 설정 */
    ruleId: uuid('rule_id').notNull(),
    /** 설정이 적용되는 첫 월의 1일 */
    effectiveMonth: date('effective_month').notNull(),
    /** 동일 적용월 변경 순서 */
    revision: bigint('revision', { mode: 'bigint' }).notNull(),
    /** active / paused / deleted */
    status: text('status').notNull(),
    /** 해당 설정의 내용·금액·지급공제와 결제수단 등 필수 정보의 버전된 암호문 사본 */
    snapshotCipher: bytea('snapshot_cipher').notNull(),
    /** 이력 기록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('recurring_rule_revisions_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('recurring_rule_revisions_version_unique').on(t.ledgerId, t.ruleId, t.effectiveMonth, t.revision),
    foreignKey({ name: 'recurring_rule_revisions_ledger_rule_id_fk', columns: [t.ledgerId, t.ruleId], foreignColumns: [recurringRules.ledgerId, recurringRules.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('recurring_rule_revisions_rule_1_check', sql`status IN ('active', 'paused', 'deleted')`),
    check('recurring_rule_revisions_rule_2_check', sql`extract(day from effective_month) = 1`),
    check('recurring_rule_revisions_rule_3_check', sql`revision > 0`)
  ]
);

/** 고정 수입의 지급·공제 항목 */
export const recurringIncomeItems = app.table(
  'recurring_income_items',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** recurring_rules 테이블의 대상 레코드 식별자 */
    ruleId: uuid('rule_id').notNull(),
    /** payment: 지급 deduction: 공제 */
    itemType: text('item_type').notNull(),
    /** 지급·공제 항목명 암호문 */
    labelCipher: bytea('label_cipher').notNull(),
    /** 해당 레코드의 금액 암호문 */
    amountCipher: bytea('amount_cipher'),
    /** 사용자가 확인한 지급 항목 과세·비과세 구분 암호문 */
    taxClassCipher: bytea('tax_class_cipher'),
    /** 수입 기본 항목의 출처 코드 */
    templateCode: text('template_code'),
    /** 사용자가 정한 표시 순서 */
    sortOrder: integer('sort_order').notNull()
  },
  (t) => [
    unique('recurring_income_items_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'recurring_income_items_ledger_rule_id_fk', columns: [t.ledgerId, t.ruleId], foreignColumns: [recurringRules.ledgerId, recurringRules.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('recurring_income_items_ledger_id_rule_id_sort_order_idx').on(t.ledgerId, t.ruleId, t.sortOrder),
    check('recurring_income_items_rule_1_check', sql`item_type IN ('payment', 'deduction')`)
  ]
);

/** 삭제·복구 사건 전달 기록 */
export const deletionOutbox = app.table(
  'deletion_outbox',
  {
    /** 삭제 요청 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** account: 계정 / ledger: 가계부 */
    targetKind: text('target_kind').notNull(),
    /** 삭제 대상의 기존 내부 UUID. 삭제 후에도 참조할 수 있도록 FK 없음 */
    targetId: uuid('target_id').notNull(),
    /** 삭제 요청 시각 */
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull(),
    /** 독립 저장소에 내구성 있는 기록 확인 시각 */
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    /** 대상별 독립 저장소에서 할당하는 단조 증가 사건 번호 */
    targetSeq: bigint('target_seq', { mode: 'bigint' }).notNull(),
    /** account_withdrawal: 탈퇴 / ledger_delete_requested: 삭제 요청 / ledger_restored: 복구 / ledger_purged: 영구 삭제 / recovery_revoked: 복구 불가 */
    eventKind: text('event_kind').notNull(),
    /** 계정·운영자 관리 작업의 별도 멱등 요청 키 */
    idempotencyKey: uuid('idempotency_key').notNull()
  },
  (t) => [
    unique('deletion_outbox_target_sequence_unique').on(t.targetKind, t.targetId, t.targetSeq),
    unique('deletion_outbox_idempotency_unique').on(t.targetKind, t.targetId, t.idempotencyKey, t.eventKind),
    index('deletion_outbox_delivery_idx').on(t.deliveredAt, t.requestedAt),
    check('deletion_outbox_rule_1_check', sql`target_kind IN ('account', 'ledger')`),
    check('deletion_outbox_rule_2_check', sql`event_kind IN ('account_withdrawal', 'ledger_delete_requested', 'ledger_restored', 'ledger_purged', 'recovery_revoked')`),
    check('deletion_outbox_rule_3_check', sql`target_seq > 0`)
  ]
);

/** 변경 감사 기록 */
export const auditEvents = app.table(
  'audit_events',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id').references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 변경을 수행한 가계부 구성원 */
    actorMemberId: uuid('actor_member_id'),
    /** operations 테이블의 대상 레코드 식별자 */
    operationId: uuid('operation_id'),
    /** 감사 대상 레코드의 종류 */
    entityType: text('entity_type').notNull(),
    /** 감사 대상 레코드의 식별자 */
    entityId: uuid('entity_id').notNull(),
    /** 사용자가 확정한 처리 또는 감사 행동 종류 */
    action: text('action').notNull(),
    /** 변경 이전 값의 암호문 */
    beforeCipher: bytea('before_cipher'),
    /** 변경 이후 값의 암호문 */
    afterCipher: bytea('after_cipher'),
    /** 서버가 기록한 사건 발생 시각 */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    /** member: 가계부 구성원 / account: 계정 / account_deleted: 탈퇴 계정의 가명 처리 이력 / operator: 운영자 / system: 자동 작업 */
    actorKind: text('actor_kind').notNull(),
    /** 계정 단위 주체. 탈퇴 시 계정 식별 연결 제거 */
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 운영자·시스템의 감사용 가명 식별 참조. 금융·인증 비밀 저장 금지 */
    actorRef: bytea('actor_ref')
  },
  (t) => [
    unique('audit_events_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'audit_events_ledger_actor_member_id_fk', columns: [t.ledgerId, t.actorMemberId], foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('audit_events_ledger_actor_member_id_idx').on(t.ledgerId, t.actorMemberId),
    foreignKey({ name: 'audit_events_ledger_operation_id_fk', columns: [t.ledgerId, t.operationId], foreignColumns: [operations.ledgerId, operations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('audit_events_ledger_operation_id_idx').on(t.ledgerId, t.operationId),
    index('audit_events_actor_user_id_idx').on(t.actorUserId),
    index('audit_events_ledger_id_entity_type_entity_id_occurred_at_idx').on(t.ledgerId, t.entityType, t.entityId, t.occurredAt),
    check(
      'audit_events_rule_1_check',
      sql`(actor_kind = 'member' AND ledger_id IS NOT NULL AND actor_member_id IS NOT NULL AND actor_user_id IS NULL AND actor_ref IS NULL) OR (actor_kind = 'account' AND actor_user_id IS NOT NULL AND actor_member_id IS NULL AND actor_ref IS NULL) OR (actor_kind IN ('account_deleted', 'operator', 'system') AND actor_ref IS NOT NULL AND actor_user_id IS NULL AND actor_member_id IS NULL)`
    )
  ]
);

/** 월별 수입 */
export const incomes = app.table(
  'incomes',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 자산·카드·수입 등의 소유·귀속 구성원 */
    ownerMemberId: uuid('owner_member_id').notNull(),
    /** assets 테이블의 대상 레코드 식별자 */
    assetId: uuid('asset_id').notNull(),
    /** employment: 근로소득 business: 사업소득 interest: 이자소득 dividend: 배당소득 pension: 연금소득 other_income: 기타소득 retirement: 퇴직소득 asset_disposal: 자산 처분 other_receipt: 기타 입금 */
    incomeType: text('income_type').notNull(),
    /** 수입 또는 반복 거래 내용 암호문 */
    titleCipher: bytea('title_cipher').notNull(),
    /** 수입 지급처 또는 지출 사용처 암호문 */
    payerCipher: bytea('payer_cipher'),
    /** 입금일 또는 입금 예정일 */
    paymentDate: date('payment_date'),
    /** 생활비·월별 예산에 반영되는 월 */
    budgetMonth: date('budget_month').notNull(),
    /** 소득이 발생한 귀속 월 */
    attributionMonth: date('attribution_month').notNull(),
    /** pending: 입금 예정 received: 입금 완료 */
    status: text('status').notNull(),
    /** recurring_rules 테이블의 대상 레코드 식별자 */
    sourceRuleId: uuid('source_rule_id'),
    /** 월 준비·재생성 세대 번호 */
    generation: integer('generation'),
    /** 낙관적 동시 수정 검사용 버전 번호 */
    version: bigint('version', { mode: 'bigint' }).notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    /** 사용자 확인을 거친 논리 삭제 시각, 활성 기록은 NULL */
    deletedAt: timestamp('deleted_at', { withTimezone: true })
  },
  (t) => [
    unique('incomes_ledger_id_id_unique').on(t.ledgerId, t.id),
    uniqueIndex('incomes_active_rule_month_unique')
      .on(t.ledgerId, t.sourceRuleId, t.budgetMonth)
      .where(sql`${t.sourceRuleId} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    index('incomes_active_month_status_idx')
      .on(t.ledgerId, t.budgetMonth, t.status, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    index('incomes_pending_payment_date_idx')
      .on(t.ledgerId, t.paymentDate)
      .where(sql`${t.deletedAt} IS NULL AND ${t.status} = 'pending'`),
    index('incomes_active_attribution_type_idx')
      .on(t.ledgerId, t.attributionMonth, t.incomeType)
      .where(sql`${t.deletedAt} IS NULL`),
    foreignKey({ name: 'incomes_ledger_owner_member_id_fk', columns: [t.ledgerId, t.ownerMemberId], foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('incomes_ledger_owner_member_id_idx').on(t.ledgerId, t.ownerMemberId),
    foreignKey({ name: 'incomes_ledger_asset_id_fk', columns: [t.ledgerId, t.assetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('incomes_ledger_asset_id_idx').on(t.ledgerId, t.assetId),
    foreignKey({ name: 'incomes_ledger_source_rule_id_fk', columns: [t.ledgerId, t.sourceRuleId], foreignColumns: [recurringRules.ledgerId, recurringRules.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('incomes_ledger_source_rule_id_idx').on(t.ledgerId, t.sourceRuleId)
  ]
);

/** 월별 수입 지급·공제 항목 */
export const incomeItems = app.table(
  'income_items',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** incomes 테이블의 대상 레코드 식별자 */
    incomeId: uuid('income_id').notNull(),
    /** payment: 지급 deduction: 공제 */
    itemType: text('item_type').notNull(),
    /** 지급·공제 항목명 암호문 */
    labelCipher: bytea('label_cipher').notNull(),
    /** 해당 레코드의 금액 암호문 */
    amountCipher: bytea('amount_cipher'),
    /** 사용자가 확인한 지급 항목 과세·비과세 구분 암호문 */
    taxClassCipher: bytea('tax_class_cipher'),
    /** 수입 기본 항목의 출처 코드 */
    templateCode: text('template_code'),
    /** 사용자가 정한 표시 순서 */
    sortOrder: integer('sort_order').notNull()
  },
  (t) => [
    unique('income_items_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'income_items_ledger_income_id_fk', columns: [t.ledgerId, t.incomeId], foreignColumns: [incomes.ledgerId, incomes.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('income_items_ledger_id_income_id_sort_order_idx').on(t.ledgerId, t.incomeId, t.sortOrder)
  ]
);

/** 수입 유형별 상세 정보 */
export const incomeDetails = app.table(
  'income_details',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** incomes 테이블의 대상 레코드 식별자 */
    incomeId: uuid('income_id').notNull(),
    /** assets 테이블의 대상 레코드 식별자 */
    relatedAssetId: uuid('related_asset_id'),
    /** 근로소득 상용·일용 구분 암호문 */
    employmentTypeCipher: bytea('employment_type_cipher'),
    /** 수입 유형별 선택 입력 사실의 버전된 암호문 */
    attributedFactsCipher: bytea('attributed_facts_cipher').notNull(),
    /** 암호화된 종류별 상세 데이터의 구조 버전 */
    detailsVersion: integer('details_version').notNull()
  },
  (t) => [
    unique('income_details_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('income_details_ledger_id_income_id_unique').on(t.ledgerId, t.incomeId),
    foreignKey({ name: 'income_details_ledger_income_id_fk', columns: [t.ledgerId, t.incomeId], foreignColumns: [incomes.ledgerId, incomes.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'income_details_ledger_related_asset_id_fk', columns: [t.ledgerId, t.relatedAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('income_details_ledger_related_asset_id_idx').on(t.ledgerId, t.relatedAssetId)
  ]
);

/** 원결제 지출 */
export const expenses = app.table(
  'expenses',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** cards 테이블의 대상 레코드 식별자 */
    cardId: uuid('card_id'),
    /** assets 테이블의 대상 레코드 식별자 */
    assetId: uuid('asset_id'),
    /** 자산·카드·수입 등의 소유·귀속 구성원 */
    ownerMemberId: uuid('owner_member_id').notNull(),
    /** 지출 실사용 구성원 식별자 */
    userMemberId: uuid('user_member_id').notNull(),
    /** 원결제 거래일 또는 원승인일 */
    transactionDate: date('transaction_date').notNull(),
    /** 거래 사용처 암호문 */
    merchantCipher: bytea('merchant_cipher').notNull(),
    /** 사용자가 입력한 거래 상세내역 암호문 */
    descriptionCipher: bytea('description_cipher'),
    /** 거래 메모 암호문 */
    memoCipher: bytea('memo_cipher'),
    /** 원결제 전체 승인 금액 암호문 */
    approvedAmountCipher: bytea('approved_amount_cipher').notNull(),
    /** 승인 전 선불금·포인트 사용액과 해당 현금영수증 유형·발급액 암호문. 승인금액에서 다시 차감하지 않음 */
    prepaidDetailsCipher: bytea('prepaid_details_cipher'),
    /** 원결제 카드사 할인 총액 암호문 */
    discountAmountCipher: bytea('discount_amount_cipher').notNull(),
    /** 할인 거래의 사용자 확인 실적 기준: 승인액 전체, 할인 후 결제액, 실적 제외 */
    discountPerformanceRule: text('discount_performance_rule'),
    /** 해외 원승인 거래의 원통화 코드 */
    originalCurrency: char('original_currency', { length: 3 }),
    /** 해외 결제의 원통화 승인 금액 암호문 */
    originalAmountCipher: bytea('original_amount_cipher'),
    /** manual: 직접 입력 payment_assist: 결제 캡처·글 입력 보조 card_file: 카드 파일 standard_file: 표준 양식 파일 recurring: 고정 지출 생성 */
    sourceKind: text('source_kind').notNull(),
    /** card_conditions 테이블의 대상 레코드 식별자 */
    conditionId: uuid('condition_id').references(() => cardConditions.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 낙관적 동시 수정 검사용 버전 번호 */
    version: bigint('version', { mode: 'bigint' }).notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    /** 사용자 확인을 거친 논리 삭제 시각, 활성 기록은 NULL */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    /** 해당 지출의 사용자 확인 포인트 적립량 암호문. NULL은 미확인, 0은 확인된 0포인트 */
    cardPointsCipher: bytea('card_points_cipher')
  },
  (t) => [
    unique('expenses_ledger_id_id_unique').on(t.ledgerId, t.id),
    check('expenses_one_payment_method_check', sql`(${t.cardId} IS NULL) <> (${t.assetId} IS NULL)`),
    check('expenses_discount_performance_rule_check', sql`${t.discountPerformanceRule} IS NULL OR ${t.discountPerformanceRule} IN ('approved_amount', 'actual_paid', 'excluded')`),
    index('expenses_active_transaction_idx')
      .on(t.ledgerId, t.transactionDate.desc(), t.id.desc())
      .where(sql`${t.deletedAt} IS NULL`),
    foreignKey({ name: 'expenses_ledger_card_id_fk', columns: [t.ledgerId, t.cardId], foreignColumns: [cards.ledgerId, cards.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expenses_ledger_card_id_idx').on(t.ledgerId, t.cardId),
    foreignKey({ name: 'expenses_ledger_asset_id_fk', columns: [t.ledgerId, t.assetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expenses_ledger_asset_id_idx').on(t.ledgerId, t.assetId),
    foreignKey({ name: 'expenses_ledger_owner_member_id_fk', columns: [t.ledgerId, t.ownerMemberId], foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expenses_ledger_owner_member_id_idx').on(t.ledgerId, t.ownerMemberId),
    foreignKey({ name: 'expenses_ledger_user_member_id_fk', columns: [t.ledgerId, t.userMemberId], foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expenses_ledger_user_member_id_idx').on(t.ledgerId, t.userMemberId),
    index('expenses_ledger_condition_id_idx').on(t.ledgerId, t.conditionId)
  ]
);

/** 월별 지출 회차 */
export const expenseOccurrences = app.table(
  'expense_occurrences',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** expenses 테이블의 대상 레코드 식별자 */
    expenseId: uuid('expense_id').notNull(),
    /** 생활비·월별 예산에 반영되는 월 */
    budgetMonth: date('budget_month').notNull(),
    /** 해당 거래의 예정 달력 날짜 */
    scheduledOn: date('scheduled_on'),
    /** 해당 월 할부 회차 번호 */
    installmentNo: smallint('installment_no'),
    /** needs_preparation: 납부 준비 필요 pending: 납부 대기 paid: 납부 완료 */
    status: text('status').notNull(),
    /** assets 테이블의 대상 레코드 식별자 */
    fundingAssetId: uuid('funding_asset_id'),
    /** assets 테이블의 대상 레코드 식별자 */
    paymentAssetId: uuid('payment_asset_id').notNull(),
    /** 할부 회차 납부 원금 암호문 */
    principalCipher: bytea('principal_cipher').notNull(),
    /** 해당 거래·배분의 이자 및 수수료 암호문 */
    feeCipher: bytea('fee_cipher').notNull(),
    /** 해당 회차의 납부 총액 암호문 */
    payableCipher: bytea('payable_cipher').notNull(),
    /** recurring_rules 테이블의 대상 레코드 식별자 */
    sourceRuleId: uuid('source_rule_id'),
    /** 월 준비·재생성 세대 번호 */
    generation: integer('generation'),
    /** 낙관적 동시 수정 검사용 버전 번호 */
    version: bigint('version', { mode: 'bigint' }).notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    /** 사용자 확인을 거친 논리 삭제 시각, 활성 기록은 NULL */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    /** 카드 실적 반영 상태: included(반영), excluded(제외), unknown(미확인). 카드 외 결제는 NULL */
    performanceState: text('performance_state'),
    /** 해당 회차에 사용자가 확인한 실적 인정 금액 암호문. NULL은 미확인, 0은 확인된 0원 */
    performanceAmountCipher: bytea('performance_amount_cipher'),
    /** 해당 회차·선결제 건의 사용자 확인 포인트 적립량 암호문. NULL은 미확인, 0은 확인된 0포인트 */
    cardPointsCipher: bytea('card_points_cipher')
  },
  (t) => [
    unique('expense_occurrences_ledger_id_id_unique').on(t.ledgerId, t.id),
    uniqueIndex('expense_occurrences_installment_unique')
      .on(t.ledgerId, t.expenseId, t.installmentNo)
      .where(sql`${t.installmentNo} IS NOT NULL`),
    uniqueIndex('expense_occurrences_active_rule_month_unique')
      .on(t.ledgerId, t.sourceRuleId, t.budgetMonth)
      .where(sql`${t.sourceRuleId} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    index('expense_occurrences_active_month_status_idx')
      .on(t.ledgerId, t.budgetMonth, t.status, t.id)
      .where(sql`${t.deletedAt} IS NULL`),
    index('expense_occurrences_active_payment_idx')
      .on(t.ledgerId, t.status, t.paymentAssetId, t.budgetMonth)
      .where(sql`${t.deletedAt} IS NULL`),
    foreignKey({ name: 'expense_occurrences_ledger_expense_id_fk', columns: [t.ledgerId, t.expenseId], foreignColumns: [expenses.ledgerId, expenses.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expense_occurrences_ledger_expense_id_idx').on(t.ledgerId, t.expenseId),
    foreignKey({ name: 'expense_occurrences_ledger_funding_asset_id_fk', columns: [t.ledgerId, t.fundingAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expense_occurrences_ledger_funding_asset_id_idx').on(t.ledgerId, t.fundingAssetId),
    foreignKey({ name: 'expense_occurrences_ledger_payment_asset_id_fk', columns: [t.ledgerId, t.paymentAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expense_occurrences_ledger_payment_asset_id_idx').on(t.ledgerId, t.paymentAssetId),
    foreignKey({ name: 'expense_occurrences_ledger_source_rule_id_fk', columns: [t.ledgerId, t.sourceRuleId], foreignColumns: [recurringRules.ledgerId, recurringRules.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expense_occurrences_ledger_source_rule_id_idx').on(t.ledgerId, t.sourceRuleId)
  ]
);

/** 지출 회차의 분류별 배분 */
export const expenseSplits = app.table(
  'expense_splits',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** expense_occurrences 테이블의 대상 레코드 식별자 */
    occurrenceId: uuid('occurrence_id').notNull(),
    /** categories 테이블의 대상 레코드 식별자 */
    categoryId: uuid('category_id').notNull(),
    /** 분류별 할인 전 배분 금액 암호문 */
    grossCipher: bytea('gross_cipher').notNull(),
    /** 분류별 배분 할인액 암호문 */
    discountCipher: bytea('discount_cipher').notNull(),
    /** 해당 거래·배분의 이자 및 수수료 암호문 */
    feeCipher: bytea('fee_cipher').notNull(),
    /** 사용자가 정한 표시 순서 */
    sortOrder: integer('sort_order').notNull(),
    /** 분류별 사용자 확인 세무 사실 및 선택 사업자의 가계부 키 암호화 사본. 계정 원본과 독립 */
    taxFactsCipher: bytea('tax_facts_cipher'),
    /** 마지막 회수 배분 확정 시 항목 순서. 표시 순서 변경으로 변경하지 않음 */
    allocationOrder: integer('allocation_order').notNull(),
    /** 해당 항목에 배분된 회수 대상 합계 암호문. 0원도 암호화 */
    receivableShareCipher: bytea('receivable_share_cipher').notNull()
  },
  (t) => [
    unique('expense_splits_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('expense_splits_sort_order_unique').on(t.ledgerId, t.occurrenceId, t.sortOrder),
    unique('expense_splits_allocation_order_unique').on(t.ledgerId, t.occurrenceId, t.allocationOrder),
    foreignKey({ name: 'expense_splits_ledger_occurrence_id_fk', columns: [t.ledgerId, t.occurrenceId], foreignColumns: [expenseOccurrences.ledgerId, expenseOccurrences.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'expense_splits_ledger_category_id_fk', columns: [t.ledgerId, t.categoryId], foreignColumns: [categories.ledgerId, categories.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expense_splits_ledger_category_id_idx').on(t.ledgerId, t.categoryId)
  ]
);

/** 할부 원거래 */
export const installments = app.table(
  'installments',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** expenses 테이블의 대상 레코드 식별자 */
    expenseId: uuid('expense_id').notNull(),
    /** 할부 전체 회차 수 */
    totalCount: smallint('total_count').notNull(),
    /** 처음 등록한 할부 회차 번호 */
    initialNo: smallint('initial_no').notNull(),
    /** interest_free: 무이자 interest_bearing: 유이자·부분 무이자 */
    kind: text('kind').notNull(),
    /** active: 진행 중 completed: 회차 납부 완료 early_paid: 조기 완납 */
    status: text('status').notNull(),
    /** 작업이나 할부 완료 시각 */
    completedAt: timestamp('completed_at', { withTimezone: true }),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('installments_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('installments_key_1_unique').on(t.ledgerId, t.expenseId),
    foreignKey({ name: 'installments_ledger_expense_id_fk', columns: [t.ledgerId, t.expenseId], foreignColumns: [expenses.ledgerId, expenses.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('installments_rule_1_check', sql`total_count BETWEEN 2 AND 120`),
    check('installments_rule_2_check', sql`initial_no BETWEEN 1 AND total_count`),
    check('installments_rule_3_check', sql`kind IN ('interest_free', 'interest_bearing')`),
    check('installments_rule_4_check', sql`status IN ('active', 'completed', 'early_paid')`)
  ]
);

/** 지출 취소·환불·보정 */
export const expenseAdjustments = app.table(
  'expense_adjustments',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** expenses 테이블의 대상 레코드 식별자 */
    expenseId: uuid('expense_id').notNull(),
    /** expense_occurrences 테이블의 대상 레코드 식별자 */
    occurrenceId: uuid('occurrence_id'),
    /** cancellation: 취소 refund: 환불 correction: 금액 보정 */
    kind: text('kind').notNull(),
    /** 취소·환불·보정 금액의 암호문 */
    amountCipher: bytea('amount_cipher').notNull(),
    /** 보정의 효력 발생 달력 날짜 */
    effectiveOn: date('effective_on'),
    /** operations 테이블의 대상 레코드 식별자 */
    sourceOperationId: uuid('source_operation_id').notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('expense_adjustments_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'expense_adjustments_ledger_expense_id_fk', columns: [t.ledgerId, t.expenseId], foreignColumns: [expenses.ledgerId, expenses.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expense_adjustments_ledger_expense_id_idx').on(t.ledgerId, t.expenseId),
    foreignKey({ name: 'expense_adjustments_ledger_occurrence_id_fk', columns: [t.ledgerId, t.occurrenceId], foreignColumns: [expenseOccurrences.ledgerId, expenseOccurrences.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expense_adjustments_ledger_occurrence_id_idx').on(t.ledgerId, t.occurrenceId),
    foreignKey({ name: 'expense_adjustments_ledger_source_operation_id_fk', columns: [t.ledgerId, t.sourceOperationId], foreignColumns: [operations.ledgerId, operations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expense_adjustments_ledger_source_operation_id_idx').on(t.ledgerId, t.sourceOperationId),
    check('expense_adjustments_rule_1_check', sql`kind IN ('cancellation', 'refund', 'correction')`)
  ]
);

/** 할부 조기 완납 */
export const installmentClosures = app.table(
  'installment_closures',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** installments 테이블의 대상 레코드 식별자 */
    installmentId: uuid('installment_id').notNull(),
    /** expense_occurrences 테이블의 대상 레코드 식별자 */
    payoffOccurrenceId: uuid('payoff_occurrence_id').notNull(),
    /** operations 테이블의 대상 레코드 식별자 */
    operationId: uuid('operation_id').notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('installment_closures_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'installment_closures_ledger_installment_id_fk', columns: [t.ledgerId, t.installmentId], foreignColumns: [installments.ledgerId, installments.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('installment_closures_ledger_installment_id_idx').on(t.ledgerId, t.installmentId),
    foreignKey({ name: 'installment_closures_ledger_payoff_occurrence_id_fk', columns: [t.ledgerId, t.payoffOccurrenceId], foreignColumns: [expenseOccurrences.ledgerId, expenseOccurrences.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('installment_closures_ledger_payoff_occurrence_id_idx').on(t.ledgerId, t.payoffOccurrenceId),
    foreignKey({ name: 'installment_closures_ledger_operation_id_fk', columns: [t.ledgerId, t.operationId], foreignColumns: [operations.ledgerId, operations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('installment_closures_ledger_operation_id_idx').on(t.ledgerId, t.operationId)
  ]
);

/** 조기 완납으로 종결한 회차 */
export const installmentClosureItems = app.table(
  'installment_closure_items',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** installment_closures 테이블의 대상 레코드 식별자 */
    closureId: uuid('closure_id').notNull(),
    /** expense_occurrences 테이블의 대상 레코드 식별자 */
    occurrenceId: uuid('occurrence_id').notNull(),
    /** 할부 회차 납부 원금 암호문 */
    principalCipher: bytea('principal_cipher').notNull()
  },
  (t) => [
    unique('installment_closure_items_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('installment_closure_items_key_1_unique').on(t.ledgerId, t.closureId, t.occurrenceId),
    foreignKey({ name: 'installment_closure_items_ledger_closure_id_fk', columns: [t.ledgerId, t.closureId], foreignColumns: [installmentClosures.ledgerId, installmentClosures.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'installment_closure_items_ledger_occurrence_id_fk', columns: [t.ledgerId, t.occurrenceId], foreignColumns: [expenseOccurrences.ledgerId, expenseOccurrences.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('installment_closure_items_ledger_occurrence_id_idx').on(t.ledgerId, t.occurrenceId)
  ]
);

/** 수입 상태 전이 이력 */
export const incomeTransitions = app.table(
  'income_transitions',
  {
    /** 수입 상태 전이 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 대상 수입 */
    incomeId: uuid('income_id').notNull(),
    /** 변경을 확정한 작업 */
    operationId: uuid('operation_id').notNull(),
    /** pending: 입금 예정 / received: 입금 완료 */
    fromStatus: text('from_status').notNull(),
    /** pending: 입금 예정 / received: 입금 완료 */
    toStatus: text('to_status').notNull(),
    /** 상태 변경 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('income_transitions_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('income_transitions_key_1_unique').on(t.ledgerId, t.operationId, t.incomeId),
    index('income_transitions_lookup_1_idx').on(t.ledgerId, t.incomeId, t.createdAt),
    foreignKey({ name: 'income_transitions_ledger_income_id_fk', columns: [t.ledgerId, t.incomeId], foreignColumns: [incomes.ledgerId, incomes.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'income_transitions_ledger_operation_id_fk', columns: [t.ledgerId, t.operationId], foreignColumns: [operations.ledgerId, operations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check('income_transitions_rule_1_check', sql`from_status IN ('pending', 'received') AND to_status IN ('pending', 'received')`)
  ]
);

/** 납부 상태 전이 이력 */
export const fundTransitions = app.table(
  'fund_transitions',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** operations 테이블의 대상 레코드 식별자 */
    operationId: uuid('operation_id').notNull(),
    /** expense_occurrences 테이블의 대상 레코드 식별자 */
    occurrenceId: uuid('occurrence_id').notNull(),
    /** needs_preparation: 납부 준비 필요 pending: 납부 대기 paid: 납부 완료 */
    fromStatus: text('from_status').notNull(),
    /** needs_preparation: 납부 준비 필요 pending: 납부 대기 paid: 납부 완료 */
    toStatus: text('to_status').notNull(),
    /** 납부 상태 전이에 적용한 금액 암호문 */
    appliedAmountCipher: bytea('applied_amount_cipher').notNull(),
    /** assets 테이블의 대상 레코드 식별자 */
    sourceAssetId: uuid('source_asset_id'),
    /** assets 테이블의 대상 레코드 식별자 */
    paymentAssetId: uuid('payment_asset_id').notNull(),
    /** 역처리 대상이 되는 같은 종류의 원본 이력 식별자 */
    reversesId: uuid('reverses_id'),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('fund_transitions_ledger_id_id_unique').on(t.ledgerId, t.id),
    index('fund_transitions_lookup_1_idx').on(t.ledgerId, t.occurrenceId, t.createdAt, t.id),
    foreignKey({ name: 'fund_transitions_ledger_operation_id_fk', columns: [t.ledgerId, t.operationId], foreignColumns: [operations.ledgerId, operations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('fund_transitions_ledger_operation_id_idx').on(t.ledgerId, t.operationId),
    foreignKey({ name: 'fund_transitions_ledger_occurrence_id_fk', columns: [t.ledgerId, t.occurrenceId], foreignColumns: [expenseOccurrences.ledgerId, expenseOccurrences.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'fund_transitions_ledger_source_asset_id_fk', columns: [t.ledgerId, t.sourceAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('fund_transitions_ledger_source_asset_id_idx').on(t.ledgerId, t.sourceAssetId),
    foreignKey({ name: 'fund_transitions_ledger_payment_asset_id_fk', columns: [t.ledgerId, t.paymentAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('fund_transitions_ledger_payment_asset_id_idx').on(t.ledgerId, t.paymentAssetId),
    foreignKey({ name: 'fund_transitions_ledger_reverses_id_fk', columns: [t.ledgerId, t.reversesId], foreignColumns: [t.ledgerId, t.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('fund_transitions_ledger_reverses_id_idx').on(t.ledgerId, t.reversesId),
    check('fund_transitions_rule_1_check', sql`from_status IN ('needs_preparation', 'pending', 'paid') AND to_status IN ('needs_preparation', 'pending', 'paid')`),
    check('fund_transitions_rule_2_check', sql`reverses_id IS NULL OR reverses_id <> id`)
  ]
);

/** 결제계좌별 준비 보정 */
export const fundAdjustments = app.table(
  'fund_adjustments',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** operations 테이블의 대상 레코드 식별자 */
    operationId: uuid('operation_id').notNull(),
    /** assets 테이블의 대상 레코드 식별자 */
    assetId: uuid('asset_id').notNull(),
    /** 조정 금액이 연결된 반환 계좌 식별자 */
    sourceAssetId: uuid('source_asset_id'),
    /** expense_occurrences 테이블의 대상 레코드 식별자 */
    occurrenceId: uuid('occurrence_id'),
    /** fund_transitions 테이블의 대상 레코드 식별자 */
    transitionId: uuid('transition_id'),
    /** 결제 계좌에 귀속된 양수·음수 준비 보정액 암호문 */
    amountCipher: bytea('amount_cipher').notNull(),
    /** 역처리 대상이 되는 같은 종류의 원본 이력 식별자 */
    reversesId: uuid('reverses_id'),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('fund_adjustments_ledger_id_id_unique').on(t.ledgerId, t.id),
    index('fund_adjustments_lookup_1_idx').on(t.ledgerId, t.assetId, t.createdAt, t.id),
    foreignKey({ name: 'fund_adjustments_ledger_operation_id_fk', columns: [t.ledgerId, t.operationId], foreignColumns: [operations.ledgerId, operations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('fund_adjustments_ledger_operation_id_idx').on(t.ledgerId, t.operationId),
    foreignKey({ name: 'fund_adjustments_ledger_asset_id_fk', columns: [t.ledgerId, t.assetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'fund_adjustments_ledger_source_asset_id_fk', columns: [t.ledgerId, t.sourceAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('fund_adjustments_ledger_source_asset_id_idx').on(t.ledgerId, t.sourceAssetId),
    foreignKey({ name: 'fund_adjustments_ledger_occurrence_id_fk', columns: [t.ledgerId, t.occurrenceId], foreignColumns: [expenseOccurrences.ledgerId, expenseOccurrences.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('fund_adjustments_ledger_occurrence_id_idx').on(t.ledgerId, t.occurrenceId),
    foreignKey({ name: 'fund_adjustments_ledger_transition_id_fk', columns: [t.ledgerId, t.transitionId], foreignColumns: [fundTransitions.ledgerId, fundTransitions.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('fund_adjustments_ledger_transition_id_idx').on(t.ledgerId, t.transitionId),
    foreignKey({ name: 'fund_adjustments_ledger_reverses_id_fk', columns: [t.ledgerId, t.reversesId], foreignColumns: [t.ledgerId, t.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('fund_adjustments_ledger_reverses_id_idx').on(t.ledgerId, t.reversesId),
    check('fund_adjustments_rule_1_check', sql`reverses_id IS NULL OR reverses_id <> id`)
  ]
);

/** 준비 보정의 소진·역처리 이력 */
export const fundAdjustmentAllocations = app.table(
  'fund_adjustment_allocations',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** operations 테이블의 대상 레코드 식별자 */
    operationId: uuid('operation_id').notNull(),
    /** fund_adjustments 테이블의 대상 레코드 식별자 */
    adjustmentId: uuid('adjustment_id').notNull(),
    /** 해당 처리에서 소진한 보정액 암호문 */
    amountCipher: bytea('amount_cipher').notNull(),
    /** 역처리 대상이 되는 같은 종류의 원본 이력 식별자 */
    reversesId: uuid('reverses_id'),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('fund_adjustment_allocations_ledger_id_id_unique').on(t.ledgerId, t.id),
    index('fund_adjustment_allocations_lookup_1_idx').on(t.ledgerId, t.adjustmentId, t.createdAt, t.id),
    foreignKey({ name: 'fund_adjustment_allocations_ledger_operation_id_fk', columns: [t.ledgerId, t.operationId], foreignColumns: [operations.ledgerId, operations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('fund_adjustment_allocations_ledger_operation_id_idx').on(t.ledgerId, t.operationId),
    foreignKey({ name: 'fund_adjustment_allocations_ledger_adjustment_id_fk', columns: [t.ledgerId, t.adjustmentId], foreignColumns: [fundAdjustments.ledgerId, fundAdjustments.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'fund_adjustment_allocations_ledger_reverses_id_fk', columns: [t.ledgerId, t.reversesId], foreignColumns: [t.ledgerId, t.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('fund_adjustment_allocations_ledger_reverses_id_idx').on(t.ledgerId, t.reversesId),
    check('fund_adjustment_allocations_rule_1_check', sql`reverses_id IS NULL OR reverses_id <> id`)
  ]
);

/** 자산 간 내부 이동 */
export const assetTransfers = app.table(
  'asset_transfers',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** operations 테이블의 대상 레코드 식별자 */
    operationId: uuid('operation_id').notNull(),
    /** assets 테이블의 대상 레코드 식별자 */
    fromAssetId: uuid('from_asset_id').notNull(),
    /** assets 테이블의 대상 레코드 식별자 */
    toAssetId: uuid('to_asset_id').notNull(),
    /** 출발 자산에서 도착 자산으로 이동한 금액 암호문 */
    amountCipher: bytea('amount_cipher').notNull(),
    /** 사용자가 확인한 이동의 달력 날짜 */
    occurredOn: date('occurred_on'),
    /** 역처리 대상이 되는 같은 종류의 원본 이력 식별자 */
    reversesId: uuid('reverses_id'),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('asset_transfers_ledger_id_id_unique').on(t.ledgerId, t.id),
    index('asset_transfers_lookup_1_idx').on(t.ledgerId, t.occurredOn, t.id),
    foreignKey({ name: 'asset_transfers_ledger_operation_id_fk', columns: [t.ledgerId, t.operationId], foreignColumns: [operations.ledgerId, operations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('asset_transfers_ledger_operation_id_idx').on(t.ledgerId, t.operationId),
    foreignKey({ name: 'asset_transfers_ledger_from_asset_id_fk', columns: [t.ledgerId, t.fromAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('asset_transfers_ledger_from_asset_id_idx').on(t.ledgerId, t.fromAssetId),
    foreignKey({ name: 'asset_transfers_ledger_to_asset_id_fk', columns: [t.ledgerId, t.toAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('asset_transfers_ledger_to_asset_id_idx').on(t.ledgerId, t.toAssetId),
    foreignKey({ name: 'asset_transfers_ledger_reverses_id_fk', columns: [t.ledgerId, t.reversesId], foreignColumns: [t.ledgerId, t.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('asset_transfers_ledger_reverses_id_idx').on(t.ledgerId, t.reversesId),
    check('asset_transfers_rule_1_check', sql`from_asset_id <> to_asset_id`),
    check('asset_transfers_rule_2_check', sql`reverses_id IS NULL OR reverses_id <> id`)
  ]
);

/** 지출별 회수 대상 */
export const receivables = app.table(
  'receivables',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** expense_occurrences 테이블의 대상 레코드 식별자 */
    occurrenceId: uuid('occurrence_id').notNull(),
    /** 회수 상대 구성원 ID */
    counterpartyMemberId: uuid('counterparty_member_id'),
    /** 직접 입력한 회수 상대 이름 암호문 */
    counterpartyNameCipher: bytea('counterparty_name_cipher'),
    /** 상대방에게 받을 회수 대상 금액 암호문 */
    targetCipher: bytea('target_cipher').notNull(),
    /** assets 테이블의 대상 레코드 식별자 */
    sourceAssetId: uuid('source_asset_id'),
    /** 가계부 외부 계좌에서 송금받았는지 여부 */
    externalSource: boolean('external_source').notNull(),
    /** 낙관적 동시 수정 검사용 버전 번호 */
    version: bigint('version', { mode: 'bigint' }).notNull(),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 서버가 기록한 마지막 수정 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    /** active: 회수 대상으로 유지 inactive: 입금 이력이 없어 사용자 확인 후 제외 입금 이력이 있으면 바로 제외할 수 없다. */
    state: text('state').notNull()
  },
  (t) => [
    unique('receivables_ledger_id_id_unique').on(t.ledgerId, t.id),
    uniqueIndex('receivables_active_person_unique')
      .on(t.ledgerId, t.occurrenceId, t.counterpartyMemberId)
      .where(sql`${t.state} = 'active' AND ${t.counterpartyMemberId} IS NOT NULL`),
    foreignKey({ name: 'receivables_ledger_occurrence_id_fk', columns: [t.ledgerId, t.occurrenceId], foreignColumns: [expenseOccurrences.ledgerId, expenseOccurrences.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('receivables_ledger_occurrence_id_idx').on(t.ledgerId, t.occurrenceId),
    foreignKey({ name: 'receivables_ledger_counterparty_member_id_fk', columns: [t.ledgerId, t.counterpartyMemberId], foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('receivables_ledger_counterparty_member_id_idx').on(t.ledgerId, t.counterpartyMemberId),
    foreignKey({ name: 'receivables_ledger_source_asset_id_fk', columns: [t.ledgerId, t.sourceAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('receivables_ledger_source_asset_id_idx').on(t.ledgerId, t.sourceAssetId),
    check('receivables_counterparty_check', sql`(${t.counterpartyMemberId} IS NULL) <> (${t.counterpartyNameCipher} IS NULL)`),
    check('receivables_rule_1_check', sql`state IN ('active', 'inactive')`),
    check('receivables_rule_2_check', sql`version > 0`)
  ]
);

/** 회수 입금과 정정 이력 */
export const receivableReceipts = app.table(
  'receivable_receipts',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** receivables 테이블의 대상 레코드 식별자 */
    receivableId: uuid('receivable_id').notNull(),
    /** operations 테이블의 대상 레코드 식별자 */
    operationId: uuid('operation_id').notNull(),
    /** assets 테이블의 대상 레코드 식별자 */
    fromAssetId: uuid('from_asset_id'),
    /** assets 테이블의 대상 레코드 식별자 */
    toAssetId: uuid('to_asset_id').notNull(),
    /** 해당 상대에게서 받은 회수 입금액 암호문 */
    amountCipher: bytea('amount_cipher').notNull(),
    /** 역처리 대상이 되는 같은 종류의 원본 이력 식별자 */
    reversesId: uuid('reverses_id'),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** receipt: 양수 입금 / correction: 음수 감액 정정 */
    entryKind: text('entry_kind').notNull()
  },
  (t) => [
    unique('receivable_receipts_ledger_id_id_unique').on(t.ledgerId, t.id),
    index('receivable_receipts_lookup_1_idx').on(t.ledgerId, t.receivableId, t.createdAt, t.id),
    foreignKey({ name: 'receivable_receipts_ledger_receivable_id_fk', columns: [t.ledgerId, t.receivableId], foreignColumns: [receivables.ledgerId, receivables.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'receivable_receipts_ledger_operation_id_fk', columns: [t.ledgerId, t.operationId], foreignColumns: [operations.ledgerId, operations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('receivable_receipts_ledger_operation_id_idx').on(t.ledgerId, t.operationId),
    foreignKey({ name: 'receivable_receipts_ledger_from_asset_id_fk', columns: [t.ledgerId, t.fromAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('receivable_receipts_ledger_from_asset_id_idx').on(t.ledgerId, t.fromAssetId),
    foreignKey({ name: 'receivable_receipts_ledger_to_asset_id_fk', columns: [t.ledgerId, t.toAssetId], foreignColumns: [assets.ledgerId, assets.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('receivable_receipts_ledger_to_asset_id_idx').on(t.ledgerId, t.toAssetId),
    foreignKey({ name: 'receivable_receipts_ledger_reverses_id_fk', columns: [t.ledgerId, t.reversesId], foreignColumns: [t.ledgerId, t.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('receivable_receipts_ledger_reverses_id_idx').on(t.ledgerId, t.reversesId),
    check('receivable_receipts_rule_1_check', sql`(entry_kind = 'receipt' AND reverses_id IS NULL) OR (entry_kind = 'correction' AND reverses_id IS NOT NULL AND reverses_id <> id)`)
  ]
);

/** 자산 반영액의 거래별 배분 */
export const assetEventAllocations = app.table(
  'asset_event_allocations',
  {
    /** 전역 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 실제 자산 변경 사건 */
    assetEventId: uuid('asset_event_id').notNull(),
    /** 금융 작업 내 납부 상태 전이 */
    transitionId: uuid('transition_id'),
    /** 수입 상태 전이. 다른 두 출처와 배타 */
    incomeTransitionId: uuid('income_transition_id'),
    /** 회수 입금 또는 정정. 다른 두 출처와 배타 */
    receivableReceiptId: uuid('receivable_receipt_id'),
    /** 납부 확정 시 저장한 거래 순서. 나머지가 같을 때 우선순위로 사용하며 이후 표시 순서 변경에 영향받지 않음 */
    allocationOrder: integer('allocation_order').notNull(),
    /** 해당 거래의 실제 자산 반영액 또는 반환액 암호문 */
    amountCipher: bytea('amount_cipher').notNull(),
    /** 역처리할 원배분. 같은 가계부·자산·거래 일치 검증 */
    reversesId: uuid('reverses_id')
  },
  (t) => [
    unique('asset_event_allocations_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('asset_event_allocations_key_1_unique').on(t.ledgerId, t.assetEventId, t.transitionId),
    unique('asset_event_allocations_key_2_unique').on(t.ledgerId, t.assetEventId, t.incomeTransitionId),
    unique('asset_event_allocations_key_3_unique').on(t.ledgerId, t.assetEventId, t.receivableReceiptId),
    unique('asset_event_allocations_key_4_unique').on(t.ledgerId, t.assetEventId, t.allocationOrder),
    foreignKey({ name: 'asset_event_allocations_ledger_asset_event_id_fk', columns: [t.ledgerId, t.assetEventId], foreignColumns: [assetEvents.ledgerId, assetEvents.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'asset_event_allocations_ledger_transition_id_fk', columns: [t.ledgerId, t.transitionId], foreignColumns: [fundTransitions.ledgerId, fundTransitions.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('asset_event_allocations_ledger_transition_id_idx').on(t.ledgerId, t.transitionId),
    foreignKey({ name: 'asset_event_allocations_ledger_income_transition_id_fk', columns: [t.ledgerId, t.incomeTransitionId], foreignColumns: [incomeTransitions.ledgerId, incomeTransitions.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('asset_event_allocations_ledger_income_transition_id_idx').on(t.ledgerId, t.incomeTransitionId),
    foreignKey({ name: 'asset_event_allocations_ledger_receivable_receipt_id_fk', columns: [t.ledgerId, t.receivableReceiptId], foreignColumns: [receivableReceipts.ledgerId, receivableReceipts.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('asset_event_allocations_ledger_receivable_receipt_id_idx').on(t.ledgerId, t.receivableReceiptId),
    foreignKey({ name: 'asset_event_allocations_ledger_reverses_id_fk', columns: [t.ledgerId, t.reversesId], foreignColumns: [t.ledgerId, t.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('asset_event_allocations_ledger_reverses_id_idx').on(t.ledgerId, t.reversesId),
    check('asset_event_allocations_rule_1_check', sql`num_nonnulls(transition_id, income_transition_id, receivable_receipt_id) = 1`),
    check('asset_event_allocations_rule_2_check', sql`reverses_id IS NULL OR reverses_id <> id`)
  ]
);

/** 거래 가져오기 작업 */
export const importJobs = app.table(
  'import_jobs',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** operations 테이블의 대상 레코드 식별자 */
    operationId: uuid('operation_id').notNull(),
    /** 가져온 자료의 처리 유형 */
    importKind: text('import_kind').notNull(),
    /** cards 테이블의 대상 레코드 식별자 */
    cardId: uuid('card_id'),
    /** 해당 레코드의 현재 생명주기 또는 처리 상태 */
    status: text('status').notNull(),
    /** 재조회 가능한 확정 작업 결과 암호문 */
    resultCipher: bytea('result_cipher'),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    /** 작업이나 할부 완료 시각 */
    completedAt: timestamp('completed_at', { withTimezone: true })
  },
  (t) => [
    unique('import_jobs_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('import_jobs_key_1_unique').on(t.ledgerId, t.operationId),
    foreignKey({ name: 'import_jobs_ledger_operation_id_fk', columns: [t.ledgerId, t.operationId], foreignColumns: [operations.ledgerId, operations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'import_jobs_ledger_card_id_fk', columns: [t.ledgerId, t.cardId], foreignColumns: [cards.ledgerId, cards.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('import_jobs_ledger_card_id_idx').on(t.ledgerId, t.cardId)
  ]
);

/** 가져온 거래의 사용자 확인 연결 */
export const importMatches = app.table(
  'import_matches',
  {
    /** 이 테이블 레코드의 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 식별자 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** import_jobs 테이블의 대상 레코드 식별자 */
    importJobId: uuid('import_job_id').notNull(),
    /** expenses 테이블의 대상 레코드 식별자 */
    expenseId: uuid('expense_id'),
    /** expense_occurrences 테이블의 대상 레코드 식별자 */
    occurrenceId: uuid('occurrence_id'),
    /** create: 신규 거래 등록 match: 기존 거래와 연결·대조 adjust: 기존 거래 보정 */
    action: text('action').notNull(),
    /** 확정 거래에 필요한 최소 출처 정보 암호문 */
    sourceMetadataCipher: bytea('source_metadata_cipher'),
    /** 서버가 기록한 생성 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('import_matches_ledger_id_id_unique').on(t.ledgerId, t.id),
    index('import_matches_lookup_1_idx').on(t.ledgerId, t.importJobId, t.id),
    foreignKey({ name: 'import_matches_ledger_import_job_id_fk', columns: [t.ledgerId, t.importJobId], foreignColumns: [importJobs.ledgerId, importJobs.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'import_matches_ledger_expense_id_fk', columns: [t.ledgerId, t.expenseId], foreignColumns: [expenses.ledgerId, expenses.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('import_matches_ledger_expense_id_idx').on(t.ledgerId, t.expenseId),
    foreignKey({ name: 'import_matches_ledger_occurrence_id_fk', columns: [t.ledgerId, t.occurrenceId], foreignColumns: [expenseOccurrences.ledgerId, expenseOccurrences.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('import_matches_ledger_occurrence_id_idx').on(t.ledgerId, t.occurrenceId),
    check('import_matches_rule_1_check', sql`action IN ('create', 'match', 'adjust')`)
  ]
);

/** 지출 보정의 분류별 배분 */
export const expenseAdjustmentSplits = app.table(
  'expense_adjustment_splits',
  {
    /** 전역 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 대상 취소·환불 원작업 */
    adjustmentId: uuid('adjustment_id').notNull(),
    /** 취소할 원래 분류별 배분 */
    expenseSplitId: uuid('expense_split_id').notNull(),
    /** 해당 분류에서 취소하는 할인 전 승인금액 암호문 */
    amountCipher: bytea('amount_cipher').notNull(),
    /** 사용자가 확인한 해당 분류의 카드사 할인 환원액 암호문. NULL은 미확인, 0원은 확인된 환원 없음 */
    discountReversalCipher: bytea('discount_reversal_cipher'),
    /** 사용자 확인 및 기록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('expense_adjustment_splits_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('expense_adjustment_splits_key_1_unique').on(t.ledgerId, t.adjustmentId, t.expenseSplitId),
    foreignKey({ name: 'expense_adjustment_splits_ledger_adjustment_id_fk', columns: [t.ledgerId, t.adjustmentId], foreignColumns: [expenseAdjustments.ledgerId, expenseAdjustments.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'expense_adjustment_splits_ledger_expense_split_id_fk', columns: [t.ledgerId, t.expenseSplitId], foreignColumns: [expenseSplits.ledgerId, expenseSplits.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    index('expense_adjustment_splits_ledger_expense_split_id_idx').on(t.ledgerId, t.expenseSplitId)
  ]
);

/** 초대 만료 등 가계부 알림 */
export const ledgerNotifications = app.table(
  'ledger_notifications',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 대상 식별자 */
    recipientMemberId: uuid('recipient_member_id').notNull(),
    /** 대상 식별자 */
    invitationId: uuid('invitation_id').notNull(),
    /** 상태 또는 구분 */
    kind: text('kind').notNull(),
    /** 기록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 해당 시각 */
    readAt: timestamp('read_at', { withTimezone: true })
  },
  (t) => [
    unique('ledger_notifications_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'ledger_notifications_ledger_recipientMemberId_fk', columns: [t.ledgerId, t.recipientMemberId], foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'ledger_notifications_ledger_invitationId_fk', columns: [t.ledgerId, t.invitationId], foreignColumns: [ledgerInvitations.ledgerId, ledgerInvitations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    unique('ledger_notifications_invitation_kind_unique').on(t.invitationId, t.kind),
    index('ledger_notifications_recipient_read_idx').on(t.ledgerId, t.recipientMemberId, t.readAt),
    check('ledger_notifications_kind_check', sql`${t.kind} IN ('invitation_expired')`)
  ]
);

/** 초대 발송 결과 및 임시 후보 */
export const invitationDeliveryAttempts = app.table(
  'invitation_delivery_attempts',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 대상 식별자 */
    invitationId: uuid('invitation_id').notNull(),
    /** 연결 정보 또는 선택 값 */
    candidateTokenHash: bytea('candidate_token_hash'),
    /** 연결 정보 또는 선택 값 */
    candidateEmailCipher: bytea('candidate_email_cipher'),
    /** 상태 또는 구분 */
    status: text('status').notNull(),
    /** 대상 식별자 */
    providerIdempotencyKey: uuid('provider_idempotency_key').notNull(),
    /** 해당 시각 */
    sentAt: timestamp('sent_at', { withTimezone: true }),
    /** 기록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('invitation_delivery_attempts_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'invitation_delivery_attempts_ledger_invitationId_fk', columns: [t.ledgerId, t.invitationId], foreignColumns: [ledgerInvitations.ledgerId, ledgerInvitations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    unique('invitation_delivery_attempts_provider_key_unique').on(t.providerIdempotencyKey),
    uniqueIndex('invitation_delivery_attempts_one_pending')
      .on(t.invitationId)
      .where(sql`${t.status} IN ('pending', 'uncertain')`),
    check('invitation_delivery_attempts_status_check', sql`${t.status} IN ('pending', 'uncertain', 'succeeded', 'failed', 'canceled')`)
  ]
);

/** 가계부 현재 구독 상태 */
export const ledgerSubscriptions = app.table(
  'ledger_subscriptions',
  {
    /** 대상 가계부 */
    ledgerId: uuid('ledger_id')
      .primaryKey()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 상태 또는 구분 */
    plan: text('plan').notNull(),
    /** 상태 또는 구분 */
    status: text('status').notNull(),
    /** 연결 정보 또는 선택 값 */
    anchorDay: smallint('anchor_day'),
    /** 해당 시각 */
    periodStart: timestamp('period_start', { withTimezone: true }),
    /** 연결 정보 또는 선택 값 */
    nextBillingDate: date('next_billing_date'),
    /** 동시성 제어 버전 */
    version: bigint('version', { mode: 'bigint' })
      .notNull()
      .default(sql`1`),
    /** 기록 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    check(
      'ledger_subscriptions_state_check',
      sql`(${t.plan} = 'free' AND ${t.status} = 'free' AND ${t.anchorDay} IS NULL AND ${t.periodStart} IS NULL AND ${t.nextBillingDate} IS NULL)
      OR (((${t.plan} = 'plus' AND ${t.status} = 'trial') OR (${t.plan} IN ('basic', 'plus', 'family') AND ${t.status} = 'paid'))
        AND ${t.anchorDay} IS NOT NULL AND ${t.anchorDay} BETWEEN 1 AND 31 AND ${t.periodStart} IS NOT NULL
        AND ${t.nextBillingDate} IS NOT NULL AND ${t.nextBillingDate} > (${t.periodStart} AT TIME ZONE 'Asia/Seoul')::date)`
    ),
    check('ledger_subscriptions_version_check', sql`${t.version} > 0`)
  ]
);

/** 구독 하향 및 해지 예약 */
export const subscriptionChanges = app.table(
  'subscription_changes',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 상태 또는 구분 */
    targetPlan: text('target_plan').notNull(),
    /** 상태 또는 구분 */
    status: text('status').notNull(),
    /** 연결 정보 또는 선택 값 */
    retainMemberId: uuid('retain_member_id'),
    /** 상태 또는 구분 */
    effectiveDate: date('effective_date').notNull(),
    /** 기록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('subscription_changes_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'subscription_changes_ledger_retainMemberId_fk', columns: [t.ledgerId, t.retainMemberId], foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    uniqueIndex('subscription_changes_one_pending')
      .on(t.ledgerId)
      .where(sql`${t.status} = 'pending'`),
    check('subscription_changes_plan_check', sql`${t.targetPlan} IN ('free', 'basic', 'plus')`),
    check('subscription_changes_status_check', sql`${t.status} IN ('pending', 'applied', 'canceled')`)
  ]
);

/** 플러스 무료 체험 사용 이력 */
export const trialUses = app.table(
  'trial_uses',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 체험 가계부; 삭제 시 연결 해제 */
    ledgerId: uuid('ledger_id').references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 체험 사용 계정; 탈퇴 시 연결 해제 */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 기록 시각 */
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    /** 한국 시간 기준 체험 종료일 */
    expiresOn: date('expires_on')
      .notNull()
      .default(sql`((now() AT TIME ZONE 'Asia/Seoul') + interval '1 month')::date`),
    /** 해당 시각 */
    endedAt: timestamp('ended_at', { withTimezone: true })
  },
  (t) => [
    unique('trial_uses_ledger_id_id_unique').on(t.ledgerId, t.id),
    uniqueIndex('trial_uses_one_ledger')
      .on(t.ledgerId)
      .where(sql`${t.ledgerId} IS NOT NULL`),
    uniqueIndex('trial_uses_one_user')
      .on(t.userId)
      .where(sql`${t.userId} IS NOT NULL`)
  ]
);

// 발급된 이용권의 조건은 프로모션을 수정해도 변경되지 않는다.
const passTerms = () => ({
  /** 가입 체험, 정률 할인, 정액 할인 */
  benefitKind: text('benefit_kind').notNull(),
  /** 적용할 유료 플랜 */
  targetPlan: text('target_plan').notNull(),
  /** 혜택 적용 개월 수 */
  durationMonths: smallint('duration_months').notNull(),
  /** 정률 할인율. 100bp = 1% */
  discountBps: smallint('discount_bps'),
  /** 정액 할인 금액 (원) */
  discountWon: integer('discount_won')
});

const validPassTerms = sql`target_plan IN ('basic','plus','family') AND duration_months > 0 AND (
  (benefit_kind = 'signup_trial' AND target_plan = 'plus' AND discount_bps IS NULL AND discount_won IS NULL)
  OR (benefit_kind = 'percent_discount' AND discount_bps IS NOT NULL AND discount_bps BETWEEN 1 AND 10000 AND discount_won IS NULL)
  OR (benefit_kind = 'fixed_discount' AND discount_won IS NOT NULL AND discount_won > 0 AND discount_bps IS NULL)
)`;

/** 가입 체험과 플랜 할인 프로모션 */
export const promotions = app.table(
  'promotions',
  {
    /** 발급 정책 코드 */
    code: text('code').primaryKey(),
    /** 이용권 표시 이름 */
    name: text('name').notNull(),
    ...passTerms(),
    /** 발급 대상 시작 시각 */
    startsAt: timestamp('starts_at', { withTimezone: true }),
    /** 발급 대상 종료 시각 (미포함) */
    endsAt: timestamp('ends_at', { withTimezone: true }),
    /** 미사용 이용권 고정 만료 시각. 비어 있으면 가입 체험 이용권은 발급 후 1개월 적용 */
    expiresAt: timestamp('expires_at', { withTimezone: true })
  },
  (t) => [
    check('promotion_terms', validPassTerms),
    check(
      'promotion_window',
      sql`(${t.startsAt} IS NULL AND ${t.endsAt} IS NULL) OR
    (${t.startsAt} IS NOT NULL AND ${t.endsAt} IS NOT NULL AND ${t.endsAt} > ${t.startsAt})`
    )
  ]
);

/** 계정별 이용권과 발급 당시 적용 조건 */
export const userPasses = app.table(
  'user_passes',
  {
    /** 이용권 식별자 */
    id: uuid('id').primaryKey().defaultRandom(),
    /** 발급 대상 계정 */
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** 발급 근거 */
    promotionCode: text('promotion_code')
      .notNull()
      .references(() => promotions.code),
    ...passTerms(),
    /** 발급 시각 */
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
    /** 미사용 만료 시각 */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    /** 회수 시각 */
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    /** 사용한 가계부와 사용 시각을 기록한 체험 이력 */
    trialUseId: uuid('trial_use_id')
      .unique()
      .references(() => trialUses.id)
  },
  (t) => [
    uniqueIndex('one_signup_pass_per_user')
      .on(t.userId)
      .where(sql`${t.benefitKind} = 'signup_trial'`),
    index('pass_user_promotion').on(t.userId, t.promotionCode),
    check('pass_terms', validPassTerms),
    check('pass_trial_link', sql`${t.trialUseId} IS NULL OR (${t.benefitKind} = 'signup_trial' AND ${t.revokedAt} IS NULL)`)
  ]
);

/** 계정에 귀속된 결제수단 */
export const paymentMethods = app.table(
  'payment_methods',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 결제수단 소유 계정 */
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 상태 또는 구분 */
    provider: text('provider').notNull(),
    /** 결제수단 참조 암호문 */
    referenceCipher: bytea('reference_cipher').notNull(),
    /** 상태 또는 구분 */
    status: text('status').notNull(),
    /** 정기 결제 동의 시각 */
    consentedAt: timestamp('consented_at', { withTimezone: true }).notNull()
  },
  (t) => [
    unique('payment_methods_user_id_id_unique').on(t.userId, t.id),
    index('payment_methods_user_status_idx').on(t.userId, t.status),
    check('payment_methods_status_check', sql`${t.status} IN ('active', 'inactive')`)
  ]
);

/** 가계부 구독 결제 주기 */
export const billingPeriods = app.table(
  'billing_periods',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 상태 또는 구분 */
    anchorDate: date('anchor_date').notNull(),
    /** 상태 또는 구분 */
    nextAnchorDate: date('next_anchor_date').notNull(),
    /** 주기 시작 시각 */
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    /** 갱신, 무료 전환 또는 즉시 취소로 이용 주기가 종료된 시각 */
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** 기록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('billing_periods_ledger_id_id_unique').on(t.ledgerId, t.id),
    uniqueIndex('billing_periods_open_anchor_unique')
      .on(t.ledgerId, t.anchorDate)
      .where(sql`${t.endedAt} IS NULL`),
    check('billing_periods_dates_check', sql`${t.nextAnchorDate} > ${t.anchorDate}`),
    check('billing_periods_end_check', sql`${t.endedAt} IS NULL OR ${t.endedAt} >= ${t.startedAt}`)
  ]
);

/** 가계부 결제 원장 */
export const payments = app.table(
  'payments',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 결제 당시 책임 계정 */
    payerUserId: uuid('payer_user_id').references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 상태 또는 구분 */
    kind: text('kind').notNull(),
    /** 청구 대상 플랜. 크레딧 충전 시에는 NULL */
    targetPlan: text('target_plan'),
    /** 결제에 적용한 할인 이용권 */
    discountPassId: uuid('discount_pass_id').references(() => userPasses.id, { onDelete: 'set null' }),
    /** 해당 결제에 실제 적용한 할인액 암호문 */
    discountAmountCipher: bytea('discount_amount_cipher'),
    /** 실제 결제금액 암호문 */
    amountCipher: bytea('amount_cipher').notNull(),
    /** 상태 또는 구분 */
    status: text('status').notNull(),
    /** 연결 정보 또는 선택 값 */
    providerReference: text('provider_reference'),
    /** 상태 또는 구분 */
    provider: text('provider').notNull(),
    /** 대상 식별자 */
    idempotencyKey: uuid('idempotency_key').notNull(),
    /** 연결 정보 또는 선택 값 */
    billingPeriodId: uuid('billing_period_id'),
    /** 차액 청구의 근거가 된 같은 주기의 성공한 기본 플랜 결제 */
    previousPaymentId: uuid('previous_payment_id'),
    /** 차액 청구의 외래키가 참조할 수 있는 성공한 기본 플랜 결제 ID */
    confirmedBasicPaymentId: uuid('confirmed_basic_payment_id').generatedAlwaysAs(sql`CASE WHEN kind = 'subscription' AND target_plan IN ('basic', 'plus') AND status = 'succeeded' THEN id END`),
    /** 정규화 요청 HMAC */
    requestHash: bytea('request_hash').notNull(),
    /** 상태 또는 구분 */
    requestHashKeyVersion: integer('request_hash_key_version').notNull(),
    /** 기록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 해당 시각 */
    succeededAt: timestamp('succeeded_at', { withTimezone: true })
  },
  (t) => [
    index('payments_payer_user_idx').on(t.payerUserId),
    index('payments_discount_pass')
      .on(t.discountPassId)
      .where(sql`${t.discountPassId} IS NOT NULL`),
    check('payments_discount_origin', sql`${t.discountPassId} IS NULL OR (${t.kind} IN ('subscription','upgrade') AND ${t.discountAmountCipher} IS NOT NULL)`),
    unique('payments_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('payments_confirmed_basic_unique').on(t.ledgerId, t.billingPeriodId, t.confirmedBasicPaymentId),
    foreignKey({ name: 'payments_ledger_billingPeriodId_fk', columns: [t.ledgerId, t.billingPeriodId], foreignColumns: [billingPeriods.ledgerId, billingPeriods.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'payments_confirmed_basic_fk',
      columns: [t.ledgerId, t.billingPeriodId, t.previousPaymentId],
      foreignColumns: [t.ledgerId, t.billingPeriodId, t.confirmedBasicPaymentId]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    unique('payments_idempotency_key_unique').on(t.idempotencyKey),
    uniqueIndex('payments_provider_reference_unique')
      .on(t.provider, t.providerReference)
      .where(sql`${t.providerReference} IS NOT NULL`),
    uniqueIndex('payments_period_base_live_unique')
      .on(t.ledgerId, t.billingPeriodId)
      .where(sql`${t.billingPeriodId} IS NOT NULL AND ${t.previousPaymentId} IS NULL AND ${t.status} IN ('pending', 'succeeded')`),
    uniqueIndex('payments_upgrade_delta_live_unique')
      .on(t.previousPaymentId)
      .where(sql`${t.previousPaymentId} IS NOT NULL AND ${t.status} IN ('pending', 'succeeded')`),
    check(
      'payments_charge_check',
      sql`(${t.kind} = 'credit_purchase' AND ${t.billingPeriodId} IS NULL AND ${t.targetPlan} IS NULL AND ${t.previousPaymentId} IS NULL)
      OR (${t.kind} = 'subscription' AND ${t.billingPeriodId} IS NOT NULL AND ${t.targetPlan} IS NOT NULL AND ${t.targetPlan} IN ('basic', 'plus', 'family') AND ${t.previousPaymentId} IS NULL)
      OR (${t.kind} = 'upgrade' AND ${t.billingPeriodId} IS NOT NULL AND ${t.targetPlan} IS NOT NULL AND ${t.targetPlan} IN ('plus', 'family'))`
    ),
    check('payments_status_check', sql`${t.status} IN ('pending', 'succeeded', 'failed', 'canceled')`),
    check('payments_success_time_check', sql`(${t.status} = 'succeeded') = (${t.succeededAt} IS NOT NULL)`)
  ]
);

/** 정기 결제 및 외부 결제 시도 */
export const paymentAttempts = app.table(
  'payment_attempts',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 대상 식별자 */
    paymentId: uuid('payment_id').notNull(),
    /** 상태 또는 구분 */
    attemptNo: smallint('attempt_no').notNull(),
    /** 상태 또는 구분 */
    status: text('status').notNull(),
    /** 시도 시각 */
    attemptedAt: timestamp('attempted_at', { withTimezone: true }).notNull(),
    /** 연결 정보 또는 선택 값 */
    resultCode: text('result_code'),
    /** 결제 책임 계정 */
    payerUserId: uuid('payer_user_id').references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 연결 정보 또는 선택 값 */
    paymentMethodId: uuid('payment_method_id'),
    /** 대상 식별자 */
    providerIdempotencyKey: uuid('provider_idempotency_key').notNull(),
    /** 해당 시각 */
    resolvedAt: timestamp('resolved_at', { withTimezone: true })
  },
  (t) => [
    index('payment_attempts_payer_user_idx').on(t.payerUserId),
    unique('payment_attempts_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'payment_attempts_ledger_paymentId_fk', columns: [t.ledgerId, t.paymentId], foreignColumns: [payments.ledgerId, payments.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'payment_attempts_method_owner_fk', columns: [t.payerUserId, t.paymentMethodId], foreignColumns: [paymentMethods.userId, paymentMethods.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    unique('payment_attempts_number_unique').on(t.paymentId, t.attemptNo),
    unique('payment_attempts_provider_key_unique').on(t.providerIdempotencyKey),
    uniqueIndex('payment_attempts_live_unique')
      .on(t.paymentId)
      .where(sql`${t.status} IN ('pending', 'uncertain', 'succeeded')`),
    check('payment_attempts_status_check', sql`${t.status} IN ('pending', 'uncertain', 'succeeded', 'failed')`),
    check('payment_attempts_number_check', sql`${t.attemptNo} > 0`)
  ]
);

/** 가계부별 이벤트·월간·충전 크레딧 지급 묶음 */
export const creditGrants = app.table(
  'credit_grants',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 상태 또는 구분 */
    kind: text('kind').notNull(),
    /** 지급 수량 */
    granted: bigint('granted', { mode: 'bigint' }).notNull(),
    /** 잔여 수량 */
    remaining: bigint('remaining', { mode: 'bigint' }).notNull(),
    /** 충전 환불 결과가 확정될 때까지 사용할 수 없는 예약 수량 */
    refundReserved: bigint('refund_reserved', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    /** 해당 시각 */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    /** 연결 정보 또는 선택 값 */
    paymentId: uuid('payment_id'),
    /** 해당 시각 */
    subscriptionPeriodStart: timestamp('subscription_period_start', { withTimezone: true }),
    /** 상태 또는 구분 */
    sourceKind: text('source_kind').notNull(),
    /** 대상 식별자 */
    issuanceKey: uuid('issuance_key').notNull(),
    /** 연결 정보 또는 선택 값 */
    trialUseId: uuid('trial_use_id'),
    /** 연결 정보 또는 선택 값 */
    supersedesGrantId: uuid('supersedes_grant_id'),
    /** 기록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('credit_grants_ledger_id_id_unique').on(t.ledgerId, t.id),
    unique('credit_grants_purchase_identity_unique').on(t.ledgerId, t.paymentId, t.id),
    foreignKey({ name: 'credit_grants_ledger_paymentId_fk', columns: [t.ledgerId, t.paymentId], foreignColumns: [payments.ledgerId, payments.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'credit_grants_ledger_trialUseId_fk', columns: [t.ledgerId, t.trialUseId], foreignColumns: [trialUses.ledgerId, trialUses.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'credit_grants_supersedes_fk', columns: [t.ledgerId, t.supersedesGrantId], foreignColumns: [t.ledgerId, t.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    unique('credit_grants_issuance_key_unique').on(t.ledgerId, t.issuanceKey),
    uniqueIndex('credit_grants_one_purchase')
      .on(t.paymentId)
      .where(sql`${t.kind} = 'purchased' AND ${t.paymentId} IS NOT NULL`),
    uniqueIndex('credit_grants_one_creation')
      .on(t.ledgerId)
      .where(sql`${t.sourceKind} = 'ledger_creation'`),
    uniqueIndex('credit_grants_monthly_payment_unique')
      .on(t.paymentId)
      .where(sql`${t.kind} = 'monthly' AND ${t.paymentId} IS NOT NULL`),
    uniqueIndex('credit_grants_monthly_trial_unique')
      .on(t.trialUseId, sql`coalesce(${t.subscriptionPeriodStart}, '-infinity'::timestamptz)`)
      .where(sql`${t.kind} = 'monthly' AND ${t.trialUseId} IS NOT NULL`),
    index('credit_grants_kind_expiry_idx').on(t.ledgerId, t.kind, t.expiresAt),
    check('credit_grants_kind_check', sql`${t.kind} IN ('event', 'monthly', 'purchased')`),
    check('credit_grants_amount_check', sql`${t.granted} >= 0 AND ${t.remaining} >= 0 AND ${t.remaining} <= ${t.granted}`),
    check('credit_grants_refund_reserved_check', sql`${t.refundReserved} BETWEEN 0 AND ${t.remaining} AND (${t.kind} = 'purchased' OR ${t.refundReserved} = 0)`),
    check('credit_grants_monthly_origin_check', sql`${t.kind} <> 'monthly' OR ((${t.paymentId} IS NOT NULL) <> (${t.trialUseId} IS NOT NULL))`),
    check('credit_grants_purchase_origin_check', sql`${t.kind} <> 'purchased' OR (${t.paymentId} IS NOT NULL AND ${t.trialUseId} IS NULL)`),
    check('credit_grants_expiry_check', sql`${t.kind} <> 'purchased' OR ${t.expiresAt} IS NULL`)
  ]
);

/** 구독 취소 및 크레딧 팩 환불 요청 */
export const paymentRefunds = app.table(
  'payment_refunds',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 대상 식별자 */
    paymentId: uuid('payment_id').notNull(),
    /** 연결 정보 또는 선택 값 */
    creditGrantId: uuid('credit_grant_id'),
    /** 상태 또는 구분 */
    kind: text('kind').notNull(),
    /** 상태 또는 구분 */
    status: text('status').notNull(),
    /** 환불 요청 시점의 실제 환불액 암호문 */
    amountCipher: bytea('amount_cipher'),
    /** 환불 시작 시점에 예약한 충전 크레딧 수량 */
    reservedCredits: bigint('reserved_credits', { mode: 'bigint' }),
    /** 대상 식별자 */
    idempotencyKey: uuid('idempotency_key').notNull(),
    /** 기록 시각 */
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    /** 해당 시각 */
    resolvedAt: timestamp('resolved_at', { withTimezone: true })
  },
  (t) => [
    unique('payment_refunds_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'payment_refunds_ledger_paymentId_fk', columns: [t.ledgerId, t.paymentId], foreignColumns: [payments.ledgerId, payments.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({
      name: 'payment_refunds_purchase_grant_fk',
      columns: [t.ledgerId, t.paymentId, t.creditGrantId],
      foreignColumns: [creditGrants.ledgerId, creditGrants.paymentId, creditGrants.id]
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    unique('payment_refunds_idempotency_key_unique').on(t.idempotencyKey),
    uniqueIndex('payment_refunds_one_live_or_succeeded')
      .on(t.paymentId)
      .where(sql`${t.status} IN ('pending', 'uncertain', 'succeeded')`),
    check('payment_refunds_kind_check', sql`${t.kind} IN ('subscription_cancel', 'credit_refund', 'review')`),
    check(
      'payment_refunds_credit_shape_check',
      sql`(${t.kind} = 'credit_refund' AND ${t.creditGrantId} IS NOT NULL
        AND (${t.reservedCredits} IS NULL OR ${t.reservedCredits} > 0)
        AND (${t.status} NOT IN ('pending', 'uncertain', 'succeeded') OR (${t.reservedCredits} IS NOT NULL AND ${t.amountCipher} IS NOT NULL)))
      OR (${t.kind} <> 'credit_refund' AND ${t.creditGrantId} IS NULL AND ${t.reservedCredits} IS NULL)`
    ),
    check('payment_refunds_review_check', sql`${t.kind} <> 'review' OR ${t.status} IN ('requested', 'review', 'failed')`),
    check('payment_refunds_status_check', sql`${t.status} IN ('requested', 'pending', 'uncertain', 'succeeded', 'failed', 'review')`)
  ]
);

/** AI 사용 차감과 실패 복구 작업 */
export const aiUsageOperations = app.table(
  'ai_usage_operations',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 대상 식별자 */
    idempotencyKey: uuid('idempotency_key').notNull(),
    /** 상태 또는 구분 */
    status: text('status').notNull(),
    /** 예약 또는 확정 크레딧 */
    cost: bigint('cost', { mode: 'bigint' }).notNull(),
    /** 대상 식별자 */
    actorMemberId: uuid('actor_member_id').notNull(),
    /** 요청 HMAC */
    requestHash: bytea('request_hash').notNull(),
    /** 상태 또는 구분 */
    requestHashKeyVersion: integer('request_hash_key_version').notNull(),
    /** 기록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 기록 시각 */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('ai_usage_operations_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'ai_usage_operations_ledger_actorMemberId_fk', columns: [t.ledgerId, t.actorMemberId], foreignColumns: [ledgerMembers.ledgerId, ledgerMembers.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    unique('ai_usage_operations_idempotency_unique').on(t.ledgerId, t.idempotencyKey),
    check('ai_usage_operations_status_check', sql`${t.status} IN ('pending', 'completed', 'failed', 'restored')`),
    check('ai_usage_operations_cost_check', sql`${t.cost} >= 0`)
  ]
);

/** 지급 묶음별 크레딧 변동 */
export const creditEvents = app.table(
  'credit_events',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소속 가계부 */
    ledgerId: uuid('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 대상 식별자 */
    grantId: uuid('grant_id').notNull(),
    /** 대상 식별자 */
    operationId: uuid('operation_id').notNull(),
    /** 상태 또는 구분 */
    kind: text('kind').notNull(),
    /** 변동 수량 */
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    /** 연결 정보 또는 선택 값 */
    reversesEventId: uuid('reverses_event_id'),
    /** 연결 정보 또는 선택 값 */
    aiUsageOperationId: uuid('ai_usage_operation_id'),
    /** 기록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    unique('credit_events_ledger_id_id_unique').on(t.ledgerId, t.id),
    foreignKey({ name: 'credit_events_ledger_grantId_fk', columns: [t.ledgerId, t.grantId], foreignColumns: [creditGrants.ledgerId, creditGrants.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'credit_events_ledger_aiUsageOperationId_fk', columns: [t.ledgerId, t.aiUsageOperationId], foreignColumns: [aiUsageOperations.ledgerId, aiUsageOperations.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    foreignKey({ name: 'credit_events_reverses_fk', columns: [t.ledgerId, t.reversesEventId], foreignColumns: [t.ledgerId, t.id] })
      .onDelete('restrict')
      .onUpdate('restrict'),
    unique('credit_events_grant_operation_kind_unique').on(t.grantId, t.operationId, t.kind),
    check('credit_events_kind_check', sql`${t.kind} IN ('grant', 'debit', 'restore', 'expire', 'revoke')`),
    check('credit_events_amount_check', sql`${t.amount} > 0`)
  ]
);

/** 계정별 무료 크레딧 지급 자격 이력 */
export const freeCreditEligibilityEvents = app.table(
  'free_credit_eligibility_events',
  {
    /** 고유 식별자 */
    id: uuid('id').primaryKey(),
    /** 소유 계정; 탈퇴 시 연결 해제 */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 대상 가계부; 삭제 시 연결 해제 */
    ledgerId: uuid('ledger_id').references(() => ledgers.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 상태 또는 구분 */
    kind: text('kind').notNull(),
    /** 대상 결제; 삭제 시 연결 해제 */
    paymentId: uuid('payment_id').references(() => payments.id, { onDelete: 'restrict', onUpdate: 'restrict' }),
    /** 기록 시각 */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    index('free_credit_eligibility_ledger_idx').on(t.ledgerId),
    index('free_credit_eligibility_user_time_idx').on(t.userId, t.occurredAt),
    uniqueIndex('free_credit_eligibility_payment_unique')
      .on(t.paymentId)
      .where(sql`${t.kind} = 'qualifying_payment' AND ${t.paymentId} IS NOT NULL`),
    uniqueIndex('free_credit_eligibility_issued_ledger_unique')
      .on(t.ledgerId)
      .where(sql`${t.kind} = 'issued' AND ${t.ledgerId} IS NOT NULL`),
    check('free_credit_eligibility_kind_check', sql`${t.kind} IN ('issued', 'qualifying_payment')`)
  ]
);

/** 한국 날짜별 공통 시세 수집권과 검증된 재전송 원본 */
export const priceSnapshots = app.table('price_snapshots', {
  /** 수집일 (KST) */
  day: date('day').primaryKey(),
  /** 최초 수집 시작 시각 */
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  /** 검증된 시세 묶음, 수집 중에는 null */
  payload: jsonb('payload'),
  /** 개발 환경 저장 확인 시각 */
  devAt: timestamp('dev_at', { withTimezone: true }),
  /** 로컬 환경 저장 확인 시각 */
  locAt: timestamp('loc_at', { withTimezone: true })
});

/** 사용자 피드백 및 버그 제보 */
export const userFeedback = app.table(
  'user_feedback',
  {
    /** 피드백 식별자 */
    id: uuid('id').defaultRandom().primaryKey(),
    /** 작성자 계정; 탈퇴 시 연결 해제 */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null', onUpdate: 'restrict' }),
    /** 유형 (bug, feature, other) */
    category: text('category').notNull(),
    /** 제보 내용 */
    content: text('content').notNull(),
    /** 첨부 이미지 스토리지 경로 목록 */
    imageKeys: jsonb('image_keys').$type<string[]>().notNull().default([]),
    /** 작성 시점 화면 경로 */
    pagePath: text('page_path'),
    /** 작성 시점 브라우저 정보 */
    userAgent: text('user_agent'),
    /** 처리 상태 (open, reviewed, resolved) */
    status: text('status').notNull().default('open'),
    /** 등록 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    index('user_feedback_created_at_idx').on(t.createdAt),
    index('user_feedback_user_created_idx').on(t.userId, t.createdAt),
    check('user_feedback_category_check', sql`${t.category} IN ('bug', 'feature', 'other')`),
    check('user_feedback_status_check', sql`${t.status} IN ('open', 'reviewed', 'resolved')`)
  ]
);

/** 서버 500번대 미처리 예외 기록 */
export const serverErrors = app.table(
  'server_errors',
  {
    /** 에러 기록 식별자 */
    id: uuid('id').defaultRandom().primaryKey(),
    /** 발생 시점 인증 사용자; 탈퇴 시 연결 해제 */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null', onUpdate: 'restrict' }),
    /** HTTP 메서드 */
    method: text('method').notNull(),
    /** 쿼리스트링을 제외한 요청 경로 */
    path: text('path').notNull(),
    /** HTTP 상태 코드 */
    statusCode: smallint('status_code').notNull(),
    /** 예외 클래스명 */
    errorName: text('error_name').notNull(),
    /** 예외 메시지 */
    errorMessage: text('error_message').notNull(),
    /** DB 또는 런타임 에러 코드 */
    errorCode: text('error_code'),
    /** 스택 트레이스 */
    stack: text('stack'),
    /** 요청 브라우저 정보 */
    userAgent: text('user_agent'),
    /** 발생 시각 */
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('server_errors_created_at_idx').on(t.createdAt), index('server_errors_path_created_idx').on(t.path, t.createdAt)]
);
