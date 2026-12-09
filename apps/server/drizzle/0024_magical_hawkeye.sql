ALTER TABLE "app"."card_conditions" ADD COLUMN "performance_description" text;--> statement-breakpoint
COMMENT ON COLUMN "app"."card_conditions"."performance_description" IS '공식 자료에서 확인한 실적 산정 기간과 기준·단계 설명';
