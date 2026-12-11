ALTER TABLE "app"."payments" DROP CONSTRAINT "payments_confirmed_basic_fk";--> statement-breakpoint
ALTER TABLE "app"."payments" DROP CONSTRAINT "payments_confirmed_basic_unique";--> statement-breakpoint
ALTER TABLE "app"."ledger_subscriptions" DROP CONSTRAINT "ledger_subscriptions_state_check";--> statement-breakpoint
ALTER TABLE "app"."payments" DROP CONSTRAINT "payments_charge_check";--> statement-breakpoint
ALTER TABLE "app"."subscription_changes" DROP CONSTRAINT "subscription_changes_plan_check";--> statement-breakpoint
ALTER TABLE "app"."payments" DROP COLUMN "confirmed_basic_payment_id";--> statement-breakpoint
UPDATE "app"."ledger_subscriptions" SET "plan" = 'family' WHERE "plan" = 'plus';--> statement-breakpoint
UPDATE "app"."ledger_subscriptions" SET "plan" = 'plus' WHERE "plan" = 'basic';--> statement-breakpoint
UPDATE "app"."subscription_changes" SET "target_plan" = 'plus' WHERE "target_plan" = 'basic';--> statement-breakpoint
UPDATE "app"."payments" SET "target_plan" = 'family' WHERE "target_plan" = 'plus';--> statement-breakpoint
UPDATE "app"."payments" SET "target_plan" = 'plus' WHERE "target_plan" = 'basic';--> statement-breakpoint
ALTER TABLE "app"."payments" ADD COLUMN "confirmed_basic_payment_id" uuid GENERATED ALWAYS AS (CASE WHEN kind = 'subscription' AND target_plan IN ('basic', 'plus') AND status = 'succeeded' THEN id END) STORED;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_confirmed_basic_unique" UNIQUE("ledger_id","billing_period_id","confirmed_basic_payment_id");--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_confirmed_basic_fk" FOREIGN KEY ("ledger_id","billing_period_id","previous_payment_id") REFERENCES "app"."payments"("ledger_id","billing_period_id","confirmed_basic_payment_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ledger_subscriptions" ADD CONSTRAINT "ledger_subscriptions_state_check" CHECK (("app"."ledger_subscriptions"."plan" = 'free' AND "app"."ledger_subscriptions"."status" = 'free' AND "app"."ledger_subscriptions"."anchor_day" IS NULL AND "app"."ledger_subscriptions"."period_start" IS NULL AND "app"."ledger_subscriptions"."next_billing_date" IS NULL)
      OR ((("app"."ledger_subscriptions"."plan" = 'plus' AND "app"."ledger_subscriptions"."status" = 'trial') OR ("app"."ledger_subscriptions"."plan" IN ('basic', 'plus', 'family') AND "app"."ledger_subscriptions"."status" = 'paid'))
        AND "app"."ledger_subscriptions"."anchor_day" IS NOT NULL AND "app"."ledger_subscriptions"."anchor_day" BETWEEN 1 AND 31 AND "app"."ledger_subscriptions"."period_start" IS NOT NULL
        AND "app"."ledger_subscriptions"."next_billing_date" IS NOT NULL AND "app"."ledger_subscriptions"."next_billing_date" > ("app"."ledger_subscriptions"."period_start" AT TIME ZONE 'Asia/Seoul')::date));--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_charge_check" CHECK (("app"."payments"."kind" = 'credit_purchase' AND "app"."payments"."billing_period_id" IS NULL AND "app"."payments"."target_plan" IS NULL AND "app"."payments"."previous_payment_id" IS NULL)
      OR ("app"."payments"."kind" = 'subscription' AND "app"."payments"."billing_period_id" IS NOT NULL AND "app"."payments"."target_plan" IS NOT NULL AND "app"."payments"."target_plan" IN ('basic', 'plus', 'family') AND "app"."payments"."previous_payment_id" IS NULL)
      OR ("app"."payments"."kind" = 'upgrade' AND "app"."payments"."billing_period_id" IS NOT NULL AND "app"."payments"."target_plan" IS NOT NULL AND "app"."payments"."target_plan" IN ('plus', 'family')));--> statement-breakpoint
ALTER TABLE "app"."subscription_changes" ADD CONSTRAINT "subscription_changes_plan_check" CHECK ("app"."subscription_changes"."target_plan" IN ('free', 'basic', 'plus'));