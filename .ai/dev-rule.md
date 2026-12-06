# AI 코딩 에이전트 공통 규칙

이 문서는 `miriondon` 모노레포 전체의 공통 개발 규칙입니다. 작업 시작 전에 읽고, 변경하는 코드와 직접 관련된 규칙을 작업이 끝날 때까지 적용합니다.

## 1. 규칙 적용 원칙

- 이 문서는 저장소 전체에 적용되는 기본 코드·검증 규칙입니다. 응답 원칙과 도메인 원칙은 [`AGENTS.md`](../AGENTS.md) 및 [`.ai/domain-rule.md`](domain-rule.md)를 따르며, 작업별 스킬과 경로별 규칙 문서가 있으면 함께 적용합니다.
- 자동 검사가 통과하더라도 이 문서의 필수 규칙을 생략하지 않습니다.

## 2. 저장소 환경과 경계

| 항목                       | 기준                                                        |
| -------------------------- | ----------------------------------------------------------- |
| 런타임                     | `.nvmrc`에 고정한 Node.js LTS                               |
| 패키지 매니저              | `pnpm@12.11.2`                                              |
| 모노레포                   | pnpm workspace + Turborepo                                  |
| 포맷터                     | Prettier 3 (`.prettierrc.json`)                             |
| JavaScript/TypeScript 검사 | ESLint (`packages/project-config/lint/eslint.config.mjs`)   |
| CSS 검사                   | Stylelint (`packages/project-config/lint/.stylelintrc.mjs`) |

의존성 설치와 스크립트 실행은 저장소 루트 또는 대상 workspace에서 `pnpm`으로 수행합니다.

```text
miriondon/
├── apps/
│   ├── client/            # Next.js 16 App Router 웹 클라이언트 (포트 4000)
│   ├── design/            # 디자인 시스템 카탈로그 및 화면 시안 워크벤치 (포트 4100)
│   └── server/            # NestJS API와 Vercel serverless entrypoint
└── packages/
    ├── project-config/    # ESLint, Stylelint, TypeScript 공통 설정
    ├── ui-composition/    # 기본 UI를 조합한 도메인 중립 공통 컴포넌트 (@repo/ui-composition)
    └── ui-core/           # 공용 React UI, Tailwind 테마, 아이콘 (@repo/ui-core)
```

- `[필수]` 앱에서 다른 앱의 내부 코드를 import하지 않습니다. 여러 영역에 필요한 코드는 공용 패키지의 공개 API로 제공합니다.
- `[필수]` 다른 패키지의 `src`, `lib`, `dist` 등 내부 경로를 직접 import하지 않습니다. `package.json`의 public export만 사용합니다.
- `[필수]` workspace 내부 의존성은 `workspace:*`로 연결합니다.
- `[필수]` 공용 패키지의 공개 API를 변경하면 `package.json`의 `exports`, 영향을 받는 앱, 하위 호환성을 함께 확인합니다.

## 3. 설계·구현·수정 원칙

### 3.1 가독성, 책임 분리와 재사용

- `[필수]` 코드량보다 읽기와 변경의 용이성을 우선합니다. 의도가 드러나는 이름과 필요한 중간 변수는 유지하고, 불필요한 축약·래퍼·추상화는 만들지 않습니다.
- `[필수]` 변경 전에 필요한 변경 범위와 기존 코드의 재사용 가능성을 확인하고, 의미와 사용 목적에 맞는 기존 코드를 재사용합니다. 요청을 충족하는 데 필요한 코드만 추가·수정해 리뷰 부담을 최소화하되, 필요한 검증·오류 처리는 생략하지 않습니다.
- `[필수]` 사용자·구성원·자산·사업장 등 엔터티의 연결, 조회, 수정, 삭제와 초안 상태는 안정적인 고유 ID를 사용합니다. 이름·이메일·표시 순서처럼 중복되거나 바뀔 수 있는 값으로 관계를 식별하지 않습니다. 기존 이름 기반 데이터를 이전할 때는 ID를 우선하고, 단일 대상을 확정할 수 없는 경우 임의 연결하지 않고 확인하도록 처리합니다. 이름 검색이나 표시, 명세에서 명시한 고유 외부 식별자 검증은 관계 식별과 구분합니다.
- `[필수]` 기능의 복잡성이나 필요한 검증 등으로 변경 규모가 커지면 완료 보고에 규모와 이유를 명확히 설명합니다.
- `[필수]` 의미와 변경 이유가 같은 함수를 반복해서 정의하지 않습니다. 옵션이나 속성 추가로 기존 함수를 간결하게 확장할 수 있다면 기존 호출부의 호환성을 확인하고 수정해 재사용합니다. 서로 다른 책임을 억지로 합치거나 분기와 옵션을 복잡하게 늘리지는 않습니다.
- `[필수]` 요청되지 않은 미래 확장용 옵션, 추상화 계층, 미사용 props, 불필요한 방어 분기를 선제적으로 작성하지 않습니다(YAGNI).
- `[필수]` 한 줄로 명확하게 표현할 수 있는 코드는 여러 곳에서 사용하더라도 새 함수로 분리하지 않고 사용처에 직접 작성합니다. 프레임워크가 함수 형태를 요구하거나 기존 공개 API의 호환성을 유지해야 하는 경우는 예외이며, 의미와 사용 목적에 맞는 기존 공용 함수는 재사용합니다.
- `[필수]` 파일은 선언 개수가 아닌 책임과 사용 범위를 기준으로 구성합니다. 상수·훅·유틸 함수를 각각 별도 파일로 만드는 형식적인 분리는 피하고, 재사용하지 않는 코드는 책임에 따라 반드시 필요한 경우에만 기능 가까이에 분리합니다. 프레임워크 경계나 독립적인 상태 관리가 있더라도 별도 파일이 필요한지 판단하며, 단순히 조금 더 읽기 좋게 하려는 목적만으로 분리하지 않습니다.
- `[필수]` 여러 단계의 로직이나 독립적인 책임은 이해와 변경이 쉬워지는 경우 함수로 분리할 수 있습니다. 재사용하지 않는 코드는 책임에 따라 반드시 필요한 경우에만 분리하며, 단순히 값을 전달하는 래퍼는 프레임워크 요구나 기존 공개 API 호환에 필요한 경우를 제외하고 만들지 않습니다.
- `[필수]` 의미와 변경 이유가 같은 로직·UI는 기존 구현을 우선 재사용하고, 공통화로 이해와 변경이 쉬워지는 경우 통합합니다. 겉모양만 비슷하거나 독립적으로 변경되는 로직·UI는 억지로 통합하지 않으며, 공통화로 조건 분기와 설정이 복잡해지는 경우 각 기능 가까이에 유지합니다.
- `[필수]` 수정으로 인해 더 이상 쓰이지 않는 분기·변수·타입·파일은 남기지 않고 함께 제거합니다.

### 3.2 근본 원인 기반 버그 수정

- `[필수]` 버그 수정 시 증상만 가리는 조건 분기 덧붙이기(`if` 패치), 중복 fallback, 타이밍 우회(`setTimeout` 등)로 해결하지 않습니다.
- `[필수]` 데이터 흐름, 상태 소유권(단일 진실 공급원), 타입 모델, 책임 경계에서 근본 원인을 먼저 규명하고, 같은 결함이 재발하기 어렵도록 원인 해결에 필요한 범위만 수정합니다. 추가 구조 개선이 별도로 필요하면 이유와 범위를 먼저 제시합니다.
- `[필수]` 근본 구조 개선이 현재 작업 범위를 크게 벗어나는 광범위한 리팩터링이 될 경우에만 임의 변경을 멈추고 원인과 개선안을 먼저 합의합니다.

## 4. 코드 스타일

### 4.1 포맷팅과 이름

`.prettierrc.json`을 단일 기준으로 사용합니다.

- `[필수]` 스페이스 2칸, 작은따옴표, 세미콜론, trailing comma 없음, `printWidth: 200`을 사용합니다.
- `[필수]` 탭을 사용하지 않습니다.
- `[검증]` TypeScript, JavaScript, Markdown을 수정하면 변경 파일에만 Prettier 검사를 실행합니다.
- `[필수]` 컴포넌트와 클래스 파일은 `PascalCase`, 훅·유틸리티·일반 모듈과 디렉터리는 `kebab-case`를 사용합니다.
- `[예외]` Next.js 예약 파일, 동적 세그먼트, 라우트 그룹, 기존 생성 파일명은 프레임워크와 기존 구조를 따릅니다.

```bash
pnpm exec prettier --check <변경한-파일들>
pnpm exec prettier --write <변경한-파일들>
```

### 4.2 TypeScript와 모듈

- `[필수]` 새 코드에서 `any`, `as any`, 불필요한 non-null assertion, 타입 오류를 숨기는 단언을 사용하지 않습니다. 외부 입력은 `unknown`으로 받고 narrowing합니다.
- `[필수]` 라이브러리·프레임워크·런타임·DOM API에서 `@deprecated`로 지정된 항목(예: React 19의 `React.FormEvent`·`FormEventHandler`)은 사용하지 않고 공식 대체안(`React.SubmitEvent`·`SubmitEventHandler`·`ChangeEvent`·`InputEvent`·`SyntheticEvent` 등)으로 작성합니다.
- `[필수]` 타입 선언은 `type`을 기본으로 사용합니다. declaration merging, 전역 타입 확장, 외부 라이브러리 요구처럼 필요한 경우에만 `interface`를 사용합니다.
- `[필수]` 재사용하지 않는 props 타입은 선언부에 인라인으로 작성하고, 재사용되는 타입과 도메인 타입은 의미가 드러나는 파일에 둡니다.
- `[필수]` 새 코드에 사용하지 않는 import와 변수를 남기지 않습니다. `_` 접두사는 의도적으로 사용하지 않는 매개변수에만 사용합니다.
- `[필수]` import 순서는 공유 ESLint 설정의 `import/order`를 단일 기준으로 따릅니다. import를 수정하면 대상 workspace의 lint를 실행합니다.
- `[필수]` `export default`는 Next.js 페이지·레이아웃·프레임워크 진입점처럼 필요한 경우에만 사용하고, 그 밖에는 named export를 기본으로 합니다.

### 4.3 함수, React, 브라우저 API

- `[필수]` React 컴포넌트·일반 함수·이벤트 핸들러는 arrow function으로 작성하는 것을 기본으로 합니다(NestJS 메서드 및 프레임워크가 요구하는 형태는 예외).
- `[필수]` React 컴포넌트에는 `React.FC`·`React.forwardRef`·`React.ElementRef`·`Context.Provider`/`Consumer`·`defaultProps`/`propTypes`를 사용하지 않습니다. `ref`는 `React.ComponentProps` 기반 일반 prop으로 전달하고(`React.ComponentRef`는 꼭 필요한 경우에만 사용), Context는 `<Context value={...}>`로 직접 렌더링합니다.
- `[권장]` React 컴포넌트 내부 선언 순서는 변수·state, custom hook·`useMemo`, `useCallback`·이벤트 핸들러, `useEffect` 순으로 둡니다.
- `[필수]` 모바일과 태블릿·PC에서 마크업과 상호작용이 같고 배치·간격만 다르면 CSS의 반응형 기능으로 처리합니다.
- `[필수]` 뷰포트별 마크업이나 상호작용이 크게 달라 반드시 분리가 필요하면 차이가 큰 부분만 컴포넌트로 분리합니다. 같은 파일 안에서 충분하면 별도 파일을 만들지 않으며, 공통 상태와 도메인 로직은 중복하지 않습니다.
- `[필수]` 운영 코드에 `console.log`, `console.debug`를 남기지 않습니다. 진단용 `console.info`, `console.warn`, `console.error`는 의미 있는 메시지와 필요한 범위에서만 사용합니다.
- `[필수]` `window`, `document`, `localStorage`, `sessionStorage`는 `useEffect`나 이벤트 핸들러 등 브라우저 실행이 보장되는 시점에 사용합니다. Client Component와 hook도 서버에서 렌더링될 수 있으므로 렌더 중 접근해야 한다면 서버 실행을 안전하게 처리하고 서버와 브라우저의 초기 렌더 결과가 일치하는지 확인합니다.
- `[필수]` App Router의 `'use client'`는 state, effect, event handler, 브라우저 API가 필요한 파일에만 추가하고 경계를 작게 유지합니다.

### 4.4 CSS와 UI

- `[필수]` CSS는 Stylelint를 통과해야 합니다.
- `[필수]` 새 class, id, keyframe 이름은 소문자로 시작하고 영문 소문자·숫자·`-`·`_`만 사용합니다. 새 selector는 `kebab-case`를 기본으로 합니다.
- `[검증]` CSS 속성은 알파벳순을 유지합니다.
- `[필수]` Tailwind를 사용하는 파일은 해당 영역의 기존 className 그룹화와 정렬 방식을 유지합니다. 단순 포맷 목적으로 전체 className을 재정렬하지 않습니다.
- `[필수]` 공용 UI가 맞는 경우 shadcn/ui 기반의 `@repo/ui-core`를 우선 사용하고, 한 화면 전용 조합은 앱 가까이에 둡니다.
- `[필수]` shadcn/ui 컴포넌트는 실제 사용 사례가 생겼을 때만 `packages/ui-core`에 추가합니다. 사용 가능성이 있다는 이유로 컴포넌트 묶음을 미리 추가하지 않습니다.

### 4.5 Next.js App Router 라우팅 및 성능

- `[필수]` 내부 페이지 이동(사이드바·탭·카드 링크 등)에는 `<button onClick={() => router.push(...)}>` 대신 Next.js `<Link>`를 사용해 라우트 prefetch를 활성화합니다. `router.push`는 폼 제출 완료 후 이동이나 확인 절차 뒤의 명령형 리다이렉트에만 사용합니다.
- `[필수]` 내비게이션 셸(`AppShell` 등)처럼 라우트 간 유지되는 공통 프레임은 개별 페이지 내부가 아니라 App Router `layout.tsx`에 배치해 페이지 전환 시 재마운트를 방지합니다.
- `[필수]` 최상위 `app/layout.tsx` 및 정적 프리렌더 대상 라우트에서 `cookies()`, `headers()`, `searchParams`를 불필요하게 호출해 전체 라우트를 동적 SSR로 강제하지 않습니다. 세션·테마 등 동적 참조는 필요한 하위 세그먼트나 클라이언트 경계로 격리합니다.
- `[권장]` 공통 레이아웃이나 초기 목록에 함께 걸리는 대형 폼·모달·차트·에디터는 정적 `import` 대신 `next/dynamic`으로 지연 로드해 초기 JS 번들과 하이드레이션 비용을 줄입니다.
- `[권장]` 서버 조회가 동반되는 라우트 세그먼트에는 `loading.tsx` 또는 `Suspense` 경계를 두고, 독립 API 조회는 직렬 대기 대신 병렬 호출 또는 클라이언트 캐시를 활용합니다.

## 5. API와 데이터 접근

- `[필수]` API 요청·응답 형태는 계약으로 취급합니다. 변경 시 클라이언트 호출부와 테스트를 같은 변경에 포함합니다.
- `[필수]` 외부 입력을 API 경계에서 검증하고, 민감 정보를 노출하지 않는 오류를 반환합니다.
- `[필수]` SQL 값은 parameterized query로 전달하고 문자열 보간으로 만들지 않습니다.
- `[필수]` 데이터베이스·Redis·외부 서비스의 설정값은 환경 변수에서 읽고, 구성되지 않았을 때의 오류 경로를 명확히 처리합니다.
- `[필수]` API는 인증을 기본으로 적용하고, 인증이 필요 없는 엔드포인트는 명시적으로 선언합니다. 대상 데이터의 소유권이나 가계부 멤버 권한이 필요한 API는 인증된 요청도 서버에서 해당 권한을 검사하며, 클라이언트의 화면 제어만으로 접근을 제한하지 않습니다.
- `[필수]` 함께 성공하거나 실패해야 하는 데이터 변경은 트랜잭션 등 적절한 방법으로 일관성을 보장합니다. 재시도되거나 중복 요청될 수 있는 작업은 중복 실행의 영향을 고려합니다.
- `[필수]` 만료가 필요한 데이터는 저장과 만료 설정을 원자적으로 처리합니다.

## 6. 검증 기준

작업 범위에 따라 필요한 검증을 선택합니다.

| 변경 범위                                                        | 기본 검증                                                                                   |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 문서·설정만 변경                                                 | Prettier가 지원하는 변경 파일에 `pnpm exec prettier --check <변경한-파일들>`                |
| CSS·SCSS 변경                                                    | `pnpm exec stylelint <변경한-파일들> --config <적용할-설정-파일>`                           |
| `apps/client` 코드 변경                                          | `pnpm --filter miriondon-client lint`                                                       |
| 클라이언트 타입·인터페이스·데이터 흐름·의존성에 영향을 주는 변경 | `pnpm --filter miriondon-client check-types`                                                |
| `apps/client` 라우팅·Server/Client 경계·빌드 설정·의존성 변경    | `pnpm --filter miriondon-client build`                                                      |
| `apps/design` 코드 변경                                          | `pnpm --filter miriondon-design lint`, `pnpm --filter miriondon-design check-types`         |
| `apps/design` 라우팅·빌드 설정·의존성 변경                       | `pnpm --filter miriondon-design build`                                                      |
| `apps/server` 코드 변경                                          | `pnpm --filter miriondon-server test`, `pnpm --filter miriondon-server build`               |
| 서버 HTTP 계약 변경                                              | 필요한 HTTP 통합 테스트 실행                                                                |
| 서버 PostgreSQL 연동 변경                                        | 전용 테스트 DB에서 관련 연동 테스트 실행                                                    |
| `packages/ui-core` 변경                                          | `pnpm --filter @repo/ui-core lint`, `pnpm --filter @repo/ui-core check-types`               |
| `packages/ui-composition` 변경                                   | `pnpm --filter @repo/ui-composition lint`, `pnpm --filter @repo/ui-composition check-types` |
| 공용 설정 또는 여러 workspace 변경                               | 관련 workspace 검증 후 필요 시 `pnpm build`                                                 |

- `[필수]` `apps/server`의 `lint` 스크립트는 `--fix`를 사용합니다. 실행했다면 의도하지 않은 수정이 없는지 diff를 확인합니다.
- `[필수]` Stylelint는 해당 workspace의 `.stylelintrc.mjs`를 사용하고, 설정이 없으면 `packages/project-config/lint/.stylelintrc.mjs`를 사용합니다. 서로 다른 설정이 적용되는 파일은 나누어 검사합니다.
- `[필수]` 실제 DB를 사용하는 테스트는 개발·운영 데이터베이스가 아닌 전용 테스트 DB에서만 실행합니다. 현재 서버의 `test:e2e`는 DB·Redis를 대체해 HTTP 동작을 검증하므로 실제 연동 검증을 대신하지 않습니다.
- `[필수]` 금액 계산·인증·권한·주요 상태 전이처럼 실패의 영향이 큰 로직을 변경하면 정상 사례와 관련 경계 사례를 검증합니다.
- `[필수]` 버그를 수정할 때 재현 가능한 자동화 테스트가 적절하면 결함을 재현하는 테스트를 추가합니다.
- `[권장]` 테스트는 구현 세부사항보다 외부에서 관찰되는 결과와 업무 규칙을 중심으로 작성합니다. 단순 문구·스타일 변경에 불필요한 테스트를 추가하지 않습니다.
- `[검증]` 인증·권한 로직 또는 보호 대상 API를 변경할 때 인증 누락과 권한 없는 접근이 차단되는지 관련 테스트를 추가하거나 실행합니다.
- `[권장]` `apps/client` 코드의 문구·주석·CSS 값처럼 타입에 영향을 주지 않는 단순 변경은 타입 검사를 생략할 수 있습니다. 생략한 경우 완료 보고에 사유를 간단히 명시합니다.
- `[검증]` 완료 전 `git status`로 신규 파일을 포함한 변경 범위를 확인하고, 신규 파일에도 해당 포맷·검증 명령을 적용합니다. `git diff --check`를 실행하고, 스테이징된 변경이 있으면 `git diff --cached --check`도 실행합니다.
