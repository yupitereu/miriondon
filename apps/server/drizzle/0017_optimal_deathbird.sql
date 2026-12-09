ALTER TABLE "app"."card_conditions" DROP CONSTRAINT "card_conditions_rule_1_check";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" ADD COLUMN "exclusion_text_cipher" "bytea";--> statement-breakpoint
ALTER TABLE "app"."card_conditions" ADD COLUMN "exclusion_text" text;--> statement-breakpoint
ALTER TABLE "app"."card_conditions" ADD CONSTRAINT "card_conditions_rule_1_check" CHECK ((scope = 'public' AND ledger_id IS NULL AND source_condition_id IS NULL AND exclusion_rules_cipher IS NULL AND exclusion_text_cipher IS NULL AND benefit_description_cipher IS NULL) OR (scope = 'ledger' AND ledger_id IS NOT NULL AND exclusion_rules IS NULL AND exclusion_text IS NULL AND benefit_description IS NULL));--> statement-breakpoint
COMMENT ON TABLE "app"."card_conditions" IS '공용 카드 조건 원본 및 가계부별 불변 조건 스냅샷';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_conditions"."exclusion_text" IS '공용 실적 제외 조건 문장. NULL은 미확인';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_conditions"."exclusion_text_cipher" IS '가계부별 실적 제외 조건 문장 암호문. NULL은 미확인';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_conditions"."exclusion_rules" IS '기존 공용 실적 제외 조건 구조화 정보. 이전 데이터 보존용';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_conditions"."exclusion_rules_cipher" IS '기존 카드 실적 제외 조건 구조화 정보 암호문. 이전 데이터 보존용';
