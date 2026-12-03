export const ONBOARDING_STEPS = [
  {
    key: 'basic',
    href: '/onboarding/basic',
    label: '기본 정보',
    title: '가계부 기본 정보를 설정해요',
    description: '가계부 이름과 아이콘을 정하고, 세무정보 기록 여부를 선택해 주세요.'
  },
  {
    key: 'members',
    href: '/onboarding/members',
    label: '구성원',
    title: '함께 쓸 구성원을 초대해요',
    description: '혼자 쓰신다면 바로 넘어가도 돼요.'
  },
  {
    key: 'living-account',
    href: '/onboarding/assets',
    label: '생활비 계좌',
    title: '생활비로 쓸 계좌나 현금을 등록해요',
    description: '생활비로 사용하는 계좌나 현금을 1개 이상 등록하면 바로 시작할 수 있어요. 카드·고정 내역·예산은 시작 후 가이드에서 차근차근 설정해요.'
  }
] as const;
