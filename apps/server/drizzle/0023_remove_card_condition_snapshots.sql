DROP TRIGGER IF EXISTS "card_condition_scope_immutable" ON "app"."card_conditions";--> statement-breakpoint
DROP FUNCTION IF EXISTS "app"."prevent_card_condition_scope_change"();--> statement-breakpoint
DROP TRIGGER IF EXISTS "card_condition_tier_scope_check" ON "app"."card_condition_tiers";--> statement-breakpoint
DROP FUNCTION IF EXISTS "app"."validate_card_condition_tier_scope"();--> statement-breakpoint
ALTER TABLE "app"."card_condition_assignments" DROP CONSTRAINT "card_condition_assignments_ledger_condition_id_fk";--> statement-breakpoint
ALTER TABLE "app"."cards" DROP CONSTRAINT "cards_ledger_condition_id_fk";--> statement-breakpoint
ALTER TABLE "app"."expenses" DROP CONSTRAINT "expenses_ledger_condition_id_fk";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP CONSTRAINT "card_conditions_public_source_fk";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP CONSTRAINT "card_conditions_ledger_id_ledgers_id_fk";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP CONSTRAINT "card_conditions_ledger_id_id_unique";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP CONSTRAINT "card_conditions_id_scope_unique";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP CONSTRAINT "card_conditions_rule_1_check";
--> statement-breakpoint
DROP INDEX "app"."card_conditions_source_idx";--> statement-breakpoint
DROP INDEX "app"."card_conditions_ledger_id_product_id_version_idx";--> statement-breakpoint
ALTER TABLE "app"."card_condition_assignments" ADD CONSTRAINT "card_condition_assignments_condition_id_card_conditions_id_fk" FOREIGN KEY ("condition_id") REFERENCES "app"."card_conditions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."cards" ADD CONSTRAINT "cards_condition_id_card_conditions_id_fk" FOREIGN KEY ("condition_id") REFERENCES "app"."card_conditions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."expenses" ADD CONSTRAINT "expenses_condition_id_card_conditions_id_fk" FOREIGN KEY ("condition_id") REFERENCES "app"."card_conditions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "card_conditions_product_id_version_idx" ON "app"."card_conditions" USING btree ("product_id","version");--> statement-breakpoint
ALTER TABLE "app"."card_condition_tiers" DROP COLUMN "threshold_cipher";--> statement-breakpoint
ALTER TABLE "app"."card_condition_tiers" DROP COLUMN "benefit_text_cipher";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP COLUMN "ledger_id";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP COLUMN "source_scope";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP COLUMN "source_condition_id";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP COLUMN "scope";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP COLUMN "exclusion_rules_cipher";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP COLUMN "exclusion_text_cipher";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP COLUMN "benefit_description_cipher";--> statement-breakpoint
COMMENT ON TABLE "app"."card_conditions" IS '공용 카드 조건 버전';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_conditions"."version" IS '공용 카드 조건의 버전';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_conditions"."benefit_description" IS '공용 조건의 혜택 설명';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_condition_tiers"."threshold" IS '공용 조건의 실적 기준 금액(원)';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_condition_tiers"."benefit_text" IS '공용 조건의 단계별 혜택';