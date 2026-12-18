export type PreviewRoute = {
  id: string;
  label: string;
  path: string;
  description: string;
  hiddenFromSwitcher?: boolean;
};

export type ViewportPreset = {
  id: '320' | '375' | '768' | '1280';
  label: string;
  width: number;
};

export const DEFAULT_PREVIEW_ROUTE: PreviewRoute = {
  id: 'settlement',
  label: '결산 (월별 · 연간)',
  path: '/preview/settlement',
  description: '가계부 월별 · 연간 결산 반응형 시안'
};

export const PREVIEW_ROUTES: PreviewRoute[] = [
  DEFAULT_PREVIEW_ROUTE,
  { id: 'ai-flows', label: 'AI 비서 꿀이 · 흐름', path: '/preview/ai-flows', description: '채팅 · 파일 첨부 · 복합 요청 · 카드 검토 · 조회 응답 시안' },
  { id: 'landing', label: '랜딩 페이지', path: '/preview/landing', description: '미리온돈 서비스 소개 · 핵심 강점 · 1분 시작 안내 · 보안·FAQ 랜딩 시안' },
  { id: 'guides', label: '기능 가이드 · 튜토리얼', path: '/preview/guides', description: '기능 가이드 목록과 주제별 상세 화면' },
  { id: 'auth', label: '로그인 · 가입', path: '/preview/auth', description: '카카오 가입·로그인 · 첫 가계부 생성 및 초대 참여 분기 시안' },
  { id: 'onboarding', label: '초기 설정 · 온보딩', path: '/preview/onboarding', description: '최초 가입 후 3단계 1분 온보딩 (기본 정보 · 구성원 · 생활비 계좌) 시안' },
  { id: 'invite', label: '초대 수락', path: '/preview/invite', description: '로그인 후 초대 수락 · 이메일 불일치 · 만료·취소 분기 시안' },
  { id: 'terms', label: '이용약관', path: '/preview/terms', description: '미리온돈 서비스 이용약관 열람 페이지 시안' },
  { id: 'privacy', label: '개인정보 처리방침', path: '/preview/privacy', description: '미리온돈 개인정보 처리방침 (OpenAI 국외 이전·암호화 정책 포함) 시안' },
  { id: 'settings-assets', label: '가계부 설정 · 자산·카드', path: '/preview/settings/assets', description: '구성원별 자산·부채 · 카드 3단계 등록 · 실적 조건 시안' },
  { id: 'settings-fixed', label: '가계부 설정 · 고정 수입·지출', path: '/preview/settings/fixed', description: '매월 반복 고정 수입(지급·공제) 및 고정 지출 관리 시안' },
  { id: 'settings-budget', label: '가계부 설정 · 분류·예산', path: '/preview/settings/budget', description: '한 단계 분류 · 고정 수입 대비 기본 예산 · 비활성화 정산 시안' },
  { id: 'settings-ledger', label: '가계부 설정 · 가계부 관리', path: '/preview/settings/ledger', description: '가계부 기본 정보 · 세무정보 기록하기 · 참여/미참여 구성원 관리 시안' },
  {
    id: 'expenses',
    label: '지출 내역',
    path: '/preview/expenses',
    description: '지출 내역 조회 · 필터 · 지출 추가/수정 시트 시안'
  },
  {
    id: 'funds',
    label: '지출 내역 · 납부 관리',
    path: '/preview/funds',
    description: '계좌별 납부 준비 현황 · 금액 조정 · 납부 상태 일괄 변경 시안'
  },
  {
    id: 'installments',
    label: '지출 내역 · 할부 현황',
    path: '/preview/installments',
    description: '진행 중·완료 할부 조회 · 조기 완납 · 할부 삭제 · 청구 예정표 시안'
  },
  {
    id: 'receivables',
    label: '지출 내역 · 1/N 정산',
    path: '/preview/receivables',
    description: '거래일 기준 전체 기간 미회수·완료 조회 · 기간(시작일·종료일)/상대/입금 계좌 필터 · 일괄 회수 처리 시안'
  },
  {
    id: 'expense-edit',
    label: '지출 추가 · 할부',
    path: '/preview/expense-edit',
    description: '지출 추가(분할 · 회수 · 유이자 할부) 반응형 시트/모달 시안',
    hiddenFromSwitcher: true
  },
  {
    id: 'income',
    label: '수입 내역',
    path: '/preview/income',
    description: '월별 수입 조회 · 지급과 공제 · 입금 처리 시안'
  },
  {
    id: 'assets',
    label: '자산 현황',
    path: '/preview/assets',
    description: '구성원별·4대 자산 분류 순자산 현황 · 예정 입출금 분리 대조 · 외화/금 기준 환율 환산 시안'
  },
  {
    id: 'design-system',
    label: 'Design System',
    path: '/preview/design-system',
    description: '토큰 · @repo/ui-core · @repo/ui-composition 인터랙티브 카탈로그'
  },
  {
    id: 'brand-logo',
    label: '브랜드 로고 (5안)',
    path: '/preview/brand-logo',
    description: '미리온돈 브랜드 워드마크 4종 · 심볼 8종 시안 · 사이즈 · Light/Dark · 실착 비교'
  }
];

export const VIEWPORT_PRESETS: ViewportPreset[] = [
  { id: '320', label: '최소 320px', width: 320 },
  { id: '375', label: '모바일 375px', width: 375 },
  { id: '768', label: '태블릿 768px', width: 768 },
  { id: '1280', label: 'PC 1280px', width: 1280 }
];

export const COMPARE_VIEWPORT_IDS: ViewportPreset['id'][] = ['320', '375', '768', '1280'];
