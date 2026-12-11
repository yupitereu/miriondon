ALTER TABLE "app"."categories" ADD COLUMN "color" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."categories" ADD COLUMN "icon_key" text DEFAULT 'tag' NOT NULL;