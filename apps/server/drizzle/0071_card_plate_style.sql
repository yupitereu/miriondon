ALTER TABLE "app"."cards" ADD COLUMN "plate_color" text;
--> statement-breakpoint
ALTER TABLE "app"."cards" ADD COLUMN "plate_orientation" text DEFAULT 'vertical' NOT NULL;
--> statement-breakpoint
ALTER TABLE "app"."cards" ADD CONSTRAINT "cards_plate_orientation_check" CHECK ("plate_orientation" IN ('vertical', 'horizontal'));
--> statement-breakpoint
ALTER TABLE "app"."cards" ADD CONSTRAINT "cards_plate_color_check" CHECK ("plate_color" IS NULL OR "plate_color" IN ('obsidian', 'slate', 'silver', 'sand', 'ocean', 'indigo', 'sky', 'teal', 'emerald', 'amber', 'rose', 'coral'));
