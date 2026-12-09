CREATE TABLE "app"."card_search_logs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"search_query" text NOT NULL,
	"ledger_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"search_kind" text NOT NULL,
	"db_results" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_search_logs_kind_check" CHECK ("app"."card_search_logs"."search_kind" IN ('catalog', 'discovery'))
);
--> statement-breakpoint
CREATE TABLE "app"."card_search_steps" (
	"id" uuid PRIMARY KEY NOT NULL,
	"search_log_id" uuid NOT NULL,
	"stage" text NOT NULL,
	"status" text NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."card_source_collections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"search_log_id" uuid NOT NULL,
	"source_kind" text NOT NULL,
	"status" text NOT NULL,
	"trace" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_source_collections_source_kind_check" CHECK ("app"."card_source_collections"."source_kind" IN ('primary', 'fallback')),
	CONSTRAINT "card_source_collections_status_check" CHECK ("app"."card_source_collections"."status" IN ('completed', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "app"."card_search_logs" ADD CONSTRAINT "card_search_logs_ledger_id_ledgers_id_fk" FOREIGN KEY ("ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."card_search_logs" ADD CONSTRAINT "card_search_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."card_search_steps" ADD CONSTRAINT "card_search_steps_search_log_id_card_search_logs_id_fk" FOREIGN KEY ("search_log_id") REFERENCES "app"."card_search_logs"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."card_source_collections" ADD CONSTRAINT "card_source_collections_search_log_id_card_search_logs_id_fk" FOREIGN KEY ("search_log_id") REFERENCES "app"."card_search_logs"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "card_search_logs_created_at_idx" ON "app"."card_search_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "card_search_steps_log_created_at_idx" ON "app"."card_search_steps" USING btree ("search_log_id","created_at");--> statement-breakpoint
CREATE INDEX "card_source_collections_created_at_idx" ON "app"."card_source_collections" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "card_source_collections_search_log_id_idx" ON "app"."card_source_collections" USING btree ("search_log_id");
--> statement-breakpoint
COMMENT ON TABLE "app"."card_search_logs" IS '공용 카드 상품 검색 및 AI 탐색 시점의 DB 검색 결과';
COMMENT ON COLUMN "app"."card_search_logs"."id" IS '검색 기록 고유 ID';
COMMENT ON COLUMN "app"."card_search_logs"."search_query" IS '카드 상품 검색어';
COMMENT ON COLUMN "app"."card_search_logs"."ledger_id" IS '검색을 요청한 가계부';
COMMENT ON COLUMN "app"."card_search_logs"."user_id" IS '검색을 요청한 사용자';
COMMENT ON COLUMN "app"."card_search_logs"."search_kind" IS 'catalog: 공용 DB 검색, discovery: AI 탐색 시작 시 검색';
COMMENT ON COLUMN "app"."card_search_logs"."db_results" IS '검색 시점의 공용 DB 상품 목록';
COMMENT ON COLUMN "app"."card_search_logs"."created_at" IS '검색 기록 생성 시각';
COMMENT ON TABLE "app"."card_search_steps" IS '카드 상품 탐색 단계별 결과';
COMMENT ON COLUMN "app"."card_search_steps"."id" IS '단계 기록 고유 ID';
COMMENT ON COLUMN "app"."card_search_steps"."search_log_id" IS '해당 카드 검색 기록';
COMMENT ON COLUMN "app"."card_search_steps"."stage" IS '처리 단계';
COMMENT ON COLUMN "app"."card_search_steps"."status" IS '처리 결과 상태';
COMMENT ON COLUMN "app"."card_search_steps"."result" IS '단계별 결과 데이터';
COMMENT ON COLUMN "app"."card_search_steps"."created_at" IS '단계 기록 생성 시각';
COMMENT ON TABLE "app"."card_source_collections" IS '카드 상품 탐색 시 수집한 출처와 원문';
COMMENT ON COLUMN "app"."card_source_collections"."id" IS '수집 기록 고유 ID';
COMMENT ON COLUMN "app"."card_source_collections"."search_log_id" IS 'AI 탐색 시점의 공용 DB 검색 기록';
COMMENT ON COLUMN "app"."card_source_collections"."source_kind" IS 'primary: 일반 수집, fallback: 정제 실패 뒤 대체 자료 수집';
COMMENT ON COLUMN "app"."card_source_collections"."status" IS '수집 완료 또는 검색 실패 여부';
COMMENT ON COLUMN "app"."card_source_collections"."trace" IS '검색 결과, 수집 시도와 추출된 원문';
COMMENT ON COLUMN "app"."card_source_collections"."created_at" IS '수집 기록 생성 시각';
