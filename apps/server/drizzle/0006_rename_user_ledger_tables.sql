-- 1. account_keys -> user_keys
ALTER TABLE "app"."account_keys" RENAME TO "user_keys";--> statement-breakpoint
ALTER TABLE "app"."user_keys" RENAME CONSTRAINT "account_keys_pkey" TO "user_keys_pkey";--> statement-breakpoint
ALTER TABLE "app"."user_keys" RENAME CONSTRAINT "account_keys_user_version_unique" TO "user_keys_user_version_unique";--> statement-breakpoint
ALTER TABLE "app"."user_keys" RENAME CONSTRAINT "account_keys_user_id_users_id_fk" TO "user_keys_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "app"."user_keys" RENAME CONSTRAINT "account_keys_key_version_check" TO "user_keys_key_version_check";--> statement-breakpoint
ALTER TABLE "app"."user_keys" RENAME CONSTRAINT "account_keys_recovery_pair_check" TO "user_keys_recovery_pair_check";--> statement-breakpoint
ALTER TABLE "app"."user_keys" RENAME CONSTRAINT "account_keys_retirement_consistent" TO "user_keys_retirement_consistent";--> statement-breakpoint
ALTER TABLE "app"."user_keys" RENAME CONSTRAINT "account_keys_status_check" TO "user_keys_status_check";--> statement-breakpoint
ALTER INDEX "app"."account_keys_one_active_per_user" RENAME TO "user_keys_one_active_per_user";--> statement-breakpoint

-- 2. businesses -> user_businesses
ALTER TABLE "app"."businesses" RENAME TO "user_businesses";--> statement-breakpoint
ALTER TABLE "app"."user_businesses" RENAME CONSTRAINT "businesses_pkey" TO "user_businesses_pkey";--> statement-breakpoint
ALTER TABLE "app"."user_businesses" RENAME CONSTRAINT "businesses_user_id_users_id_fk" TO "user_businesses_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "app"."user_businesses" RENAME CONSTRAINT "businesses_status_check" TO "user_businesses_status_check";--> statement-breakpoint
ALTER INDEX "app"."businesses_user_status_idx" RENAME TO "user_businesses_user_status_idx";--> statement-breakpoint

-- 3. members -> ledger_members
ALTER TABLE "app"."members" RENAME TO "ledger_members";--> statement-breakpoint
ALTER TABLE "app"."ledger_members" RENAME CONSTRAINT "members_pkey" TO "ledger_members_pkey";--> statement-breakpoint
ALTER TABLE "app"."ledger_members" RENAME CONSTRAINT "members_ledger_id_id_unique" TO "ledger_members_ledger_id_id_unique";--> statement-breakpoint
ALTER TABLE "app"."ledger_members" RENAME CONSTRAINT "members_ledger_id_ledgers_id_fk" TO "ledger_members_ledger_id_ledgers_id_fk";--> statement-breakpoint
ALTER TABLE "app"."ledger_members" RENAME CONSTRAINT "members_user_id_users_id_fk" TO "ledger_members_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "app"."ledger_members" RENAME CONSTRAINT "members_role_check" TO "ledger_members_role_check";--> statement-breakpoint
ALTER TABLE "app"."ledger_members" RENAME CONSTRAINT "members_status_check" TO "ledger_members_status_check";--> statement-breakpoint
ALTER TABLE "app"."ledger_members" RENAME CONSTRAINT "members_invited_no_user_check" TO "ledger_members_invited_no_user_check";--> statement-breakpoint
ALTER TABLE "app"."ledger_members" RENAME CONSTRAINT "members_left_at_consistent" TO "ledger_members_left_at_consistent";--> statement-breakpoint
ALTER INDEX "app"."members_one_active_user_per_ledger" RENAME TO "ledger_members_one_active_user_per_ledger";--> statement-breakpoint
ALTER INDEX "app"."members_one_active_owner_per_ledger" RENAME TO "ledger_members_one_active_owner_per_ledger";--> statement-breakpoint
ALTER INDEX "app"."members_user_id_idx" RENAME TO "ledger_members_user_id_idx";--> statement-breakpoint

-- 4. invitations -> ledger_invitations
ALTER TABLE "app"."invitations" RENAME TO "ledger_invitations";--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" RENAME CONSTRAINT "invitations_pkey" TO "ledger_invitations_pkey";--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" RENAME CONSTRAINT "invitations_ledger_id_id_unique" TO "ledger_invitations_ledger_id_id_unique";--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" RENAME CONSTRAINT "invitations_token_hash_unique" TO "ledger_invitations_token_hash_unique";--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" RENAME CONSTRAINT "invitations_ledger_id_ledgers_id_fk" TO "ledger_invitations_ledger_id_ledgers_id_fk";--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" RENAME CONSTRAINT "invitations_ledger_member_fk" TO "ledger_invitations_ledger_member_fk";--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" RENAME CONSTRAINT "invitations_ledger_created_by_fk" TO "ledger_invitations_ledger_created_by_fk";--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" RENAME CONSTRAINT "invitations_status_check" TO "ledger_invitations_status_check";--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" RENAME CONSTRAINT "invitations_accepted_at_consistent" TO "ledger_invitations_accepted_at_consistent";--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" RENAME CONSTRAINT "invitations_pending_email_check" TO "ledger_invitations_pending_email_check";--> statement-breakpoint
ALTER INDEX "app"."invitations_ledger_status_expires_idx" RENAME TO "ledger_invitations_ledger_status_expires_idx";--> statement-breakpoint
ALTER INDEX "app"."invitations_ledger_member_idx" RENAME TO "ledger_invitations_ledger_member_idx";--> statement-breakpoint
ALTER INDEX "app"."invitations_ledger_created_by_idx" RENAME TO "ledger_invitations_ledger_created_by_idx";--> statement-breakpoint

-- 5. 변경된 테이블명이 언급된 컬럼 코멘트 갱신
COMMENT ON COLUMN "app"."user_keys"."id" IS '사용자 암호화 키 고유 ID';--> statement-breakpoint
COMMENT ON COLUMN "app"."user_keys"."wrapped_key" IS 'KMS로 래핑된 사용자 데이터 암호화 키(ADK)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_invitations"."member_id" IS '초대 시 미리 생성된 구성원 자리 ID (ledger_members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_invitations"."created_by" IS '초대를 발송한 구성원 ID (ledger_members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."owner_member_id" IS '현재 자산 소유 구성원 ID (ledger_members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."created_by" IS '자산을 최초 등록한 구성원 ID (ledger_members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_ownership_events"."previous_owner_id" IS '이전 소유 구성원 ID (ledger_members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_ownership_events"."new_owner_id" IS '신규 소유 구성원 ID (ledger_members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_ownership_events"."actor_member_id" IS '소유자 이전을 수행한 구성원 ID (ledger_members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_ownership_events"."invitation_id" IS '소유자 이전의 근거가 된 초대 ID (ledger_invitations.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."actor_member_id" IS '작업을 요청한 구성원 ID (ledger_members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."actor_member_id" IS '변동을 기록한 구성원 ID (ledger_members.id)';
