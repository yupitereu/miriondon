DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "app"."assets" WHERE ("kind" = 'cash_account') <> "living_expense") THEN
    RAISE EXCEPTION '자산 구분과 기존 생활비 대조 설정이 다른 자산이 있습니다. 분류를 확인한 뒤 다시 적용하세요.';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "app"."assets" DROP CONSTRAINT "assets_kind_subtype_check";--> statement-breakpoint
ALTER TABLE "app"."assets" DROP COLUMN "living_expense";--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_kind_subtype_check" CHECK (("app"."assets"."kind" = 'cash_account' AND "app"."assets"."subtype" IN ('cash', 'bank_account'))
        OR ("app"."assets"."kind" = 'savings_investment' AND "app"."assets"."subtype" IN ('bank_account', 'savings', 'investment', 'pension', 'foreign_currency_account', 'gold_account', 'physical_gold', 'real_estate'))
        OR ("app"."assets"."kind" = 'receivable_deposit' AND "app"."assets"."subtype" IN ('loan_receivable', 'rental_deposit_asset'))
        OR ("app"."assets"."kind" = 'liability' AND "app"."assets"."subtype" IN ('loan_payable', 'borrowed_money', 'rental_deposit_liability', 'other_liability')));
