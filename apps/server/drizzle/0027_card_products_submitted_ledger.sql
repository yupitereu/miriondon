ALTER TABLE "app"."card_products" ADD COLUMN "submitted_ledger_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."card_products" ADD CONSTRAINT "card_products_submitted_ledger_id_ledgers_id_fk" FOREIGN KEY ("submitted_ledger_id") REFERENCES "app"."ledgers"("id") ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "card_products_submitted_ledger_id_idx" ON "app"."card_products" USING btree ("submitted_ledger_id");--> statement-breakpoint
COMMENT ON COLUMN "app"."card_products"."submitted_ledger_id" IS '직접 등록 검수 전 소속 가계부 식별자. NULL이면 공용 상품';