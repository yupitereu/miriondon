ALTER TABLE "app"."recurring_rules" ADD COLUMN "discount_performance_rule" text;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_discount_performance_rule_check" CHECK ("app"."recurring_rules"."discount_performance_rule" IS NULL OR "app"."recurring_rules"."discount_performance_rule" IN ('approved_amount', 'actual_paid', 'excluded'));--> statement-breakpoint
COMMENT ON COLUMN app.recurring_rules.discount_performance_rule IS '할인 고정 지출의 사용자 확인 카드 실적 기준(approved_amount: 승인액 전체, actual_paid: 할인 후 결제액, excluded: 실적 제외)';
