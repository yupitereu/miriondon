import type { Metadata } from 'next';

export const siteUrl = 'https://miriondon.com';
export const siteName = '미리온돈';

/**
 * 검색·공유·PWA 메타데이터용 2단 제품 디스크립터 단일 기준(SSOT).
 * 화면 내 1단 브랜드 슬로건(`나갈 돈 미리 뺀, 온전한 내 돈`)과 역할을 분리해 정산 엔진 가치를 명시한다.
 */
export const siteTitle = `${siteName} | 신용카드·할부·부부 공동 무료 가계부`;
export const siteDescription =
  '계좌 연동 없는 무료 웹 가계부. 카드값과 고정 지출을 미리 빼고 남은 생활비를 계산하며, 실적·할부·부부 공동 관리와 AI 비서 꿀이를 지원해요.';

const socialImage = {
  url: '/opengraph-image.png',
  width: 1200,
  height: 630
};

type RouteMetadataOptions = {
  title: string;
  description: string;
  path: string;
  absoluteTitle?: boolean;
  noIndex?: boolean;
  type?: 'website' | 'article';
  publishedTime?: string;
  modifiedTime?: string;
};

export function createRouteMetadata({ title, description, path, absoluteTitle = false, noIndex = false, type = 'website', publishedTime, modifiedTime }: RouteMetadataOptions): Metadata {
  const socialTitle = absoluteTitle || title.includes(siteName) ? title : `${title} | ${siteName}`;
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: noIndex ? undefined : { canonical: path },
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 } },
    openGraph: {
      title: socialTitle,
      description,
      url: path,
      siteName,
      locale: 'ko_KR',
      ...(type === 'article'
        ? { type: 'article' as const, ...(publishedTime ? { publishedTime } : {}), ...(modifiedTime ? { modifiedTime } : {}) }
        : { type: 'website' as const }),
      images: [{ ...socialImage, alt: socialTitle }]
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description,
      images: [socialImage.url]
    }
  };
}
