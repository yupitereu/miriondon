ALTER TABLE "app"."assets" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."cards" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;