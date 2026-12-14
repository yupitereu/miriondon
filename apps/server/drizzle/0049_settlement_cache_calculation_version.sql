ALTER TABLE "app"."annual_category_totals" ADD COLUMN "calculation_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."monthly_category_totals" ADD COLUMN "calculation_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
COMMENT ON COLUMN "app"."annual_category_totals"."calculation_version" IS '월별 분류 집계와 연간 합계를 계산한 로직 버전';--> statement-breakpoint
ALTER TABLE "app"."monthly_income_totals" ADD COLUMN "calculation_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
COMMENT ON COLUMN "app"."monthly_category_totals"."calculation_version" IS '월별 분류 합계를 계산한 로직 버전';--> statement-breakpoint
COMMENT ON COLUMN "app"."monthly_income_totals"."calculation_version" IS '월별 수입 합계를 계산한 로직 버전';
