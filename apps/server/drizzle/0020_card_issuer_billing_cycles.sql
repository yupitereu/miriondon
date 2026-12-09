CREATE TABLE "app"."card_issuer_billing_cycles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"issuer" text NOT NULL,
	"payment_day" smallint NOT NULL,
	"start_month_offset" smallint NOT NULL,
	"start_day" smallint NOT NULL,
	"end_month_offset" smallint NOT NULL,
	"end_day" smallint NOT NULL,
	"is_month_end_aligned" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_issuer_billing_cycles_issuer_payment_day_unique" UNIQUE("issuer","payment_day"),
	CONSTRAINT "card_issuer_billing_cycles_payment_day_check" CHECK (payment_day BETWEEN 1 AND 31),
	CONSTRAINT "card_issuer_billing_cycles_start_day_check" CHECK (start_day BETWEEN 1 AND 31),
	CONSTRAINT "card_issuer_billing_cycles_end_day_check" CHECK (end_day BETWEEN 0 AND 31),
	CONSTRAINT "card_issuer_billing_cycles_start_offset_check" CHECK (start_month_offset BETWEEN -2 AND 0),
	CONSTRAINT "card_issuer_billing_cycles_end_offset_check" CHECK (end_month_offset BETWEEN -1 AND 0)
);--> statement-breakpoint
COMMENT ON TABLE "app"."card_issuer_billing_cycles" IS '공용 카드사별 결제일 기준 청구 이용기간';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_issuer_billing_cycles"."id" IS '이 테이블 레코드의 전역 고유 식별자';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_issuer_billing_cycles"."issuer" IS '카드사 표준 명칭 (예: 신한카드, KB국민카드, 삼성카드, 현대카드)';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_issuer_billing_cycles"."payment_day" IS '카드 결제일 (1~31)';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_issuer_billing_cycles"."start_month_offset" IS '청구 월 기준 이용 시작월 오프셋 (-2: 전전월, -1: 전월, 0: 당월)';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_issuer_billing_cycles"."start_day" IS '이용 시작일 (1~31)';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_issuer_billing_cycles"."end_month_offset" IS '청구 월 기준 이용 종료월 오프셋 (-1: 전월, 0: 당월)';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_issuer_billing_cycles"."end_day" IS '이용 종료일 (0: 해당 월 말일, 1~31: 지정 일자)';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_issuer_billing_cycles"."is_month_end_aligned" IS '전월 1일~전월 말일과 일치하는 권장 결제일 여부';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_issuer_billing_cycles"."notes" IS '카드사별 특수 안내 및 비고';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_issuer_billing_cycles"."created_at" IS '서버가 기록한 생성 시각';--> statement-breakpoint
WITH issuer_specs AS (
	SELECT '신한카드'::text AS issuer, 14 AS aligned_day, generate_series(1, 27) AS payment_day, NULL::text AS notes
	UNION ALL
	SELECT 'KB국민카드', 14, generate_series(1, 27), NULL
	UNION ALL
	SELECT '우리카드', 14, generate_series(1, 27), NULL
	UNION ALL
	SELECT 'NH농협카드', 14, generate_series(1, 27), NULL
	UNION ALL
	SELECT '롯데카드', 14, unnest(ARRAY[1, 5, 7, 10, 14, 15, 17, 20, 21, 22, 23, 24, 25]), NULL
	UNION ALL
	SELECT '삼성카드', 14, unnest(ARRAY[1, 5, 10, 11, 12, 13, 14, 15, 18, 21, 22, 23, 24, 25, 26]), '전월 일수에 따라 13일 결제 이용기간이 1~2일 변동될 수 있음'
	UNION ALL
	SELECT '하나카드', 13, unnest(ARRAY[1, 5, 7, 8, 10, 12, 13, 14, 15, 17, 18, 20, 21, 23, 25, 27]), NULL
	UNION ALL
	SELECT 'BC바로카드', 13, unnest(ARRAY[1, 5, 7, 10, 13, 15, 18, 20, 23, 25, 27]), NULL
	UNION ALL
	SELECT '현대카드', 12, unnest(ARRAY[1, 5, 10, 12, 15, 20, 23, 24, 25, 26]), NULL
)
INSERT INTO "app"."card_issuer_billing_cycles" (
	"id",
	"issuer",
	"payment_day",
	"start_month_offset",
	"start_day",
	"end_month_offset",
	"end_day",
	"is_month_end_aligned",
	"notes"
)
SELECT
	md5("issuer" || ':' || "payment_day"::text)::uuid,
	"issuer",
	"payment_day"::smallint,
	CASE
		WHEN "payment_day" < "aligned_day" THEN -2
		ELSE -1
	END::smallint,
	CASE
		WHEN "payment_day" = "aligned_day" THEN 1
		WHEN "payment_day" < "aligned_day" THEN 31 - ("aligned_day" - "payment_day")
		ELSE 1 + ("payment_day" - "aligned_day")
	END::smallint,
	CASE
		WHEN "payment_day" <= "aligned_day" THEN -1
		ELSE 0
	END::smallint,
	CASE
		WHEN "payment_day" = "aligned_day" THEN 0
		WHEN "payment_day" < "aligned_day" THEN 30 - ("aligned_day" - "payment_day")
		ELSE "payment_day" - "aligned_day"
	END::smallint,
	("payment_day" = "aligned_day"),
	"notes"
FROM issuer_specs
ON CONFLICT ("issuer", "payment_day") DO NOTHING;
