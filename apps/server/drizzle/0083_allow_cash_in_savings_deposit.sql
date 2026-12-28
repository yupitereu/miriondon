ALTER TABLE "app"."assets" DROP CONSTRAINT "assets_kind_subtype_check";
--> statement-breakpoint
ALTER TABLE "app"."assets" DROP CONSTRAINT "assets_cash_currency_check";
--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_kind_subtype_check" CHECK (("kind" = 'cash_account' AND "subtype" IN ('cash', 'bank_account')) OR ("kind" = 'savings_deposit' AND "subtype" IN ('bank_account', 'cash', 'savings')) OR ("kind" = 'investment' AND "subtype" IN ('digital_asset', 'stock_bond_fund', 'pension', 'insurance', 'foreign_currency_account', 'gold_account', 'silver_account')) OR ("kind" = 'real_estate' AND "subtype" = 'real_estate') OR ("kind" = 'other_asset' AND "subtype" IN ('foreign_cash', 'physical_gold', 'physical_silver', 'luxury_goods', 'vehicle', 'collectible', 'membership', 'gift_card', 'other_asset')) OR ("kind" = 'receivable_deposit' AND "subtype" IN ('loan_receivable', 'rental_deposit_asset')) OR ("kind" = 'liability' AND "subtype" IN ('loan_payable', 'borrowed_money', 'rental_deposit_liability', 'other_liability')));
--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_cash_currency_check" CHECK ("subtype" <> 'cash' OR ("kind" <> 'cash_account' AND "kind" <> 'savings_deposit') OR "currency" IS NULL OR "currency" = 'KRW');
