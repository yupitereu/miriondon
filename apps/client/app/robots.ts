import type { MetadataRoute } from 'next';

import { siteUrl } from './route-metadata';

/**
 * 공개 페이지가 일반 검색·AI 검색(OAI-SearchBot)·모델 학습(GPTBot)에 모두 노출되고,
 * 내부 화면의 noindex 메타 태그도 정상 판독되도록 루트 크롤링을 허용합니다.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: 'OAI-SearchBot',
        allow: '/'
      },
      {
        userAgent: 'GPTBot',
        allow: '/'
      },
      {
        userAgent: '*',
        allow: '/'
      }
    ],
    sitemap: `${siteUrl}/sitemap.xml`
  };
}
