DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM app.ledger_members) OR EXISTS (SELECT 1 FROM app.persons) OR EXISTS (SELECT 1 FROM app.assets) OR EXISTS (SELECT 1 FROM app.expenses) OR EXISTS (SELECT 1 FROM app.receivables) OR EXISTS (SELECT 1 FROM app.recurring_rules) OR EXISTS (SELECT 1 FROM app.ledger_invitations) OR EXISTS (SELECT 1 FROM app.asset_ownership_events) OR EXISTS (SELECT 1 FROM app.monthly_budget_exclusions) THEN
    RAISE EXCEPTION '구성원 모델 전환 전 데이터 이전 또는 명시적으로 허용된 개발 데이터 초기화가 필요합니다.';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "app"."assets" RENAME COLUMN "counterparty_person_id" TO "counterparty_member_id";--> statement-breakpoint
ALTER TABLE "app"."expenses" RENAME COLUMN "person_id" TO "user_member_id";--> statement-breakpoint
ALTER TABLE "app"."receivables" RENAME COLUMN "person_id" TO "counterparty_member_id";--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" RENAME COLUMN "person_id" TO "user_member_id";--> statement-breakpoint
ALTER TABLE "app"."ledger_members" DROP CONSTRAINT "ledger_members_invited_no_user_check";--> statement-breakpoint
ALTER TABLE "app"."ledger_members" DROP CONSTRAINT "ledger_members_left_at_consistent";--> statement-breakpoint
ALTER TABLE "app"."ledger_members" DROP CONSTRAINT "ledger_members_status_check";--> statement-breakpoint
ALTER TABLE "app"."assets" DROP CONSTRAINT "assets_ledger_counterparty_person_fk";
--> statement-breakpoint
ALTER TABLE "app"."expenses" DROP CONSTRAINT "expenses_ledger_person_id_fk";
--> statement-breakpoint
ALTER TABLE "app"."receivables" DROP CONSTRAINT "receivables_ledger_person_id_fk";
--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" DROP CONSTRAINT "recurring_rules_ledger_person_id_fk";
--> statement-breakpoint
DROP INDEX "app"."assets_ledger_counterparty_person_idx";--> statement-breakpoint
DROP INDEX "app"."expenses_ledger_person_id_idx";--> statement-breakpoint
DROP INDEX "app"."receivables_ledger_person_id_idx";--> statement-breakpoint
DROP INDEX "app"."recurring_rules_ledger_person_id_idx";--> statement-breakpoint
DROP INDEX "app"."receivables_active_person_unique";--> statement-breakpoint
DROP TABLE "app"."asset_ownership_events";--> statement-breakpoint
DROP TABLE "app"."monthly_budget_exclusions";--> statement-breakpoint
DROP TABLE "app"."persons";--> statement-breakpoint
ALTER TABLE "app"."receivables" ALTER COLUMN "counterparty_member_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" ALTER COLUMN "token_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."ledger_members" ALTER COLUMN "role" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" ADD COLUMN "invited_role" text NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" ADD COLUMN "delivery_state" text DEFAULT 'idle' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" ADD COLUMN "processed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."ledger_members" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."receivables" ADD COLUMN "counterparty_name_cipher" "bytea";--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_ledger_counterparty_person_fk" FOREIGN KEY ("ledger_id","counterparty_member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expenses" ADD CONSTRAINT "expenses_ledger_user_member_id_fk" FOREIGN KEY ("ledger_id","user_member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."receivables" ADD CONSTRAINT "receivables_ledger_counterparty_member_id_fk" FOREIGN KEY ("ledger_id","counterparty_member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_ledger_user_member_id_fk" FOREIGN KEY ("ledger_id","user_member_id") REFERENCES "app"."ledger_members"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "assets_ledger_counterparty_member_idx" ON "app"."assets" USING btree ("ledger_id","counterparty_member_id");--> statement-breakpoint
CREATE INDEX "expenses_ledger_user_member_id_idx" ON "app"."expenses" USING btree ("ledger_id","user_member_id");--> statement-breakpoint
CREATE INDEX "receivables_ledger_counterparty_member_id_idx" ON "app"."receivables" USING btree ("ledger_id","counterparty_member_id");--> statement-breakpoint
CREATE INDEX "recurring_rules_ledger_user_member_id_idx" ON "app"."recurring_rules" USING btree ("ledger_id","user_member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "receivables_active_person_unique" ON "app"."receivables" USING btree ("ledger_id","occurrence_id","counterparty_member_id") WHERE "app"."receivables"."state" = 'active' AND "app"."receivables"."counterparty_member_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."expense_occurrences" DROP COLUMN "exclusion_reason";--> statement-breakpoint
ALTER TABLE "app"."incomes" DROP COLUMN "excluded_reason";--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" ADD CONSTRAINT "ledger_invitations_role_check" CHECK ("app"."ledger_invitations"."invited_role" IN ('admin', 'member'));--> statement-breakpoint
ALTER TABLE "app"."ledger_invitations" ADD CONSTRAINT "ledger_invitations_delivery_state_check" CHECK ("app"."ledger_invitations"."delivery_state" IN ('idle', 'sending', 'uncertain'));--> statement-breakpoint
ALTER TABLE "app"."ledger_members" ADD CONSTRAINT "ledger_members_participation_check" CHECK (("app"."ledger_members"."status" = 'active' AND "app"."ledger_members"."user_id" IS NOT NULL AND "app"."ledger_members"."role" IS NOT NULL AND "app"."ledger_members"."hidden_at" IS NULL) OR ("app"."ledger_members"."status" = 'inactive' AND "app"."ledger_members"."user_id" IS NULL AND "app"."ledger_members"."role" IS NULL));--> statement-breakpoint
ALTER TABLE "app"."ledger_members" ADD CONSTRAINT "ledger_members_status_check" CHECK ("app"."ledger_members"."status" IN ('active', 'inactive'));--> statement-breakpoint
ALTER TABLE "app"."receivables" ADD CONSTRAINT "receivables_counterparty_check" CHECK (("app"."receivables"."counterparty_member_id" IS NULL) <> ("app"."receivables"."counterparty_name_cipher" IS NULL));
--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."counterparty_member_id" IS '자산 거래 상대 구성원 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."expenses"."user_member_id" IS '지출 실사용 구성원 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."recurring_rules"."user_member_id" IS '고정 지출 실사용 구성원 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."receivables"."counterparty_member_id" IS '회수 상대 구성원 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."receivables"."counterparty_name_cipher" IS '직접 입력한 회수 상대 이름 암호문';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_members"."hidden_at" IS '미참여 구성원 목록 제거 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_invitations"."invited_role" IS '초대 수락 시 부여할 역할';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_invitations"."delivery_state" IS '초대 발송 처리 상태';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_invitations"."processed_at" IS '초대 종료 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_members"."status" IS '참여 상태: active 또는 inactive';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_members"."role" IS '참여 구성원 권한; 미참여 구성원은 NULL';
