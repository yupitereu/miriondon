import { cookies } from 'next/headers';

import { createRouteMetadata, siteDescription, siteName, siteTitle, siteUrl } from './route-metadata';

import { readProfileHint, readSessionHint } from '@/shared/lib';
import { HomeView } from '@/views/home';

export const metadata = createRouteMetadata({
  title: siteTitle,
  description: siteDescription,
  path: '/',
  absoluteTitle: true
});

const officialProfiles: string[] = [];

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      name: siteName,
      alternateName: 'miriondon',
      url: siteUrl,
      logo: `${siteUrl}/icons/icon-512.png`,
      email: 'miriondon.support@gmail.com',
      description: siteDescription,
      ...(officialProfiles.length > 0 ? { sameAs: officialProfiles } : {})
    },
    {
      '@type': 'WebSite',
      name: siteName,
      alternateName: 'miriondon',
      url: siteUrl,
      description: siteDescription,
      inLanguage: 'ko-KR'
    },
    {
      '@type': 'SoftwareApplication',
      name: siteName,
      alternateName: 'miriondon',
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Web',
      url: siteUrl,
      description: siteDescription,
      inLanguage: 'ko-KR',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'KRW'
      }
    }
  ]
};

export default async function HomePage() {
  const cookieStore = await cookies();
  const hasSessionHint = readSessionHint(cookieStore);
  const profileHint = readProfileHint(cookieStore);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <HomeView hasSessionHint={hasSessionHint} profileHint={profileHint} />
    </>
  );
}
