ALTER TABLE "app"."assets" DROP CONSTRAINT "assets_kind_subtype_check";--> statement-breakpoint
UPDATE "app"."assets"
SET "kind" = 'savings_investment', "subtype" = 'foreign_cash', "version" = "version" + 1, "updated_at" = now()
WHERE "kind" = 'cash_account' AND "subtype" = 'cash' AND "currency" IS NOT NULL AND "currency" <> 'KRW';--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_cash_currency_check" CHECK ("app"."assets"."subtype" <> 'cash' OR "app"."assets"."kind" <> 'cash_account' OR "app"."assets"."currency" IS NULL OR "app"."assets"."currency" = 'KRW');--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_foreign_cash_currency_check" CHECK ("app"."assets"."subtype" <> 'foreign_cash' OR ("app"."assets"."currency" IS NOT NULL AND "app"."assets"."currency" <> 'KRW'));--> statement-breakpoint
ALTER TABLE "app"."assets" ADD CONSTRAINT "assets_kind_subtype_check" CHECK (("app"."assets"."kind" = 'cash_account' AND "app"."assets"."subtype" IN ('cash', 'bank_account'))
        OR ("app"."assets"."kind" = 'savings_investment' AND "app"."assets"."subtype" IN ('bank_account', 'savings', 'investment', 'pension', 'foreign_currency_account', 'foreign_cash', 'gold_account', 'physical_gold', 'real_estate'))
        OR ("app"."assets"."kind" = 'receivable_deposit' AND "app"."assets"."subtype" IN ('loan_receivable', 'rental_deposit_asset'))
        OR ("app"."assets"."kind" = 'liability' AND "app"."assets"."subtype" IN ('loan_payable', 'borrowed_money', 'rental_deposit_liability', 'other_liability')));--> statement-breakpoint
COMMENT ON TABLE "app"."assets" IS '가계부별 계좌·현금·투자·부채 등 자산과 소유 및 평가 정보';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."kind" IS '자산 구분: 생활 자금, 저축·투자·외화, 대여·임차보증금, 부채';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."subtype" IS '자산 세부 유형. cash는 원화 현금, foreign_cash는 외화 현금';
