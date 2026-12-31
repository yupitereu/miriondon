ALTER TABLE "app"."expense_occurrences"
  ADD COLUMN IF NOT EXISTS "card_points_cipher" bytea;
