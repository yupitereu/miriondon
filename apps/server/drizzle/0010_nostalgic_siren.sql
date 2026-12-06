DROP INDEX "app"."card_condition_assignments_ledger_card_id_idx";--> statement-breakpoint
DROP INDEX "app"."category_budget_revisions_ledger_category_id_idx";--> statement-breakpoint
DROP INDEX "app"."category_budget_revisions_lookup_idx";--> statement-breakpoint
DROP INDEX "app"."expense_splits_ledger_occurrence_id_idx";--> statement-breakpoint
DROP INDEX "app"."income_details_ledger_income_id_idx";--> statement-breakpoint
DROP INDEX "app"."income_items_ledger_income_id_idx";--> statement-breakpoint
DROP INDEX "app"."monthly_budgets_ledger_month_id_idx";--> statement-breakpoint
DROP INDEX "app"."monthly_category_totals_ledger_month_id_idx";--> statement-breakpoint
DROP INDEX "app"."recurring_income_items_ledger_rule_id_idx";--> statement-breakpoint
DROP INDEX "app"."recurring_rule_revisions_ledger_rule_id_idx";--> statement-breakpoint
DROP INDEX "app"."recurring_rule_revisions_lookup_idx";--> statement-breakpoint
CREATE INDEX "audit_events_actor_user_id_idx" ON "app"."audit_events" USING btree ("actor_user_id");--> statement-breakpoint
CREATE INDEX "card_conditions_product_id_idx" ON "app"."card_conditions" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "cards_ledger_status_owner_idx" ON "app"."cards" USING btree ("ledger_id","status","owner_member_id");