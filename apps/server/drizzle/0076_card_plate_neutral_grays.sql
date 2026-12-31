ALTER TABLE "app"."cards" DROP CONSTRAINT IF EXISTS "cards_plate_color_check";
--> statement-breakpoint
ALTER TABLE "app"."cards" ADD CONSTRAINT "cards_plate_color_check" CHECK ("plate_color" IS NULL OR "plate_color" IN ('obsidian', 'charcoal', 'slate', 'ash', 'cloud', 'silver', 'pearl', 'sand', 'espresso', 'bronze', 'champagne', 'amber', 'lemon', 'tangerine', 'coral', 'crimson', 'rose', 'wine', 'blush', 'plum', 'violet', 'lavender', 'indigo', 'navy', 'ocean', 'sky', 'aqua', 'mint', 'teal', 'emerald', 'olive', 'sage'));
