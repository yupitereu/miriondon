CREATE TABLE "app"."monthly_income_totals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"budget_month" date NOT NULL,
	"totals_cipher" "bytea",
	"source_version" bigint DEFAULT 0 NOT NULL,
	"calculated_version" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "monthly_income_totals_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "monthly_income_totals_ledger_id_budget_month_unique" UNIQUE("ledger_id","budget_month"),
	CONSTRAINT "monthly_income_totals_month_check" CHECK (extract(day from "app"."monthly_income_totals"."budget_month") = 1),
	CONSTRAINT "monthly_income_totals_source_version_check" CHECK ("app"."monthly_income_totals"."source_version" >= 0),
	CONSTRAINT "monthly_income_totals_calculated_version_check" CHECK ("app"."monthly_income_totals"."calculated_version" >= 0 AND "app"."monthly_income_totals"."calculated_version" <= "app"."monthly_income_totals"."source_version")
);
--> statement-breakpoint
ALTER TABLE "app"."monthly_income_totals" ADD CONSTRAINT "monthly_income_totals_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;
--> statement-breakpoint
COMMENT ON TABLE "app"."monthly_income_totals" IS '월·구성원별 수입 지급액·공제액·순수입 합계 캐시';
--> statement-breakpoint
COMMENT ON COLUMN "app"."monthly_income_totals"."id" IS '집계 레코드의 전역 고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."monthly_income_totals"."ledger_id" IS '소속 가계부 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."monthly_income_totals"."budget_month" IS '수입이 예산에 반영되는 기준 월';
--> statement-breakpoint
COMMENT ON COLUMN "app"."monthly_income_totals"."totals_cipher" IS '구성원별 지급·공제·순수입 합계 JSON 암호문';
--> statement-breakpoint
COMMENT ON COLUMN "app"."monthly_income_totals"."source_version" IS '원본 수입 또는 지급·공제 항목이 변경될 때 증가하는 세대';
--> statement-breakpoint
COMMENT ON COLUMN "app"."monthly_income_totals"."calculated_version" IS '집계 암호문에 반영된 원본 세대';
--> statement-breakpoint
COMMENT ON COLUMN "app"."monthly_income_totals"."updated_at" IS '마지막 집계 갱신 시각';
--> statement-breakpoint
CREATE FUNCTION "app"."bump_monthly_income_totals_version"("target_ledger_id" uuid, "target_month" date)
RETURNS void
LANGUAGE sql
AS $$
  INSERT INTO "app"."monthly_income_totals" AS current_totals ("id", "ledger_id", "budget_month", "totals_cipher", "source_version", "calculated_version", "updated_at")
  VALUES (gen_random_uuid(), "target_ledger_id", date_trunc('month', "target_month")::date, NULL, 1, 0, now())
  ON CONFLICT ("ledger_id", "budget_month") DO UPDATE
    SET "source_version" = current_totals."source_version" + 1,
        "updated_at" = now();
$$;
--> statement-breakpoint
CREATE FUNCTION "app"."invalidate_monthly_income_totals_from_source"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  old_month date;
  new_month date;
BEGIN
  IF TG_TABLE_NAME = 'incomes' THEN
    IF TG_OP <> 'INSERT' THEN old_month := OLD."budget_month"; END IF;
    IF TG_OP <> 'DELETE' THEN new_month := NEW."budget_month"; END IF;

    IF TG_OP = 'INSERT' THEN
      PERFORM "app"."bump_monthly_income_totals_version"(NEW."ledger_id", new_month);
    ELSIF TG_OP = 'DELETE' THEN
      PERFORM "app"."bump_monthly_income_totals_version"(OLD."ledger_id", old_month);
    ELSIF OLD."ledger_id" IS DISTINCT FROM NEW."ledger_id" OR old_month IS DISTINCT FROM new_month THEN
      PERFORM "app"."bump_monthly_income_totals_version"(OLD."ledger_id", old_month);
      PERFORM "app"."bump_monthly_income_totals_version"(NEW."ledger_id", new_month);
    ELSIF OLD."owner_member_id" IS DISTINCT FROM NEW."owner_member_id" OR OLD."deleted_at" IS DISTINCT FROM NEW."deleted_at" THEN
      PERFORM "app"."bump_monthly_income_totals_version"(NEW."ledger_id", new_month);
    END IF;
  ELSE
    IF TG_OP <> 'INSERT' THEN
      SELECT "budget_month" INTO old_month FROM "app"."incomes" WHERE "ledger_id" = OLD."ledger_id" AND "id" = OLD."income_id";
    END IF;
    IF TG_OP <> 'DELETE' THEN
      SELECT "budget_month" INTO new_month FROM "app"."incomes" WHERE "ledger_id" = NEW."ledger_id" AND "id" = NEW."income_id";
    END IF;

    IF TG_OP = 'INSERT' THEN
      IF new_month IS NOT NULL THEN PERFORM "app"."bump_monthly_income_totals_version"(NEW."ledger_id", new_month); END IF;
    ELSIF TG_OP = 'DELETE' THEN
      IF old_month IS NOT NULL THEN PERFORM "app"."bump_monthly_income_totals_version"(OLD."ledger_id", old_month); END IF;
    ELSIF OLD."ledger_id" IS DISTINCT FROM NEW."ledger_id" OR OLD."income_id" IS DISTINCT FROM NEW."income_id" THEN
      IF old_month IS NOT NULL THEN PERFORM "app"."bump_monthly_income_totals_version"(OLD."ledger_id", old_month); END IF;
      IF new_month IS NOT NULL THEN PERFORM "app"."bump_monthly_income_totals_version"(NEW."ledger_id", new_month); END IF;
    ELSIF OLD."item_type" IS DISTINCT FROM NEW."item_type" OR OLD."amount_cipher" IS DISTINCT FROM NEW."amount_cipher" THEN
      IF new_month IS NOT NULL THEN PERFORM "app"."bump_monthly_income_totals_version"(NEW."ledger_id", new_month); END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "incomes_monthly_income_totals_trigger"
AFTER INSERT OR DELETE OR UPDATE OF "budget_month", "owner_member_id", "deleted_at", "ledger_id" ON "app"."incomes"
FOR EACH ROW EXECUTE FUNCTION "app"."invalidate_monthly_income_totals_from_source"();
--> statement-breakpoint
CREATE TRIGGER "income_items_monthly_income_totals_trigger"
AFTER INSERT OR DELETE OR UPDATE OF "income_id", "item_type", "amount_cipher", "ledger_id" ON "app"."income_items"
FOR EACH ROW EXECUTE FUNCTION "app"."invalidate_monthly_income_totals_from_source"();
--> statement-breakpoint
COMMENT ON FUNCTION "app"."invalidate_monthly_income_totals_from_source"() IS '수입 원본이나 지급·공제 금액 변경 시 월 수입 합계 캐시를 무효화한다';
