# 디자인 및 UI 규칙

`apps/client/**`, `packages/ui-core/**`, `packages/ui-composition/**`의 UI 설계·구현에는 [`docs/design/design-system.md`](../docs/design/design-system.md)와 이 문서를 함께 적용합니다.

## 공용 컴포넌트 및 규격 준수

- `[필수]` 도메인 중립 기본 UI는 `@repo/ui-core`, 화면 간 공용 조합 UI는 `@repo/ui-composition`의 공개 export를 우선 사용하며 앱 내부에 중복 복사하지 않습니다. 수동 `<div role="tablist">`·`<details>` 대신 공용 `Tabs`·`Accordion`을 사용합니다.
- `[필수]` 디자인 시스템 컴포넌트(`Badge`, `Button`, `Card`, `Input`, `NumberInput`, `Select`, `NoticeBox` 등)에 정의된 `variant`·`size`·스타일 토큰 규격을 `className`으로 임의 오버라이드하거나 `<span>` 등으로 수동 복제하지 않습니다.
- `[필수]` 현재 디자인 시스템이 허용하는 규격으로 표현할 수 없을 때는 임의로 우회 적용하지 말고, 먼저 사용자에게 디자인 시스템 규격 확장 여부를 확인한 뒤 반영합니다.

## 테마 · 폼 · 카피 기준

- `[필수]` 스타일과 색상은 `@repo/ui-core/globals.css`의 시맨틱 토큰을 사용하며, Light/Dark 테마(`html.dark`, `color-scheme`) 변경 시 대비와 일관성을 함께 확인합니다.
- `[필수]` 입력창 본체 폰트는 iOS 자동 확대 방지와 접근성을 위해 모바일 `16px`(`text-base md:text-sm`)을 유지하고 `viewport`의 `userScalable`/`maximumScale`은 제한하지 않습니다. 플레이스홀더만 `placeholder:text-xs placeholder:text-muted-foreground/60`으로 작고 연하게 표시합니다.
- `[필수]` 폼 유효성 검사·저장 실패 등 에러 안내는 하단 인라인 박스 대신 기본적으로 `dialog.alert`로 표시하고, 실패 원인이 된 모든 폼 컨트롤(`Input`, `NumberInput`, `Select`, `DatePicker`, `PeriodPicker`)은 `invalid` prop으로 빨간 테두리(`border-destructive`)·`aria-invalid="true"`를 표시하며 수정 시 즉시 해제합니다([`docs/design/design-system.md` §3.3](../docs/design/design-system.md#33-폼-유효성-검증--에러-표기)).
- `[필수]` UI 문구와 설명에는 기능 정의 과정의 변화·개선 내역·설계 결정 사항을 작성하지 않으며, 불필요한 부연 설명·`NoticeBox` 없이 사용자가 기능을 이용하는 데 꼭 필요한 안내만 크리티컬 액션 시점(저장·삭제·비활성화 확인 등)에 간결하게 표현합니다([`docs/design/design-system.md` §3.2](../docs/design/design-system.md#32-검색--상세-필터--액션-카드--보조-안내-규격)).
- `[필수]` 금액·수치에는 `tabular-nums`와 원화 정수 표기(음수는 유니코드 `−`)를, 거래일에는 `MM.DD`와 할부 회차 분리 배지를 적용합니다. 호버 전용 툴팁 대신 `?` `Popover`를 사용하고, 내비게이션 라벨(모바일·태블릿 2자, PC 전체 명칭)·다이얼로그 버튼(2~4자 단일 단어)·표준 도메인 용어를 준수합니다([`docs/design/design-system.md` §5](../docs/design/design-system.md)).
- `[권장]` 모바일 목록의 날짜 그룹 헤더는 위 그룹과 진한 상단 구분선(`border-t border-border-strong/60 first:border-t-0`)으로 분리하고, 연한 회색 띠·하단 선(`border-b border-border/60 bg-muted/70 px-list-x py-1.5 text-xs font-bold text-foreground/75`)으로 아래 항목과 연결해 행 패딩 균일성과 소속 방향을 유지합니다.
- `[권장]` 반응형 최소 폭(`320px`)부터 데스크톱(`1280px`)까지 잘림·가로 오버플로우·터치 영역(`44px`, 라벨 없는 `Checkbox` 열 최소 `48px`) 미달·인터랙티브 요소 `cursor-pointer` 누락이 없도록 유지합니다.
- `[권장]` 앱 셸(태블릿 `76px` 아이콘 레일 vs PC 풀 사이드바)을 제외한 본문 레이아웃·표·열 구성은 태블릿(`md:`)과 PC(`lg:`)를 가급적 동일하게 유지하며, 태블릿 본문 폭에서 카드 최소 폭(`280px`)이나 텍스트 가독성이 확보되지 않을 때만 `lg:`로 분리합니다.

## 결산 · 대시보드 카드 · 차트 · 모달 표 규격

- `[권장]` 2열로 나란히 배치하는 요약·상세 카드는 `items-start`를 쓰지 않고 `flex h-full flex-col` + 상단 차트 영역 `flex-1` + 하단 요약 블록 `mt-auto`로 구성해 양쪽 카드의 높이와 핵심 기준선(구분선·합계·보조 바·KPI 스트립·하단 액션 타일)을 수평 정렬합니다.
- `[권장]` 카드·모바일 모달 내부의 핵심 수치는 세로 `<dl>` 나열 대신 `bg-muted/40` 미니 KPI 스트립(`rounded-lg`/`rounded-xl`, `divide-x divide-border/70`, `tabular-nums`)으로 압축하고, 전월·전년 대비 차액이나 순수지 요약도 동일한 `rounded-lg bg-muted/40 px-3 py-2` 1줄 배너로 통일합니다.
- `[권장]` 카드 하단에서 상세 모달이나 시뮬레이션으로 진입하는 액션 타일은 정적 KPI와 구분되도록 시맨틱 틴트(`border-*/20 bg-linear-to-b from-*-tint/35 to-card`)·아이콘 칩·우측 `ChevronRight` 어포던스를 사용하고, 강조 카드(카드 현황 등)도 상단 얇은 포인트 라인(`h-0.5`)과 저불투명도 배경 장식으로 주변 카드와 시각적 균형을 유지합니다.
- `[권장]` 구성비(예: 실수령·공제) 시각화에는 트랙 배경과 혼동되는 회색 대신 시맨틱 컬러(`income`·`warning` 등)와 도넛 차트를 사용해 달성률 프로그레스바와 시각적으로 구분하고, 소득 유형별 팔레트는 공용 상수(`getIncomeKindColor`)로 월간·연간 색상을 통일합니다.
- `[권장]` 상세 내역 모달(`ResponsiveOverlay size="xl"`)의 PC 표는 `thead`에 `sticky top-0 z-10 bg-card`, 하단 `tfoot` 합계 행, 모든 금액 셀의 `원` 단위 통일, 초과 항목 `Badge(variant="destructive", size="sm")` 및 남은 예산 시맨틱 강조(`text-primary` / 초과 `text-destructive`)를 적용합니다. 가용 예산이 0 이하일 때 소진율은 `0%`가 아닌 `—`로 표시합니다.

## 모션 · 인터랙션

- `[필수]` 모션은 사용자 조작(클릭·탭 전환·펼침·열기/닫기)에 대한 피드백으로만 사용하며, 대기 상태에서 혼자 반복 움직이는 장식 애니메이션은 추가하지 않습니다.
- `[필수]` OS의 동작 줄이기 설정(`prefers-reduced-motion: reduce`)이 켜진 환경에서는 전환·애니메이션을 비활성화합니다(`@repo/ui-core/globals.css` 전역 가드 및 `motion-reduce:`).
- `[필수]` 브라우저 기본 오버스크롤 바운스·중복 새로고침 방지를 위해 `html, body { overscroll-behavior: none; }`을 유지하고, 모바일 당겨서 새로고침은 `AppShell`의 커스텀 Pull to Refresh로 제공합니다.
- `[권장]` 공용 컴포넌트 표준 미세 모션을 우선 사용하며, 금융 앱 특성상 과장된 장식 효과(자석 버튼·커서 스포트라이트 등)는 사용하지 않습니다.
  - 버튼 눌림: `Button` 기본 `active:scale-[0.97]` (`150ms ease-out`)
  - 탭 전환: `Tabs`의 `underline` 밑줄·`segment` 활성 pill 슬라이딩 (`200ms ease-out`, 서브픽셀 측정 `getBoundingClientRect` + `translate3d`, `ResizeObserver`에서는 즉시 위치 보정, 클릭 포커스 회색 링 제거)
  - 펼침/접기: `Accordion` 제자리 높이 전환 (`200ms` 열림 / `180ms` 닫힘) 또는 상태 토글 영역 `grid-template-rows: 0fr → 1fr` (`200ms ease-out`, 접힘 시 `inert`)
  - 드래그 정렬: 원본 행 중앙선 스냅샷 기반으로 드래그 항목이 포인터를 1:1 이동(`scale(1.01)` + `shadow-md`)하고, 주변 항목이 실시간으로 자리를 비켜줌(`transition-transform duration-150 ease-out`, 중복 드롭 선 미사용)
  - 전환 취소: 모달·시트·드로어는 열림 진행 중에도 즉시 닫기 입력을 수용
  - 숫자 변경(필요 시): 짧은 카운트 전환(`300ms ease-out`) 후 최종 금액에 정확히 정착(초기 SSR·동작 줄이기 시 즉시 최종값 표시)
