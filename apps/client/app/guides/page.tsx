import { createRouteMetadata, siteUrl } from '../route-metadata';

import { GUIDE_ARTICLES, GUIDES_TRUST_META, GuidesHubView } from '@/views/guides';

export const metadata = createRouteMetadata({
  title: '신용카드·할부·부부 가계부 사용 가이드',
  description: '신용카드 결제일 계산, 할부 선결제, 고정지출·전월 실적, 부부 공동 가계부, 더치페이 정산, AI 명세서 정리 가이드를 모았습니다.',
  path: '/guides'
});

const guidesHubJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'CollectionPage',
      name: '미리온돈 신용카드·할부·부부 가계부 사용 가이드',
      description: '신용카드 결제일 계산, 할부 선결제, 고정지출·전월 실적, 부부 공동 가계부, 더치페이 정산, AI 명세서 정리 가이드를 모았습니다.',
      url: `${siteUrl}/guides`,
      dateModified: GUIDES_TRUST_META.updatedAt,
      inLanguage: 'ko-KR'
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: '미리온돈', item: siteUrl },
        { '@type': 'ListItem', position: 2, name: '사용 가이드', item: `${siteUrl}/guides` }
      ]
    },
    {
      '@type': 'ItemList',
      itemListElement: GUIDE_ARTICLES.map((article, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: article.seoTitle ?? article.title,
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
