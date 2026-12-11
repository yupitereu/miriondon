CREATE TABLE "app"."annual_category_totals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"category_id" uuid NOT NULL,
	"budget_cipher" "bytea" NOT NULL,
	"expense_cipher" "bytea" NOT NULL,
	"expense_by_member_cipher" "bytea" NOT NULL,
	"source_version" bigint NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "annual_category_totals_ledger_id_id_unique" UNIQUE("ledger_id","id"),
	CONSTRAINT "annual_category_totals_ledger_id_year_category_id_unique" UNIQUE("ledger_id","year","category_id"),
	CONSTRAINT "annual_category_totals_year_check" CHECK ("app"."annual_category_totals"."year" BETWEEN 2000 AND 2100),
	CONSTRAINT "annual_category_totals_source_version_check" CHECK ("app"."annual_category_totals"."source_version" >= 0)
);
--> statement-breakpoint
ALTER TABLE "app"."monthly_category_totals" ADD COLUMN "expense_by_member_cipher" "bytea";--> statement-breakpoint
ALTER TABLE "app"."annual_category_totals" ADD CONSTRAINT "annual_category_totals_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."annual_category_totals" ADD CONSTRAINT "annual_category_totals_ledger_category_id_fk" FOREIGN KEY ("ledger_id","category_id") REFERENCES "app"."categories"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "annual_category_totals_ledger_year_idx" ON "app"."annual_category_totals" USING btree ("ledger_id","year");
--> statement-breakpoint
DELETE FROM "app"."monthly_category_totals";
--> statement-breakpoint
ALTER TABLE "app"."monthly_category_totals" ALTER COLUMN "expense_by_member_cipher" SET NOT NULL;
--> statement-breakpoint
UPDATE "app"."ledger_months" SET "totals_version" = "totals_version" + 1;
--> statement-breakpoint
COMMENT ON TABLE "app"."annual_category_totals" IS '연도·분류별 예산 및 지출 집계 캐시';
--> statement-breakpoint
COMMENT ON COLUMN "app"."annual_category_totals"."id" IS '집계 레코드의 전역 고유 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."annual_category_totals"."ledger_id" IS '소속 가계부 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."annual_category_totals"."year" IS '집계 기준 연도';
--> statement-breakpoint
COMMENT ON COLUMN "app"."annual_category_totals"."category_id" IS '집계 대상 분류 식별자';
--> statement-breakpoint
COMMENT ON COLUMN "app"."annual_category_totals"."budget_cipher" IS '연간 분류 예산 합계 암호문';
--> statement-breakpoint
COMMENT ON COLUMN "app"."annual_category_totals"."expense_cipher" IS '연간 분류 지출 합계 암호문';
--> statement-breakpoint
COMMENT ON COLUMN "app"."annual_category_totals"."expense_by_member_cipher" IS '구성원별 연간 지출 합계 JSON 암호문';
--> statement-breakpoint
COMMENT ON COLUMN "app"."annual_category_totals"."source_version" IS '집계 대상 월별 원본 세대의 합';
--> statement-breakpoint
COMMENT ON COLUMN "app"."annual_category_totals"."updated_at" IS '마지막 재계산 시각';
--> statement-breakpoint
COMMENT ON COLUMN "app"."monthly_category_totals"."expense_by_member_cipher" IS '구성원별 월간 지출 합계 JSON 암호문';
--> statement-breakpoint
CREATE FUNCTION "app"."bump_monthly_totals_version"("target_ledger_id" uuid, "target_month" date)
RETURNS void
LANGUAGE sql
AS $$
  UPDATE "app"."ledger_months"
     SET "totals_version" = "totals_version" + 1,
         "updated_at" = now()
   WHERE "ledger_id" = "target_ledger_id"
     AND "month" = date_trunc('month', "target_month")::date;
$$;
--> statement-breakpoint
CREATE FUNCTION "app"."invalidate_monthly_totals_from_source"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  old_ledger_id uuid;
  new_ledger_id uuid;
  old_month date;
  new_month date;
  old_occurrence_id uuid;
  new_occurrence_id uuid;
  expense_row record;
BEGIN
  IF TG_TABLE_NAME = 'monthly_budgets' THEN
    IF TG_OP <> 'INSERT' THEN
      PERFORM "app"."bump_monthly_totals_version"(OLD."ledger_id", (SELECT "month" FROM "app"."ledger_months" WHERE "id" = OLD."month_id"));
    END IF;
    IF TG_OP <> 'DELETE' THEN
      PERFORM "app"."bump_monthly_totals_version"(NEW."ledger_id", (SELECT "month" FROM "app"."ledger_months" WHERE "id" = NEW."month_id"));
    END IF;
  ELSIF TG_TABLE_NAME = 'expense_occurrences' THEN
    IF TG_OP <> 'INSERT' THEN
      PERFORM "app"."bump_monthly_totals_version"(OLD."ledger_id", OLD."budget_month");
    END IF;
    IF TG_OP <> 'DELETE' THEN
      PERFORM "app"."bump_monthly_totals_version"(NEW."ledger_id", NEW."budget_month");
    END IF;
  ELSIF TG_TABLE_NAME = 'expense_splits' THEN
    IF TG_OP <> 'INSERT' THEN
      SELECT "budget_month" INTO old_month FROM "app"."expense_occurrences" WHERE "ledger_id" = OLD."ledger_id" AND "id" = OLD."occurrence_id";
      PERFORM "app"."bump_monthly_totals_version"(OLD."ledger_id", old_month);
    END IF;
    IF TG_OP <> 'DELETE' THEN
      SELECT "budget_month" INTO new_month FROM "app"."expense_occurrences" WHERE "ledger_id" = NEW."ledger_id" AND "id" = NEW."occurrence_id";
      PERFORM "app"."bump_monthly_totals_version"(NEW."ledger_id", new_month);
    END IF;
  ELSIF TG_TABLE_NAME = 'expenses' THEN
    IF TG_OP <> 'INSERT' THEN
      FOR expense_row IN SELECT "budget_month" FROM "app"."expense_occurrences" WHERE "ledger_id" = OLD."ledger_id" AND "expense_id" = OLD."id" LOOP
        PERFORM "app"."bump_monthly_totals_version"(OLD."ledger_id", expense_row."budget_month");
      END LOOP;
    END IF;
    IF TG_OP <> 'DELETE' THEN
      FOR expense_row IN SELECT "budget_month" FROM "app"."expense_occurrences" WHERE "ledger_id" = NEW."ledger_id" AND "expense_id" = NEW."id" LOOP
        PERFORM "app"."bump_monthly_totals_version"(NEW."ledger_id", expense_row."budget_month");
      END LOOP;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
COMMENT ON FUNCTION "app"."invalidate_monthly_totals_from_source"() IS '월 집계 원본 변경 시 대상 월의 totals_version을 증가시킨다';
--> statement-breakpoint
CREATE TRIGGER "monthly_budgets_totals_version_trigger" AFTER INSERT OR UPDATE OR DELETE ON "app"."monthly_budgets" FOR EACH ROW EXECUTE FUNCTION "app"."invalidate_monthly_totals_from_source"();
--> statement-breakpoint
CREATE TRIGGER "expense_occurrences_totals_version_trigger" AFTER INSERT OR UPDATE OR DELETE ON "app"."expense_occurrences" FOR EACH ROW EXECUTE FUNCTION "app"."invalidate_monthly_totals_from_source"();
--> statement-breakpoint
CREATE TRIGGER "expense_splits_totals_version_trigger" AFTER INSERT OR UPDATE OR DELETE ON "app"."expense_splits" FOR EACH ROW EXECUTE FUNCTION "app"."invalidate_monthly_totals_from_source"();
--> statement-breakpoint
CREATE TRIGGER "expenses_totals_version_trigger" AFTER INSERT OR UPDATE OR DELETE ON "app"."expenses" FOR EACH ROW EXECUTE FUNCTION "app"."invalidate_monthly_totals_from_source"();
--> statement-breakpoint
COMMENT ON TABLE "app"."monthly_category_totals" IS '월·분류별 예산 및 지출 집계 캐시';
