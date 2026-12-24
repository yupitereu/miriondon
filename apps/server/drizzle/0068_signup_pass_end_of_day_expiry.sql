-- 가입 체험 이용권(일반·베타 공통)의 미사용 기한을 발급(회원가입)일 기준 1개월 후 날짜의 24시(23:59:59.999 KST)로 맞춘다.
COMMENT ON COLUMN app.promotions.expires_at IS '미사용 이용권 고정 만료 시각. 비어 있으면 가입 체험 이용권은 발급일 기준 1개월 후 날짜의 23:59:59.999 KST 적용';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.issue_signup_pass() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  INSERT INTO app.user_passes(user_id, promotion_code, benefit_kind, target_plan, duration_months, issued_at, expires_at)
  SELECT
    NEW.id,
    code,
    benefit_kind,
    target_plan,
    duration_months,
    NEW.created_at,
    COALESCE(
      expires_at,
      (date_trunc('day', (NEW.created_at AT TIME ZONE 'Asia/Seoul') + interval '1 month') + interval '1 day' - interval '1 millisecond') AT TIME ZONE 'Asia/Seoul'
    )
  FROM app.promotions
  WHERE benefit_kind = 'signup_trial' AND (code = 'standard' OR (starts_at <= NEW.created_at AND NEW.created_at < ends_at))
  ORDER BY (code = 'standard'), starts_at DESC, code LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing signup promotion'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
UPDATE app.user_passes AS p
SET expires_at = COALESCE(
  pr.expires_at,
  (date_trunc('day', (p.issued_at AT TIME ZONE 'Asia/Seoul') + interval '1 month') + interval '1 day' - interval '1 millisecond') AT TIME ZONE 'Asia/Seoul'
)
FROM app.promotions AS pr
WHERE pr.code = p.promotion_code
  AND p.benefit_kind = 'signup_trial'
  AND p.trial_use_id IS NULL
  AND p.revoked_at IS NULL;
--> statement-breakpoint
UPDATE app.promotions
SET ends_at = '2027-06-30 23:59:59.999+09'::timestamptz
WHERE code = 'beta';
