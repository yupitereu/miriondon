ALTER TABLE "app"."card_performance_rules" DROP CONSTRAINT "card_performance_rules_period_unit_check";--> statement-breakpoint
ALTER TABLE "app"."card_performance_rules" DROP CONSTRAINT "card_performance_rules_anchor_type_check";--> statement-breakpoint
ALTER TABLE "app"."card_performance_rules" ADD CONSTRAINT "card_performance_rules_quarter_check" CHECK ((period_unit <> 'quarter' AND anchor_type <> 'calendar_quarter') OR (period_unit = 'quarter' AND anchor_type = 'calendar_quarter' AND period_type = 'fixed' AND period_length = 1 AND aggregation_type = 'sum' AND period_offset IN (-1, 0)));--> statement-breakpoint
ALTER TABLE "app"."card_performance_rules" ADD CONSTRAINT "card_performance_rules_period_unit_check" CHECK (period_unit IN ('month', 'quarter', 'year', 'none'));--> statement-breakpoint
ALTER TABLE "app"."card_performance_rules" ADD CONSTRAINT "card_performance_rules_anchor_type_check" CHECK (anchor_type IN ('calendar_month', 'calendar_quarter', 'calendar_year', 'card_issued_month', 'anchor_month', 'none'));--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."period_unit" IS 'month: 월 / quarter: 달력 분기 / year: 연 / none: 없음';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."anchor_type" IS 'calendar_month: 달력 월 / calendar_quarter: 달력 분기 / calendar_year: 달력 연도 / card_issued_month: 카드 발급일 기준 / anchor_month: 기준월 / none: 없음';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_performance_rules"."period_offset" IS '기준 기간 대비 이동 오프셋. 달력 분기는 당분기 0, 직전 분기 -1';
