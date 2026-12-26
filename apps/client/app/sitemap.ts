import type { MetadataRoute } from 'next';

import { siteUrl } from './route-metadata';

import { GUIDE_ARTICLES } from '@/views/guides';

/**
 * 검색 색인 대상인 공개 라우트만 sitemap.xml에 포함합니다.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: siteUrl,
      changeFrequency: 'weekly',
      priority: 1
    },
    {
      url: `${siteUrl}/guides`,
      changeFrequency: 'weekly',
      priority: 0.8
    },
    ...GUIDE_ARTICLES.map((article) => ({
      url: `${siteUrl}/guides/${article.slug}`,
      lastModified: article.updatedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.7
    })),
    {
      url: `${siteUrl}/terms`,
      changeFrequency: 'monthly',
      priority: 0.3
    },
    {
      url: `${siteUrl}/privacy`,
      changeFrequency: 'monthly',
      priority: 0.3
    }
  ];
}
