-- 과거 결제의 대상 플랜과 이미 처리 중인 환불 수량은 기존 원장만으로 확정할 수 없다.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM app.payments WHERE kind = 'subscription') THEN
    RAISE EXCEPTION 'Original plan is required for existing subscription payments'
      USING HINT = 'Reconcile each charge with its original billing record before applying this migration.';
  END IF;
  IF EXISTS (SELECT 1 FROM app.payment_refunds WHERE kind = 'credit_refund' AND status IN ('pending', 'uncertain', 'succeeded')) THEN
    RAISE EXCEPTION 'Original credit reservation is required for existing active or successful refunds'
      USING HINT = 'Reconcile the original refund quantity and credit balance before applying this migration.';
  END IF;
END;
$$;--> statement-breakpoint
ALTER TABLE "app"."billing_periods" DROP CONSTRAINT "billing_periods_ledger_anchor_unique";--> statement-breakpoint
ALTER TABLE "app"."ledger_subscriptions" DROP CONSTRAINT "ledger_subscriptions_plan_check";--> statement-breakpoint
ALTER TABLE "app"."ledger_subscriptions" DROP CONSTRAINT "ledger_subscriptions_status_check";--> statement-breakpoint
ALTER TABLE "app"."ledger_subscriptions" DROP CONSTRAINT "ledger_subscriptions_anchor_check";--> statement-breakpoint
ALTER TABLE "app"."payments" DROP CONSTRAINT "payments_kind_check";--> statement-breakpoint
ALTER TABLE "app"."payment_refunds" DROP CONSTRAINT "payment_refunds_ledger_creditGrantId_fk";
--> statement-breakpoint
ALTER TABLE "app"."payments" DROP CONSTRAINT "payments_previous_payment_fk";
--> statement-breakpoint
DROP INDEX "app"."payment_refunds_one_active";--> statement-breakpoint
DROP INDEX "app"."payments_period_kind_live_unique";--> statement-breakpoint
ALTER TABLE "app"."billing_periods" ADD COLUMN "ended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."credit_grants" ADD COLUMN "refund_reserved" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."payment_refunds" ADD COLUMN "reserved_credits" bigint;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD COLUMN "target_plan" text;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD COLUMN "confirmed_basic_payment_id" uuid GENERATED ALWAYS AS (CASE WHEN kind = 'subscription' AND target_plan = 'basic' AND status = 'succeeded' THEN id END) STORED;--> statement-breakpoint
UPDATE "app"."payments" SET "target_plan" = 'plus' WHERE "kind" = 'upgrade';--> statement-breakpoint
ALTER TABLE "app"."credit_grants" ADD CONSTRAINT "credit_grants_purchase_identity_unique" UNIQUE("ledger_id","payment_id","id");--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_confirmed_basic_unique" UNIQUE("ledger_id","billing_period_id","confirmed_basic_payment_id");--> statement-breakpoint
ALTER TABLE "app"."payment_refunds" ADD CONSTRAINT "payment_refunds_purchase_grant_fk" FOREIGN KEY ("ledger_id","payment_id","credit_grant_id") REFERENCES "app"."credit_grants"("ledger_id","payment_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_confirmed_basic_fk" FOREIGN KEY ("ledger_id","billing_period_id","previous_payment_id") REFERENCES "app"."payments"("ledger_id","billing_period_id","confirmed_basic_payment_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "billing_periods_open_anchor_unique" ON "app"."billing_periods" USING btree ("ledger_id","anchor_date") WHERE "app"."billing_periods"."ended_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "credit_grants_monthly_payment_unique" ON "app"."credit_grants" USING btree ("payment_id") WHERE "app"."credit_grants"."kind" = 'monthly' AND "app"."credit_grants"."payment_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "credit_grants_monthly_trial_unique" ON "app"."credit_grants" USING btree ("trial_use_id") WHERE "app"."credit_grants"."kind" = 'monthly' AND "app"."credit_grants"."trial_use_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_attempts_live_unique" ON "app"."payment_attempts" USING btree ("payment_id") WHERE "app"."payment_attempts"."status" IN ('pending', 'uncertain', 'succeeded');--> statement-breakpoint
CREATE UNIQUE INDEX "payment_refunds_one_live_or_succeeded" ON "app"."payment_refunds" USING btree ("payment_id") WHERE "app"."payment_refunds"."status" IN ('pending', 'uncertain', 'succeeded');--> statement-breakpoint
CREATE UNIQUE INDEX "payments_period_base_live_unique" ON "app"."payments" USING btree ("ledger_id","billing_period_id") WHERE "app"."payments"."billing_period_id" IS NOT NULL AND "app"."payments"."previous_payment_id" IS NULL AND "app"."payments"."status" IN ('pending', 'succeeded');--> statement-breakpoint
CREATE UNIQUE INDEX "payments_upgrade_delta_live_unique" ON "app"."payments" USING btree ("previous_payment_id") WHERE "app"."payments"."previous_payment_id" IS NOT NULL AND "app"."payments"."status" IN ('pending', 'succeeded');--> statement-breakpoint
ALTER TABLE "app"."billing_periods" ADD CONSTRAINT "billing_periods_end_check" CHECK ("app"."billing_periods"."ended_at" IS NULL OR "app"."billing_periods"."ended_at" >= "app"."billing_periods"."started_at");--> statement-breakpoint
ALTER TABLE "app"."credit_grants" ADD CONSTRAINT "credit_grants_refund_reserved_check" CHECK ("app"."credit_grants"."refund_reserved" BETWEEN 0 AND "app"."credit_grants"."remaining" AND ("app"."credit_grants"."kind" = 'purchased' OR "app"."credit_grants"."refund_reserved" = 0));--> statement-breakpoint
ALTER TABLE "app"."credit_grants" ADD CONSTRAINT "credit_grants_monthly_origin_check" CHECK ("app"."credit_grants"."kind" <> 'monthly' OR (("app"."credit_grants"."payment_id" IS NOT NULL) <> ("app"."credit_grants"."trial_use_id" IS NOT NULL)));--> statement-breakpoint
ALTER TABLE "app"."credit_grants" ADD CONSTRAINT "credit_grants_purchase_origin_check" CHECK ("app"."credit_grants"."kind" <> 'purchased' OR ("app"."credit_grants"."payment_id" IS NOT NULL AND "app"."credit_grants"."trial_use_id" IS NULL));--> statement-breakpoint
ALTER TABLE "app"."ledger_subscriptions" ADD CONSTRAINT "ledger_subscriptions_state_check" CHECK (("app"."ledger_subscriptions"."plan" = 'free' AND "app"."ledger_subscriptions"."status" = 'free' AND "app"."ledger_subscriptions"."anchor_day" IS NULL AND "app"."ledger_subscriptions"."period_start" IS NULL AND "app"."ledger_subscriptions"."next_billing_date" IS NULL)
      OR ((("app"."ledger_subscriptions"."plan" = 'basic' AND "app"."ledger_subscriptions"."status" = 'trial') OR ("app"."ledger_subscriptions"."plan" IN ('basic', 'plus') AND "app"."ledger_subscriptions"."status" = 'paid'))
        AND "app"."ledger_subscriptions"."anchor_day" IS NOT NULL AND "app"."ledger_subscriptions"."anchor_day" BETWEEN 1 AND 31 AND "app"."ledger_subscriptions"."period_start" IS NOT NULL
        AND "app"."ledger_subscriptions"."next_billing_date" IS NOT NULL AND "app"."ledger_subscriptions"."next_billing_date" > ("app"."ledger_subscriptions"."period_start" AT TIME ZONE 'Asia/Seoul')::date));--> statement-breakpoint
ALTER TABLE "app"."payment_refunds" ADD CONSTRAINT "payment_refunds_credit_shape_check" CHECK (("app"."payment_refunds"."kind" = 'credit_refund' AND "app"."payment_refunds"."credit_grant_id" IS NOT NULL
        AND ("app"."payment_refunds"."reserved_credits" IS NULL OR "app"."payment_refunds"."reserved_credits" > 0)
        AND ("app"."payment_refunds"."status" NOT IN ('pending', 'uncertain', 'succeeded') OR ("app"."payment_refunds"."reserved_credits" IS NOT NULL AND "app"."payment_refunds"."amount_cipher" IS NOT NULL)))
      OR ("app"."payment_refunds"."kind" <> 'credit_refund' AND "app"."payment_refunds"."credit_grant_id" IS NULL AND "app"."payment_refunds"."reserved_credits" IS NULL));--> statement-breakpoint
ALTER TABLE "app"."payment_refunds" ADD CONSTRAINT "payment_refunds_review_check" CHECK ("app"."payment_refunds"."kind" <> 'review' OR "app"."payment_refunds"."status" IN ('requested', 'review', 'failed'));--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_charge_check" CHECK (("app"."payments"."kind" = 'credit_purchase' AND "app"."payments"."billing_period_id" IS NULL AND "app"."payments"."target_plan" IS NULL AND "app"."payments"."previous_payment_id" IS NULL)
      OR ("app"."payments"."kind" = 'subscription' AND "app"."payments"."billing_period_id" IS NOT NULL AND "app"."payments"."target_plan" IS NOT NULL AND "app"."payments"."target_plan" IN ('basic', 'plus') AND "app"."payments"."previous_payment_id" IS NULL)
      OR ("app"."payments"."kind" = 'upgrade' AND "app"."payments"."billing_period_id" IS NOT NULL AND "app"."payments"."target_plan" IS NOT NULL AND "app"."payments"."target_plan" = 'plus'));--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_success_time_check" CHECK (("app"."payments"."status" = 'succeeded') = ("app"."payments"."succeeded_at" IS NOT NULL));--> statement-breakpoint

-- 외부 호출과 별개로 환불 진행 상태, 충전 묶음 예약, 잔액 회수를 DB에서 함께 반영한다.
CREATE FUNCTION app.apply_payment_refund() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('pending', 'uncertain') THEN
      RAISE EXCEPTION 'Resolve the payment refund before removing it' USING ERRCODE = '23514', CONSTRAINT = 'payment_refunds_transition_check';
    END IF;
    RETURN NULL;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status IN ('pending', 'uncertain', 'succeeded', 'failed') THEN
    IF ROW(NEW.id, NEW.ledger_id, NEW.payment_id, NEW.credit_grant_id, NEW.kind, NEW.reserved_credits, NEW.amount_cipher, NEW.idempotency_key)
      IS DISTINCT FROM ROW(OLD.id, OLD.ledger_id, OLD.payment_id, OLD.credit_grant_id, OLD.kind, OLD.reserved_credits, OLD.amount_cipher, OLD.idempotency_key) THEN
      RAISE EXCEPTION 'An initiated refund cannot change its charge or amount' USING ERRCODE = '23514', CONSTRAINT = 'payment_refunds_transition_check';
    END IF;
    IF NEW.status = OLD.status THEN
      RETURN NULL;
    END IF;
    IF OLD.status IN ('succeeded', 'failed') OR NEW.status NOT IN ('uncertain', 'failed', 'succeeded') THEN
      RAISE EXCEPTION 'Invalid payment refund transition' USING ERRCODE = '23514', CONSTRAINT = 'payment_refunds_transition_check';
    END IF;

    IF NEW.kind = 'credit_refund' AND NEW.status IN ('failed', 'succeeded') THEN
      UPDATE app.credit_grants
      SET remaining = remaining - CASE WHEN NEW.status = 'succeeded' THEN NEW.reserved_credits ELSE 0 END,
          refund_reserved = 0
      WHERE ledger_id = NEW.ledger_id AND id = NEW.credit_grant_id AND refund_reserved = NEW.reserved_credits;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Refund credit reservation is missing' USING ERRCODE = '23514', CONSTRAINT = 'payment_refunds_reservation_check';
      END IF;
      IF NEW.status = 'succeeded' THEN
        INSERT INTO app.credit_events (id, ledger_id, grant_id, operation_id, kind, amount)
        VALUES (gen_random_uuid(), NEW.ledger_id, NEW.credit_grant_id, NEW.id, 'revoke', NEW.reserved_credits);
      END IF;
    END IF;
    RETURN NULL;
  END IF;

  IF NEW.status IN ('uncertain', 'succeeded') THEN
    RAISE EXCEPTION 'Start the refund before recording its result' USING ERRCODE = '23514', CONSTRAINT = 'payment_refunds_transition_check';
  END IF;
  IF NEW.status <> 'pending' THEN
    RETURN NULL;
  END IF;

  PERFORM 1 FROM app.payments
  WHERE ledger_id = NEW.ledger_id AND id = NEW.payment_id AND status = 'succeeded'
    AND ((NEW.kind = 'credit_refund' AND kind = 'credit_purchase') OR (NEW.kind = 'subscription_cancel' AND kind IN ('subscription', 'upgrade')))
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A matching successful payment is required for the refund' USING ERRCODE = '23514', CONSTRAINT = 'payment_refunds_payment_check';
  END IF;

  IF NEW.kind = 'credit_refund' THEN
    UPDATE app.credit_grants SET refund_reserved = NEW.reserved_credits
    WHERE ledger_id = NEW.ledger_id AND id = NEW.credit_grant_id AND payment_id = NEW.payment_id
      AND kind = 'purchased' AND refund_reserved = 0 AND remaining = NEW.reserved_credits;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Refund amount no longer matches the available credits' USING ERRCODE = '23514', CONSTRAINT = 'payment_refunds_reservation_check';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "payment_refunds_apply" AFTER INSERT OR UPDATE OR DELETE ON "app"."payment_refunds"
FOR EACH ROW EXECUTE FUNCTION app.apply_payment_refund();--> statement-breakpoint

COMMENT ON TABLE "app"."ledger_subscriptions" IS '가계부별 현재 플랜, 체험 및 결제 일정';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."plan" IS '가계부의 적용 플랜(free, basic, plus)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."status" IS '구독 상태. 체험은 베이직에만 적용';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."anchor_day" IS '체험 또는 유료 구독의 원래 결제 기준일(1~31)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."period_start" IS '현재 체험 또는 유료 이용 기간 시작 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_subscriptions"."next_billing_date" IS '현재 이용 기간의 다음 결제 기준일(한국 달력 날짜)';--> statement-breakpoint
COMMENT ON TABLE "app"."payments" IS '가계부 구독 기본 청구, 업그레이드 차액, 크레딧 충전 결제 원장';--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."target_plan" IS '청구 대상 플랜. 크레딧 충전에는 없음';--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."previous_payment_id" IS '차액 청구의 근거인 같은 주기의 성공한 베이직 기본 결제';--> statement-breakpoint
COMMENT ON COLUMN "app"."payments"."confirmed_basic_payment_id" IS '차액 청구가 참조할 수 있는 성공한 베이직 기본 결제의 ID';--> statement-breakpoint
COMMENT ON TABLE "app"."credit_grants" IS '가계부별 크레딧 지급·잔액과 충전 환불 예약 수량';--> statement-breakpoint
COMMENT ON COLUMN "app"."credit_grants"."refund_reserved" IS '진행 중인 충전 환불에 예약되어 사용할 수 없는 수량';--> statement-breakpoint
COMMENT ON TABLE "app"."payment_refunds" IS '결제별 구독 취소와 충전 환불의 처리·확정 기록';--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_refunds"."amount_cipher" IS '외부 환불 요청 시점에 고정한 금액 암호문';--> statement-breakpoint
COMMENT ON COLUMN "app"."payment_refunds"."reserved_credits" IS '충전 환불 시작 시 예약한 수량. 성공 시 회수하며 실패 시 사용 가능 상태로 반환';--> statement-breakpoint
COMMENT ON TABLE "app"."billing_periods" IS '가계부별 구독 결제 기준일과 이용 주기 이력';--> statement-breakpoint
COMMENT ON COLUMN "app"."billing_periods"."ended_at" IS '갱신, 무료 전환 또는 즉시 취소로 이용 주기가 종료된 실제 시각';
