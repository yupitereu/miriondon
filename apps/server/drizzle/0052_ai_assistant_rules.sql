ALTER TABLE "app"."ledger_members" ADD COLUMN "ai_rules_cipher" "bytea";--> statement-breakpoint
ALTER TABLE "app"."ledgers" ADD COLUMN "ai_rules_cipher" "bytea";
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_members"."ai_rules_cipher" IS '현재 참여자 본인에게만 적용하는 가계부별 AI 비서 규칙 암호문';
--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."ai_rules_cipher" IS '가계부 참여자 모두에게 적용하는 AI 비서 공통 규칙 암호문';
