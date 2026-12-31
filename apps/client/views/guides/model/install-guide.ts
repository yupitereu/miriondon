import { GUIDES_TRUST_META, type GuideArticle } from './guide-types';
export const installGuide: GuideArticle = {
  slug: 'install',
  badge: '처음 시작하기 · PWA',
  shortTitle: '홈 화면에 설치하기',
  title: '미리온돈을 홈 화면에 추가하는 법',
  summary: '아이폰, 아이패드, 안드로이드, PC에서 앱처럼 열 수 있도록 설치하세요.',
  seoTitle: '미리온돈 앱 설치 방법 | 아이폰·아이패드·안드로이드·PC 홈 화면 추가',
  tldr: '내 기기를 선택해 보세요. 설치 안내를 닫았어도 브라우저 메뉴에서 다시 시작할 수 있어요.',
  publishedAt: GUIDES_TRUST_META.publishedAt,
  updatedAt: GUIDES_TRUST_META.updatedAt,
  author: GUIDES_TRUST_META.author,
  tutorialSteps: [],
  faqs: [
    { question: '앱스토어에서 검색해야 하나요?', answer: '미리온돈은 웹 앱(PWA)이에요. 브라우저에서 miriondon.com을 열고 바로 설치할 수 있어요.' },
    {
      question: '아이콘을 눌러도 주소창이 보이면 어떻게 하나요?',
      answer: '일반 바로가기로 추가했을 수 있어요. 아이폰·아이패드에서는 홈 화면에 추가할 때 웹 앱으로 열기를 켜고, 안드로이드 Chrome에서는 설치 메뉴가 있으면 설치를 선택하세요.'
    },
    {
      question: '설치 메뉴가 없어요.',
      answer:
        '카카오톡이나 네이버 안에서 열었다면 Safari나 Chrome에서 직접 열어 주세요. 이미 설치했다면 기기의 앱 목록에서 미리온돈을 검색하세요. 설치를 지원하지 않는 브라우저에서는 웹으로 그대로 쓸 수 있어요.'
    }
  ]
};
