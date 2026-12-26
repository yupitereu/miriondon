# Server 규칙

`apps/server/**` 작업에는 [`.ai/dev-rule.md`](../dev-rule.md)와 이 문서를 함께 적용합니다.

## 범위와 구조

- 기능 코드는 `src/features/<feature>/` 아래에 큰 제품 경계 단위로 둡니다. 하나의 `<feature>` 안에 서로 다른 엔티티·변경 주기를 가진 하위 도메인이 2개 이상 생기면 `features/` 루트에 접두사 폴더를 늘리지 말고 `src/features/<feature>/<subdomain>/` 하위 디렉토리로 분리합니다.
- 각 `<subdomain>/`은 독립된 NestJS module(`*.module.ts`, `*.controller.ts`, `*.service.ts`, `*.dto.ts` 또는 `dto/`)을 유지하며, 기존 controller·service·dto 파일에 다른 도메인의 엔드포인트나 스키마를 덧붙이지 않습니다.
- `<feature>` 내부에서만 공통으로 쓰는 접근 검증·키 복호화 등은 `<feature>/access/` 같은 내부 공용 모듈로 분리해 `exports`로 재사용하고, 2개 이상의 최상위 `<feature>`에서 쓰이게 될 때만 `src/features/` 최상위 모듈로 승격합니다.
- Controller는 HTTP 요청·응답과 경계 검증에 집중하며, 각 엔드포인트 메서드에는 Swagger 데코레이터와 함께 요청 처리 역할이 한눈에 보이도록 간결한 JSDoc 주석을 유지합니다. 비즈니스 규칙·권한 확인·트랜잭션·데이터 접근 조율이 필요한 경우 service를 두며, 단순 전달만 하는 service나 별도 파일은 만들지 않습니다.
- 복잡하거나 독립 검증이 필요한 **금융 계산 및 상태 전이 규칙**(할부·할인·1/N 정산 배분, 월별 이월, 카드 실적 판정 등)은 NestJS DI·DB에 의존하지 않는 순수 TypeScript 모듈(`*.calculator.ts` 등)로 분리합니다.
- 기능이 공용 인프라에 의존하면 `src/infra/`의 module을 통해 주입받습니다. 새 최상위 feature module은 `AppModule`에 등록하고, 하위 `<subdomain>` module은 상위 `<feature>.module.ts`의 `imports`로 집계하며, 타 모듈이 재사용하는 service는 해당 module의 `exports`로 명시적으로 공개합니다.
- 모듈 간 의존성은 단방향으로 유지하며 `forwardRef`를 통한 순환 참조를 금지합니다.
- PostgreSQL은 `DatabaseService`의 `pg` 풀 위에서 **Drizzle ORM**으로 접근하고, Upstash Redis는 `RedisService`를 통해 접근합니다. 직접 client를 새로 만들거나 자격 증명을 중복 해석하지 않습니다.
- 복잡한 잠금(`FOR UPDATE`)·특수 쿼리만 Drizzle `sql` 템플릿(parameterized query)으로 작성하며 문자열 보간 SQL을 금지합니다.
- `[필수]` 스키마 변경은 Drizzle 스키마 정의와 `drizzle-kit` SQL 마이그레이션 생성·검토 절차로 관리하며, 임의의 런타임 DDL을 제품 코드에 추가하지 않습니다. 테이블·컬럼을 생성하거나 수정할 때는 Drizzle 스키마 주석과 함께 마이그레이션 SQL에 `COMMENT ON TABLE`·`COMMENT ON COLUMN`으로 각 테이블·컬럼의 역할을 반드시 명시합니다.

## HTTP, 보안, 배포 경계

- Controller의 route parameter, query, body는 신뢰하지 않고 API 경계에서 형식을 검증합니다. 인증과 권한은 guard·service 등 서버의 적절한 경계에서 검증합니다.
- `[필수]` 계정·가계부 데이터 키를 사용하는 인증된 요청은 대상 접근 권한과 키 버전을 확인한 후 공통 `DataKeyCacheService`의 세션별 암호화 캐시를 우선 사용합니다. 같은 요청 안에서 같은 키를 반복 조회하지 말고 사용이 끝난 평문 키는 즉시 지웁니다. 캐시 미스·만료, 신규 키 생성 등 KMS가 필요한 경우에만 KMS를 호출하며, 평문 키를 별도 전역 캐시나 영구 저장소에 보관하지 않습니다. 캐시·쿠키가 없거나 유효하지 않을 때는 기존 세션 정책에 따라 새 캐시를 구성합니다.
- `[검증]` 키를 사용하는 API는 캐시 적중 시 KMS를 다시 호출하지 않는지, 캐시 미스와 세션·권한 오류를 올바르게 처리하는지 관련 테스트로 확인합니다.
- 응답에는 필요한 필드만 포함하고 데이터베이스 row나 내부 security state를 무심코 그대로 노출하지 않습니다.
- `main.ts`의 로컬 서버와 `api/index.ts`의 Vercel handler는 [`src/app.setup.ts`](../../apps/server/src/app.setup.ts)의 `configureApp`으로 동일한 `AppModule`, CORS, Swagger 설정을 공유합니다. 부트스트랩·CORS·보안 미들웨어·전역 pipe를 바꾸면 `app.setup.ts`를 단일 기준으로 수정합니다.
- 새 Controller·엔드포인트·DTO를 추가하거나 변경할 때는 `@nestjs/swagger`(`@ApiTags`, `@ApiOperation`, `@ApiCookieAuth`, 요청/응답 스키마)를 함께 작성하고, 새 기능 모듈은 [`src/openapi-export.ts`](../../apps/server/src/openapi-export.ts)에 등록한 뒤 루트에서 `pnpm api:types`를 실행해 도메인별 클라이언트 OpenAPI 타입(`apps/client/shared/types/api/*.d.ts`)을 최신화합니다. Swagger UI는 로컬·Preview 환경에서만 활성화하며 운영(`VERCEL_ENV === 'production'`)에서는 비활성화를 유지합니다.
- 도메인 기능·DB 스키마·암호화 필드·라우트가 추가되거나 변경될 때는 AI 비서 도구([`src/features/ai/ai-tools.service.ts`](../../apps/server/src/features/ai/ai-tools.service.ts))와 허용 이동 경로([`src/features/ai/ai.dto.ts`](../../apps/server/src/features/ai/ai.dto.ts))도 함께 동기화합니다.
- `CORS_ALLOW_ORIGINS`는 쉼표 구분 allowlist입니다. 와일드카드로 완화하거나 credentials와 함께 임의 origin을 허용하지 않습니다.
- 데이터베이스 URL, Redis URL/token, 허용 origin은 환경 변수로만 주입합니다. 값 자체나 연결 문자열을 로그에 기록하지 않습니다.

## 테스트

- service가 있는 controller의 단위 테스트는 service를 mock하여 route-to-service 계약을 검증합니다. 통합 테스트는 검증 대상에 따라 실제 service를 포함할 수 있습니다. 계산·상태 전이 규칙은 분리된 순수 모듈 단위 테스트로, 권한·조율 규칙은 service 단위 테스트로 검증합니다.
- HTTP 계약 변경은 필요한 통합 테스트를 추가 또는 갱신합니다. 현재 `test:e2e`는 DB·Redis를 대체하며, PostgreSQL 연동 변경은 별도 연동 테스트를 마련해 전용 테스트 DB에서 검증합니다.

```bash
pnpm --filter miriondon-server test
pnpm --filter miriondon-server build
pnpm --filter miriondon-server test:e2e # DB·Redis를 대체한 HTTP 통합 테스트
```
