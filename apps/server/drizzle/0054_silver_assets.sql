ALTER TABLE "app"."assets" DROP CONSTRAINT "assets_kind_subtype_check";--> statement-breakpoint
ALTER TABLE "app"."market_prices" DROP CONSTRAINT "market_prices_rule_1_check";--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_kind_subtype_check" CHECK (("app"."assets"."kind" = 'cash_account' AND "app"."assets"."subtype" IN ('cash', 'bank_account'))
        OR ("app"."assets"."kind" = 'savings_investment' AND "app"."assets"."subtype" IN ('bank_account', 'savings', 'digital_asset', 'stock_bond_fund', 'pension', 'foreign_currency_account', 'foreign_cash', 'gold_account', 'physical_gold', 'silver_account', 'physical_silver', 'real_estate'))
        OR ("app"."assets"."kind" = 'receivable_deposit' AND "app"."assets"."subtype" IN ('loan_receivable', 'rental_deposit_asset'))
        OR ("app"."assets"."kind" = 'liability' AND "app"."assets"."subtype" IN ('loan_payable', 'borrowed_money', 'rental_deposit_liability', 'other_liability')));--> statement-breakpoint
ALTER TABLE "app"."market_prices" ADD CONSTRAINT "market_prices_rule_1_check" CHECK (price_kind IN ('exchange_rate', 'gold', 'silver'));
--> statement-breakpoint
COMMENT ON TABLE app.market_prices IS '공용 외화·금·은 참고 시세';
COMMENT ON COLUMN app.market_prices.price_kind IS 'exchange_rate: 환율 gold: 금 시세 silver: 은 시세';
COMMENT ON COLUMN app.market_prices.base_unit IS '가격을 적용할 통화·귀금속의 기준 수량과 단위';
COMMENT ON COLUMN app.assets.quantity_cipher IS '암호화된 보유 수량(금·은·외화·투자자산 등)';
