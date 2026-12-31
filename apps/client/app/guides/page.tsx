import { createRouteMetadata, siteUrl } from '../route-metadata';

import { GUIDE_ARTICLES, GUIDES_TRUST_META, GuidesHubView } from '@/views/guides';

export const metadata = createRouteMetadata({
  title: '신용카드·할부·부부 가계부 사용 가이드',
  description: '미리온돈을 홈 화면에 설치하고 계좌를 등록해 보세요. 카드값 준비, 월별 할부금, 가족 초대, 더치페이와 AI 가계부 입력을 실제 화면으로 안내해요.',
  path: '/guides'
});

const guidesHubJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'CollectionPage',
      name: '미리온돈 신용카드·할부·부부 가계부 사용 가이드',
      description: '미리온돈을 홈 화면에 설치하고 계좌를 등록해 보세요. 카드값 준비, 월별 할부금, 가족 초대, 더치페이와 AI 가계부 입력을 실제 화면으로 안내해요.',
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
