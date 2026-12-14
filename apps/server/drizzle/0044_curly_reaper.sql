UPDATE "app"."card_conditions" SET "installment_rule" = 'first_month_total' WHERE "installment_rule" IS NULL OR "installment_rule" NOT IN ('first_month_total', 'monthly_payment');--> statement-breakpoint
ALTER TABLE "app"."card_conditions" ALTER COLUMN "installment_rule" SET DEFAULT 'first_month_total';--> statement-breakpoint
ALTER TABLE "app"."card_conditions" ALTER COLUMN "installment_rule" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."card_conditions" ADD CONSTRAINT "card_conditions_installment_rule_check" CHECK (installment_rule IN ('first_month_total', 'monthly_payment'));--> statement-breakpoint
COMMENT ON COLUMN "app"."card_conditions"."installment_rule" IS '첫 회차 결제월 승인액 전체 인정 또는 매 회차 납부액 인정 규칙';
