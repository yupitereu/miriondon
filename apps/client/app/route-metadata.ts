import type { Metadata } from 'next';

export const siteUrl = 'https://miriondon.com';
export const siteName = '미리온돈';

/**
 * 검색·공유·PWA 메타데이터용 2단 제품 디스크립터 단일 기준(SSOT).
 * 화면 내 1단 브랜드 슬로건(`나갈 돈 미리 뺀, 온전한 내 돈`)과 역할을 분리해 정산 엔진 가치를 명시한다.
 */
export const siteTitle = `${siteName} | 신용카드·할부·부부 공동 무료 웹 가계부`;
export const siteDescription = '계좌 연동 없는 무료 웹 가계부. 신용카드 결제일 계산, 할부 선결제, 고정지출, 부부 공동 관리, 더치페이 정산까지 한 번에 맞춰요.';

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
  modifiedTime?: string;
};

export function createRouteMetadata({ title, description, path, absoluteTitle = false, noIndex = false, type = 'website', modifiedTime }: RouteMetadataOptions): Metadata {
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: noIndex ? undefined : { canonical: path },
    robots: noIndex ? { index: false, follow: false } : undefined,
    openGraph: {
      title,
      description,
      url: path,
      siteName,
      locale: 'ko_KR',
      ...(type === 'article' ? { type: 'article' as const, ...(modifiedTime ? { modifiedTime } : {}) } : { type: 'website' as const }),
      images: [{ ...socialImage, alt: absoluteTitle ? title : `${siteName} - ${title}` }]
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [socialImage.url]
    }
  };
}
