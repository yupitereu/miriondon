ALTER TABLE "app"."users" ADD COLUMN "profile_settings_cipher" "bytea";--> statement-breakpoint
COMMENT ON COLUMN "app"."users"."profile_settings_cipher" IS '암호화된 프로필 사진·색상과 기본 진입 설정';
