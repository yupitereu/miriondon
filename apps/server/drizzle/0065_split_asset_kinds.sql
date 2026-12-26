ALTER TABLE "app"."assets" DROP CONSTRAINT "assets_kind_subtype_check";--> statement-breakpoint
UPDATE "app"."assets"
SET "kind" = 'savings_deposit'
WHERE "kind" = 'savings_investment' AND "subtype" IN ('bank_account', 'savings');--> statement-breakpoint
UPDATE "app"."assets"
SET "kind" = 'real_estate'
WHERE "kind" = 'savings_investment' AND "subtype" = 'real_estate';--> statement-breakpoint
UPDATE "app"."assets"
SET "kind" = 'investment'
WHERE "kind" = 'savings_investment';--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_kind_subtype_check" CHECK (
  ("app"."assets"."kind" = 'cash_account' AND "app"."assets"."subtype" IN ('cash', 'bank_account'))
  OR ("app"."assets"."kind" = 'savings_deposit' AND "app"."assets"."subtype" IN ('bank_account', 'savings'))
  OR ("app"."assets"."kind" = 'investment' AND "app"."assets"."subtype" IN ('digital_asset', 'stock_bond_fund', 'pension', 'insurance', 'foreign_currency_account', 'foreign_cash', 'gold_account', 'physical_gold', 'silver_account', 'physical_silver'))
  OR ("app"."assets"."kind" = 'real_estate' AND "app"."assets"."subtype" = 'real_estate')
  OR ("app"."assets"."kind" = 'receivable_deposit' AND "app"."assets"."subtype" IN ('loan_receivable', 'rental_deposit_asset'))
  OR ("app"."assets"."kind" = 'liability' AND "app"."assets"."subtype" IN ('loan_payable', 'borrowed_money', 'rental_deposit_liability', 'other_liability'))
);
