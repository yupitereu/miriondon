ALTER TABLE "app"."recurring_rules" ADD COLUMN "discount_amount_cipher" "bytea";--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD COLUMN "performance_included" boolean;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD COLUMN "expense_details_cipher" "bytea";