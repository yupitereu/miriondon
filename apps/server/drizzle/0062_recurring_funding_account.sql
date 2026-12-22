ALTER TABLE "app"."recurring_rules" ADD COLUMN "funding_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_ledger_funding_asset_id_fk" FOREIGN KEY ("ledger_id","funding_asset_id") REFERENCES "app"."assets"("ledger_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "recurring_rules_ledger_funding_asset_id_idx" ON "app"."recurring_rules" USING btree ("ledger_id","funding_asset_id");--> statement-breakpoint
COMMENT ON COLUMN app.recurring_rules.funding_asset_id IS '계좌 이체 고정 지출의 준비금 송금 계좌';
