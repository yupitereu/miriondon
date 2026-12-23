ALTER TABLE "app"."ledger_members" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY ledger_id ORDER BY created_at ASC, id ASC) - 1 AS rn
  FROM "app"."ledger_members"
)
UPDATE "app"."ledger_members" lm
SET "sort_order" = ranked.rn
FROM ranked
WHERE lm.id = ranked.id;
