CREATE TABLE "app"."card_performance_rules" (
	"id" uuid PRIMARY KEY NOT NULL,
	"condition_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"period_type" text NOT NULL,
	"period_unit" text NOT NULL,
	"period_length" integer DEFAULT 1 NOT NULL,
	"anchor_type" text NOT NULL,
	"anchor_month" smallint,
	"period_offset" integer DEFAULT -1 NOT NULL,
	"aggregation_type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_performance_rules_condition_id_sort_order_unique" UNIQUE("condition_id","sort_order"),
	CONSTRAINT "card_performance_rules_period_type_check" CHECK (period_type IN ('fixed', 'rolling', 'none')),
	CONSTRAINT "card_performance_rules_period_unit_check" CHECK (period_unit IN ('month', 'year', 'none')),
	CONSTRAINT "card_performance_rules_anchor_type_check" CHECK (anchor_type IN ('calendar_month', 'calendar_year', 'card_issued_month', 'anchor_month', 'none')),
	CONSTRAINT "card_performance_rules_aggregation_type_check" CHECK (aggregation_type IN ('sum', 'average', 'none')),
	CONSTRAINT "card_performance_rules_period_length_check" CHECK (period_length >= 0),
	CONSTRAINT "card_performance_rules_anchor_month_check" CHECK ((anchor_month IS NULL OR anchor_month BETWEEN 1 AND 12))
);
--> statement-breakpoint
ALTER TABLE "app"."card_condition_tiers" DROP CONSTRAINT "card_condition_tiers_condition_id_rank_unique";--> statement-breakpoint
ALTER TABLE "app"."card_condition_tiers" ADD COLUMN "performance_rule_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."card_performance_rules" ADD CONSTRAINT "card_performance_rules_condition_id_card_conditions_id_fk" FOREIGN KEY ("condition_id") REFERENCES "app"."card_conditions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."card_condition_tiers" ADD CONSTRAINT "card_condition_tiers_performance_rule_id_card_performance_rules_id_fk" FOREIGN KEY ("performance_rule_id") REFERENCES "app"."card_performance_rules"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "card_condition_tiers_condition_id_rank_idx" ON "app"."card_condition_tiers" USING btree ("condition_id","rank");--> statement-breakpoint
ALTER TABLE "app"."card_condition_tiers" ADD CONSTRAINT "card_condition_tiers_rule_id_rank_unique" UNIQUE("performance_rule_id","rank");--> statement-breakpoint
INSERT INTO "app"."card_performance_rules" ("id", "condition_id", "sort_order", "name", "period_type", "period_unit", "period_length", "anchor_type", "anchor_month", "period_offset", "aggregation_type")
SELECT
	md5("id"::text || ':default-rule')::uuid,
	"id",
	0,
	CASE
		WHEN "performance_period" IN ('none', 'no_condition') THEN '실적 조건 없음'
		WHEN "performance_period" IN ('year', 'annual') THEN '연간 실적'
		ELSE '월간 실적'
	END,
	CASE
		WHEN "performance_period" IN ('none', 'no_condition') THEN 'none'
		ELSE 'fixed'
	END,
	CASE
		WHEN "performance_period" IN ('none', 'no_condition') THEN 'none'
		WHEN "performance_period" IN ('year', 'annual') THEN 'year'
		ELSE 'month'
	END,
	CASE
		WHEN "performance_period" IN ('none', 'no_condition') THEN 0
		ELSE 1
	END,
	CASE
		WHEN "performance_period" IN ('none', 'no_condition') THEN 'none'
		WHEN "performance_period" IN ('year', 'annual') THEN 'calendar_year'
		ELSE 'calendar_month'
	END,
	NULL,
	-1,
	CASE
		WHEN "performance_period" IN ('none', 'no_condition') THEN 'none'
		ELSE 'sum'
	END
FROM "app"."card_conditions"
ON CONFLICT ("condition_id", "sort_order") DO NOTHING;--> statement-breakpoint
UPDATE "app"."card_condition_tiers" t
SET "performance_rule_id" = r."id"
FROM "app"."card_performance_rules" r
WHERE r."condition_id" = t."condition_id"
  AND r."sort_order" = 0
  AND t."performance_rule_id" IS NULL;--> statement-breakpoint
COMMENT ON TABLE "app"."card_performance_rules" IS '카드 조건별 실적 산정 규칙';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."id" IS '이 테이블 레코드의 전역 고유 식별자';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."condition_id" IS 'card_conditions 테이블의 대상 레코드 식별자';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."sort_order" IS '카드 조건 내 실적 규칙 표시 순서';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."name" IS '실적 규칙 명칭 (예: 월간 실적, 직전 3개월 월평균, 연간 실적)';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."period_type" IS 'fixed: 고정 기간 / rolling: 이동 기간 / none: 실적 조건 없음';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."period_unit" IS 'month: 월 / year: 연 / none: 없음';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."period_length" IS '산정 기간 길이 (예: 1, 3, 6, 12)';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."anchor_type" IS 'calendar_month: 달력 월 / calendar_year: 달력 연도 / card_issued_month: 카드 발급일 기준 / anchor_month: 기준월 / none: 없음';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."anchor_month" IS 'anchor_type이 anchor_month일 때 기준 시작 월(1~12)';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."period_offset" IS '기준 기간 대비 이동 오프셋 (예: 전월 -1, 당월 0)';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."aggregation_type" IS 'sum: 합계 / average: 월평균 / none: 없음';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."created_at" IS '서버가 기록한 생성 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_condition_tiers"."performance_rule_id" IS 'card_performance_rules 테이블의 대상 레코드 식별자';
