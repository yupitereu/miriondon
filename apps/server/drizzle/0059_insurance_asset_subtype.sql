ALTER TABLE "app"."assets" DROP CONSTRAINT "assets_kind_subtype_check";--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_kind_subtype_check" CHECK (("app"."assets"."kind" = 'cash_account' AND "app"."assets"."subtype" IN ('cash', 'bank_account'))
        OR ("app"."assets"."kind" = 'savings_investment' AND "app"."assets"."subtype" IN ('bank_account', 'savings', 'digital_asset', 'stock_bond_fund', 'pension', 'insurance', 'foreign_currency_account', 'foreign_cash', 'gold_account', 'physical_gold', 'silver_account', 'physical_silver', 'real_estate'))
        OR ("app"."assets"."kind" = 'receivable_deposit' AND "app"."assets"."subtype" IN ('loan_receivable', 'rental_deposit_asset'))
        OR ("app"."assets"."kind" = 'liability' AND "app"."assets"."subtype" IN ('loan_payable', 'borrowed_money', 'rental_deposit_liability', 'other_liability')));
--> statement-breakpoint
COMMENT ON COLUMN app.assets.subtype IS '자산 세부 유형 (cash: 원화 현금, foreign_cash: 외화 현금, bank_account, savings, digital_asset, stock_bond_fund, pension, insurance 등)';
