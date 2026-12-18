import type { MetadataRoute } from 'next';

/**
 * 크롤러가 디자인 앱 전체 레이아웃의 noindex 메타 태그를 읽을 수 있도록 루트 크롤링을 허용합니다.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: 'GPTBot',
        disallow: '/'
      },
      {
        userAgent: '*',
        allow: '/'
      }
    ]
  };
}
