ALTER TABLE "app"."recurring_rules"
  ADD COLUMN IF NOT EXISTS "holiday_adjustment" text DEFAULT 'none' NOT NULL;

ALTER TABLE "app"."recurring_rules"
  DROP CONSTRAINT IF EXISTS "recurring_rules_holiday_adjustment_check";

ALTER TABLE "app"."recurring_rules"
  ADD CONSTRAINT "recurring_rules_holiday_adjustment_check"
  CHECK ("holiday_adjustment" IN ('none', 'previous_business_day', 'next_business_day'));
