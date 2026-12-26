CREATE TABLE "app"."promotions" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"benefit_kind" text NOT NULL,
	"target_plan" text NOT NULL,
	"duration_months" smallint NOT NULL,
	"discount_bps" smallint,
	"discount_won" integer,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	CONSTRAINT "promotion_terms" CHECK (target_plan IN ('basic','plus','family') AND duration_months > 0 AND (
  (benefit_kind = 'signup_trial' AND target_plan = 'plus' AND discount_bps IS NULL AND discount_won IS NULL)
  OR (benefit_kind = 'percent_discount' AND discount_bps IS NOT NULL AND discount_bps BETWEEN 1 AND 10000 AND discount_won IS NULL)
  OR (benefit_kind = 'fixed_discount' AND discount_won IS NOT NULL AND discount_won > 0 AND discount_bps IS NULL)
)),
	CONSTRAINT "promotion_window" CHECK (("app"."promotions"."starts_at" IS NULL AND "app"."promotions"."ends_at" IS NULL) OR
    ("app"."promotions"."starts_at" IS NOT NULL AND "app"."promotions"."ends_at" IS NOT NULL AND "app"."promotions"."ends_at" > "app"."promotions"."starts_at"))
);
--> statement-breakpoint
CREATE TABLE "app"."user_passes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"promotion_code" text NOT NULL,
	"benefit_kind" text NOT NULL,
	"target_plan" text NOT NULL,
	"duration_months" smallint NOT NULL,
	"discount_bps" smallint,
	"discount_won" integer,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"trial_use_id" uuid,
	CONSTRAINT "user_passes_trial_use_id_unique" UNIQUE("trial_use_id"),
	CONSTRAINT "pass_terms" CHECK (target_plan IN ('basic','plus','family') AND duration_months > 0 AND (
  (benefit_kind = 'signup_trial' AND target_plan = 'plus' AND discount_bps IS NULL AND discount_won IS NULL)
  OR (benefit_kind = 'percent_discount' AND discount_bps IS NOT NULL AND discount_bps BETWEEN 1 AND 10000 AND discount_won IS NULL)
  OR (benefit_kind = 'fixed_discount' AND discount_won IS NOT NULL AND discount_won > 0 AND discount_bps IS NULL)
)),
	CONSTRAINT "pass_trial_link" CHECK ("app"."user_passes"."trial_use_id" IS NULL OR ("app"."user_passes"."benefit_kind" = 'signup_trial' AND "app"."user_passes"."revoked_at" IS NULL))
);
--> statement-breakpoint
DROP INDEX "app"."credit_grants_monthly_trial_unique";--> statement-breakpoint
ALTER TABLE "app"."payments" ADD COLUMN "discount_pass_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD COLUMN "discount_amount_cipher" "bytea";--> statement-breakpoint
ALTER TABLE "app"."trial_uses" ADD COLUMN "expires_on" date DEFAULT ((now() AT TIME ZONE 'Asia/Seoul') + interval '1 month')::date NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."user_passes" ADD CONSTRAINT "user_passes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."user_passes" ADD CONSTRAINT "user_passes_promotion_code_promotions_code_fk" FOREIGN KEY ("promotion_code") REFERENCES "app"."promotions"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."user_passes" ADD CONSTRAINT "user_passes_trial_use_id_trial_uses_id_fk" FOREIGN KEY ("trial_use_id") REFERENCES "app"."trial_uses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_signup_pass_per_user" ON "app"."user_passes" USING btree ("user_id") WHERE "app"."user_passes"."benefit_kind" = 'signup_trial';--> statement-breakpoint
CREATE INDEX "pass_user_promotion" ON "app"."user_passes" USING btree ("user_id","promotion_code");--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_discount_pass_id_user_passes_id_fk" FOREIGN KEY ("discount_pass_id") REFERENCES "app"."user_passes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payments_discount_pass" ON "app"."payments" USING btree ("discount_pass_id") WHERE "app"."payments"."discount_pass_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "credit_grants_monthly_trial_unique" ON "app"."credit_grants" USING btree ("trial_use_id",(coalesce("subscription_period_start", '-infinity'::timestamptz))) WHERE "app"."credit_grants"."kind" = 'monthly' AND "app"."credit_grants"."trial_use_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD CONSTRAINT "payments_discount_origin" CHECK ("app"."payments"."discount_pass_id" IS NULL OR ("app"."payments"."kind" IN ('subscription','upgrade') AND "app"."payments"."discount_amount_cipher" IS NOT NULL));
--> statement-breakpoint
COMMENT ON COLUMN app.promotions.benefit_kind IS '가입 체험, 정률 할인 또는 정액 할인';
--> statement-breakpoint
COMMENT ON COLUMN app.promotions.target_plan IS '혜택 대상 유료 플랜';
--> statement-breakpoint
COMMENT ON COLUMN app.promotions.discount_bps IS '할인율 (100bp는 1%)';
--> statement-breakpoint
COMMENT ON COLUMN app.promotions.discount_won IS '원 단위 정액 할인액';
--> statement-breakpoint
COMMENT ON COLUMN app.user_passes.benefit_kind IS '가입 체험, 정률 할인 또는 정액 할인';
--> statement-breakpoint
COMMENT ON COLUMN app.user_passes.target_plan IS '혜택 대상 유료 플랜';
--> statement-breakpoint
COMMENT ON COLUMN app.user_passes.discount_bps IS '할인율 (100bp는 1%)';
--> statement-breakpoint
COMMENT ON COLUMN app.user_passes.discount_won IS '원 단위 정액 할인액';
--> statement-breakpoint
COMMENT ON COLUMN app.payments.discount_pass_id IS '플랜 결제에 적용한 할인 이용권';
--> statement-breakpoint
COMMENT ON COLUMN app.payments.discount_amount_cipher IS '결제 시 실제로 할인된 금액 암호문';
--> statement-breakpoint
COMMENT ON TABLE app.promotions IS '가입 체험 및 플랜 할인 프로모션';
--> statement-breakpoint
COMMENT ON COLUMN app.promotions.code IS '프로모션 코드';
--> statement-breakpoint
COMMENT ON COLUMN app.promotions.name IS '이용권 이름';
--> statement-breakpoint
COMMENT ON COLUMN app.promotions.duration_months IS '보장하는 플러스 혜택 적용 개월 수';
--> statement-breakpoint
COMMENT ON COLUMN app.promotions.starts_at IS '대상 발급 시작 시각';
--> statement-breakpoint
COMMENT ON COLUMN app.promotions.ends_at IS '대상 발급 종료 시각 (미포함)';
--> statement-breakpoint
COMMENT ON COLUMN app.promotions.expires_at IS '미사용 이용권 기한. 베타는 가입 종료 시각 적용';
--> statement-breakpoint
COMMENT ON TABLE app.user_passes IS '계정별 이용권 및 사용 이력 연결';
--> statement-breakpoint
COMMENT ON COLUMN app.user_passes.id IS '이용권 식별자';
--> statement-breakpoint
COMMENT ON COLUMN app.user_passes.user_id IS '발급 대상 계정';
--> statement-breakpoint
COMMENT ON COLUMN app.user_passes.promotion_code IS '발급 프로모션';
--> statement-breakpoint
COMMENT ON COLUMN app.user_passes.duration_months IS '발급 시 확정된 혜택 적용 개월 수';
--> statement-breakpoint
COMMENT ON COLUMN app.user_passes.issued_at IS '발급 시각';
--> statement-breakpoint
COMMENT ON COLUMN app.user_passes.expires_at IS '이 시각부터 미사용권 만료';
--> statement-breakpoint
COMMENT ON COLUMN app.user_passes.revoked_at IS '회수 시각';
--> statement-breakpoint
COMMENT ON COLUMN app.user_passes.trial_use_id IS '사용 시각과 가계부를 기록한 사용 이력';
--> statement-breakpoint
COMMENT ON COLUMN app.trial_uses.expires_on IS '한국 시간 기준 플러스 체험 종료일';
--> statement-breakpoint
INSERT INTO app.promotions(code, name, benefit_kind, target_plan, duration_months) VALUES
  ('standard', '플러스 무료 체험', 'signup_trial', 'plus', 1), ('beta', '베타테스터 플러스 무료 체험', 'signup_trial', 'plus', 6);
--> statement-breakpoint
UPDATE app.trial_uses SET expires_on = ((started_at AT TIME ZONE 'Asia/Seoul') + interval '1 month')::date;
--> statement-breakpoint
CREATE FUNCTION app.issue_signup_pass() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  INSERT INTO app.user_passes(user_id, promotion_code, benefit_kind, target_plan, duration_months, issued_at, expires_at)
  SELECT NEW.id, code, benefit_kind, target_plan, duration_months, NEW.created_at, CASE WHEN code = 'beta' THEN ends_at ELSE expires_at END
  FROM app.promotions
  WHERE benefit_kind = 'signup_trial' AND (code = 'standard' OR (starts_at <= NEW.created_at AND NEW.created_at < ends_at))
  ORDER BY (code = 'standard'), starts_at DESC, code LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing signup promotion'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER issue_signup_pass AFTER INSERT ON app.users FOR EACH ROW EXECUTE FUNCTION app.issue_signup_pass();
--> statement-breakpoint
INSERT INTO app.user_passes(user_id, promotion_code, benefit_kind, target_plan, duration_months, issued_at, trial_use_id)
SELECT u.id, 'standard', 'signup_trial', 'plus', 1, u.created_at, t.id FROM app.users u
LEFT JOIN app.trial_uses t ON t.user_id = u.id WHERE u.account_status <> 'withdrawn';
--> statement-breakpoint
CREATE FUNCTION app.advance_trial_periods() RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  r record;
  today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  boundary date;
  next_date date;
  boundary_at timestamptz;
BEGIN
  FOR r IN SELECT s.ledger_id, s.next_billing_date, s.anchor_day, t.id AS trial_id, t.expires_on
    FROM app.ledger_subscriptions s JOIN app.trial_uses t ON t.ledger_id = s.ledger_id
    WHERE s.status = 'trial' AND t.ended_at IS NULL AND s.next_billing_date <= today
    ORDER BY s.ledger_id FOR UPDATE OF s SKIP LOCKED
  LOOP
    boundary := r.next_billing_date;
    WHILE boundary <= today LOOP
      boundary_at := boundary::timestamp AT TIME ZONE 'Asia/Seoul';
      UPDATE app.billing_periods SET ended_at = boundary_at WHERE ledger_id = r.ledger_id AND ended_at IS NULL;
      UPDATE app.credit_grants SET expires_at = boundary_at
        WHERE trial_use_id = r.trial_id AND kind = 'monthly' AND expires_at IS NULL;
      IF boundary >= r.expires_on THEN
        UPDATE app.trial_uses SET ended_at = boundary_at WHERE id = r.trial_id;
        UPDATE app.ledger_subscriptions SET status = 'free', plan = 'free', period_start = NULL,
          anchor_day = NULL, next_billing_date = NULL, version = version + 1, updated_at = now()
          WHERE ledger_id = r.ledger_id;
        UPDATE app.subscription_changes SET status = CASE WHEN target_plan = 'free' THEN 'applied' ELSE 'canceled' END
          WHERE ledger_id = r.ledger_id AND status = 'pending';
        UPDATE app.ledger_invitations SET status = 'revoked', email_cipher = NULL, token_hash = NULL, processed_at = now()
          WHERE ledger_id = r.ledger_id AND status IN ('pending','expired');
        UPDATE app.ledger_members SET status = 'unjoined', user_id = NULL, role = NULL, ai_rules_cipher = NULL,
          left_at = now(), updated_at = now() WHERE ledger_id = r.ledger_id AND role <> 'owner' AND status = 'joined';
        EXIT;
      END IF;

      -- 매월 원래 기준일을 복원한다. 1월 31일 → 2월 말일 → 3월 31일.
      next_date := least(r.expires_on,
        (date_trunc('month', boundary::timestamp) + interval '1 month')::date + (r.anchor_day - 1),
        (date_trunc('month', boundary::timestamp) + interval '2 months')::date - 1);
      INSERT INTO app.billing_periods(id, ledger_id, anchor_date, next_anchor_date, started_at)
        VALUES (gen_random_uuid(), r.ledger_id, boundary, next_date, boundary_at);
      UPDATE app.ledger_subscriptions SET period_start = boundary_at, next_billing_date = next_date,
        version = version + 1, updated_at = now() WHERE ledger_id = r.ledger_id;
      INSERT INTO app.credit_grants(id, ledger_id, kind, granted, remaining, subscription_period_start,
        source_kind, issuance_key, trial_use_id, expires_at)
        VALUES (gen_random_uuid(), r.ledger_id, 'monthly', 1500, 1500, boundary_at,
          'trial', gen_random_uuid(), r.trial_id, next_date::timestamp AT TIME ZONE 'Asia/Seoul');
      boundary := next_date;
    END LOOP;
  END LOOP;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.advance_trial_periods() FROM PUBLIC;
