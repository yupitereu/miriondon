import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';

import { createRouteMetadata, siteUrl } from '../../route-metadata';

import { GUIDE_ARTICLES, GuideDetailView, getGuideArticleBySlug } from '@/views/guides';

export function generateStaticParams() {
  return GUIDE_ARTICLES.map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (slug === 'installments-fixed') permanentRedirect('/guides/installments');
  const article = getGuideArticleBySlug(slug);

  if (!article) {
    return createRouteMetadata({
      title: '기능 가이드',
      description: '요청한 가이드 페이지를 찾을 수 없습니다.',
      path: `/guides/${slug}`,
      noIndex: true
    });
  }

  return createRouteMetadata({
    title: article.seoTitle ?? article.title,
    description: article.seoDescription ?? article.summary,
    path: `/guides/${article.slug}`,
    type: 'article',
    publishedTime: article.publishedAt,
    modifiedTime: article.updatedAt
  });
}

export default async function GuideDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug === 'installments-fixed') permanentRedirect('/guides/installments');
  const article = getGuideArticleBySlug(slug);

  if (!article) {
    notFound();
  }

  const pageUrl = `${siteUrl}/guides/${article.slug}`;
  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        headline: article.seoTitle ?? article.title,
        description: article.seoDescription ?? article.summary,
        datePublished: article.publishedAt,
        dateModified: article.updatedAt,
        inLanguage: 'ko-KR',
        mainEntityOfPage: pageUrl,
        image: `${siteUrl}/opengraph-image.png`,
        author: {
          '@type': 'Organization',
          name: article.author,
          url: siteUrl
        },
        publisher: {
          '@type': 'Organization',
          name: '미리온돈',
          url: siteUrl
        }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: '미리온돈', item: siteUrl },
          { '@type': 'ListItem', position: 2, name: '기능 가이드', item: `${siteUrl}/guides` },
          { '@type': 'ListItem', position: 3, name: article.shortTitle, item: pageUrl }
        ]
      },
      {
        '@type': 'FAQPage',
        mainEntity: article.faqs.map((faq) => ({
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

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd).replace(/</g, '\\u003c') }} />
      <GuideDetailView article={article} />
    </>
  );
}
