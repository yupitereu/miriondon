ALTER TABLE "app"."cards" DROP CONSTRAINT IF EXISTS "cards_plate_color_check";
--> statement-breakpoint
ALTER TABLE "app"."cards" ADD CONSTRAINT "cards_plate_color_check" CHECK ("plate_color" IS NULL OR "plate_color" IN ('obsidian', 'charcoal', 'slate', 'ash', 'cloud', 'silver', 'pearl', 'espresso', 'bronze', 'tangerine', 'amber', 'mustard', 'lemon', 'champagne', 'sand', 'wine', 'rose', 'crimson', 'scarlet', 'coral', 'blush', 'plum', 'violet', 'lavender', 'navy', 'indigo', 'ocean', 'sky', 'aqua', 'forest', 'olive', 'emerald', 'teal', 'lime', 'mint', 'sage'));
