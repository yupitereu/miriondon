ALTER TABLE "app"."users" ADD COLUMN IF NOT EXISTS "is_demo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."users" ADD COLUMN IF NOT EXISTS "demo_expires_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_demo_expires_at_idx" ON "app"."users" USING btree ("demo_expires_at") WHERE "app"."users"."is_demo" = true;--> statement-breakpoint
COMMENT ON COLUMN app.users.is_demo IS '비로그인 체험용 일회성 데모 계정 여부';--> statement-breakpoint
COMMENT ON COLUMN app.users.demo_expires_at IS '체험용 데모 계정 만료 시각(만료 시 자동 정리)';
