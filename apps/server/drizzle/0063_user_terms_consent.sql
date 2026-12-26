ALTER TABLE "app"."users" ADD COLUMN "terms_agreed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."users" ADD COLUMN "privacy_agreed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."users" ADD COLUMN "terms_version" text;--> statement-breakpoint
COMMENT ON COLUMN app.users.terms_agreed_at IS '이용약관 동의 시각';--> statement-breakpoint
COMMENT ON COLUMN app.users.privacy_agreed_at IS '개인정보처리방침 동의 시각';--> statement-breakpoint
COMMENT ON COLUMN app.users.terms_version IS '동의한 이용약관·개인정보처리방침 버전';
