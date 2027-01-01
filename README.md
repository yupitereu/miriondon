# 미리온돈 (Miriondon)

> 이미 쓴 카드값과 앞으로 나갈 고정지출·할부까지 미리 반영해, 이번 달 남은 생활비·카드 실적·결제 계좌별 준비액을 계산하는 공동 가계부 서비스입니다.

- **서비스 URL**: [https://miriondon.com](https://miriondon.com)
- **패키지 구성**: `miriondon-client` · `miriondon-server` · `miriondon-admin` (pnpm + Turborepo 모노레포)

---

## 핵심 문제 정의 및 기능

통장 잔액에는 이미 결제한 신용카드 대금과 월말 고정지출·할부 예정액이 섞여 있어, 현재 가용 예산을 실제보다 크게 착각하기 쉽습니다. 미리온돈은 예정 지출을 선반영해 **지금 써도 되는 진짜 남은 생활비**와 **결제 계좌별 추가 준비 금액**을 분리 계산합니다.

- **예정 지출 반영 생활비 & 예산 관리**: 일반·고정 지출과 할부 회차를 생활비에 선반영하고, 분류별 예산·전월 이월(초과 음수 포함)·첫 달 시작금액 자동 역산 제공
- **다중 조건 카드 실적 & 납부 관리**: 전월·직전 N개월·연간 등 복합 실적 기준 추적, 거래 단위 납부 상태(`납부 준비` → `납부 대기` → `납부 완료`) 및 계좌별 송금 필요액·보정액 계산
- **공동 가계부 & 1/N 정산**: 단일 가계부 모델에서 소유자·관리자·구성원 권한 관리, 미참여 구성원(가족·지인) 귀속 및 지출금 회수 정산, 초대 링크(7일 만료·재발송) 지원
- **AI 비서 꿀이 & 다건 검토**: 글·영수증·PDF·카드 이용내역 파일 초안 추출, 다건 일괄 검토·적용, 본인 비공개 자산 조회·등록·전환, 가계부 단위 요금제(무료·베이직·플러스·패밀리) 및 크레딧 관리
- **금융 데이터 보안**: 카카오 OAuth 로그인, AES-256-GCM 필드 단위 암호화(AAD 바인딩), Google Cloud KMS 봉투 암호화, 가계부별 데이터 키 분리, 비공개 자산 권한 분리, 별도 쿠키 기반 Upstash Redis 키 캐시, 업로드 원본 파일 비보관 원칙

---

## 시스템 아키텍처

```mermaid
flowchart LR
  User["사용자 (브라우저 / PWA)"] --> Client["apps/client\nNext.js 16 (Vercel)"]
  Client -- "REST API (HTTPS)" --> Server["apps/server\nNestJS 12 (Vercel)"]

  Server -- "SQL / Drizzle ORM" --> PG[("PostgreSQL")]
  Server -- "DEK 캐시 조회·저장" --> Redis[("Upstash Redis")]
  Server -- "DEK 암·복호화" --> KMS["Google Cloud KMS"]

  Admin["apps/admin\n로컬 전용 운영 도구"] -. "pg.Pool 직접 연결" .-> PG
```

- **서비스 요청 흐름**: 사용자 요청이 `apps/client`에서 `apps/server` REST API로 전달되고, 서버는 PostgreSQL에 암호화된 금융 데이터를 저장·조회함.
- **암호화 키 처리**: 데이터 암호화 키(DEK)는 Google Cloud KMS로 보호하며, 매 요청마다 KMS를 호출하지 않도록 Upstash Redis에 캐시함.
- **로컬 운영 도구**: `apps/admin`은 배포되지 않는 로컬 전용 도구로, `apps/server/.env.*`의 `DATABASE_URL`을 직접 읽어 PostgreSQL에 연결함.

---

## 모노레포 및 내부 구조

```text
miriondon/
├── apps/
│   ├── client/              # Next.js 16 (App Router) + Feature-Sliced Design 서비스 웹 앱
│   │   ├── app/             # 라우팅 · 레이아웃 · 프로바이더
│   │   ├── views/           # 페이지 단위 화면 조합
│   │   ├── widgets/         # 복합 UI 블록 (app-shell, income-editor, sticky-cta-bar)
│   │   ├── features/        # 사용자 시나리오 단위 로직 · UI (16개 slice)
│   │   ├── entities/        # 도메인 모델 · 공용 선택기/쿼리 (ledger, asset, card)
│   │   └── shared/          # API 클라이언트 · OpenAPI 생성 타입 · 유틸 · 공용 UI
│   ├── server/              # NestJS 12 REST API · Drizzle ORM · PostgreSQL · Redis · KMS
│   │   ├── src/
│   │   │   ├── features/    # 도메인 API 모듈 (17개)
│   │   │   ├── infra/       # 인프라 계층 (auth, crypto, database, errors, mail, redis, storage)
│   │   │   ├── tools/       # 운영/점검 CLI 유틸
│   │   │   └── *.ts         # main.ts, app.setup.ts, openapi-export.ts, vercel-handler.ts
│   │   ├── drizzle/         # Drizzle ORM 마이그레이션 SQL
│   │   └── test/            # Jest E2E 테스트
│   └── admin/               # Next.js 16 기반 로컬 전용 운영 도구 (포트 4100)
│       ├── app/             # 카드 상품 관리(/) · 제보 조회(/feedback) · Route Handler(/api)
│       ├── components/      # CardAdminClient, CardProductModal, FeedbackAdminClient, AdminNav
│       └── lib/             # 환경별 pg.Pool 연결(db.ts) 및 검증 스키마
├── packages/
│   ├── domain/              # 프론트·백엔드 공용 상수·유형·정책 (@repo/domain)
│   ├── ui-core/             # Tailwind CSS v4 + Radix UI 프리미티브 (@repo/ui-core)
│   ├── ui-composition/      # ResponsiveOverlay · DatePicker · PeriodPicker 등 (@repo/ui-composition)
│   └── project-config/      # 공용 ESLint · TypeScript 설정 (@repo/project-config)
├── scripts/                 # 배포(deploy.sh) 및 개발 서버 대기 스크립트
└── docs/
    ├── product/             # 제품 기획안 · 기능 명세서 · 성장 검증 전략
    ├── design/              # 디자인 시스템 설계서 (토큰 · 컴포넌트 · 반응형 규격)
    ├── architecture/        # DB 스키마 · KMS 암호화 정책 · 데이터 보존 정책 · 인프라 계획
    └── guides/              # 서버 아키텍처 · 카카오 로그인 흐름 · 초대 유지보수 가이드
```

### 주요 모듈 요약

| 영역 | 구분 | 포함 모듈 |
| --- | --- | --- |
| `apps/client/features` | 인증 · 계정 · 앱 | `auth-session`, `demo-session`, `personal-profile`, `pwa-install` |
| `apps/client/features` | 가계부 · 자산 | `ledger-basic`, `ledger-assets`, `ledger-budget`, `ledger-members`, `ledger-invitation`, `ledger-plan` |
| `apps/client/features` | 거래 · 정산 | `ledger-expense`, `ledger-income`, `ledger-funds`, `ledger-installments`, `ledger-receivables`, `settlement-budget` |
| `apps/server/src/features` | 인증 · 사용자 · 가계부 | `auth`, `users`, `onboarding`, `demo`, `invitations`, `ledger-settings`, `ledger-months`, `feedback` |
| `apps/server/src/features` | 금융 · 정산 · AI | `assets`, `expenses`, `incomes`, `funds`, `installments`, `receivables`, `settlement`, `ai`, `jobs` |
| `apps/server/src/infra` | 공통 인프라 | `auth`, `crypto`, `database`, `errors`, `mail`, `redis`, `storage` |

---

## 핵심 설계 의사결정

- **FSD + 공용 패키지 분리**: `apps/client`는 Feature-Sliced Design 계층으로 화면·도메인·기능 의존 방향을 제한하고, 프론트·백엔드가 함께 쓰는 상수·타입은 `@repo/domain`으로, 디자인 토큰·합성 컴포넌트는 `@repo/ui-core`·`@repo/ui-composition`으로 분리해 중복을 줄였습니다.
- **OpenAPI 기반 API 계약 동기화**: `pnpm api:types`로 NestJS Swagger 스펙에서 클라이언트 타입(`apps/client/shared/types/api/`)을 자동 생성해 서버·클라이언트 간 스키마 불일치를 빌드 단계에서 차단합니다.
- **봉투 암호화 + 키 캐시 트레이드오프**: 금융 데이터는 가계부별 데이터 키(DEK)로 AES-256-GCM(AAD 바인딩) 필드 암호화하고 KMS로 키를 보호합니다. 매 요청 KMS 호출로 인한 지연과 비용을 줄이기 위해 별도 쿠키 기반 Upstash Redis DEK 캐시를 두고 있습니다.
- **도메인 정합성 및 권한 경계**: 공용 결제·송금 계좌는 공개 자산(`isPrivate = false`)만 노출·허용하고, 낙관적 락(`version`) 검증과 거래 단위 납부 상태(`needs_preparation` / `pending` / `paid`) 전이로 공동 가계부 내 정산·잔액 불일치를 방지합니다.

---

## 기술 스택

| 영역               | 기술                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend**       | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Radix UI, TanStack Query, React Hook Form + Zod, Zustand, Recharts |
| **Backend**        | NestJS 12, Drizzle ORM, PostgreSQL, Upstash Redis, Google Cloud KMS, Swagger (OpenAPI), Nodemailer                                 |
| **Test & Quality** | Vitest, Testing Library, Jest, Supertest, ESLint, Prettier, Stylelint, Husky, lint-staged                                          |
| **Infra & Build**  | pnpm workspace, Turborepo, Vercel                                                                                                  |

---

## 주요 설계 문서

- **기획 · 명세**: [제품 기획안](docs/product/product-plan.md) · [기능 명세서](docs/product/functional-spec.md) · [성장 검증 전략](docs/product/growth-strategy.md)
- **디자인 시스템**: [디자인 시스템 설계서](docs/design/design-system.md)
- **아키텍처 · 보안**: [암호화 정책](docs/architecture/encryption-policy.md) · [데이터 보존 정책](docs/architecture/data-retention-policy.md) · [인프라 계획](docs/architecture/infrastructure-plan.md) · [데이터베이스 스키마(HTML)](docs/architecture/database-schema.html) · [서버 아키텍처 가이드(HTML)](docs/guides/server-architecture.html)

> `.html` 문서는 GitHub 웹에서 원본 소스로 표시되므로, 저장소를 클론한 뒤 브라우저에서 열어 확인합니다.

---

## 로컬 실행 및 검증

`package.json`의 `engines.node`(`26.x`)와 `packageManager`(`pnpm`) 버전을 맞춘 뒤 의존성을 설치합니다. 각 앱의 환경 변수(`.env.local`)는 개발 환경 설정에 맞게 준비합니다.

```sh
pnpm install
```

### 개발 서버 실행

```sh
pnpm dev                               # 전체 모노레포 개발 서버 실행 (서버 준비 후 클라이언트 기동)
pnpm admin                             # 운영 도구 앱 실행 (http://localhost:4100)
pnpm --filter miriondon-client dev     # 서비스 웹 클라이언트 (http://localhost:4000)
pnpm --filter miriondon-server dev     # NestJS API 서버
```

### API 타입 생성 · 빌드 · 테스트

```sh
pnpm api:types                         # OpenAPI 스펙 추출 및 클라이언트 타입 재생성
pnpm build                             # 전체 앱·패키지 빌드
pnpm lint                              # 전체 ESLint 검사
pnpm --filter miriondon-client test    # 클라이언트 단위/컴포넌트 테스트 (node:test + Vitest)
pnpm --filter miriondon-server test    # 서버 단위 테스트 (Jest)
pnpm --filter miriondon-server test:e2e # 서버 E2E 테스트
```
