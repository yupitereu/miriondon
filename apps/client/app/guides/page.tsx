import { createRouteMetadata, siteUrl } from '../route-metadata';

import { GUIDE_ARTICLES, GUIDES_TRUST_META, GuidesHubView } from '@/views/guides';

export const metadata = createRouteMetadata({
  title: '기능 가이드 · 튜토리얼',
  description: '신용카드를 체크카드처럼 쓰는 법, 카드 할부, 고정 지출, 카드 실적, 공동 가계부, 모임 비용 1/N 정산, AI 비서 꿀이와의 대화, 비연동 가계부 선택 기준을 실제 금액 예시로 안내합니다.',
  path: '/guides'
});

const guidesHubJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'CollectionPage',
      name: '미리온돈 기능 가이드 · 튜토리얼',
      description: '신용카드를 체크카드처럼 쓰는 법, 카드 할부, 고정 지출, 카드 실적, 공동 가계부, 모임 비용 1/N 정산, AI 비서 꿀이와의 대화 및 비연동 가계부 비교 가이드',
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
