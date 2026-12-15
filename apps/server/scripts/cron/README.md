# 정기 작업 등록

## 서버와 DB

- 각 업무 DB에 Drizzle 마이그레이션 `0050_daily_price_snapshot`까지 적용한다. 운영·개발·로컬에 같은 DB URL을 쓰지 않는다.
- 환경별 서버의 `JOB_SECRET`과 해당 Supabase Vault의 `jobs_secret`을 일치시킨다. Vault의 `jobs_origin`은 경로와 끝 슬래시가 없는 HTTPS 서버 주소다. 작업별 Bearer 비밀값은 각각 독립적인 난수 32바이트 이상을 사용한다. 두 Vault 이름이 모두 있어야 월 생성 Cron이 등록된다.
- 각 서버의 배포 보호 설정에서 Supabase 호출이 애플리케이션까지 도달하는지 확인한다. 인증되지 않은 작업 요청은 401로 거부한다. 인증값, 대기열의 요청 헤더와 환율 요청 URL을 로그로 내보내지 않는다.
- 각 프로젝트의 SQL Editor에서 [jobs.sql](jobs.sql)을 실행한다. Cron 시간대는 UTC를 사용한다. DB 역할의 Vault 읽기 권한과 net.http_request_queue 접근 권한을 제한한다. 등록 SQL은 동일한 이름으로 재실행할 수 있다.
- 매월 말일 23시 50분부터 1일 0시 10분까지 KST 5분 간격으로 활성 가계부 중 장부가 있고 대상 월이 없는 건을 처리한다. KMS 권한이 필요하다. 창 종료 후에는 `POST /internal/jobs/months/replay`에 현재 KST 월을 담은 `{"month":"YYYY-MM"}`과 작업 인증 헤더를 보낸다.

## 시세

- PRD에만 `PRICE_COLLECT_SECRET`과 같은 값의 Vault `price_collect_secret`을 등록한다. PRD 서버에 `KOREAEXIM_API_KEY`, 기존 `OPENAI_API_KEY`, Google Search를 지원하는 OpenAI Responses 모델용 `OPENAI_GOLD_SEARCH_MODEL`을 설정한다. 기본 모델은 `gpt-6-luna`다. KB 원문 접근과 이용 조건을 확인한다.
- PRD에 `PRICE_DEV_URL`, `PRICE_LOC_URL`을 각각 해당 서버의 `https://<host>/internal/jobs/prices/receive`로 지정한다. `PRICE_DEV_SECRET`, `PRICE_LOC_SECRET`은 각 수신 환경의 `PRICE_RECEIVE_SECRET`과 일치시킨다.
- LOC에 상시 서버가 없으면 같은 서버 코드를 별도 Vercel 프로젝트에 `PRICE_RECEIVER_ONLY=true`로 배포한다. LOC의 `DATABASE_URL`과 `PRICE_RECEIVE_SECRET`만 추가한다. 이 모드에서는 월 생성과 삭제 작업을 받을 수 없다. 해당 작업까지 실행하려면 LOC 전용 전체 서버를 배포하고 그 주소를 Vault에 등록한다. PRD에서 localhost로 직접 전송할 수 없다.
- 정오 KST에 수집하며, 12시 15분부터 23시 45분까지 매시 15·45분에 미전달 환경만 다시 처리한다. 원본 통화 단위를 보존하고 자산 조회에서 100단위를 한 번만 환산한다. 일환율의 기준 시각은 고시일의 KST 자정으로 기록한다. 금은 고시 시각을 사용한다. 기존 동일 단위 대비 20% 초과 변동은 반영을 보류한다.
- `app.price_snapshots`의 PRD 행에서 payload와 dev_at, loc_at을 확인한다. 빈 배열은 유효한 새 값이 없는 날이다. payload가 NULL이면 수집 중이거나 비정상 종료된 상태다. 자동 중복 호출을 막기 위해 같은 날 다시 수집하지 않는다. 운영자가 원본 호출 여부와 트랜잭션 종료를 조사한다. 수신 환경은 같은 날짜의 동일한 결과만 재수신한다.

## 삭제 사건과 영구 삭제

- 서울 리전의 독립 Supabase 프로젝트 `miriondon-bak`에 [journal.sql](journal.sql)을 한 번 적용한다. 이 프로젝트는 현재 PRD·DEV·LOC 삭제 사건을 보관하며, 이후 PRD DB 백업 저장소로도 사용할 계획이다. 각 서버에는 공통 `DELETION_JOURNAL_URL`과 서버 전용 service_role JWT인 `DELETION_JOURNAL_KEY`, 환경별 `DELETION_JOURNAL_TARGET`(`prd`, `dev`, `loc`)을 설정한다. 저널은 환경별로 사건 순서를 분리한다. 각 업무 DB에서 연결을 검증한 뒤 `deletion_journal_ready`를 등록하고 SQL을 다시 실행해 삭제 사건 Cron을 추가한다. 업무 DB와 독립 저장소를 동시에 과거 상태로 복원하지 않는다.
- 사건 저장소 설정 전의 기존 삭제 요청은 자동 영구 삭제하지 않는다. 설정 후에는 가계부 삭제 요청, 탈퇴와 복구 권한 해제, 영구 삭제 시 독립 저장소의 pending과 업무 DB의 deletion_outbox를 같은 ID로 연결한다. 삭제 사건 재처리는 매시간 20분에 수행하고, 30일 경과 가계부의 영구 삭제 검사는 매일 01:00 KST에 수행한다. 독립 저장소에만 pending이 있으면 DB 롤백을 확인한 경우에만 운영자가 aborted 처리한다. 기존 미전달 기록과 복구 사건은 운영 전 대조한다.
- [복원 정책](../../../../docs/architecture/data-retention-policy.md)에 따른 독립 기록 대조와 격리 복원 검증 후에만 `LEDGER_PURGE_ENABLED=true`로 활성화한다. 30일 경과한 가계부의 요청 시각과 마지막 사건이 일치해야 커밋한다. 독립 저장소가 없으면 삭제 작업 API는 503을 반환한다.
- `jobs.sql`은 재실행 시 기존 작업을 먼저 제거하고 준비된 작업만 등록한다. Cron 실행 성공은 요청 등록만 의미한다. `cron.job_run_details`, `net._http_response`의 상태 코드·시간 초과, 서버 로그와 DB 반영 상태를 함께 확인한다. 401은 작업 비밀값, 503은 처리 실패·외부 의존성·미확정 사건을 점검한다.
