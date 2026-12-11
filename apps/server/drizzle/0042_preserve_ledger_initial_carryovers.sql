CREATE TABLE "app"."ledger_initial_carryovers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ledger_id" uuid NOT NULL,
	"month_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"amount_cipher" "bytea" NOT NULL,
	CONSTRAINT "ledger_initial_carryovers_ledger_month_category_unique" UNIQUE("ledger_id","month_id","category_id")
);
--> statement-breakpoint
ALTER TABLE "app"."ledger_initial_carryovers" ADD CONSTRAINT "ledger_initial_carryovers_month_fk" FOREIGN KEY ("ledger_id","month_id") REFERENCES "app"."ledger_months"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."ledger_initial_carryovers" ADD CONSTRAINT "ledger_initial_carryovers_category_fk" FOREIGN KEY ("ledger_id","category_id") REFERENCES "app"."categories"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "ledger_initial_carryovers_ledger_category_idx" ON "app"."ledger_initial_carryovers" USING btree ("ledger_id","category_id");--> statement-breakpoint
COMMENT ON TABLE "app"."ledger_initial_carryovers" IS '가계부의 기준월과 분류별로 보존하는 시작 이월금';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_initial_carryovers"."id" IS '이월금 식별자. 이전 데이터는 암호문 인증에 사용된 예산 ID를 유지한다.';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_initial_carryovers"."ledger_id" IS '소속 가계부 식별자';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_initial_carryovers"."month_id" IS '이월금을 입력한 기준월 식별자';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_initial_carryovers"."category_id" IS '이월금을 배정한 분류 식별자';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_initial_carryovers"."amount_cipher" IS '해당 기준월 분류의 시작 이월금 암호문';--> statement-breakpoint
COMMENT ON COLUMN "app"."monthly_budgets"."initial_carry_cipher" IS '기존 월별 예산에 저장된 시작 이월금 암호문. 결산은 ledger_initial_carryovers를 조회한다.';--> statement-breakpoint
INSERT INTO "app"."ledger_initial_carryovers" ("id", "ledger_id", "month_id", "category_id", "amount_cipher")
SELECT "id", "ledger_id", "month_id", "category_id", "initial_carry_cipher"
FROM "app"."monthly_budgets"
WHERE "initial_carry_cipher" IS NOT NULL;
