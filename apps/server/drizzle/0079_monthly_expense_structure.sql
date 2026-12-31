ALTER TABLE "app"."monthly_category_totals" ADD COLUMN "expense_structure_cipher" "bytea";--> statement-breakpoint
COMMENT ON COLUMN "app"."monthly_category_totals"."expense_structure_cipher" IS '분류·구성원별 월간 고정·변동·할부 지출 합계 JSON 암호문. 기존 캐시는 다음 집계 시 채운다.';
