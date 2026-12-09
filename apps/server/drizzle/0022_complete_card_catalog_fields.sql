ALTER TABLE "app"."card_products" ADD COLUMN IF NOT EXISTS "partner" text;--> statement-breakpoint
ALTER TABLE "app"."card_products" ADD COLUMN IF NOT EXISTS "edition" text;--> statement-breakpoint
COMMENT ON COLUMN "app"."card_products"."partner" IS '카드 상품의 제휴 금융기관 명칭';--> statement-breakpoint
COMMENT ON COLUMN "app"."card_products"."edition" IS '동일 상품의 발급 버전 또는 에디션';
