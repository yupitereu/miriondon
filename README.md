# 미리온돈 (Miriondon)

> 이미 쓴 카드값과 앞으로 나갈 고정지출·할부까지 미리 반영해, 이번 달 남은 생활비·카드 실적·결제 계좌별 준비액을 계산하는 공동 가계부 서비스입니다.

- **UI 디자인 프리뷰 (디자인 워크벤치)**: https://miriondon-design.vercel.app/?vp=compare
  - 서버·DB 연동 없는 인메모리 목 데이터 기반으로 `320px · 375px · 768px · 1280px` 4단 반응형 비교, Light/Dark 테마 전환, 주요 화면 흐름과 인터랙션을 사전 검증하는 UI 프리뷰입니다.
- **패키지 구성**: `miriondon-client` · `miriondon-design` · `miriondon-server` (pnpm + Turborepo 모노레포)

---

## 핵심 문제 정의 및 기능

통장 잔액에는 이미 결제한 신용카드 대금과 월말 고정지출·할부 예정액이 섞여 있어, 현재 가용 예산을 실제보다 크게 착각하기 쉽습니다. 미리온돈은 예정 지출을 선반영해 **지금 써도 되는 진짜 남은 생활비**와 **결제 계좌별 추가 준비 금액**을 분리 계산합니다.

- **예정 지출 반영 생활비 & 예산 관리**: 일반·고정 지출과 할부 회차를 생활비에 선반영하고, 분류별 예산·전월 이월(초과 음수 포함)·첫 달 시작금액 자동 역산 제공
- **다중 조건 카드 실적 & 납부 관리**: 전월·직전 N개월·연간 등 복합 실적 기준 추적, 거래 단위 납부 상태(`납부 준비 필요` → `납부 대기` → `납부 완료`) 및 계좌별 송금 필요액·보정액 계산
- **공동 가계부 & 1/N 정산**: 단일 가계부 모델에서 소유자·관리자·구성원 권한 관리, 미참여 구성원(가족·지인) 귀속 및 지출금 회수 정산, 초대 링크(7일 만료·재발송) 지원
- **AI 비서 & 다건 검토 (설계 · 시안)**: 글·영수증·PDF·카드 이용내역 파일 초안 추출, 의존 순서(자산 → 카드 → 거래) 기반 다건 검토, 가계부 단위 요금제(무료·베이직·플러스) 및 크레딧 관리
- **금융 데이터 보안 설계**: 카카오 OAuth 로그인, Google Cloud KMS 봉투 암호화, 별도 쿠키 기반 Upstash Redis 키 캐시, 업로드 원본 파일 비보관 원칙

---

## 모노레포 구조

```text
miriondon/
├── apps/
│   ├── client/          # Next.js 16 (App Router) + Feature-Sliced Design 서비스 웹 앱
│   ├── design/          # 4단 반응형(320·375·768·1280px)·테마 검증용 디자인 워크벤치
│   └── server/          # NestJS 12 REST API · Drizzle ORM · PostgreSQL · Redis · KMS
├── packages/
│   ├── ui-core/         # Tailwind CSS v4 + Radix UI 기반 디자인 시스템 프리미티브 (@repo/ui-core)
│   ├── ui-composition/  # ResponsiveOverlay · DatePicker · PeriodPicker · AppShell 등 (@repo/ui-composition)
│   └── project-config/  # 공용 ESLint · TypeScript 설정 (@repo/project-config)
└── docs/
    ├── product/         # 제품 기획안 · 기능 명세서 · 성장 검증 전략
    ├── design/          # 디자인 시스템 설계서 (토큰 · 컴포넌트 · 반응형 규격)
    ├── architecture/    # DB 스키마 · KMS 암호화 정책 · 데이터 보존 정책 · 인프라 계획
    └── guides/          # 서버 아키텍처 · 카카오 로그인 흐름 · 초대 유지보수 가이드
```

---

## 기술 스택

| 영역               | 기술                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend**       | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Radix UI, TanStack Query, React Hook Form + Zod, Zustand, Recharts |
| **Backend**        | NestJS 12, Drizzle ORM, PostgreSQL, Upstash Redis, Google Cloud KMS, Swagger (OpenAPI), Nodemailer                                 |
| **Test & Quality** | Vitest, Testing Library, Jest, Supertest, ESLint, Prettier, Stylelint                                                              |
| **Monorepo**       | pnpm workspace, Turborepo                                                                                                          |

---

## 주요 설계 문서

- **기획 · 명세**: [제품 기획안](docs/product/product-plan.md) · [기능 명세서](docs/product/functional-spec.md) · [성장 검증 전략](docs/product/growth-strategy.md)
- **디자인 시스템**: [디자인 시스템 설계서](docs/design/design-system.md)
- **아키텍처 · 보안**: [데이터베이스 스키마](docs/architecture/database-schema.html) · [암호화 정책](docs/architecture/encryption-policy.md) · [데이터 보존 정책](docs/architecture/data-retention-policy.md) · [서버 아키텍처 가이드](docs/guides/server-architecture.html)

---

## 로컬 실행 방법

`.nvmrc`의 Node.js 버전과 `package.json`의 `pnpm` 버전을 맞춘 뒤 의존성을 설치합니다.

```sh
pnpm install
```

### 개발 서버 실행

```sh
# 전체 모노레포 개발 서버 실행
pnpm dev

# 개별 앱 실행
pnpm --filter miriondon-design dev   # 디자인 워크벤치 (http://localhost:4100)
pnpm --filter miriondon-client dev   # 서비스 웹 클라이언트 (http://localhost:4000)
pnpm --filter miriondon-server dev   # NestJS API 서버
```

### 빌드 및 검증

```sh
pnpm build   # 전체 앱·패키지 빌드
pnpm lint    # 전체 ESLint 검사
```
