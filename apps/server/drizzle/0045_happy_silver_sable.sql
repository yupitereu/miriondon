ALTER TABLE "app"."expenses" ADD COLUMN "discount_performance_rule" text;--> statement-breakpoint
UPDATE "app"."expenses" AS e
SET "discount_performance_rule" = CASE
  WHEN c."discount_rule" = 'include_all' THEN 'approved_amount'
  WHEN c."discount_rule" = 'exclude_transaction' THEN 'excluded'
  ELSE 'actual_paid'
END
FROM "app"."card_conditions" AS c
WHERE e."card_id" IS NOT NULL
  AND e."condition_id" = c."id";--> statement-breakpoint
UPDATE "app"."expenses"
SET "discount_performance_rule" = 'actual_paid'
WHERE "card_id" IS NOT NULL
  AND "discount_performance_rule" IS NULL;--> statement-breakpoint
COMMENT ON COLUMN "app"."expenses"."discount_performance_rule" IS '할인 거래의 사용자 확인 실적 기준: 승인액 전체, 할인 후 결제액, 실적 제외';--> statement-breakpoint
ALTER TABLE "app"."card_conditions" DROP COLUMN "discount_rule";
