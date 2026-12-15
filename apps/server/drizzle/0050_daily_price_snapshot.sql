CREATE TABLE "app"."price_snapshots" (
	"day" date PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"payload" jsonb,
	"dev_at" timestamp with time zone,
	"loc_at" timestamp with time zone
);
--> statement-breakpoint
COMMENT ON TABLE app.price_snapshots IS '공통 시세 일일 수집 및 환경별 전달 상태';
COMMENT ON COLUMN app.price_snapshots.day IS '수집일(KST)';
COMMENT ON COLUMN app.price_snapshots.started_at IS '수집 시작 시각';
COMMENT ON COLUMN app.price_snapshots.payload IS '검증된 공통 시세와 출처, 수집 중 NULL';
COMMENT ON COLUMN app.price_snapshots.dev_at IS 'DEV 반영 확인 시각';
COMMENT ON COLUMN app.price_snapshots.loc_at IS 'LOC 반영 확인 시각';
REVOKE ALL ON app.price_snapshots FROM PUBLIC;
