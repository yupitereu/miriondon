CREATE INDEX IF NOT EXISTS "free_credit_eligibility_ledger_idx" ON "app"."free_credit_eligibility_events" USING btree ("ledger_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "incomes_pending_payment_date_idx" ON "app"."incomes" USING btree ("ledger_id","payment_date") WHERE "app"."incomes"."deleted_at" IS NULL AND "app"."incomes"."status" = 'pending';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ledgers_deleted_at_idx" ON "app"."ledgers" USING btree ("deleted_at") WHERE "app"."ledgers"."deleted_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_attempts_payer_user_idx" ON "app"."payment_attempts" USING btree ("payer_user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payments_payer_user_idx" ON "app"."payments" USING btree ("payer_user_id");--> statement-breakpoint
DROP INDEX IF EXISTS "app"."annual_category_totals_ledger_year_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "app"."card_conditions_product_id_idx";
