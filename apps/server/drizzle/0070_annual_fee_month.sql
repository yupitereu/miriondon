ALTER TABLE "app"."card_performance_rules" DROP CONSTRAINT "card_performance_rules_anchor_type_check";--> statement-breakpoint
ALTER TABLE "app"."cards" ADD COLUMN "annual_fee_month" smallint;--> statement-breakpoint
ALTER TABLE "app"."card_performance_rules" ADD CONSTRAINT "card_performance_rules_anchor_type_check" CHECK (anchor_type IN ('calendar_month', 'calendar_quarter', 'calendar_year', 'annual_fee_month', 'card_issued_month', 'anchor_month', 'none'));--> statement-breakpoint
ALTER TABLE "app"."cards" ADD CONSTRAINT "cards_annual_fee_month_check" CHECK (annual_fee_month BETWEEN 1 AND 12);--> statement-breakpoint
COMMENT ON COLUMN app.cards.annual_fee_month IS '연회비 결제월(1~12), 모름은 NULL';--> statement-breakpoint
COMMENT ON COLUMN app.card_performance_rules.anchor_type IS 'calendar_month: 달력 월 / calendar_quarter: 분기 / calendar_year: 달력 연도 / annual_fee_month: 연회비 결제월 기준 회원별 카드사 합산(period_offset은 월 단위) / card_issued_month: 발급월 / anchor_month: 기준월 / none: 없음';--> statement-breakpoint
WITH matched AS (
  UPDATE app.card_conditions c SET performance_period = 'year'
  FROM app.card_products p
  WHERE c.product_id = p.id AND p.submitted_ledger_id IS NULL
    AND p.issuer = '우리카드' AND p.product_name = '카드의정석2 후불하이패스+'
    AND c.performance_description LIKE '%연회비 최초 결제일 기준 전전월부터 매년 12개월간%'
    AND c.performance_description LIKE '%국내 가맹점 이용실적 연간 600만원 이상이면 다음 해 연회비 면제%'
    AND NOT EXISTS (SELECT 1 FROM app.card_performance_rules r WHERE r.condition_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM app.card_condition_tiers t WHERE t.condition_id = c.id)
  RETURNING c.id
), inserted AS (
  INSERT INTO app.card_performance_rules
    (id, condition_id, sort_order, name, period_type, period_unit, period_length, anchor_type, period_offset, aggregation_type)
  SELECT gen_random_uuid(), id, 0, '연회비 면제 실적', 'fixed', 'year', 1, 'annual_fee_month', -2, 'sum' FROM matched
  RETURNING id, condition_id
)
INSERT INTO app.card_condition_tiers (id, condition_id, performance_rule_id, rank, threshold, benefit_text)
SELECT gen_random_uuid(), condition_id, id, 1, 6000000, '다음 해 연회비 면제' FROM inserted;
