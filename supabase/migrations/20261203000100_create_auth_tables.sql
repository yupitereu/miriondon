-- 카카오 로그인에 필요한 계정과 KMS 봉투 암호화 키만 생성한다.
-- 기존 public 스키마 및 그 테이블은 변경하지 않는다.
CREATE SCHEMA app;
REVOKE ALL ON SCHEMA app FROM PUBLIC, anon, authenticated;

CREATE TABLE app.users (
  id uuid PRIMARY KEY,
  kakao_subject_cipher bytea NOT NULL,
  kakao_lookup_hash bytea NOT NULL UNIQUE,
  display_name_cipher bytea,
  email_cipher bytea,
  tax_profile_cipher bytea,
  auth_version bigint NOT NULL DEFAULT 1 CHECK (auth_version > 0),
  session_user_ref bytea NOT NULL UNIQUE,
  account_status text NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'locked', 'withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.account_keys (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app.users (id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  key_version integer NOT NULL CHECK (key_version > 0),
  kms_key_ref text NOT NULL,
  wrapped_key bytea NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz,
  CONSTRAINT account_keys_user_version_unique UNIQUE (user_id, key_version),
  CONSTRAINT account_keys_retirement_consistent CHECK (
    (status = 'active' AND retired_at IS NULL) OR (status = 'retired' AND retired_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX account_keys_one_active_per_user ON app.account_keys (user_id) WHERE status = 'active';
REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC, anon, authenticated;
