ALTER TABLE "app"."recurring_rules" RENAME COLUMN "month_offset" TO "income_month_offset";--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ALTER COLUMN "income_month_offset" DROP NOT NULL;--> statement-breakpoint
UPDATE "app"."recurring_rules" SET "income_month_offset" = NULL WHERE "kind" = 'expense';