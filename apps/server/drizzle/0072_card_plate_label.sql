ALTER TABLE "app"."cards" ADD COLUMN "plate_label_cipher" bytea;
--> statement-breakpoint
COMMENT ON COLUMN app.cards.plate_label_cipher IS '카드 플레이트 표시 레이블 암호문, NULL이면 카드사 기본 약칭';
