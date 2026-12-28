DROP INDEX IF EXISTS "app"."recurring_rules_ledger_id_kind_status_start_month_idx";--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" DROP CONSTRAINT IF EXISTS "recurring_rules_rule_4_check";--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" DROP COLUMN IF EXISTS "start_month";--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "recurring_rules_ledger_id_kind_status_idx" ON "app"."recurring_rules" USING btree ("ledger_id","kind","status");
