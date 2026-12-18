import type { Metadata } from 'next';

export const siteUrl = 'https://miriondon.vercel.app';
const siteName = '미리온돈';
const socialImage = {
  url: '/opengraph-image.png',
  width: 1200,
  height: 630
};

type RouteMetadataOptions = {
  title: string;
  description: string;
  path: string;
  noIndex?: boolean;
  type?: 'website' | 'article';
  modifiedTime?: string;
};

export function createRouteMetadata({ title, description, path, noIndex = false, type = 'website', modifiedTime }: RouteMetadataOptions): Metadata {
  return {
    title,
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
      images: [{ ...socialImage, alt: `${siteName} - ${title}` }]
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [socialImage.url]
    }
  };
}
