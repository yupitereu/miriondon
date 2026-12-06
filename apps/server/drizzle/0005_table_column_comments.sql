-- 스키마·테이블·컬럼 한글 코멘트
COMMENT ON SCHEMA "app" IS '미리온돈 애플리케이션 데이터 스키마';--> statement-breakpoint

-- 1. users
COMMENT ON TABLE "app"."users" IS '사용자 계정';--> statement-breakpoint
COMMENT ON COLUMN "app"."users"."id" IS '사용자 고유 ID (UUID)';--> statement-breakpoint
COMMENT ON COLUMN "app"."users"."kakao_subject_cipher" IS '암호화된 카카오 사용자 식별자(sub)';--> statement-breakpoint
COMMENT ON COLUMN "app"."users"."kakao_lookup_hash" IS '카카오 로그인 조회용 해시(HMAC)';--> statement-breakpoint
COMMENT ON COLUMN "app"."users"."display_name_cipher" IS '암호화된 사용자 표시명';--> statement-breakpoint
COMMENT ON COLUMN "app"."users"."email_cipher" IS '암호화된 사용자 이메일';--> statement-breakpoint
COMMENT ON COLUMN "app"."users"."tax_profile_cipher" IS '암호화된 계정 기본 세무 정보(근로자·사업자 등)';--> statement-breakpoint
COMMENT ON COLUMN "app"."users"."auth_version" IS '인증 세션 무효화 버전(로그아웃·탈퇴 시 증가)';--> statement-breakpoint
COMMENT ON COLUMN "app"."users"."session_user_ref" IS '세션 저장소(Redis)와 연결하는 불투명 사용자 참조값';--> statement-breakpoint
COMMENT ON COLUMN "app"."users"."account_status" IS '계정 상태 (active: 활성, locked: 잠금, withdrawn: 탈퇴)';--> statement-breakpoint
COMMENT ON COLUMN "app"."users"."created_at" IS '계정 생성 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."users"."updated_at" IS '계정 최종 수정 시각';--> statement-breakpoint

-- 2. account_keys
COMMENT ON TABLE "app"."account_keys" IS '사용자 계정 데이터 암호화 키(ADK)';--> statement-breakpoint
COMMENT ON COLUMN "app"."account_keys"."id" IS '계정 암호화 키 고유 ID';--> statement-breakpoint
COMMENT ON COLUMN "app"."account_keys"."user_id" IS '키 소유 사용자 ID (users.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."account_keys"."key_version" IS '사용자별 키 버전(1부터 순차 증가)';--> statement-breakpoint
COMMENT ON COLUMN "app"."account_keys"."kms_key_ref" IS '래핑에 사용한 KMS 키 참조 경로';--> statement-breakpoint
COMMENT ON COLUMN "app"."account_keys"."wrapped_key" IS 'KMS로 래핑된 계정 데이터 암호화 키(ADK)';--> statement-breakpoint
COMMENT ON COLUMN "app"."account_keys"."recovery_wrapped_key" IS '복구 키로 이중 래핑된 백업 ADK';--> statement-breakpoint
COMMENT ON COLUMN "app"."account_keys"."recovery_key_fingerprint" IS '복구 키 식별용 SHA-256 지문(hex 64자)';--> statement-breakpoint
COMMENT ON COLUMN "app"."account_keys"."status" IS '키 상태 (active: 현재 사용, retired: 폐기·복호화 전용)';--> statement-breakpoint
COMMENT ON COLUMN "app"."account_keys"."created_at" IS '키 생성 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."account_keys"."retired_at" IS '키 폐기 시각(retired일 때 필수)';--> statement-breakpoint

-- 3. ledgers
COMMENT ON TABLE "app"."ledgers" IS '가계부';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."id" IS '가계부 고유 ID (UUID)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."name_cipher" IS '암호화된 가계부 이름';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."icon" IS '가계부 아이콘 식별 키';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."tax_recording_enabled" IS '세무 정보(연말정산·사업자 경비) 기록 사용 여부';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."onboarding_checked_steps" IS '시작 가이드에서 완료·확인 처리한 단계 목록';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."onboarding_dismissed_at" IS '시작 가이드 배너를 닫은 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."deleted_at" IS '가계부 삭제 유예 시작 시각(NULL이면 활성)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."deleted_owner_user_id" IS '삭제 시점 소유자 사용자 ID(유예 기간 복구 권한 확인용)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."recovery_allowed" IS '삭제 유예 중 복구 가능 여부(소유자 탈퇴 시 false)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."version" IS '낙관적 동시성 제어 버전';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."created_at" IS '가계부 생성 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledgers"."updated_at" IS '가계부 최종 수정 시각';--> statement-breakpoint

-- 4. ledger_keys
COMMENT ON TABLE "app"."ledger_keys" IS '가계부 데이터 암호화 키(LDK)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_keys"."id" IS '가계부 암호화 키 고유 ID';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_keys"."ledger_id" IS '대상 가계부 ID (ledgers.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_keys"."key_version" IS '가계부별 키 버전(1부터 순차 증가)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_keys"."kms_key_ref" IS '래핑에 사용한 KMS 키 참조 경로';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_keys"."wrapped_key" IS 'KMS로 래핑된 가계부 데이터 암호화 키(LDK)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_keys"."recovery_wrapped_key" IS '복구 키로 이중 래핑된 백업 LDK';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_keys"."recovery_key_fingerprint" IS '복구 키 식별용 SHA-256 지문(hex 64자)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_keys"."status" IS '키 상태 (active: 현재 사용, retired: 폐기·복호화 전용)';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_keys"."created_at" IS '키 생성 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."ledger_keys"."retired_at" IS '키 폐기 시각(retired일 때 필수)';--> statement-breakpoint

-- 5. members
COMMENT ON TABLE "app"."members" IS '가계부 구성원';--> statement-breakpoint
COMMENT ON COLUMN "app"."members"."id" IS '구성원 고유 ID (UUID)';--> statement-breakpoint
COMMENT ON COLUMN "app"."members"."ledger_id" IS '소속 가계부 ID (ledgers.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."members"."user_id" IS '연결된 사용자 계정 ID(초대 대기·탈퇴 시 NULL)';--> statement-breakpoint
COMMENT ON COLUMN "app"."members"."display_name_cipher" IS '암호화된 가계부 내 표시명';--> statement-breakpoint
COMMENT ON COLUMN "app"."members"."role" IS '권한 역할 (owner: 소유자, admin: 관리자, member: 일반 구성원)';--> statement-breakpoint
COMMENT ON COLUMN "app"."members"."status" IS '참여 상태 (invited: 초대 중, active: 참여 중, left: 이탈)';--> statement-breakpoint
COMMENT ON COLUMN "app"."members"."tax_profile_cipher" IS '암호화된 가계부 내 공유 세무 정보 사본';--> statement-breakpoint
COMMENT ON COLUMN "app"."members"."joined_at" IS '가계부 참여 완료 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."members"."left_at" IS '가계부 이탈 시각(status=left일 때 필수)';--> statement-breakpoint
COMMENT ON COLUMN "app"."members"."created_at" IS '구성원 레코드 생성 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."members"."updated_at" IS '구성원 레코드 최종 수정 시각';--> statement-breakpoint

-- 6. persons
COMMENT ON TABLE "app"."persons" IS '거래·정산 대상 인물(가계부 구성원 또는 외부인)';--> statement-breakpoint
COMMENT ON COLUMN "app"."persons"."id" IS '인물 고유 ID (UUID)';--> statement-breakpoint
COMMENT ON COLUMN "app"."persons"."ledger_id" IS '소속 가계부 ID (ledgers.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."persons"."member_id" IS '연결된 가계부 구성원 ID(외부인이면 NULL)';--> statement-breakpoint
COMMENT ON COLUMN "app"."persons"."name_cipher" IS '암호화된 외부인 이름(구성원 연결 시 NULL)';--> statement-breakpoint
COMMENT ON COLUMN "app"."persons"."tax_profile_cipher" IS '암호화된 외부인 세무 정보(구성원 연결 시 NULL)';--> statement-breakpoint
COMMENT ON COLUMN "app"."persons"."state" IS '인물 상태 (active: 활성, inactive: 비활성, merged: 병합됨)';--> statement-breakpoint
COMMENT ON COLUMN "app"."persons"."merged_into_id" IS '병합 대상 인물 ID(외부인을 구성원으로 통합 시 대상 persons.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."persons"."created_at" IS '인물 생성 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."persons"."updated_at" IS '인물 최종 수정 시각';--> statement-breakpoint

-- 7. invitations
COMMENT ON TABLE "app"."invitations" IS '가계부 구성원 초대';--> statement-breakpoint
COMMENT ON COLUMN "app"."invitations"."id" IS '초대 고유 ID (UUID)';--> statement-breakpoint
COMMENT ON COLUMN "app"."invitations"."ledger_id" IS '대상 가계부 ID (ledgers.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."invitations"."member_id" IS '초대 시 미리 생성된 구성원 자리 ID (members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."invitations"."token_hash" IS '초대 링크 토큰의 SHA-256 해시';--> statement-breakpoint
COMMENT ON COLUMN "app"."invitations"."email_cipher" IS '암호화된 초대 수신 이메일(pending일 때 필수)';--> statement-breakpoint
COMMENT ON COLUMN "app"."invitations"."status" IS '초대 상태 (pending: 대기, accepted: 수락, declined: 거절, revoked: 취소, expired: 만료)';--> statement-breakpoint
COMMENT ON COLUMN "app"."invitations"."expires_at" IS '초대 만료 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."invitations"."accepted_at" IS '초대 수락 시각(accepted일 때 필수)';--> statement-breakpoint
COMMENT ON COLUMN "app"."invitations"."sent_at" IS '초대 이메일 발송 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."invitations"."created_by" IS '초대를 발송한 구성원 ID (members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."invitations"."created_at" IS '초대 생성 시각';--> statement-breakpoint

-- 8. businesses
COMMENT ON TABLE "app"."businesses" IS '사용자 사업장 정보';--> statement-breakpoint
COMMENT ON COLUMN "app"."businesses"."id" IS '사업장 고유 ID (UUID)';--> statement-breakpoint
COMMENT ON COLUMN "app"."businesses"."user_id" IS '사업장 소유 사용자 ID (users.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."businesses"."name_cipher" IS '암호화된 상호·사업장명';--> statement-breakpoint
COMMENT ON COLUMN "app"."businesses"."details_cipher" IS '암호화된 사업자등록번호 등 상세 정보';--> statement-breakpoint
COMMENT ON COLUMN "app"."businesses"."status" IS '사업장 상태 (active: 활성, inactive: 비활성, deleted: 삭제)';--> statement-breakpoint
COMMENT ON COLUMN "app"."businesses"."created_at" IS '사업장 등록 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."businesses"."updated_at" IS '사업장 최종 수정 시각';--> statement-breakpoint

-- 9. assets
COMMENT ON TABLE "app"."assets" IS '가계부 자산·부채';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."id" IS '자산·부채 고유 ID (UUID)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."ledger_id" IS '소속 가계부 ID (ledgers.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."owner_member_id" IS '현재 자산 소유 구성원 ID (members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."created_by" IS '자산을 최초 등록한 구성원 ID (members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."kind" IS '자산 대분류 (cash_account: 현금·계좌, savings_investment: 저축·투자, receivable_deposit: 채권·보증금, liability: 부채)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."subtype" IS '자산 세부 유형 (cash, bank_account, savings, investment, pension, loan_payable 등)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."name_cipher" IS '암호화된 자산·계좌명';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."institution_cipher" IS '암호화된 금융기관명(은행·증권사 등)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."currency" IS '통화 코드 (ISO 4217 3자리, 예: KRW, USD)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."living_expense" IS '생활비 계좌·현금 여부(월간 결산 가용 잔액 집계 대상)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."status" IS '자산 상태 (active: 사용 중, inactive: 비활성, deleted: 삭제)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."counterparty_person_id" IS '대여금·차입금·보증금 거래 상대방 인물 ID (persons.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."counterparty_name_cipher" IS '암호화된 거래 상대방 직접 입력명';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."note_cipher" IS '암호화된 자산 메모';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."balance_cipher" IS '암호화된 현재 잔액(원화 또는 표시 통화 기준)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."quantity_cipher" IS '암호화된 보유 수량(금·외화·투자자산 등)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."quantity_unit" IS '보유 수량 단위(g, 주, USD 등)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."valuation_mode" IS '평가 방식 (market: 시세 연동, manual: 수동 입력)';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."manual_valuation_cipher" IS '암호화된 수동 평가 금액';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."version" IS '낙관적 동시성 제어 버전';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."created_at" IS '자산 생성 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."assets"."updated_at" IS '자산 최종 수정 시각';--> statement-breakpoint

-- 10. asset_ownership_events
COMMENT ON TABLE "app"."asset_ownership_events" IS '자산 소유자 이전 이력(초대 수락 시 사전 등록 자산 인계)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_ownership_events"."id" IS '소유자 이전 이력 고유 ID (UUID)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_ownership_events"."ledger_id" IS '소속 가계부 ID (ledgers.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_ownership_events"."asset_id" IS '소유자가 변경된 자산 ID (assets.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_ownership_events"."previous_owner_id" IS '이전 소유 구성원 ID (members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_ownership_events"."new_owner_id" IS '신규 소유 구성원 ID (members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_ownership_events"."actor_member_id" IS '소유자 이전을 수행한 구성원 ID (members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_ownership_events"."invitation_id" IS '소유자 이전의 근거가 된 초대 ID (invitations.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_ownership_events"."created_at" IS '소유자 이전 시각';--> statement-breakpoint

-- 11. operations
COMMENT ON TABLE "app"."operations" IS '금융 작업 단위(멱등성 보장·결과 재조회·역작업 추적)';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."id" IS '작업 고유 ID (UUID)';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."ledger_id" IS '소속 가계부 ID (ledgers.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."actor_member_id" IS '작업을 요청한 구성원 ID (members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."operation_type" IS '작업 유형 식별자(초기 잔액 설정, 일괄 납부, 수입 입금, 이체 등)';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."idempotency_key" IS '클라이언트 요청 중복 방지용 멱등 키 (UUID)';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."request_hash" IS '동일 멱등 키의 요청 본문 일치 검증용 HMAC';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."request_hash_key_version" IS 'request_hash 계산에 사용한 키 버전';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."reversal_of_id" IS '되돌리기(역작업) 대상 원본 작업 ID (operations.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."result_cipher" IS '암호화된 작업 응답 캐시(멱등 재요청 시 재반환)';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."created_at" IS '작업 시작(멱등 키 확보) 시각';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."completed_at" IS '작업 완료 시각(NULL이면 처리 중)';--> statement-breakpoint
COMMENT ON COLUMN "app"."operations"."result_expires_at" IS '응답 캐시 만료 시각';--> statement-breakpoint

-- 12. asset_events
COMMENT ON TABLE "app"."asset_events" IS '자산 잔액·수량·평가액 변동 이력';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."id" IS '자산 변동 이력 고유 ID (UUID)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."ledger_id" IS '소속 가계부 ID (ledgers.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."asset_id" IS '변동 대상 자산 ID (assets.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."operation_id" IS '변동을 일으킨 금융 작업 ID (operations.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."kind" IS '변동 사유 유형(초기 잔액, 납부, 입금, 수동 조정, 이체 등)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."value_kind" IS '변동 값 종류 (balance: 잔액, quantity: 수량, manual_valuation: 수동 평가액)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."effect_role" IS '작업 내 자산 역할 (source: 출금·감소측, destination: 입금·증가측, single: 단일 자산)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."before_cipher" IS '암호화된 변동 전 값(최초 등록 시 NULL 가능)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."after_cipher" IS '암호화된 변동 후 값';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."delta_cipher" IS '암호화된 증감액(after - before)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."actor_member_id" IS '변동을 기록한 구성원 ID (members.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."reverses_id" IS '역처리(취소) 대상 원본 자산 이벤트 ID (asset_events.id)';--> statement-breakpoint
COMMENT ON COLUMN "app"."asset_events"."occurred_at" IS '자산 변동 발생 시각';
