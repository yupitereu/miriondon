# 인프라 구성계획

기준: 개발 환경 및 공개 가입 무료 알파 준비

## 1. 구성과 진행 상태

| 영역                   | 구성·방향                                      | 현재 상태                                                                                            |
| ---------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 클라이언트             | Vercel `miriondon-client`                      | Production `miriondon.vercel.app`, Preview `dev-miriondon.vercel.app` 연결·배포 완료                 |
| 서버                   | Vercel `miriondon-server`                      | Production `miriondon-api.vercel.app`, Preview `dev-miriondon-api.vercel.app` 연결·배포 완료         |
| 브라우저 쿠키 전송     | Axios credentials 및 API CORS                  | Axios(withCredentials)·CORS 및 `session`·`key_cache` httpOnly 쿠키 발급 구현 완료                    |
| 디자인 시안            | Vercel `miriondon-design`                      | Production `miriondon-design.vercel.app`, Preview `dev-miriondon-design.vercel.app` 연결·배포 완료   |
| 개발 데이터베이스      | Supabase `miriondon-dev`, 서울 리전 PostgreSQL | 프로젝트 정상. Vercel 서버 Preview에 `DATABASE_URL` 등록 확인. 실제 연결 및 스키마 검증 필요         |
| 기존 Supabase 연동     | Vercel의 이전 Supabase 연동                    | Vercel 연동 삭제 확인. 개발 DB는 별도 Supabase 프로젝트로 관리                                       |
| Redis                  | 독립 Upstash `miriondon-dev`                   | 데이터베이스 생성. Vercel 서버 Preview에 REST URL·토큰 변수 등록 확인. 실제 연결 검증 필요           |
| 기존 Redis 연동        | Vercel의 기존 Upstash 연동 및 `KV_*` 변수      | 서버 연결·연동 변수 제거 및 기존 Upstash 설치 삭제 완료                                              |
| 인증·권한              | 카카오 로그인, 세션 인증, 가계부 멤버 권한     | 카카오 OAuth 로그인, Redis 세션·전역 `SessionGuard` 구현 완료(가계부 멤버 권한·초대 수락 API 미구현) |
| DB 스키마·마이그레이션 | Drizzle ORM + `drizzle-kit` SQL 마이그레이션   | [스키마 정의서](database-schema.html), Drizzle 스키마 및 인증 마이그레이션(`0000`·`0001`) 생성 완료  |
| AI API                 | OpenAI API, 서버 측 호출                       | 개발 프로젝트와 로컬·Vercel Preview 키 등록, 로컬 API 호출 확인. Preview 호출과 기능 연동 미완료     |
| 파일 저장소            | 현재 영구 저장 대상 없음                       | 별도 구성 보류. 카드 상품 공통 이미지 저장하지 않음                                                  |
| 운영 환경              | 개발 환경과 분리된 운영 설정 및 데이터         | 미구성·미검증. 공개 서비스 전 구성과 검증 필요                                                       |

환경 변수의 존재는 확인했으나 값의 정확성과 연결 성공을 보장하지 않는다. 비밀값은 문서·로그·저장소에 기록하지 않는다.

모든 Vercel 프로젝트의 Production 브랜치는 `deploy/prd`로 지정했고, Ignore Build Step에서 `deploy/dev`와 `deploy/prd`만 배포 허용함. 나머지 브랜치 푸시는 배포를 건너뜀.

## 2. 배포 구성

### Vercel 프로젝트와 도메인

| 앱         | Vercel 프로젝트    | Production                    | Preview                           |
| ---------- | ------------------ | ----------------------------- | --------------------------------- |
| 클라이언트 | `miriondon-client` | `miriondon.vercel.app`        | `dev-miriondon.vercel.app`        |
| API 서버   | `miriondon-server` | `miriondon-api.vercel.app`    | `dev-miriondon-api.vercel.app`    |
| 디자인앱   | `miriondon-design` | `miriondon-design.vercel.app` | `dev-miriondon-design.vercel.app` |

- 세 프로젝트의 Production Branch는 `deploy/prd`로 지정함. `deploy/prd` 푸시는 Production 배포, `deploy/dev` 푸시는 Preview 배포 대상으로 사용함.
- Ignore Build Step에서 `deploy/dev`, `deploy/prd`만 빌드 대상으로 허용함. 다른 브랜치 푸시는 배포를 건너뜀.
- 현재 기록된 Ignore Build Step 조건은 브랜치 기준임. 앱별 변경 경로를 기준으로 빌드를 건너뛰는 설정은 확인되지 않음.

### 배포 브랜치와 스크립트

- `main`: 운영 배포에 반영할 기준 브랜치임. Vercel Production Branch로 직접 지정하지 않음.
- `deploy/dev`: 개발 Preview 배포 브랜치임. `pnpm deploy:dev` 실행 시 현재 작업 브랜치의 `HEAD` 커밋으로 원격 브랜치를 갱신함.
- `deploy/prd`: 운영 Production 배포 브랜치임. `pnpm deploy:prd` 실행 시 `origin/main`을 가져온 뒤 그 커밋으로 원격 브랜치를 갱신함.
- 두 명령은 [`scripts/deploy.sh`](../scripts/deploy.sh)를 실행하며, `--force-with-lease`로 대상 브랜치 포인터를 갱신함. 작업 트리 변경분은 포함되지 않으며 커밋된 `HEAD`만 배포 대상임.
- 스크립트는 루트 [package.json](../package.json)에 `deploy:dev`, `deploy:prd`로 등록되어 있음.

## 3. 진행 순서

1. **기존 배포 보안 점검 — 조치 완료**
   - 서버 Preview의 Vercel 인증은 해제되어 있다.
   - Production `ERR_REQUIRE_ESM`은 Vercel 문서의 `NODE_OPTIONS=--experimental-require-module` 설정으로 해결했다. Production 배포의 현재 응답은 별도 재검증 필요.
   - 전역 `SessionGuard`를 적용해 `@Public()` 외 모든 API의 미인증 요청을 `401`/`403`으로 차단한다.
2. **기존 Redis 연동 정리 — 완료**
   - 기존 Vercel Upstash 설치 및 서버 프로젝트 연결과 연동 환경 변수 5개를 제거했다.
   - 새 Redis의 Preview URL·토큰 변수는 유지되어 있다. 실제 연결은 Preview 검증 단계에서 확인한다.
3. **클라이언트·서버 Preview 연결 및 CORS 검증 — 완료**
   - 클라이언트 API 주소를 Production·`deploy/dev` Preview별로 설정하고 Axios 쿠키 전송(`withCredentials: true`)을 활성화했다. 서버 CORS는 credentials를 허용하며 새 클라이언트 Production·Preview 도메인을 오리진으로 제한한다. 로컬 클라이언트 오리진도 허용한다.
   - Vercel Preview 인증 해제 후 서버 루트 `200`, 사용자·보안 API `503` 응답을 확인했다. `503`은 인증 미구현 차단 동작임.
   - 클라이언트 Preview 오리진의 CORS preflight와 API 응답을 확인했다. 허용된 오리진과 `Access-Control-Allow-Credentials: true`가 반환됨.
   - Production에서 사용자 목록과 보안 조회의 무인증 요청이 `503`으로 차단되는 것을 확인했다. 나머지 보호 API와 전체 인증 흐름은 인증 구현 시 검증한다.
4. **Preview DB·Redis 연결 검증 — 대기**
   - Supabase·Redis 실제 연결은 아직 검증되지 않았다. 현재 공개 라우트에는 연결 상태 확인용 health endpoint가 없어 HTTP 응답만으로 DB·Redis 연결을 판정할 수 없다. 안전한 검증 경로를 정한 뒤 확인한다.
5. **DB 스키마·마이그레이션 — Drizzle ORM + `drizzle-kit` 구현 진행 중**
   - [스키마 정의서](database-schema.html) 및 Drizzle 스키마(`users`, `user_keys`)와 SQL 마이그레이션(`0000_auth_baseline.sql`, `0001_account_recovery.sql`)을 생성했다.
   - 개발·운영 환경의 마이그레이션 적용, 백업·복구 및 전용 테스트 DB 구성을 관리하며, 제품 코드에 임의의 런타임 DDL을 추가하지 않는다.
6. **인증·권한 구현 — 진행 중 (로그인·세션 완료, 가계부 권한 미구현)**
   - 카카오 OAuth 로그인(`/auth/kakao/start`, `callback`), Redis 세션(`session`)·`key_cache` 쿠키(`HttpOnly`, `Secure`, `SameSite=None`/`Lax`), 전역 `SessionGuard` 및 단위·E2E 테스트를 구현했다.
   - 현재 `vercel.app` 앱·API 조합의 서드파티 쿠키 제한을 고려해 실서비스 오픈 전 동일 사이트 커스텀 도메인 또는 프록시 적용을 검토한다.
   - 초대 수락 및 가계부 멤버 권한 API는 가계부 도메인 구현과 함께 추가한다.
7. **OpenAI API 연동 준비 — 진행 중**
   - 개발 프로젝트 `miriondon-dev`를 생성하고 결제 정보를 등록했다. 운영 프로젝트는 미구성이다.
   - 개발용 서버 API 키를 로컬과 Vercel Preview에 등록하고 합성 입력으로 로컬 API 호출을 확인했다. Vercel 환경 변수는 새 배포부터 적용되며 Preview 호출은 별도 검증한다. 키는 클라이언트·Git·로그에 노출하지 않는다.
   - 지출·수입 자료의 이미지·PDF·텍스트 초안 및 카드 파일 구조 해석에 필요한 모델과 호출 방식, 오류·시간 초과·사용자 확인 흐름을 정한다. 합성 데모에는 실제 API를 연결하지 않는다.
   - API 비용·요청 한도·월별 사용량 알림과 한도 적용 가능 여부를 확인하고, 실제 금융 데이터 전송 전 마스킹·동의·보관 정책을 확정한다. [OpenAI 프로젝트 관리](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform)
   - OpenAI의 API 응답·파일·남용 모니터링 보관 기간은 API와 설정에 따라 다르다. Zero Data Retention의 적용 가능 여부를 확인하고, 실제 구성과 개인정보 처리방침이 일치하는지 검토한다. [OpenAI 데이터 관리](https://developers.openai.com/api/docs/guides/your-data)
8. **공개 서비스 준비 — 미완료**
   - 운영 환경 분리, 배포·복구, 모니터링 및 백업 방식을 정하고 검증한다.
   - 금융 데이터 암호화와 키 관리는 [암호화 정책](encryption-policy.md)에 따라 Google Cloud KMS 봉투 암호화 및 `DataKeyCacheService`(Redis)를 구현했다(운영 환경 키 분리 및 모니터링은 미구성).
   - 개인정보 처리, 원본 파일의 일시 처리·폐기 및 외부 서비스 사용은 [개인정보 처리방침](../legal/privacy-policy.md)과 기능명세를 기준으로 검토한다.

## 4. 현재 우선순위

- 1순위: Preview 서버의 Supabase·Redis 실제 연결 검증 및 `0000`·`0001` 마이그레이션 적용 확인.
- 2순위: 가계부 생성·초기 설정(`/onboarding/*`) API 및 가계부 멤버 권한·도메인 스키마 구현.
- 이후: OpenAI API 기능 연동, 동일 사이트 커스텀 도메인(쿠키 정책) 및 운영 환경 분리 구성.

## P0 정기 작업 계획

[환경별 등록 SQL과 운영 절차](../../apps/server/scripts/cron/README.md)

- Supabase `pg_cron`으로 실행 시점을 관리하고, 월 생성·시세 수집·영구 삭제는 인증된 서버 작업 API를 호출해 기존 서버 도메인 로직을 사용한다. HTTP 호출은 `pg_net`을 사용한다. 작업 API 비밀정보는 SQL에 평문으로 두지 않고 Supabase Vault 등 비밀 저장소로 관리하며, `pg_net` 요청 대기열·이력의 접근 권한과 보존을 점검한다. `pg_net`은 베타이므로 개발 환경에서 호출·실패·재시도를 검증한 뒤 운영에 적용한다.
- 공통 시세 수집 크론은 PRD Supabase 프로젝트에만 등록한다. 매일 12:00 KST에 인증된 중앙 수집 API를 한 번 호출해 환율 API 조회와 금 시세 AI 검색을 각각 한 번 수행하고, 검증한 일일 스냅샷을 PRD에 저장하고 DEV·LOC의 인증된 수신 API로 전달한다. 각 환경은 자기 DB에 일자별로 한 번만 저장한다. LOC는 시세 수신 전용 서버를 따로 배포할 수 있다. 전달 실패는 실패한 환경만 재시도할 수 있도록 스냅샷과 환경별 반영 상태를 저장하며, 환율·AI 검색을 다시 호출하지 않는다. 중앙 작업은 환경별 DB 접속정보를 직접 보유하지 않는다.
- 월별 장부 생성과 삭제 유예 장부의 영구 삭제는 각 환경의 Supabase `pg_cron`에서 해당 환경 서버 API를 호출한다. 이 작업들은 환경별 장부 데이터에 적용하며 공통 시세 수집처럼 여러 DB로 배포하지 않는다.
- 월별 장부는 초기 설정 완료 시 당월을 생성하고, 이후 매월 말일 23:50부터 다음 달 1일 00:10까지(KST) 다음 달 장부를 만든다. 실행 창에는 5분 간격으로 작업 API를 호출하고 서버가 실제 월 경계와 KST 대상 월을 판정한다. 서버는 기존 `LedgerMonthsService`를 사용하며 가계부·대상 월 단위로 중복 실행을 막는다. 실패하면 창 안의 다음 호출에서 안전하게 재시도한다. 창 종료 후 자동 일일 누락 복구는 하지 않는다. 접속·조회 때 장부를 만들지 않는다.
- 크론 표현식은 UTC로 등록하되 실행 시점과 업무 날짜·대상 월 계산은 KST(`Asia/Seoul`) 기준으로 한다. UTC 14:50~15:10은 KST 월말 23:50~다음 달 00:10이다. DB의 시각은 `timestamptz`, API 시각은 UTC ISO 8601(`Z`)로 주고받고 서버·클라이언트는 각자 필요한 시점에 KST로 변환한다. 거래일·장부 기준월처럼 시각이 없는 달력 날짜는 `date`로 유지한다.
- 월 생성 중 여부는 가계부와 대상 월 단위로 관리한다. 해당 가계부의 생성 작업이 실제 시작된 때부터 끝날 때까지만 관련 쓰기를 제한하고 다른 가계부·조회는 계속 허용한다. 작업을 기다리거나 재시도하기 전에는 제한하지 않는다. 성공한 가계부는 즉시 갱신하고 실패·중단 시 잠금을 해제한다. 중단된 잠금은 만료 후 회수한다.
- 삭제 유예 가계부의 영구 삭제는 매시간 실행한다. `ledgers.deleted_at`부터 30일이 온전히 지난 건만 대상으로 하며, 소유자 탈퇴로 복구 권한이 사라져도 기한을 앞당기지 않는다. 삭제 직전에 삭제 요청 시각·복구 여부·만료 시각을 다시 확인하고, 삭제 요청이 바뀌었거나 복구된 가계부는 제외한다.
- 영구 삭제는 [가계부 삭제와 백업 정책](data-retention-policy.md#2-가계부-삭제와-백업)에 따라 독립 저장소의 사건 순서와 상태를 확인한 뒤 운영 DB 종속 데이터·캐시·가계부별 데이터 키를 정리한다. 공유 KMS 상위 키와 다른 가계부는 보존한다. 단계별 재실행이 가능해야 하며, 독립 저장소 기록과 백업 복원 시 재적용 절차를 검증한 뒤 운영에서 활성화한다.
- 자동 작업 이력은 Supabase Cron 실행 이력과 서버 로그로 확인한다. 별도 범용 실행 로그 시스템은 MVP 범위에 두지 않는다. 삭제·복구 사건 기록은 삭제 정책에 따라 별도로 보존한다.

## 공통 환율·금 시세 수집

- MVP에서는 Google 검색 기반 AI 웹 검색으로 [KB국민은행 골드 가격조회](https://obank.kbstar.com/quics?page=C023489)의 순금 24K `기준가격(원/gram)`을 매일 조회해 참고 시세로 저장한다. KB 골드뱅킹의 기준가격을 사용하며 고객 매입·매도 가격과 혼동하지 않는다. 검색 결과에 표시된 가격만 복사하지 않고 원문 페이지의 가격·단위·가격 기준·고시 시각을 확인한다. 원문 URL과 조회 시각을 함께 기록하며, 해당 페이지에서 기준을 확인할 수 없으면 다른 출처로 자동 전환하지 않는다.
- AI는 검색과 값 추출만 하며 환산·자산 평가는 서버 코드로 계산한다. 출처나 단위가 불명확하거나 기존 값과 큰 차이가 나면 새 값을 반영하지 않고 마지막 성공값 또는 미확인 상태를 유지한다. 화면에는 출처·확인 시각과 참고용 평가액임을 표시한다. AI 검색 결과에 원문 링크가 없으면 저장하지 않는다.
- Google 검색은 데이터 이용 권한을 만들어 주지 않는다. 이용 조건에 상업적 사용이나 재사용을 명시적으로 금지한 API·페이지는 검색을 거쳐서도 사용하지 않는다. 정식 시세 계약이나 별도 데이터 구매는 MVP의 선행 조건으로 두지 않는다.
- 금 시세 AI 호출은 서버에서 하루 한 번 수행하고 사용자·가계부 식별자와 개인 보유량을 검색 요청에 포함하지 않는다. Gemini Google 검색 모델은 서버 환경변수로 지정한다. URL·일자·시각·가격을 JSON으로 받아 KB 원문과 대조한다. 각 외부 조회는 15초로 제한하며 같은 날 중복 수집하지 않는다. 동일 단위 직전 시세 대비 20% 초과 변동은 보류한다.
- 환율은 [한국수출입은행 현재환율 API](https://www.koreaexim.go.kr/ir/HPHKIR020M01?apino=2&viewtype=C&searchselect=&searchword=)를 사용한다. 신규 요청 주소 `https://oapi.koreaexim.go.kr/site/program/financial/exchangeJSON`에 `data=AP01`로 조회하고 `deal_bas_r`(매매기준율)을 원화 기준 통화별 단가로 사용한다. 원본 고시 단위를 저장하고 자산 조회 시 100단위 가격을 1통화 단위로 정규화한다. 인증키는 서버 비밀 저장소에만 보관하고 클라이언트·저장소·로그에 노출하지 않는다. 일일 호출 한도는 1,000회이며 영업일 오전 11시 전후 갱신된다. 비영업일이나 당일 고시 전 응답이 없으면 날짜가 확인된 마지막 성공값을 유지하고, 새 값으로 가장하지 않는다. [공공데이터포털 이용 조건](https://www.data.go.kr/data/3068846/openapi.do)
- 수출입은행 응답에 포함되지 않는 통화는 다른 통화 코드로 임의 대체하지 않는다. 예를 들어 CNH를 CNY와 같은 값으로 간주하지 않는다. 지원 자산 통화 중 API가 제공하지 않는 통화는 공통 시세를 적용하지 않고 미확인 또는 직접 입력 평가액으로 처리한다.
- KRX Open API와 금융위원회 금 시세 API는 각각 비상업적 이용·제3자 제공 제한 및 공공누리 제4유형의 상업적 이용·변경 제한이 있으므로 MVP 검색 대상으로 사용하지 않는다. [KRX 이용 약관](https://openapi.krx.co.kr/contents/OPP/INFO/OPPINFO002.jsp), [금융위원회 금 시세 API 이용 조건](https://www.data.go.kr/data/15094805/openapi.do)
- AI 검색 결과가 모호하거나 실패하면 수동 평가액 입력을 허용하고, 기존에 저장한 참고 시세를 임의로 새 값으로 대체하지 않는다. 금값은 거래가나 공식 감정가가 아닌 참고용 평가액으로 취급한다.
- 공통 시세 가격은 평문으로 저장하고 개인 보유량·평가액은 암호화한다. 환율의 원본 통화 단위를 보존하고 금은 원/그램으로 변환한다(1돈 = 3.75그램). 실제 매매가·수수료·세금과 다를 수 있는 참고 평가액으로 표시한다.

## 데이터베이스 접근 경계

- 서버 전용 테이블은 비노출 `app` 스키마에 두고 Supabase Data API 비활성화 및 `anon`·`authenticated` 권한 회수를 첫 마이그레이션과 배포 점검에 포함한다. 실제 프로젝트 설정은 배포 전 확인한다.
- 서버리스 환경에서는 Supabase 트랜잭션 풀러 연결과 연결 수 제한을 사용 환경에서 검증한다. 트랜잭션 내 잠금과 원자성을 확인하고 세션 상태 유지에 의존하지 않는다.

## 브라우저 스크립트 보안

- 클라이언트는 요청마다 새 nonce를 생성해 CSP 응답과 Next.js 렌더링에 함께 적용한다. 운영 환경에서 nonce가 없는 인라인 스크립트와 임의 외부 스크립트, `eval`, 플러그인 객체, 외부 프레임 삽입을 제한한다. 개발 환경에서만 디버깅에 필요한 `unsafe-eval`을 허용한다.
- 이미지에는 동일 출처와 프로필 미리보기에 필요한 `data:`·`blob:`만 허용하고, API 연결에는 `NEXT_PUBLIC_API_SERVER_URL`의 출처를 허용한다. 현재 UI의 인라인 스타일 때문에 스타일은 `unsafe-inline`을 허용한다.
- nonce 정책을 위해 클라이언트 페이지는 요청마다 렌더링되며 정적 HTML과 CDN 캐시를 사용하지 않는다. 배포 환경에서 API 출처와 응답 헤더, 로그인·화면 이동 및 주요 기능을 검증한다.
- CSP는 추가 방어 계층이다. 사용자 입력은 출력 위치에 맞게 처리하고 신뢰하지 않는 HTML을 직접 삽입하지 않는다. 외부 URL은 허용할 스킴과 목적지를 별도로 검증한다.
- 클라이언트와 API는 MIME 스니핑·프레임 삽입을 차단하고 카메라·마이크·위치·결제·USB 등의 브라우저 권한을 제한한다. 해당 기능을 도입할 때 필요한 권한만 다시 열고 검증한다. 운영 환경에서는 각 호스트에 1년 HSTS를 적용하며 하위 도메인 확대와 preload는 적용하지 않는다.
- 클라이언트 운영 빌드는 브라우저 소스맵을 공개하지 않는다. API는 Helmet 보안 헤더를 적용하며, 개발·프리뷰의 Swagger에는 화면 실행에 필요한 별도 CSP를 사용하고 일반 API에는 더 제한적인 CSP를 적용한다.

- 삭제·복구 사건 저장소는 운영 DB와 백업 복원 경로에서 독립된 내구성 저장소로 구성한다. 제공처·보존 기간·비용은 미확정이며, 미확정 사건의 판정이 불가능할 때 복원 서비스 재개를 차단한다.
