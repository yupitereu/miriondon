# 카카오 로그인 개발 환경 설정

## 현재 상태

카카오 인가 코드 교환, 계정 암호화, Redis 서버 세션과 로그인 화면을 구현했다. 개발 환경에서 실제 카카오 로그인·KMS 연동 및 유효한 세션의 갱신을 확인했다. 운영 배포에는 별도 자격 증명, 환경 설정과 검증이 필요하다.

## 카카오디벨로퍼스

- 카카오 로그인 사용을 활성화하고 REST API 키와 클라이언트 시크릿을 서버에 설정한다. 키와 시크릿은 소스·로그·대화에 남기지 않는다.
- 로컬 서버 콜백 `http://localhost:8000/auth/kakao/callback`을 사용하는 REST API 키의 Redirect URI에 등록한다. 배포 환경에는 해당 서버의 HTTPS 콜백을 별도로 등록하고 환경변수를 일치시킨다.
- 닉네임·이메일 동의 항목은 실제 앱 권한에 따라 확인한다. 제공되지 않은 필드는 NULL로 저장한다.
- 공식 문서: [카카오 로그인 REST API](https://developers.kakao.com/docs/ko/kakaologin/rest-api), [카카오 로그인 설정](https://developers.kakao.com/docs/ko/kakaologin/prerequisite)

## Google Cloud KMS

- Google 계정 `miriondon.support@gmail.com`의 Cloud 프로젝트에서 Cloud KMS API와 서울 `asia-northeast3`의 개발용 소프트웨어 대칭키를 사용한다. 운영 환경은 별도 프로젝트·키·권한과 결제 설정을 확인한다.
- 이 키는 계정별로 생성된 데이터 키를 보호한다. 개인정보 자체는 데이터 키로 인증 암호화하고, KMS 키를 사용자별로 새로 만들지 않는다. 개발과 운영은 다른 KMS 키·권한을 사용한다.
- 로컬과 Vercel Preview는 Vercel OIDC 토큰을 Google Workload Identity Federation으로 교환해 개발 전용 서비스 계정을 가장한다. 로컬은 `apps/server`에서 Vercel CLI에 로그인하고 `vercel link`로 서버 프로젝트를 연결한다. Preview와 Production은 토큰 교환 시 현재 요청의 `x-vercel-oidc-token`만 사용한다. Google Cloud Provider는 `miriondon-server` 프로젝트의 `development`와 `preview` 환경만 허용하고 개발 KMS 키에만 접근한다. Vercel Production은 별도 요청 OIDC와 운영 전용 서비스 계정·KMS 키를 사용한다. 개발과 운영은 서로 다른 키와 권한을 사용한다. 운영자 개인 Google 계정의 장기 키를 서버 환경변수에 넣지 않는다.
- `GOOGLE_KMS_KEY_NAME`은 `projects/<프로젝트>/locations/asia-northeast3/keyRings/<키링>/cryptoKeys/<키>` 형식이다. KMS 키·권한을 잃으면 사용자 정보 복구가 불가능할 수 있으므로 복구·회전 절차를 운영 전 확정한다.
- 신규 계정 데이터 키의 복구용 사본은 별도 RSA 공개키로 감싸 DB에 저장한다. 복구용 개인키는 서버에 저장하지 않는다. 개인키의 분리 보관·백업과 비밀번호 관리, 복구 도구 및 실제 사본 복구 시험은 운영 절차로 준비한다.
- 공식 문서: [KMS 위치](https://docs.cloud.google.com/kms/docs/locations), [KMS 요금](https://cloud.google.com/kms/pricing), [Vercel과 Google Cloud OIDC](https://vercel.com/docs/oidc/gcp)

## 서버 환경변수

`apps/server/.env.local`에 다음 값을 설정한다. 로컬 Vercel OIDC를 사용할 때는 `apps/server`에서 `vercel login`과 `vercel link`를 연결하고 개발용 `GCP_*`, `GOOGLE_KMS_KEY_NAME`을 설정한다. `VERCEL_OIDC_TOKEN`은 `.env.local`에 고정 저장하지 않고, Google 자격 증명을 교환할 때 `@vercel/oidc`가 로컬 캐시에서 자동 발급·갱신(발급 후 45분 경과 시 재발급)하도록 둔다. 동시 요청은 진행 중인 갱신을 공유한다. 갱신에 실패하면 Vercel CLI 로그인(`vercel whoami`)과 프로젝트 연결(`.vercel/project.json`) 상태를 확인한다. 실제 비밀값은 버전 관리에 포함하거나 채팅으로 공유하지 않는다.

| 변수                                                 | 용도                                                                                   |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `KAKAO_REST_API_KEY`                                 | 카카오 REST API 키                                                                     |
| `KAKAO_CLIENT_SECRET`                                | 해당 REST API 키의 클라이언트 시크릿                                                   |
| `KAKAO_REDIRECT_URI`                                 | 카카오에 등록한 서버 콜백 URI                                                          |
| `CLIENT_ORIGIN`                                      | 성공·실패 이동 및 로그아웃 Origin 검사에 사용하는 정확한 클라이언트 Origin             |
| `CORS_ALLOW_ORIGINS`                                 | `CLIENT_ORIGIN`을 포함하는 허용 Origin 목록                                            |
| `GOOGLE_KMS_KEY_NAME`                                | 계정 데이터 키를 감싸는 Cloud KMS 대칭키 리소스 이름                                   |
| `VERCEL_OIDC_TOKEN`                                  | 단기 OIDC 토큰. 로컬은 `.env.local`에 고정하지 않고 `@vercel/oidc`가 자동 발급·갱신하며, Vercel 배포에서는 요청 헤더를 사용 |
| `GOOGLE_APPLICATION_CREDENTIALS`                     | OIDC를 사용하지 않는 별도 로컬 ADC 설정에서만 쓰는 자격 증명 파일 경로                 |
| `GCP_PROJECT_ID`                                     | Workload Identity Federation이 구성된 Google Cloud 프로젝트 ID                         |
| `GCP_PROJECT_NUMBER`                                 | 해당 Google Cloud 프로젝트 번호                                                        |
| `GCP_SERVICE_ACCOUNT_EMAIL`                          | KMS 전용 서비스 계정 이메일                                                            |
| `GCP_WORKLOAD_IDENTITY_POOL_ID`                      | 환경별 Workload Identity Pool ID. 로컬·Preview는 `vercel-preview`                      |
| `GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID`             | Vercel OIDC Provider ID. 로컬은 `vercel-development`                                   |
| `RECOVERY_PUBLIC_KEY_BASE64`                         | 복구 사본을 감싸는 RSA 공개키의 SPKI DER base64 값                                     |
| `RECOVERY_PUBLIC_KEY_SHA256`                         | 공개키 SPKI DER의 SHA-256 지문. 신규 계정 생성 시 공개키와 일치하는지 검증             |
| `SESSION_HMAC_KEY`                                   | 세션 ID용 독립 난수 HMAC 키                                                            |
| `USER_REF_HMAC_KEY`                                  | 사용자 참조용 독립 난수 HMAC 키                                                        |
| `KAKAO_LOOKUP_HMAC_KEY`                              | 카카오 회원번호 동등 검색용 독립 난수 HMAC 키                                          |
| `DATABASE_URL`                                       | 서버 전용 PostgreSQL 연결                                                              |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | 세션·일회용 인증 상태용 Redis                                                          |

HMAC 키는 각각 서로 다른 32바이트의 base64 문자열이다. 변경·유실 시 기존 계정 검색이나 세션 검증에 영향을 주므로 환경별로 안전하게 보관하고, 임의로 재생성하기 전에 회전·복구 절차를 준비한다.

## 데이터베이스 마이그레이션

- `apps/server/drizzle/0000_auth_baseline.sql`은 계정 테이블의 Drizzle 기준점이며 개발 DB의 Drizzle 마이그레이션 이력에 등록되어 있다. 적용된 마이그레이션은 다시 실행하지 않는다.
- 신규 환경에서는 기준점 SQL의 `anon`, `authenticated` 역할과 스키마 접근 권한을 확인한 뒤 적용한다. Drizzle 스키마 변경 시 `pnpm --filter miriondon-server db:generate`로 생성 결과를 검토한다.
- `apps/server/drizzle/0001_account_recovery.sql`은 계정 키의 복구 사본과 공개키 지문 컬럼을 추가하며 개발 DB의 Drizzle 마이그레이션 이력에 등록되어 있다.

## 세션과 클라이언트 처리

- 공개로 지정한 경로를 제외한 API는 서버의 `SessionGuard`가 Redis 세션과 DB의 계정 상태·인증 버전을 확인한다. 인증 시 Redis 세션 TTL과 브라우저의 세션 쿠키를 7일로 갱신하며, 발급 후 절대 만료는 없다.
- 클라이언트 공통 API의 인증 필요 요청이 401을 받으면 안내 후 `POST /auth/clear-invalid-session`으로 현재 세션을 재확인한다. 유효하지 않으면 해당 세션·키 캐시·쿠키를 정리하고 `/auth`로 이동하며, 이미 유효하면 정리하지 않고 현재 화면을 새로고침한다. 5xx와 네트워크 오류는 별도 안내하고 세션을 임의로 지우지 않는다.
- 쿠키 정리 응답과 다른 탭의 새 로그인 응답이 경합하면 새 쿠키가 지워질 수 있으며, 이때는 다시 로그인한다. 로그인 화면은 `GET /auth/me`의 401을 비로그인 상태로 처리하고, 성공 시 현재 `/onboarding`으로 이동한다. 가계부 상태별 이동은 가계부 기능 구현 시 연결한다.
- `key_cache`는 발급 후 8시간 제한이 없는 브라우저 세션 쿠키다. 기존 유효 쿠키는 `/auth/me` 응답에서 세션 쿠키로 다시 설정된다. 쿠키가 사라지면 로그인 세션 확인 후 재발급하고 필요한 데이터 키는 KMS에서 다시 연다. 브라우저의 세션 복원에 따라 종료 후에도 쿠키가 남을 수 있다.

## 확인해야 할 사항

- 개발 환경에서 카카오 가입·재로그인·로그아웃을 실제 계정으로 확인한다. 전용 테스트 DB에서 계정 동시 생성과 DB 제약을 검증한다.
- 배포 검증 시 로그인 직후와 1시간 이상 경과 후 데이터 키 캐시가 만료된 세션으로 지출 내역을 조회한다. 실제 KMS 복호화 호출과 조회 성공을 함께 확인한다.
- KMS 인증·일시 장애는 HTTP 503 `KMS_UNAVAILABLE`로 응답한다. `kms_request_failed` 로그에서 `OIDC_HEADER_MISSING`은 배포 요청 헤더, `OIDC_LOCAL_REFRESH_FAILED`는 로컬 CLI 인증, `invalid_grant`는 Google 토큰 교환을 점검한다. 토큰·키·원본 오류 본문은 기록하지 않는다.
- 카카오 회원번호의 정밀도, 동의 항목 미제공, state 만료·재사용, 세션 만료·무효화, KMS·Redis 장애와 로그의 민감정보 제외를 확인한다.
- 클라이언트와 서버가 서로 다른 사이트이면 브라우저의 서드파티 쿠키 제한으로 세션이 차단될 수 있다. 실제 Preview 도메인과 브라우저에서 확인하고 필요한 경우 같은 사이트의 사용자 지정 도메인이나 프록시를 구성한다.
- 인증 콜백 URL의 인가 코드가 플랫폼 접근 로그에 남지 않도록 프록시·호스팅 로그 설정을 확인한다.
- 초대·가계부 생성, 약관·개인정보 처리방침의 실제 게시와 동의 기록, 회원 탈퇴·운영 배포는 별도 작업이다. 동의 화면 링크와 사용자 흐름은 실제 페이지가 준비된 뒤 연결을 검증한다.
