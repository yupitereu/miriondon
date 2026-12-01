# 인프라 구성계획

기준: 개발 환경 및 공개 가입 무료 알파 준비

## 1. 구성과 진행 상태

| 영역                   | 구성·방향                                      | 현재 상태                                                                                                 |
| ---------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 클라이언트             | Vercel `miriondon-client`                      | Production `miriondon.vercel.app`, Preview `dev-miriondon.vercel.app` 연결·배포 완료                       |
| 서버                   | Vercel `miriondon-server`                      | Production `miriondon-api.vercel.app`, Preview `dev-miriondon-api.vercel.app` 연결·배포 완료               |
| 디자인 시안            | Vercel `miriondon-design`                      | Production `miriondon-design.vercel.app`, Preview `dev-miriondon-design.vercel.app` 연결·배포 완료         |
| 개발 데이터베이스      | Supabase `miriondon-dev`, 서울 리전 PostgreSQL | 프로젝트 정상. Vercel 서버 Preview에 `DATABASE_URL` 등록 확인. 실제 연결 및 스키마 검증 필요              |
| 기존 Supabase 연동     | Vercel의 이전 Supabase 연동                    | Vercel 연동 삭제 확인. 개발 DB는 별도 Supabase 프로젝트로 관리                                            |
| Redis                  | 독립 Upstash `miriondon-dev`                   | 데이터베이스 생성. Vercel 서버 Preview에 REST URL·토큰 변수 등록 확인. 실제 연결 검증 필요                |
| 기존 Redis 연동        | Vercel의 기존 Upstash 연동 및 `KV_*` 변수      | 서버 연결·연동 변수 제거 및 기존 Upstash 설치 삭제 완료                                                   |
| 인증·권한              | 카카오 로그인, 세션 인증, 가계부 멤버 권한     | 로그인·세션 미구현. Production 사용자·보안 API의 미인증 요청 `503` 확인. Preview에는 Vercel 인증 적용    |
| DB 스키마·마이그레이션 | 관계형 스키마 및 버전 관리 방식                | [검토안](database-design-proposal.md) 작성. 방식·스키마 미확정, 마이그레이션 미적용                       |
| AI API                 | OpenAI API, 서버 측 호출                       | 개발 프로젝트와 로컬·Vercel Preview 키 등록, 로컬 API 호출 확인. Preview 호출과 기능 연동 미완료          |
| 파일 저장소            | 현재 영구 저장 대상 없음                       | 별도 구성 보류. 카드 상품 공통 이미지 저장하지 않음                                                       |
| 운영 환경              | 개발 환경과 분리된 운영 설정 및 데이터         | 미구성·미검증. 공개 서비스 전 구성과 검증 필요                                                            |

환경 변수의 존재는 확인했으나 값의 정확성과 연결 성공을 보장하지 않는다. 비밀값은 문서·로그·저장소에 기록하지 않는다.

모든 Vercel 프로젝트의 Production 브랜치는 `deploy/prd`로 지정했고, Ignore Build Step에서 `deploy/dev`와 `deploy/prd`만 배포 허용함. 나머지 브랜치 푸시는 배포를 건너뜀.

## 2. 진행 순서

1. **기존 배포 보안 점검 — 조치 완료, 인증 설계 잔여**
   - 서버 Preview에 Vercel 인증의 Standard Protection을 적용했다. 미인증 접근은 Vercel 로그인으로 리디렉션된다.
   - Production `ERR_REQUIRE_ESM`은 Vercel 문서의 `NODE_OPTIONS=--experimental-require-module` 설정으로 해결했다. `miriondon-api.vercel.app/`은 `200`, `/users`와 `/users/test/security`는 인증 미구현 차단 응답 `503`을 반환함을 확인했다.
   - 카카오 로그인과 세션은 아직 미구현이다. 사용자·보안 API의 임시 `503` 차단은 인증 구현 후 실제 세션 검사로 교체해야 한다.
2. **기존 Redis 연동 정리 — 완료**
   - 기존 Vercel Upstash 설치 및 서버 프로젝트 연결과 연동 환경 변수 5개를 제거했다.
   - 새 Redis의 Preview URL·토큰 변수는 유지되어 있다. 실제 연결은 Preview 검증 단계에서 확인한다.
3. **Preview 연결 검증 — 진행 중**
   - 클라이언트 API 주소를 Production·`deploy/dev` Preview별로 설정하고, 서버 CORS 허용 출처를 새 클라이언트 Production·Preview 도메인으로 갱신했다.
   - 서버 Preview에 Vercel 인증이 적용되어 미인증 브라우저 요청은 로그인으로 리디렉션된다. 인증된 Preview 브라우저 연결 검증이 필요하다.
   - 서버에서 Supabase와 새 Redis에 연결되는지 확인한다. 자격증명 값은 노출하지 않는다.
   - Production에서 사용자 목록과 보안 조회의 무인증 요청이 `503`으로 차단되는 것을 확인했다. 나머지 보호 API와 전체 인증 흐름은 인증 구현 시 검증한다.
4. **DB 스키마·마이그레이션 검토 — 제안 완료, 결정 대기**
   - [검토안](database-design-proposal.md)에 핵심 모델과 SQL 마이그레이션 방식, 미결정 사항을 정리했다.
   - 개발·운영 환경의 적용, 롤백, 배포 및 전용 테스트 DB 방식을 확정한다.
   - 결정 전 제품 코드에 임의의 런타임 DDL을 추가하지 않는다.
5. **인증·권한 구현 — 미완료**
   - 카카오 로그인, 세션 발급·만료·폐기, 초대 수락 및 가계부 멤버 권한을 설계한다.
   - 인증·권한 검증과 테스트를 구현한 뒤 임시 차단을 대체한다.
6. **OpenAI API 연동 준비 — 진행 중**
   - 개발 프로젝트 `miriondon-dev`를 생성하고 결제 정보를 등록했다. 운영 프로젝트는 미구성이다.
   - 개발용 서버 API 키를 로컬과 Vercel Preview에 등록하고 합성 입력으로 로컬 API 호출을 확인했다. Vercel 환경 변수는 새 배포부터 적용되며 Preview 호출은 별도 검증한다. 키는 클라이언트·Git·로그에 노출하지 않는다.
   - 지출·수입 자료의 이미지·PDF·텍스트 초안 및 카드 파일 구조 해석에 필요한 모델과 호출 방식, 오류·시간 초과·사용자 확인 흐름을 정한다. 합성 데모에는 실제 API를 연결하지 않는다.
   - API 비용·요청 한도·월별 사용량 알림과 한도 적용 가능 여부를 확인하고, 실제 금융 데이터 전송 전 마스킹·동의·보관 정책을 확정한다. [OpenAI 프로젝트 관리](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform)
   - OpenAI의 API 응답·파일·남용 모니터링 보관 기간은 API와 설정에 따라 다르다. Zero Data Retention의 적용 가능 여부를 확인하고, 실제 구성과 개인정보 처리방침이 일치하는지 검토한다. [OpenAI 데이터 관리](https://developers.openai.com/api/docs/guides/your-data)
7. **공개 서비스 준비 — 미완료**
   - 운영 환경 분리, 배포·복구, 모니터링 및 백업 방식을 정하고 검증한다.
   - 금융 데이터 암호화와 키 관리는 [암호화 정책](encryption-policy.md)에 맞춰 설계·구현한다. KMS 제공사와 실제 구성은 미확정이다.
   - 개인정보 처리, 원본 파일의 일시 처리·폐기 및 외부 서비스 사용은 [개인정보 처리방침](privacy-policy.md)과 기능명세를 기준으로 검토한다.

## 3. 현재 우선순위

- 1순위: Vercel 인증을 거친 Preview의 Supabase·Redis 실제 연결 검증.
- 2순위: DB 스키마·마이그레이션 방식 결정 및 인증·세션 설계.
- 이후 DB 스키마·마이그레이션 방식을 결정하고 인증·OpenAI API·운영 환경 구성을 진행한다.
