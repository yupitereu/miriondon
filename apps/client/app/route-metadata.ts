import type { Metadata } from 'next';

export const siteUrl = 'https://miriondon.com';
export const siteName = '미리온돈';

/**
 * 검색·공유·PWA 메타데이터용 2단 제품 디스크립터 단일 기준(SSOT).
 * 화면 내 1단 브랜드 슬로건(`나갈 돈 미리 뺀, 온전한 내 돈`)과 역할을 분리해 정산 엔진 가치를 명시한다.
 */
export const siteTitle = `${siteName} | 카드값·할부·순생활비 정산 가계부`;
export const siteDescription = '자동 연동 없이도 1원 오차 없이 맞추는 가계부. 카드값·할부 선결제·대납 미수금·고정지출을 미리 떼어 두고, 출금 전 계좌 잔액과 진짜 남은 예산만 정확히 계산해요.';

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
