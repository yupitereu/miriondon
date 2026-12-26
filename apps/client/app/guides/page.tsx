import { createRouteMetadata, siteUrl } from '../route-metadata';

import { GUIDE_ARTICLES, GUIDES_TRUST_META, GuidesHubView } from '@/views/guides';

export const metadata = createRouteMetadata({
  title: '기능 가이드 · 튜토리얼',
  description:
    '카드값 3단계 준비와 공휴일 반영 출금일, 카드사별 할부 선결제, 고정 지출·준비금, 할인 기준 반영 카드 실적, 미참여 가족 자산 단독 관리와 비공개 공동 가계부, 순생활비 1/N 정산, 명세서 파일 AI 검토, 비연동 암호화와 데이터 정합성까지 실제 금액 예시로 안내합니다.',
  path: '/guides'
});

const guidesHubJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'CollectionPage',
      name: '미리온돈 기능 가이드 · 튜토리얼',
      description: '카드값 3단계 준비, 카드사별 할부 선결제, 고정 지출·준비금, 다중 카드 실적, 공동 가계부, 순생활비 1/N 정산, 파일 기반 AI 검토 및 비연동 암호화·데이터 정합성 가이드',
      url: `${siteUrl}/guides`,
      dateModified: GUIDES_TRUST_META.updatedAt,
      inLanguage: 'ko-KR'
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: '미리온돈', item: siteUrl },
        { '@type': 'ListItem', position: 2, name: '기능 가이드', item: `${siteUrl}/guides` }
      ]
    },
    {
      '@type': 'ItemList',
      itemListElement: GUIDE_ARTICLES.map((article, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: article.title,
        url: `${siteUrl}/guides/${article.slug}`
      }))
    }
  ]
};

export default function GuidesPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(guidesHubJsonLd).replace(/</g, '\\u003c') }} />
      <GuidesHubView />
    </>
  );
}
