-- 베타 테스트 기간 신규 가입자에게 기본 1개월권(standard) 대신 플러스 6개월 이용권(beta)만 발급한다.
UPDATE app.promotions
SET
  starts_at = '2026-12-18 00:00:00+09'::timestamptz,
  ends_at = '2027-07-01 00:00:00+09'::timestamptz
WHERE code = 'beta';
