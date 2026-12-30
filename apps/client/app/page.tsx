import { cookies } from 'next/headers';

import { createRouteMetadata, siteDescription, siteName, siteTitle, siteUrl } from './route-metadata';

import { readProfileHint, readSessionHint } from '@/shared/lib';
import { HOME_FAQ_ITEMS, HomeView } from '@/views/home';

export const metadata = createRouteMetadata({
  title: siteTitle,
  description: siteDescription,
  path: '/',
  absoluteTitle: true
});

const officialProfiles: string[] = [];

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      name: siteName,
      alternateName: 'miriondon',
      url: siteUrl,
      logo: `${siteUrl}/icons/icon-512.png`,
      email: 'miriondon.support@gmail.com',
      description: siteDescription,
      ...(officialProfiles.length > 0 ? { sameAs: officialProfiles } : {})
    },
    {
      '@type': 'WebSite',
      name: siteName,
      alternateName: 'miriondon',
      url: siteUrl,
      description: siteDescription,
      inLanguage: 'ko-KR'
    },
    {
      '@type': 'SoftwareApplication',
      name: siteName,
      alternateName: 'miriondon',
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Web',
      url: siteUrl,
      description: siteDescription,
      inLanguage: 'ko-KR',
      featureList: [
        '계좌 연동 없는 웹 가계부',
        'AI 비서 꿀이와 채팅·음성으로 기록하기',
        '카드 내역 캡처와 엑셀 파일 정리',
        '결제 계좌별로 옮길 금액 계산',
        '예정 지출을 포함한 신용카드 실적과 혜택 관리',
        '월별 할부금 관리와 선결제 시뮬레이션',
        '더치페이와 사람별 회수 관리',
        '가족 명의별 자산 관리와 공동 가계부',
        '홈 화면에 앱으로 추가'
      ],
      offers: {
        name: '무료 플랜',
        description: '혼자 쓰는 돈 관리와 카드 상품 AI 검색은 무료입니다. 꿀이 대화에는 AI 크레딧이 필요하며 여러 사람이 각자 로그인해 함께 관리하려면 공동 참여가 가능한 플랜이 필요합니다.',
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'KRW'
      }
    },
    {
      '@type': 'FAQPage',
      mainEntity: HOME_FAQ_ITEMS.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer
        }
      }))
    }
  ]
};

export default async function HomePage() {
  const cookieStore = await cookies();
  const hasSessionHint = readSessionHint(cookieStore);
  const profileHint = readProfileHint(cookieStore);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <HomeView hasSessionHint={hasSessionHint} profileHint={profileHint} />
    </>
  );
}
